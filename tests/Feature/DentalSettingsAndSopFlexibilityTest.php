<?php

namespace Tests\Feature;

use App\ClinicalWorkflowSettings;
use App\Models\ClinicalTerminology;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\ProcedureConsentTemplate;
use App\Models\Tindakan;
use App\Models\TindakanKunjungan;
use App\Models\User;
use App\ProcedureConsentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DentalSettingsAndSopFlexibilityTest extends TestCase
{
    use RefreshDatabase;

    public function test_dental_workflow_defaults_and_new_flexibility_toggles(): void
    {
        $defaults = ClinicalWorkflowSettings::defaults();

        $this->assertSame('lengkap', $defaults['gigi_anthropometry_mode']);
        $this->assertSame('dokter', $defaults['gigi_mucosa_observation']);
        $this->assertSame('nonaktif', $defaults['gigi_associated_symptoms']);
        $this->assertSame('nonaktif', $defaults['gigi_additional_assessment']);
        $this->assertFalse($defaults['gigi_caries_details_required']);
        $this->assertTrue($defaults['gigi_inline_consent']);
        $this->assertTrue($defaults['gigi_allow_manual_coding']);

        $superAdmin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        KlinikSetting::query()->create(['nama_klinik' => 'Klinik Pratama']);

        $payload = [
            'pelaksana_ttv' => 'perawat',
            'clinical_workflow' => [
                ...$defaults,
                'gigi_caries_details_required' => true,
                'gigi_inline_consent' => false,
                'gigi_allow_manual_coding' => false,
            ],
        ];

        $this->actingAs($superAdmin)
            ->put(route('setting.clinical-workflow.update'), $payload)
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $saved = ClinicalWorkflowSettings::current();
        $this->assertTrue($saved['gigi_caries_details_required']);
        $this->assertFalse($saved['gigi_inline_consent']);
        $this->assertFalse($saved['gigi_allow_manual_coding']);
    }

    public function test_plan_hash_is_backward_compatible_and_sensitive_to_dental_region(): void
    {
        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $dokter = Nakes::query()->create(['kode' => 'DRG-1', 'nama' => 'Drg. A', 'kategori' => 'dokter', 'jabatan' => 'dokter_gigi', 'poliklinik_id' => $poliGigi->id, 'is_active' => true]);
        $pasien = Pasien::query()->create(['no_rm' => 'RM-1', 'nama' => 'Pasien A', 'jenis_kelamin' => 'L', 'tanggal_lahir' => '1990-01-01']);
        $visit = Kunjungan::query()->create(['no_kunjungan' => 'KJ-1', 'pasien_id' => $pasien->id, 'poliklinik_id' => $poliGigi->id, 'dokter_id' => $dokter->id, 'tanggal' => now()->toDateString(), 'status' => 'diperiksa']);

        $legacyProcedure = TindakanKunjungan::query()->create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $dokter->id,
            'nama_tindakan' => 'Scaling',
            'kode_icd9cm' => '96.54',
            'code_system' => 'icd9cm_procedure',
            'code_release' => '2026-test',
            'jumlah' => 1,
            'tooth_fdi' => '16',
            'execution_role' => 'dokter',
        ]);

        $expectedLegacyHash = hash('sha256', json_encode([
            'id' => $legacyProcedure->id,
            'visit_id' => $legacyProcedure->kunjungan_id,
            'name' => 'Scaling',
            'code' => '96.54',
            'code_system' => 'icd9cm_procedure',
            'code_release' => '2026-test',
            'code_display' => null,
            'tooth' => '16',
            'quantity' => 1,
            'role' => 'dokter',
        ], JSON_THROW_ON_ERROR));

        $service = app(ProcedureConsentService::class);
        $this->assertSame($expectedLegacyHash, $service->planHash($legacyProcedure));

        $legacyProcedure->update(['dental_region' => 'RA']);
        $hashRa = $service->planHash($legacyProcedure->fresh());
        $legacyProcedure->update(['dental_region' => 'RB']);
        $hashRb = $service->planHash($legacyProcedure->fresh());

        $this->assertNotSame($expectedLegacyHash, $hashRa);
        $this->assertNotSame($hashRa, $hashRb);
    }

    public function test_archived_sop_template_does_not_escalate_to_written_and_general_consent_mode_is_allowed(): void
    {
        $superAdmin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        ClinicalTerminology::query()->create([
            'code_system' => 'icd9cm_procedure',
            'release' => '2026-test',
            'code' => '96.54',
            'display' => 'Dental scaling',
            'code_type' => 'procedure',
            'is_active' => true,
        ]);

        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $dokter = Nakes::query()->create(['kode' => 'DRG-1', 'nama' => 'Drg. A', 'kategori' => 'dokter', 'jabatan' => 'dokter_gigi', 'poliklinik_id' => $poliGigi->id, 'is_active' => true]);
        $pasien = Pasien::query()->create(['no_rm' => 'RM-1', 'nama' => 'Pasien A', 'jenis_kelamin' => 'L', 'tanggal_lahir' => '1990-01-01']);
        $visit = Kunjungan::query()->create(['no_kunjungan' => 'KJ-1', 'pasien_id' => $pasien->id, 'poliklinik_id' => $poliGigi->id, 'dokter_id' => $dokter->id, 'tanggal' => now()->toDateString(), 'status' => 'diperiksa']);

        $master = Tindakan::query()->create([
            'kode' => 'PG-SCAL',
            'kode_icd9' => '96.54',
            'nama' => 'Pembersihan Karang Gigi RA',
            'kategori' => 'medis',
            'poliklinik_id' => $poliGigi->id,
            'consent_mode' => 'oral',
            'can_delegate_to_nurse' => true,
            'is_active' => true,
        ]);

        $procedure = TindakanKunjungan::query()->create([
            'kunjungan_id' => $visit->id,
            'tindakan_id' => $master->id,
            'dokter_id' => $dokter->id,
            'nama_tindakan' => $master->nama,
            'kode_icd9cm' => '96.54',
            'code_system' => 'icd9cm_procedure',
            'code_release' => '2026-test',
            'jumlah' => 1,
            'dental_region' => 'RA',
            'execution_role' => 'dokter',
        ]);

        $template = ProcedureConsentTemplate::query()->create([
            'code' => '96.54',
            'release' => '2026-test',
            'clinic_type' => 'gigi',
            'version' => 'v1',
            'mode' => 'written',
            'sop_reference' => 'SOP-TEST',
            'explanation' => array_fill_keys(ProcedureConsentTemplate::FIELDS, 'Detail SOP'),
        ]);
        $template->forceFill(['published_by' => $superAdmin->id, 'published_at' => now()])->save();
        $template->delete();

        $requirement = app(ProcedureConsentService::class)->effectiveRequirement($visit, $procedure, includeArchived: true);
        $this->assertSame('oral', $requirement['mode']);

        $this->actingAs($superAdmin)
            ->post(route('master.consent-templates.store'), [
                'code' => '96.54',
                'release' => '2026-test',
                'clinic_type' => 'gigi',
                'version' => 'v2-gc',
                'mode' => 'general_consent',
                'sop_reference' => 'SOP-GC',
                'explanation' => array_fill_keys(ProcedureConsentTemplate::FIELDS, 'Penjelasan'),
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('procedure_consent_templates', [
            'code' => '96.54',
            'version' => 'v2-gc',
            'mode' => 'general_consent',
        ]);
    }

    public function test_admin_can_configure_default_dental_region_and_reuse_soft_deleted_code(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);

        $old = Tindakan::query()->create([
            'kode' => 'PG-OLD-01',
            'kode_icd9' => '96.54',
            'nama' => 'Old Scaling',
            'kategori' => 'medis',
            'poliklinik_id' => $poliGigi->id,
            'consent_mode' => 'oral',
            'can_delegate_to_nurse' => true,
            'is_active' => true,
        ]);
        $old->delete();

        $this->actingAs($admin)
            ->post(route('master.poliklinik.tindakan.store', $poliGigi), [
                'kode' => 'PG-OLD-01',
                'kode_icd9' => '96.54',
                'nama' => 'Pembersihan Karang Gigi RA',
                'can_delegate_to_nurse' => true,
                'consent_mode' => 'oral',
                'default_dental_region' => 'RA',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('tindakan', [
            'kode' => 'PG-OLD-01',
            'nama' => 'Pembersihan Karang Gigi RA',
            'default_dental_region' => 'RA',
            'deleted_at' => null,
        ]);
    }
}
