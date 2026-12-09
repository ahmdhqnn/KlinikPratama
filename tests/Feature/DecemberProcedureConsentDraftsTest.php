<?php

namespace Tests\Feature;

use App\Models\ClinicalTerminology;
use App\Models\Kunjungan;
use App\Models\Poliklinik;
use App\Models\ProcedureConsentTemplate;
use App\Models\TindakanKunjungan;
use App\Models\User;
use App\ProcedureConsentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class DecemberProcedureConsentDraftsTest extends TestCase
{
    use RefreshDatabase;

    public function test_deployed_drafts_match_both_source_workbooks_without_publishing(): void
    {
        $bundle = $this->bundle();
        $this->assertDatabaseCount('procedure_consent_templates', 32);
        foreach ($bundle['sources'] as $source) {
            $path = base_path($source['file']);
            $this->assertSame($source['sha256'], hash_file('sha256', $path));
            $rows = IOFactory::load($path)->getSheet(0)->toArray(null, false, false);
            $headings = array_shift($rows);
            $this->assertCount($source['rows'], $rows);
            foreach ($rows as $row) {
                $data = array_combine($headings, $row);
                $template = ProcedureConsentTemplate::where(array_intersect_key($data, array_flip(['code', 'release', 'clinic_type', 'version'])))->sole();
                foreach (array_diff($headings, ProcedureConsentTemplate::FIELDS) as $field) {
                    $this->assertSame($data[$field], $template->{$field});
                }
                $this->assertSame(array_intersect_key($data, array_flip(ProcedureConsentTemplate::FIELDS)), $template->explanation);
                $this->assertNull($template->published_at);
                $this->assertNull($template->published_by);
            }
        }
    }

    public function test_reapplying_migration_preserves_reviewed_and_archived_versions(): void
    {
        $template = ProcedureConsentTemplate::firstOrFail();
        $template->update(['sop_reference' => 'Referensi hasil telaah klinik']);
        $template->delete();
        $migration = require database_path('migrations/2026_12_07_004238_import_december_procedure_consent_drafts.php');
        $migration->up();
        $this->assertDatabaseCount('procedure_consent_templates', 32);
        $this->assertSame('Referensi hasil telaah klinik', $template->fresh()->sop_reference);
        $this->assertTrue($template->fresh()->trashed());
    }

    public function test_workbooks_import_through_admin_endpoint_and_duplicate_import_is_atomic(): void
    {
        DB::table('procedure_consent_templates')->delete();
        $this->catalog();
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        foreach ($this->bundle()['sources'] as $source) {
            $file = new UploadedFile(base_path($source['file']), $source['file'], test: true);
            $this->post(route('master.consent-templates.import'), ['file' => $file])->assertSessionHasNoErrors()->assertRedirect();
        }
        $this->assertDatabaseCount('procedure_consent_templates', 32);
        $this->assertSame(0, ProcedureConsentTemplate::whereNotNull('published_at')->count());
        $source = $this->bundle()['sources'][0];
        $this->post(route('master.consent-templates.import'), [
            'file' => new UploadedFile(base_path($source['file']), $source['file'], test: true),
        ])->assertSessionHasErrors('file');
        $this->assertDatabaseCount('procedure_consent_templates', 32);
    }

    public function test_publishing_requires_active_catalog_and_explicit_approval_before_clinical_selection(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($admin);
        foreach (['oral', 'conditional', 'written'] as $mode) {
            $template = ProcedureConsentTemplate::where('mode', $mode)->firstOrFail();
            $url = route('master.consent-templates.publish', $template);
            $this->post($url, ['approved' => true])->assertSessionHasErrors('approved');
            $this->assertNull($template->fresh()->published_at);
            $term = ClinicalTerminology::create([
                'code_system' => 'icd9cm_procedure', 'code_type' => 'procedure', 'code' => $template->code,
                'release' => $template->release, 'display' => 'Referensi sintetis untuk uji teknis', 'is_active' => false,
            ]);
            $this->post($url, ['approved' => true])->assertSessionHasErrors('approved');
            $term->update(['is_active' => true]);
            $this->post($url)->assertSessionHasErrors('approved');
            $visit = new Kunjungan;
            $visit->setRelation('poliklinik', new Poliklinik(['jenis' => $template->clinic_type]));
            $procedure = new TindakanKunjungan(['code_system' => 'icd9cm_procedure', 'code_release' => $template->release, 'kode_icd9cm' => $template->code]);
            $service = app(ProcedureConsentService::class);
            $this->assertNull($service->publishedTemplate($visit, $procedure));
            $this->post($url, ['approved' => true])->assertSessionHasNoErrors()->assertRedirect();
            $this->assertSame($admin->id, $template->fresh()->published_by);
            $this->assertSame($mode, $service->effectiveRequirement($visit, $procedure)['mode']);
            $this->assertDatabaseHas('clinical_audit_events', ['action' => 'procedure_consent_template.published']);
        }
    }

    private function catalog(): void
    {
        foreach ($this->bundle()['templates'] as $template) {
            ClinicalTerminology::create([
                'code_system' => 'icd9cm_procedure', 'code_type' => 'procedure', 'code' => $template['code'],
                'release' => $template['release'], 'display' => 'Referensi sintetis untuk uji impor', 'is_active' => true,
            ]);
        }
    }

    private function bundle(): array
    {
        return json_decode(file_get_contents(database_path('data/procedure-consent-drafts-2026-12-07.json')), true, flags: JSON_THROW_ON_ERROR);
    }
}
