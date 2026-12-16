<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\DentalCatalog;
use App\Models\InformedConsent;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\OdontogramFinding;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\ProcedureConsentTemplate;
use App\Models\Screening;
use App\Models\Tindakan;
use App\Models\User;
use App\ProcedureConsentService;
use Database\Seeders\DentalCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class DentalDoctorWorkflowRevampTest extends TestCase
{
    use RefreshDatabase;

    public function test_dental_soft_tissue_findings_support_separate_crud_and_keep_cancellation_history(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $visit->screening->update([
            'mukosa_mulut' => ['gusi' => 'abnormal', 'catatan' => ['gusi' => 'Observasi awal perawat']],
            'kelainan_mukosa' => 'Gusi tampak kemerahan menurut observasi awal.',
        ]);
        $visit->odontogramFindings()->create([
            'tooth_fdi' => '16', 'surface' => 'O', 'finding_code' => 'caries', 'recorded_by_user_id' => $doctor->id,
        ]);

        $url = route('pelayanan.pemeriksaan.dental-soft-tissue.store', $visit);
        $this->actingAs($doctor)->post($url, [
            'finding_code' => 'sariawan', 'notes' => 'Lesi kecil, nyeri tekan.',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $finding = $visit->dentalSoftTissueFindings()->sole();
        $this->assertSame('', $finding->location);
        $this->assertSame(1, $visit->odontogramFindings()->count());
        $this->assertSame('Observasi awal perawat', $visit->fresh()->screening->mukosa_mulut['catatan']['gusi']);

        $this->put(route('pelayanan.pemeriksaan.dental-soft-tissue.update', [$visit, $finding]), [
            'finding_code' => 'radang_gusi', 'location' => 'Gingiva marginal regio 46', 'notes' => 'Eritema dan edema ringan.',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame('radang_gusi', $finding->fresh()->finding_code);
        $this->assertSame('Gingiva marginal regio 46', $finding->fresh()->location);

        $this->post($url, ['finding_code' => 'abses_gusi', 'location' => '   '])->assertSessionHasErrors('location');
        $this->post($url, ['finding_code' => 'diagnosis_tidak_valid', 'location' => 'Regio 46'])->assertSessionHasErrors('finding_code');

        $this->get(route('pelayanan.pemeriksaan.show', $visit))->assertInertia(fn ($page) => $page
            ->where('visit.oralSoftTissueFindings.0.findingCode', 'radang_gusi')
            ->where('visit.oralSoftTissueFindings.0.location', 'Gingiva marginal regio 46')
            ->has('visit.odontogram', 1));
        $this->get(route('pelayanan.pasien.show', [$visit->pasien_id, 'bagian' => 'jaringan-lunak']))->assertInertia(fn ($page) => $page
            ->where('section', 'jaringan-lunak')
            ->where('patient.visits.0.recordSummary', '1 temuan jaringan lunak')
            ->where('patient.visits.0.records.0.title', 'Radang gusi')
            ->where('patient.visits.0.records.0.summary', 'Gingiva marginal regio 46 · Eritema dan edema ringan.'));

        $this->delete(route('pelayanan.pemeriksaan.dental-soft-tissue.destroy', [$visit, $finding]), [
            'reason' => 'Temuan dikoreksi setelah pemeriksaan ulang.',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertNotNull($finding->fresh()->voided_at);
        $this->assertNull($finding->fresh()->active_slot);
        $this->assertSame(0, $visit->dentalSoftTissueFindings()->count());
        $this->assertSame(1, $visit->odontogramFindings()->count());
        $this->assertSame('Gusi tampak kemerahan menurut observasi awal.', $visit->fresh()->screening->kelainan_mukosa);
        $this->get(route('pelayanan.pasien.catatan.show', [$visit->pasien_id, 'jaringan-lunak', $visit->id]))->assertInertia(fn ($page) => $page
            ->where('section', 'jaringan-lunak')
            ->where('cancelledEntries.0.name', 'Radang gusi · Gingiva marginal regio 46')
            ->where('cancelledEntries.0.reason', 'Temuan dikoreksi setelah pemeriksaan ulang.'));
    }

    public function test_sariawan_location_is_optional_on_create_and_update(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.dental-soft-tissue.store', $visit);

        $this->actingAs($doctor)->post($url, ['finding_code' => 'sariawan'])->assertRedirect()->assertSessionHasNoErrors();
        $finding = $visit->dentalSoftTissueFindings()->sole();
        $this->assertSame('', $finding->location);

        $this->put(route('pelayanan.pemeriksaan.dental-soft-tissue.update', [$visit, $finding]), [
            'finding_code' => 'sariawan', 'notes' => 'Lokasi tidak ditambahkan.',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame('', $finding->fresh()->location);

        $this->put(route('pelayanan.pemeriksaan.dental-soft-tissue.update', [$visit, $finding]), [
            'finding_code' => 'abses_gusi',
        ])->assertSessionHasErrors('location');
        $this->assertSame('sariawan', $finding->fresh()->finding_code);
    }

    public function test_signed_dental_soft_tissue_findings_are_versioned_and_visible_in_rme_and_patient_history(): void
    {
        [$doctor, $visit, $examination] = $this->seedDentalDoctorVisit();
        $visit->screening->update([
            'mukosa_mulut' => ['gusi' => 'abnormal', 'catatan' => ['gusi' => 'Perawat melihat kemerahan.']],
            'kelainan_mukosa' => 'Catatan pengkajian awal perawat.',
        ]);
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.dental-soft-tissue.store', $visit), [
            'finding_code' => 'abses_gusi', 'location' => 'Gingiva bukal regio 36', 'notes' => 'Fluktuasi lokal.',
        ])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
            'is_manual' => true, 'nama_diagnosa' => 'Abses gingiva', 'jenis' => 'utama',
        ])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [
            'review_final_plan' => true,
            'review_dental_assessment' => true,
            'screening_revision' => $visit->fresh()->screening->revisionToken(),
            'signature_password' => 'password',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertTrue(app(ClinicalNoteRecorder::class)->verify($examination->fresh('clinicalNoteVersions')));
        $snapshot = $examination->fresh()->clinicalNoteVersions()->latest('version')->firstOrFail()->payload;
        $this->assertSame([[
            'finding_code' => 'abses_gusi', 'location' => 'Gingiva bukal regio 36', 'notes' => 'Fluktuasi lokal.',
        ]], $snapshot['dental_soft_tissue_findings']);
        $this->assertSame([], $snapshot['odontogram']);
        $this->assertSame('Catatan pengkajian awal perawat.', $visit->fresh()->screening->kelainan_mukosa);

        $this->post(route('pelayanan.pemeriksaan.addendum', $visit), [
            'reason' => 'Penyesuaian narasi pemeriksaan fisik.',
            'pemeriksaan_fisik' => 'Temuan tambahan setelah verifikasi ulang.',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $latestSnapshot = $examination->fresh()->clinicalNoteVersions()->latest('version')->firstOrFail()->payload;
        $this->assertSame($snapshot['dental_soft_tissue_findings'], $latestSnapshot['dental_soft_tissue_findings']);
        $this->assertTrue(app(ClinicalNoteRecorder::class)->verify($examination->fresh('clinicalNoteVersions')));

        $this->get(route('pelayanan.pemeriksaan.show', $visit))->assertInertia(fn ($page) => $page
            ->where('visit.examination.versions.1.oralSoftTissueFindings.0.location', 'Gingiva bukal regio 36'));
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->where('visits.0.oralSoftTissueFindings.0.findingLabel', 'Abses gusi')
            ->where('visits.0.oralSoftTissueFindings.0.location', 'Gingiva bukal regio 36')
            ->where('visits.0.examination.versions.1.oralSoftTissueFindings.0.notes', 'Fluktuasi lokal.'));
        $this->get(route('pelayanan.pasien.show', [$visit->pasien_id, 'bagian' => 'jaringan-lunak']))->assertInertia(fn ($page) => $page
            ->where('patient.visits.0.recordSummary', '1 temuan jaringan lunak')
            ->where('patient.visits.0.records.0.title', 'Abses gusi'));
        $this->get(route('pelayanan.pasien.catatan.show', [$visit->pasien_id, 'jaringan-lunak', $visit->id]))->assertInertia(fn ($page) => $page
            ->where('visit.oralSoftTissueFindings.0.findingLabel', 'Abses gusi')
            ->where('sectionHistory.0.version', 2)
            ->where('sectionHistory.0.entries.0.title', 'Abses gusi')
            ->where('sectionHistory.0.entries.0.text', 'Gingiva bukal regio 36 · Fluktuasi lokal.'));
    }

    public function test_dental_soft_tissue_write_routes_reject_nurses_and_unassigned_doctors(): void
    {
        [$doctor, $visit, , $clinic] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.dental-soft-tissue.store', $visit);
        $payload = ['finding_code' => 'lesi_mukosa', 'location' => 'Mukosa bibir bawah'];

        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        $this->actingAs($nurse)->post($url, $payload)->assertForbidden();

        $otherDoctor = User::factory()->create(['role' => 'dokter', 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        Nakes::query()->create([
            'kode' => 'DRG-02', 'nama' => 'Drg. Dokter Lain', 'kategori' => 'medis', 'jabatan' => 'dokter',
            'user_id' => $otherDoctor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true,
        ]);
        $this->actingAs($otherDoctor)->post($url, $payload)->assertForbidden();
        $this->assertDatabaseCount('dental_soft_tissue_findings', 0);
    }

    public function test_calculus_arch_scopes_follow_selected_dentition_and_reject_hidden_tooth_codes(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.odontogram.calculus-coverage', $visit);

        $this->actingAs($doctor)->post($url, ['scope' => 'ra', 'dentition' => 'primary'])->assertSessionHasNoErrors();
        $this->assertSame(10, $visit->odontogramFindings()->where('finding_code', 'calculus')->count());
        $this->assertSame(10, $visit->odontogramFindings()->whereIn('tooth_fdi', ['51', '52', '53', '54', '55', '61', '62', '63', '64', '65'])->count());
        $this->assertSame(0, $visit->odontogramFindings()->whereIn('tooth_fdi', ['11', '12', '13', '14', '15', '16', '17', '18'])->count());

        $this->post($url, ['scope' => 'rb', 'dentition' => 'permanent'])->assertSessionHasNoErrors();
        $this->post($url, ['scope' => 'ra_rb', 'dentition' => 'primary'])->assertSessionHasNoErrors();
        $this->assertSame(36, $visit->odontogramFindings()->where('finding_code', 'calculus')->count());
        $this->assertSame(10, $visit->odontogramFindings()->whereIn('tooth_fdi', ['71', '72', '73', '74', '75', '81', '82', '83', '84', '85'])->count());

        $this->post($url, ['scope' => 'selected', 'dentition' => 'permanent', 'teeth' => ['55']])->assertSessionHasErrors('teeth');
        $this->assertSame(36, $visit->odontogramFindings()->where('finding_code', 'calculus')->count());
    }

    public function test_dental_subjective_prefill_uses_recorded_nurse_history_without_overwriting_doctor_notes(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $exam->update(['anamnesis' => null]);
        $visit->screening->update([
            'keluhan' => 'Kontrol rutin dan ingin membersihkan karang gigi',
            'skala_nyeri' => 0,
            'status_riwayat_penyakit' => 'ada',
            'riwayat_penyakit' => 'Hipertensi',
            'status_riwayat_obat' => 'ada',
            'riwayat_obat' => 'Amlodipine 5 mg 1x sehari',
            'kebiasaan_gigi' => 'Merokok dan minum teh',
            'riwayat_perawatan_gigi' => 'Pernah pusing setelah anestesi lokal sekitar 4 tahun lalu',
        ]);

        $this->actingAs($doctor)->get(route('pelayanan.pemeriksaan.show', $visit))
            ->assertInertia(fn ($page) => $page
                ->where('visit.examinationFormDefaults.anamnesis', fn ($value) => str_contains($value, 'Kontrol rutin dan ingin membersihkan karang gigi')
                    && str_contains($value, 'Skala nyeri: 0/10')
                    && str_contains($value, 'Hipertensi')
                    && str_contains($value, 'Amlodipine 5 mg 1x sehari')
                    && str_contains($value, 'Merokok dan minum teh')
                    && str_contains($value, 'Pernah pusing setelah anestesi lokal sekitar 4 tahun lalu'))
                ->where('visit.examination.anamnesis', null));

        $exam->update(['anamnesis' => 'Koreksi anamnesis oleh dokter']);
        $this->get(route('pelayanan.pemeriksaan.show', $visit))
            ->assertInertia(fn ($page) => $page->where('visit.examinationFormDefaults.anamnesis', 'Koreksi anamnesis oleh dokter'));
    }

    public function test_single_objective_soap_is_signed_shown_in_rme_and_can_be_corrected_without_separate_extraoral(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $this->actingAs($doctor)->postJson(route('pelayanan.pemeriksaan.store', $visit), [
            'anamnesis' => 'Keluhan gigi untuk uji SOAP',
            'pemeriksaan_fisik' => 'Wajah simetris. Kalkulus supragingiva RA.',
            'pemeriksaan_ekstraoral' => null,
            'diagnosis_banding' => 'Penilaian jaringan periodontal',
            'catatan' => 'Scaling dan edukasi kebersihan mulut.',
        ])->assertOk()->assertJson(['saved' => true]);
        $this->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
            'is_manual' => true, 'nama_diagnosa' => 'Kalkulus gigi', 'jenis' => 'utama',
        ])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [
            'review_final_plan' => true, 'review_dental_assessment' => true,
            'screening_revision' => $visit->fresh()->screening->revisionToken(), 'signature_password' => 'password',
        ])->assertSessionHasNoErrors();
        $this->assertNotNull($exam->refresh()->signed_at);
        $this->assertSame('selesai', $visit->refresh()->status);
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->where('visits.0.examination.physicalExamination', 'Wajah simetris. Kalkulus supragingiva RA.')
            ->where('visits.0.examination.differentialDiagnosis', 'Penilaian jaringan periodontal')
            ->where('visits.0.examination.notes', 'Scaling dan edukasi kebersihan mulut.'));
        $this->post(route('pelayanan.pemeriksaan.addendum', $visit), [
            'reason' => '-',
            'pemeriksaan_fisik' => 'Wajah simetris. Kalkulus supragingiva RA dan RB.',
        ])->assertSessionHasNoErrors();
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->where('visits.0.examination.physicalExamination', 'Wajah simetris. Kalkulus supragingiva RA dan RB.'));
        $this->post(route('pelayanan.pemeriksaan.addendum', $visit), [
            'reason' => 'Uji penolakan pengosongan catatan objektif', 'pemeriksaan_fisik' => null,
        ])->assertSessionHasErrors('pemeriksaan_fisik');
    }

    public function test_calculus_sensitive_and_extracted_conditions_are_recorded_in_the_rme(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        foreach (['calculus' => '16', 'sensitive' => '26', 'extracted' => '36'] as $code => $tooth) {
            $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.odontogram.store', $visit), [
                'tooth_fdi' => $tooth, 'surface' => $code === 'extracted' ? 'W' : 'V', 'finding_code' => $code,
            ])->assertSessionHasNoErrors();
            $this->assertDatabaseHas('odontogram_findings', ['kunjungan_id' => $visit->id, 'tooth_fdi' => $tooth, 'finding_code' => $code]);
        }
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->has('visits.0.odontogram', 3));
    }

    public function test_calculus_coverage_includes_both_dentitions_and_preserves_existing_findings_idempotently(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $sound = $visit->odontogramFindings()->create([
            'tooth_fdi' => '16', 'surface' => 'W', 'finding_code' => 'sound', 'recorded_by_user_id' => $doctor->id,
        ]);
        $caries = $visit->odontogramFindings()->create([
            'tooth_fdi' => '17', 'surface' => 'W', 'finding_code' => 'caries', 'recorded_by_user_id' => $doctor->id,
        ]);
        $extracted = $visit->odontogramFindings()->create([
            'tooth_fdi' => '55', 'surface' => 'W', 'finding_code' => 'extracted', 'recorded_by_user_id' => $doctor->id,
        ]);
        $unerupted = $visit->odontogramFindings()->create([
            'tooth_fdi' => '65', 'surface' => 'W', 'finding_code' => 'unerupted', 'recorded_by_user_id' => $doctor->id,
        ]);

        $url = route('pelayanan.pemeriksaan.odontogram.calculus-coverage', $visit);
        $this->actingAs($doctor)->post($url, ['scope' => 'ra'])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertNotNull($sound->refresh()->voided_at);
        $this->assertNull($sound->active_slot);
        $this->assertNotNull($caries->refresh()->active_slot);
        $this->assertNotNull($extracted->refresh()->active_slot);
        $this->assertNotNull($unerupted->refresh()->active_slot);

        foreach (['11', '16', '21', '51', '61'] as $tooth) {
            $this->assertSame(1, $visit->odontogramFindings()->where('tooth_fdi', $tooth)->where('finding_code', 'calculus')->whereNotNull('active_slot')->count(), $tooth);
        }
        foreach (['17', '55', '65'] as $tooth) {
            $this->assertSame(0, $visit->odontogramFindings()->where('tooth_fdi', $tooth)->where('finding_code', 'calculus')->whereNotNull('active_slot')->count(), $tooth);
        }

        $activeCalculusCount = $visit->odontogramFindings()->where('finding_code', 'calculus')->whereNotNull('active_slot')->count();
        $this->assertSame(23, $activeCalculusCount);
        $this->post($url, ['scope' => 'ra'])->assertSessionHasNoErrors();
        $this->assertSame($activeCalculusCount, $visit->odontogramFindings()->where('finding_code', 'calculus')->whereNotNull('active_slot')->count());
    }

    public function test_selected_calculus_coverage_validates_scope_and_preserves_extracted_teeth(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $extracted = $visit->odontogramFindings()->create([
            'tooth_fdi' => '55', 'surface' => 'W', 'finding_code' => 'extracted', 'recorded_by_user_id' => $doctor->id,
        ]);
        $url = route('pelayanan.pemeriksaan.odontogram.calculus-coverage', $visit);

        $this->actingAs($doctor)->post($url, ['scope' => 'selected'])->assertSessionHasErrors('teeth');
        $this->post($url, ['scope' => 'ra', 'teeth' => ['11']])->assertSessionHasErrors('teeth');
        $this->post($url, ['scope' => 'selected', 'teeth' => ['55', '51']])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertNotNull($extracted->refresh()->active_slot);
        $this->assertDatabaseHas('odontogram_findings', ['kunjungan_id' => $visit->id, 'tooth_fdi' => '51', 'finding_code' => 'calculus', 'active_slot' => 1]);
        $this->assertDatabaseMissing('odontogram_findings', ['kunjungan_id' => $visit->id, 'tooth_fdi' => '55', 'finding_code' => 'calculus', 'active_slot' => 1]);
    }

    public function test_calculus_group_can_be_changed_and_cancelled_with_reason_without_touching_individual_findings(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.odontogram.calculus-coverage', $visit);
        $this->actingAs($doctor)->post($url, ['scope' => 'selected', 'teeth' => ['11', '12', '13']])->assertSessionHasNoErrors();
        $groupId = $visit->odontogramFindings()->where('tooth_fdi', '11')->whereNotNull('active_slot')->sole()->details['coverage_group_id'];
        $this->assertSame(3, $visit->odontogramFindings()->whereNotNull('active_slot')->count());

        $change = ['scope' => 'selected', 'group_id' => $groupId, 'teeth' => ['11', '12', '21']];
        $this->post($url, $change)->assertSessionHasErrors('reason');
        $this->post($url, [...$change, 'reason' => 'Gigi 13 tidak terkena kalkulus setelah pemeriksaan ulang.'])->assertSessionHasNoErrors();
        $this->assertNull(OdontogramFinding::withoutGlobalScope('active_clinical_entries')->where('kunjungan_id', $visit->id)->where('tooth_fdi', '13')->sole()->active_slot);
        $this->assertSame($groupId, $visit->odontogramFindings()->where('tooth_fdi', '21')->whereNotNull('active_slot')->sole()->details['coverage_group_id']);

        $this->post($url, ['scope' => 'selected', 'group_id' => (string) Str::uuid(), 'delete_group' => true, 'reason' => 'Kelompok keliru.'])->assertSessionHasErrors('group_id');
        $this->post($url, ['scope' => 'selected', 'group_id' => $groupId, 'delete_group' => true])->assertSessionHasErrors('reason');
        $this->post($url, ['scope' => 'selected', 'group_id' => $groupId, 'delete_group' => true, 'reason' => 'Kelompok dibatalkan setelah pemeriksaan ulang.'])->assertSessionHasNoErrors();
        $this->assertSame(0, $visit->odontogramFindings()->whereNotNull('active_slot')->count());
        $this->assertSame(4, OdontogramFinding::withoutGlobalScope('active_clinical_entries')->where('kunjungan_id', $visit->id)->count());
    }

    public function test_legacy_calculus_batch_is_grouped_only_with_matching_audit_evidence(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $batchTime = now()->subMinutes(5)->startOfSecond();
        foreach (['11', '12', '13'] as $tooth) {
            $finding = $visit->odontogramFindings()->create([
                'tooth_fdi' => $tooth, 'surface' => 'W', 'finding_code' => 'calculus', 'recorded_by_user_id' => $doctor->id,
            ]);
            DB::table('odontogram_findings')->where('id', $finding->id)->update(['created_at' => $batchTime]);
        }
        $visit->odontogramFindings()->where('tooth_fdi', '13')->sole()
            ->voidClinicalEntry($doctor, 'Temuan satu gigi dibatalkan setelah pemeriksaan ulang.');
        $individual = $visit->odontogramFindings()->create([
            'tooth_fdi' => '14', 'surface' => 'W', 'finding_code' => 'calculus', 'recorded_by_user_id' => $doctor->id,
        ]);
        $eventId = DB::table('clinical_audit_events')->insertGetId([
            'actor_id' => $doctor->id,
            'kunjungan_id' => $visit->id,
            'action' => 'odontogram.calculus_coverage',
            'occurred_at' => $batchTime,
            'metadata' => json_encode(['scope' => 'ra', 'saved_count' => 3], JSON_THROW_ON_ERROR),
        ]);
        $secondBatchTime = $batchTime->copy()->addMinute();
        foreach (['31', '71'] as $tooth) {
            $finding = $visit->odontogramFindings()->create([
                'tooth_fdi' => $tooth, 'surface' => 'W', 'finding_code' => 'calculus', 'recorded_by_user_id' => $doctor->id,
            ]);
            DB::table('odontogram_findings')->where('id', $finding->id)->update(['created_at' => $secondBatchTime]);
        }
        DB::table('clinical_audit_events')->insert([
            'actor_id' => $doctor->id,
            'kunjungan_id' => $visit->id,
            'action' => 'odontogram.calculus_coverage',
            'occurred_at' => $secondBatchTime,
            'metadata' => json_encode(['scope' => 'ra_rb', 'saved_count' => 2], JSON_THROW_ON_ERROR),
        ]);

        $migration = require database_path('migrations/2026_12_14_180000_group_legacy_calculus_coverage_findings.php');
        $migration->up();
        $groupIds = $visit->odontogramFindings()->whereIn('tooth_fdi', ['11', '12'])->get()
            ->map(fn (OdontogramFinding $finding) => $finding->details['coverage_group_id'])->unique();
        $this->assertCount(1, $groupIds);
        $this->assertSame($eventId, $visit->odontogramFindings()->where('tooth_fdi', '11')->sole()->details['coverage_audit_event_id']);
        $this->assertSame('ra_rb', $visit->odontogramFindings()->where('tooth_fdi', '31')->sole()->details['coverage_scope']);
        $this->assertSame($visit->odontogramFindings()->where('tooth_fdi', '31')->sole()->details['coverage_group_id'],
            $visit->odontogramFindings()->where('tooth_fdi', '71')->sole()->details['coverage_group_id']);
        $this->assertNotSame($groupIds->first(), $visit->odontogramFindings()->where('tooth_fdi', '31')->sole()->details['coverage_group_id']);
        $this->assertNull(OdontogramFinding::withoutGlobalScope('active_clinical_entries')
            ->where('kunjungan_id', $visit->id)->where('tooth_fdi', '13')->sole()->details);
        $this->assertNull($individual->refresh()->details);

        $migration->up();
        $this->assertSame($groupIds->first(), $visit->odontogramFindings()->where('tooth_fdi', '12')->sole()->details['coverage_group_id']);
    }

    public function test_generic_scaling_action_requires_and_records_a_separate_arch_region(): void
    {
        [$doctor, $visit, , $clinic] = $this->seedDentalDoctorVisit();
        $scaling = Tindakan::query()->where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-19')->sole();
        $url = route('pelayanan.pemeriksaan.tindakan.store', $visit);
        $base = ['tindakan_id' => $scaling->id, 'jumlah' => 1];

        $this->actingAs($doctor)->post($url, $base)->assertSessionHasErrors('location_scope');
        $this->post($url, [...$base, 'location_scope' => 'arch', 'dental_region' => 'Q1'])->assertRedirect()->assertSessionHasNoErrors();

        $procedure = $visit->tindakanKunjungan()->sole();
        $this->assertSame('Pembersihan Karang Gigi', $procedure->nama_tindakan);
        $this->assertSame('Q1', $procedure->dental_region);
        $this->assertNull($procedure->tooth_fdi);
    }

    public function test_generic_and_preset_scaling_cannot_duplicate_the_same_arch(): void
    {
        [$doctor, $visit, , $clinic] = $this->seedDentalDoctorVisit();
        $generic = Tindakan::query()->where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-19')->sole();
        $preset = Tindakan::query()->where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-03')->sole();
        $url = route('pelayanan.pemeriksaan.tindakan.store', $visit);
        $base = ['jumlah' => 1, 'location_scope' => 'arch', 'dental_region' => 'RA'];

        $this->actingAs($doctor)->post($url, [...$base, 'tindakan_id' => $generic->id])->assertSessionHasNoErrors();
        $this->assertFalse($preset->is_active);
        $this->post($url, [...$base, 'tindakan_id' => $preset->id])->assertNotFound();
        $this->post($url, [...$base, 'tindakan_id' => $generic->id, 'dental_region' => 'Q1'])->assertSessionHasErrors('tindakan_id');
        $this->post($url, [...$base, 'tindakan_id' => $generic->id, 'dental_region' => 'Q3'])->assertSessionHasNoErrors();
        $this->post($url, [...$base, 'tindakan_id' => $generic->id, 'dental_region' => 'RA+RB'])->assertSessionHasErrors('tindakan_id');
        $this->assertSame(2, $visit->tindakanKunjungan()->count());
    }

    public function test_stepper_recovers_unconfirmed_tooth_without_recording_it_and_clears_it_after_confirmation(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.store', $visit);
        $finding = ['tooth_fdi' => '46', 'surfaces' => ['O', 'M'], 'finding_code' => 'caries', 'notes' => 'Kavitas uji'];
        $this->actingAs($doctor)->postJson($url, [
            'anamnesis' => 'Keluhan saat mengunyah', 'diagnosis_banding' => 'Catatan asesmen',
            'ringkasan_odontogram' => 'Evaluasi 46', 'dental_finding_draft' => $finding,
        ])->assertOk()->assertJsonPath('saved', true);
        $this->assertSame('Keluhan saat mengunyah', $exam->refresh()->anamnesis);
        $this->assertSame('Catatan asesmen', $exam->diagnosis_banding);
        $this->assertSame('Evaluasi 46', $exam->ringkasan_odontogram);
        $this->assertStringNotContainsString('Kavitas uji', $exam->getRawOriginal('dental_finding_draft'));
        $this->assertCount(0, $visit->odontogramFindings);
        $this->get(route('pelayanan.pemeriksaan.show', $visit))->assertInertia(fn ($page) => $page
            ->where('visit.examination.findingDraft.tooth_fdi', '46')
            ->where('visit.examination.findingDraft.surfaces', ['O', 'M']));
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [
            'review_dental_assessment' => true, 'review_final_plan' => true, 'signature_password' => 'password',
        ])->assertSessionHasErrors('dental_findings');
        $this->postJson($url, ['dental_finding_draft' => [...$finding, 'tooth_fdi' => '19']])
            ->assertJsonValidationErrors('dental_finding_draft.tooth_fdi');
        $this->assertSame('46', $exam->refresh()->dental_finding_draft['tooth_fdi']);
        $this->post(route('pelayanan.pemeriksaan.odontogram.store', $visit), [...$finding, 'surface' => 'O'])
            ->assertSessionHasNoErrors();
        $this->assertNull($exam->refresh()->dental_finding_draft);
        $this->assertSame(2, $visit->odontogramFindings()->count());
        $this->postJson($url, ['dental_finding_draft' => $finding])->assertOk();
        $this->postJson($url, ['dental_finding_draft' => null])->assertOk();
        $this->assertNull($exam->refresh()->dental_finding_draft);
        $this->assertSame(2, $visit->odontogramFindings()->count());
    }

    public function test_ip_and_hp_preserve_clinical_meaning_and_use_pulpitis_instead_of_caries_codes(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        foreach (['ip' => '16', 'hp' => '26'] as $key => $tooth) {
            $preset = collect(DentalCatalog::diagnoses())->firstWhere('key', $key);
            $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => $preset['default_icd10'], 'nama_diagnosa' => $preset['label'],
                'jenis' => $key === 'ip' ? 'utama' : 'tambahan', 'tooth_fdi' => $tooth,
            ])->assertRedirect()->assertSessionHasNoErrors();
        }
        $this->assertDatabaseHas('diagnosa', ['pemeriksaan_id' => $exam->id, 'tooth_fdi' => '16', 'kode_icd10' => 'K04.0', 'nama_diagnosa' => 'IP — Pulpitis Ireversibel (Irreversible Pulpitis)']);
        $this->assertDatabaseHas('diagnosa', ['pemeriksaan_id' => $exam->id, 'tooth_fdi' => '26', 'kode_icd10' => 'K04.0', 'nama_diagnosa' => 'HP — Hiperemia Pulpa (Hyperemic Pulp)']);
    }

    public function test_multiple_tooth_procedures_allow_different_locations_but_reject_reordered_duplicates_and_invalid_surfaces(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $payload = ['nama_tindakan_manual' => 'Perawatan lokal gigi', 'jumlah' => 1, 'execution_role' => 'dokter'];
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [...$payload, 'tooth_fdis' => ['16', '17']])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [...$payload, 'tooth_fdis' => ['26', '27']])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [...$payload, 'tooth_fdis' => ['17', '16']])->assertSessionHasErrors('tindakan_id');
        $this->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [...$payload, 'tooth_fdis' => ['36'], 'surfaces' => 'INVALID'])->assertSessionHasErrors('surfaces');
        $this->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [...$payload, 'surfaces' => 'O'])->assertSessionHasErrors('surfaces');
        $this->assertSame(2, $visit->tindakanKunjungan()->count());
    }

    public function test_changing_follow_up_to_finished_removes_the_stale_control_date(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $exam->update(['dental_follow_up' => 'kontrol', 'kontrol_berikutnya' => today()->addWeek()]);
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.store', $visit), [
            'dental_follow_up' => 'selesai', 'kontrol_berikutnya' => today()->addWeek()->toDateString(),
        ])->assertSessionHasNoErrors();
        $this->assertNull($exam->fresh()->kontrol_berikutnya);
        $this->assertSame('selesai', $exam->fresh()->dental_follow_up);
    }

    public function test_photo_referral_requires_a_plan_and_stale_nurse_review_cannot_be_signed(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
            'is_manual' => true, 'nama_diagnosa' => 'Kelainan gigi dalam evaluasi', 'jenis' => 'utama',
        ])->assertSessionHasNoErrors();
        $finalize = ['review_dental_assessment' => true, 'review_final_plan' => true, 'signature_password' => 'password', 'dental_follow_up' => 'rujuk_foto'];
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), $finalize)->assertSessionHasErrors('dental_follow_up_notes');
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [...$finalize, 'dental_follow_up_notes' => 'Foto periapikal gigi 16', 'screening_revision' => 'stale'])->assertSessionHasErrors('screening_revision');
        $this->assertNull($exam->fresh()->signed_at);
        $this->assertSame('pemeriksaan', $visit->fresh()->status);
    }

    public function test_dental_oral_consent_returns_to_finalization_without_requiring_a_pin_for_consent(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
            'is_manual' => true, 'nama_diagnosa' => 'Kalkulus gigi', 'jenis' => 'utama',
        ])->assertSessionHasNoErrors();

        $treatment = Tindakan::create([
            'kode' => 'UJI-LISAN-GIGI', 'nama' => 'Tindakan rutin sintetis', 'kategori' => 'medis',
            'poliklinik_id' => $visit->poliklinik_id, 'is_active' => true, 'can_delegate_to_nurse' => true,
            'consent_mode' => 'oral',
        ]);
        $procedure = $visit->tindakanKunjungan()->create([
            'tindakan_id' => $treatment->id, 'nama_tindakan' => $treatment->nama, 'jumlah' => 1,
            'execution_role' => 'dokter', 'execution_status' => 'pending', 'consent_review_required' => true,
            'coding_status' => 'manual',
        ]);
        $consent = [
            'request_id' => (string) Str::uuid(),
            'current_id' => null,
            'plan_hash' => app(ProcedureConsentService::class)->planHash($procedure),
            'text_version' => ProcedureConsentService::VERSION,
            'decision' => 'oral',
            'explained' => true,
            'signer_relationship' => 'patient',
            'explanation' => [
                'indication' => 'Indikasi klinis dijelaskan.', 'method' => 'Metode tindakan dijelaskan.',
                'benefits' => 'Manfaat tindakan dijelaskan.', 'risks' => 'Risiko tindakan dijelaskan.',
                'alternatives' => 'Alternatif tindakan dijelaskan.', 'without_procedure' => 'Dampak tanpa tindakan dijelaskan.',
                'prognosis' => 'Prognosis dijelaskan.',
            ],
            'return_to_finalization' => true,
        ];
        $this->post(route('procedure-consent.store', [$visit, $procedure]), $consent)->assertSessionHasNoErrors();
        $this->get(route('pelayanan.pemeriksaan.show', ['kunjungan' => $visit, 'tab' => 'tindakan', 'finalisasi' => 1]))
            ->assertInertia(fn ($page) => $page->where('resumeFinalization', true)->where('signingVerified', false));

        $finalization = [
            'review_final_plan' => true,
            'review_dental_assessment' => true,
            'review_performed_procedures' => true,
            'screening_revision' => $visit->fresh()->screening->revisionToken(),
        ];
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), $finalization)->assertSessionHasErrors('signature_password');
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [...$finalization, 'signature_password' => 'password'])
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Pemeriksaan selesai. Kunjungan pasien telah selesai.');

        $this->assertNotNull($exam->fresh()->signed_at);
        $this->assertSame('selesai', $visit->fresh()->status);
    }

    public function test_dental_written_paper_consent_returns_to_finalization_and_reuses_the_pin(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
            'is_manual' => true, 'nama_diagnosa' => 'Karies gigi dalam evaluasi', 'jenis' => 'utama',
        ])->assertSessionHasNoErrors();

        $treatment = Tindakan::create([
            'kode' => 'UJI-TERTULIS-GIGI', 'nama' => 'Tindakan tertulis sintetis', 'kategori' => 'medis',
            'poliklinik_id' => $visit->poliklinik_id, 'is_active' => true, 'can_delegate_to_nurse' => false,
            'consent_mode' => 'written',
        ]);
        $procedure = $visit->tindakanKunjungan()->create([
            'tindakan_id' => $treatment->id, 'nama_tindakan' => $treatment->nama, 'jumlah' => 1,
            'execution_role' => 'dokter', 'execution_status' => 'pending', 'consent_review_required' => true,
            'coding_status' => 'manual',
        ]);
        $consent = [
            'request_id' => (string) Str::uuid(),
            'current_id' => null,
            'plan_hash' => app(ProcedureConsentService::class)->planHash($procedure),
            'text_version' => ProcedureConsentService::VERSION,
            'decision' => 'accepted',
            'signature_password' => 'password',
            'signer_relationship' => 'patient',
            'witness_name' => 'Saksi Klinis Uji',
            'reason' => 'Pasien menyetujui tindakan tertulis setelah penjelasan.',
            'explained' => true,
            'explanation' => [
                'indication' => 'Indikasi klinis dijelaskan.', 'method' => 'Metode tindakan dijelaskan.',
                'benefits' => 'Manfaat tindakan dijelaskan.', 'risks' => 'Risiko tindakan dijelaskan.',
                'alternatives' => 'Alternatif tindakan dijelaskan.', 'without_procedure' => 'Dampak tanpa tindakan dijelaskan.',
                'prognosis' => 'Prognosis dijelaskan.',
            ],
            'evidence' => UploadedFile::fake()->createWithContent('persetujuan.pdf', "%PDF-1.4\nUji sintetis\n%%EOF"),
            'return_to_finalization' => true,
        ];
        $this->post(route('procedure-consent.store', [$visit, $procedure]), $consent)->assertSessionHasNoErrors();
        $record = InformedConsent::sole();
        $this->assertSame('accepted', $record->decision);
        $this->assertSame($visit->pasien->nama, $record->nama_penandatangan);
        $this->assertNotNull($record->evidence_path);
        $this->get(route('pelayanan.pemeriksaan.show', ['kunjungan' => $visit, 'tab' => 'tindakan', 'finalisasi' => 1]))
            ->assertInertia(fn ($page) => $page->where('resumeFinalization', true)->where('signingVerified', true));

        $this->post(route('pelayanan.pemeriksaan.tindakan.start', [$visit, $procedure]), [
            'consent_id' => $record->id, 'confirmed' => true,
        ])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [
            'review_final_plan' => true,
            'review_dental_assessment' => true,
            'review_performed_procedures' => true,
            'screening_revision' => $visit->fresh()->screening->revisionToken(),
        ])->assertSessionHasNoErrors();

        $this->assertNotNull($exam->fresh()->signed_at);
        $this->assertSame('selesai', $visit->fresh()->status);
    }

    public function test_counseling_can_finish_without_inventing_physical_findings_and_nurses_cannot_sign(): void
    {
        [$doctor, $visit, $exam, $clinic] = $this->seedDentalDoctorVisit();
        $exam->update(['pemeriksaan_fisik' => null, 'pemeriksaan_ekstraoral' => null]);
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.store', $visit), [
            'anamnesis' => 'Konsultasi perawatan gigi', 'edukasi' => 'Rencana perawatan dan kunjungan pemeriksaan dijelaskan.',
            'clinical_assessment' => ['encounter_scope' => ['mode' => 'counseling', 'reason' => 'Kunjungan konsultasi rencana perawatan.', 'observation' => 'Pasien berkomunikasi dengan baik.']],
        ])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), ['is_manual' => true, 'nama_diagnosa' => 'Konsultasi kesehatan gigi dan mulut', 'jenis' => 'utama'])->assertSessionHasNoErrors();
        $payload = ['signature_password' => 'password', 'review_final_plan' => true, 'review_dental_assessment' => true, 'screening_revision' => $visit->fresh()->screening->revisionToken()];
        $nurse = User::factory()->create(['role' => 'perawat', 'poliklinik_id' => $clinic->id]);
        $this->actingAs($nurse)->post(route('pelayanan.pemeriksaan.selesai', $visit), $payload)->assertForbidden();
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.selesai', $visit), $payload)->assertSessionHasNoErrors();
        $this->assertSame('selesai', $visit->fresh()->status);
        $this->assertNotNull($exam->fresh()->signed_at);
        $this->assertNull($exam->fresh()->pemeriksaan_fisik);
    }

    public function test_clinical_tests_survive_draft_save_confirmation_signing_and_rme_without_generated_assessment_text(): void
    {
        [$doctor, $visit, $exam] = $this->seedDentalDoctorVisit();
        $details = ['vitality' => 'positive', 'percussion' => 'negative', 'palpation' => 'positive', 'mobility' => 'M1'];
        $finding = ['tooth_fdi' => '11', 'surfaces' => ['O'], 'finding_code' => 'sensitive', 'details' => $details];
        $this->actingAs($doctor)->postJson(route('pelayanan.pemeriksaan.store', $visit), ['dental_finding_draft' => $finding])->assertOk();
        $this->assertSame($details, $exam->refresh()->dental_finding_draft['details']);
        $this->post(route('pelayanan.pemeriksaan.odontogram.store', $visit), [...$finding, 'surface' => 'O'])->assertSessionHasNoErrors();
        $this->assertSame($details, $visit->odontogramFindings()->sole()->details);
        $this->assertNull($exam->refresh()->dental_finding_draft);
        $this->get(route('pelayanan.pemeriksaan.show', $visit))->assertInertia(fn ($page) => $page
            ->where('visit.odontogram.0.details.mobility', 'M1')
            ->where('visit.odontogram.0.detailSummary', 'Tes klinis: Termal / sensibilitas pulpa (+), Perkusi (−), Palpasi (+), Mobilitas (M1).'));
        $this->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), ['is_manual' => true, 'nama_diagnosa' => 'Gigi sensitif', 'jenis' => 'utama'])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), [
            'review_final_plan' => true, 'review_dental_assessment' => true,
            'screening_revision' => $visit->fresh()->screening->revisionToken(), 'signature_password' => 'password',
        ])->assertSessionHasNoErrors();
        $this->assertNotNull($exam->refresh()->signed_at);
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->where('visits.0.odontogram.0.detailSummary', 'Tes klinis: Termal / sensibilitas pulpa (+), Perkusi (−), Palpasi (+), Mobilitas (M1).'));
    }

    public function test_procedure_scope_requires_matching_targets_and_preserves_multiple_teeth_in_rme(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.tindakan.store', $visit);
        $base = ['nama_tindakan_manual' => 'Penambalan komposit', 'jumlah' => 2, 'location_scope' => 'tooth'];
        $this->actingAs($doctor)->post($url, $base)->assertSessionHasErrors('tooth_fdis');
        $this->post($url, [...$base, 'tooth_fdis' => ['11', '21'], 'dental_region' => 'RA'])->assertSessionHasErrors('tooth_fdis');
        $this->post($url, [...$base, 'location_scope' => 'arch'])->assertSessionHasErrors('dental_region');
        $this->post($url, [...$base, 'location_scope' => 'general', 'tooth_fdis' => ['11']])->assertSessionHasErrors('location_scope');
        $this->post($url, [...$base, 'tooth_fdis' => ['11', '21'], 'surfaces' => 'M,O'])->assertSessionHasErrors('surfaces');
        $this->post($url, [...$base, 'tooth_fdis' => ['11', '21']])->assertSessionHasNoErrors();
        $procedure = $visit->tindakanKunjungan()->sole();
        $this->assertSame(['11', '21'], $procedure->tooth_fdis);
        $this->assertNull($procedure->surfaces);
        $this->assertNull($procedure->dental_region);
        $this->assertSame('dokter', $procedure->execution_role);
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->where('visits.0.treatments.0.toothFdis', ['11', '21'])
            ->where('visits.0.treatments.0.name', 'Penambalan komposit'));
    }

    public function test_scaling_can_cover_both_arches_with_one_action_and_preserve_legacy_names(): void
    {
        [$doctor, $visit, , $clinic] = $this->seedDentalDoctorVisit();
        $upper = Tindakan::query()->where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-03')->sole();
        $lower = Tindakan::query()->where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-04')->sole();
        $url = route('pelayanan.pemeriksaan.tindakan.store', $visit);
        $generic = Tindakan::query()->where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-19')->sole();
        $base = ['tindakan_id' => $generic->id, 'jumlah' => 1, 'location_scope' => 'arch', 'dental_region' => 'RA+RB'];
        $this->actingAs($doctor)->post($url, [...$base, 'tooth_fdis' => ['16']])->assertSessionHasErrors('dental_region');
        $this->post($url, $base)->assertSessionHasNoErrors();
        $procedure = $visit->tindakanKunjungan()->sole();
        $this->assertSame('RA+RB', $procedure->dental_region);
        $this->assertSame('Pembersihan Karang Gigi', $procedure->nama_tindakan);
        $this->assertNull($procedure->tooth_fdis);
        $this->post($url, [...$base, 'tindakan_id' => $lower->id])->assertNotFound();
        $this->assertSame(1, $visit->tindakanKunjungan()->count());
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page
            ->where('visits.0.treatments.0.name', 'Pembersihan Karang Gigi')
            ->where('visits.0.treatments.0.dentalRegion', 'RA+RB'));
        $this->assertSame('Pembersihan Karang Gigi RA', $upper->refresh()->nama);
        $this->assertFalse($upper->is_active);
    }

    public function test_dental_cancellations_require_nonblank_reason_but_accept_one_character_and_retain_originals(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
            'is_manual' => true, 'nama_diagnosa' => 'Kalkulus', 'jenis' => 'utama',
        ])->assertSessionHasNoErrors();
        $diagnosis = $visit->pemeriksaan->diagnosa()->sole();
        $this->delete('/pelayanan/pemeriksaan/diagnosa/'.$diagnosis->id, ['reason' => '   '])->assertSessionHasErrors('reason');
        $this->delete('/pelayanan/pemeriksaan/diagnosa/'.$diagnosis->id, ['reason' => '-'])->assertSessionHasNoErrors();
        $this->assertSame('-', $diagnosis->refresh()->void_reason);
        $this->assertNotNull($diagnosis->voided_at);

        $this->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), ['nama_tindakan_manual' => 'Konsultasi gigi', 'jumlah' => 1])->assertSessionHasNoErrors();
        $procedure = $visit->tindakanKunjungan()->sole();
        $this->delete('/pelayanan/pemeriksaan/tindakan/'.$procedure->id, ['reason' => '-'])->assertSessionHasNoErrors();
        $this->assertSame('-', $procedure->refresh()->void_reason);

        $this->post('/pelayanan/pemeriksaan/'.$visit->id.'/resep', ['is_resep_luar' => true, 'nama_obat' => 'Obat uji luar', 'jumlah' => 1, 'jenis' => 'jadi', 'aturan_pakai' => 'Sesuai instruksi uji'])->assertSessionHasNoErrors();
        $prescription = $visit->resep->resepObat()->sole();
        $this->delete('/pelayanan/pemeriksaan/resep/'.$prescription->id, ['reason' => '-'])->assertSessionHasNoErrors();
        $this->assertSame('-', $prescription->refresh()->void_reason);

        $this->post('/pelayanan/pemeriksaan/'.$visit->id.'/odontogram', ['tooth_fdi' => '12', 'surface' => 'M', 'finding_code' => 'calculus'])->assertSessionHasNoErrors();
        $finding = $visit->odontogramFindings()->sole();
        $this->delete('/pelayanan/pemeriksaan/'.$visit->id.'/odontogram', ['tooth_fdi' => '12', 'surface' => 'M', 'reason' => ' '])->assertSessionHasErrors('reason');
        $this->delete('/pelayanan/pemeriksaan/'.$visit->id.'/odontogram', ['tooth_fdi' => '12', 'surface' => 'M', 'reason' => '-'])->assertSessionHasNoErrors();
        $this->assertSame('-', $finding->refresh()->void_reason);
        $this->assertNotNull($finding->voided_at);
    }

    public function test_per_tooth_surfaces_are_optional_independent_and_visible_in_rme(): void
    {
        [$doctor, $visit] = $this->seedDentalDoctorVisit();
        $url = route('pelayanan.pemeriksaan.tindakan.store', $visit);
        $base = ['nama_tindakan_manual' => 'Restorasi komposit', 'jumlah' => 1, 'location_scope' => 'tooth', 'tooth_fdis' => ['23', '24', '64']];
        $this->actingAs($doctor)->post($url, [...$base, 'tooth_surfaces' => ['16' => ['M']]])->assertSessionHasErrors('tooth_surfaces');
        $this->post($url, [...$base, 'tooth_surfaces' => ['23' => ['W']]])->assertSessionHasErrors('tooth_surfaces.23.0');
        $this->post($url, [...$base, 'tooth_surfaces' => ['23' => null]])->assertSessionHasErrors('tooth_surfaces.23');
        $this->post($url, [...$base, 'tooth_surfaces' => ['23' => ['O', 'D'], '24' => ['O'], '64' => []]])->assertSessionHasNoErrors();
        $procedure = $visit->tindakanKunjungan()->sole();
        $this->assertSame(['O', 'D'], $procedure->tooth_surfaces['23']);
        $this->assertSame(['O'], $procedure->tooth_surfaces['24']);
        $this->assertSame([], $procedure->tooth_surfaces['64']);
        $snapshot = app(ClinicalNoteRecorder::class)->snapshot($visit->fresh(), $visit->pemeriksaan);
        $this->assertSame($procedure->tooth_surfaces, $snapshot['treatments'][0]['tooth_surfaces']);
        $this->assertNull($procedure->surfaces);
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien_id))->assertInertia(fn ($page) => $page->where('visits.0.treatments.0.locationLabel', 'Gigi 23(OD), 24(O), 64'));
        $consents = app(ProcedureConsentService::class);
        $hash = $consents->planHash($procedure);
        $procedure->tooth_surfaces = ['23' => ['M'], '24' => [], '64' => []];
        $this->assertNotSame($hash, $consents->planHash($procedure));
    }

    public function test_master_arch_default_can_be_overridden_to_general_or_quadrant(): void
    {
        [$doctor, $visit, , $clinic] = $this->seedDentalDoctorVisit();
        $master = Tindakan::where('poliklinik_id', $clinic->id)->where('kode', 'PG-TDK-14')->firstOrFail();
        $url = route('pelayanan.pemeriksaan.tindakan.store', $visit);
        $this->actingAs($doctor)->post($url, ['tindakan_id' => $master->id, 'jumlah' => 1, 'location_scope' => 'general'])->assertSessionHasNoErrors();
        $this->assertNull($visit->tindakanKunjungan()->sole()->dental_region);
        $this->post($url, ['tindakan_id' => $master->id, 'jumlah' => 1, 'location_scope' => 'arch', 'dental_region' => 'Q2'])->assertSessionHasNoErrors();
        $this->assertSame(2, $visit->tindakanKunjungan()->count());
    }

    private function seedDentalDoctorVisit(): array
    {
        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $this->seed(DentalCatalogSeeder::class);

        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true, 'poliklinik_id' => $poliGigi->id]);
        $dokter = Nakes::query()->create([
            'kode' => 'DRG-01',
            'nama' => 'Drg. Tan Jane Veronica',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'user_id' => $doctorUser->id,
            'poliklinik_id' => $poliGigi->id,
            'is_active' => true,
        ]);

        $nurse = Nakes::query()->create([
            'kode' => 'TGM-01',
            'nama' => 'Perawat Gigi A',
            'kategori' => 'perawat',
            'jabatan' => 'terapis_gigi',
            'poliklinik_id' => $poliGigi->id,
            'is_active' => true,
        ]);

        $pasien = Pasien::query()->create([
            'no_rm' => 'RM-DRG-01',
            'nama' => 'Dewi Lestari',
            'jenis_kelamin' => 'P',
            'tanggal_lahir' => '1992-03-15',
            'nip' => '199203152018012001',
            'telepon' => '081299998888',
            'unit_kerja' => 'D2',
        ]);

        $visit = Kunjungan::query()->create([
            'no_kunjungan' => 'KJ-DRG-01',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poliGigi->id,
            'dokter_id' => $dokter->id,
            'tanggal' => now()->toDateString(),
            'status' => 'pemeriksaan',
            'unit_kerja' => 'D2',
            'general_consent_required' => false,
        ]);

        Screening::query()->create([
            'kunjungan_id' => $visit->id,
            'petugas_id' => $nurse->id,
            'keluhan' => 'Karang gigi dan nyeri gigi geraham',
            'td_sistole' => 118,
            'td_diastole' => 76,
            'suhu' => 36.5,
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'risiko_medis_gigi' => ['tidak_ada'],
            'started_at' => now()->subMinutes(10),
            'submitted_at' => now()->subMinutes(5),
        ]);

        $pemeriksaan = Pemeriksaan::query()->create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $dokter->id,
            'anamnesis' => 'Karang gigi rahang atas dan ngilu gigi 16',
            'pemeriksaan_fisik' => 'Kalkulus supragingiva RA',
            'pemeriksaan_ekstraoral' => 'Simetris, tidak ada pembengkakan',
            'status' => 'draft',
        ]);

        return [$doctorUser, $visit, $pemeriksaan, $poliGigi];
    }

    public function test_rme_diagnoses_with_shared_icd10_preserve_indonesian_labels_and_allow_tooth_or_region_without_odontogram(): void
    {
        [$doctorUser, $visit, $pemeriksaan] = $this->seedDentalDoctorVisit();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => 'K04.0',
                'code_system' => 'icd10_who',
                'nama_diagnosa' => 'Pulpitis Akut',
                'jenis' => 'utama',
                'tooth_fdi' => '16',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => 'K04.0',
                'code_system' => 'icd10_who',
                'nama_diagnosa' => 'Pulpitis Kronis',
                'jenis' => 'tambahan',
                'tooth_fdi' => '26',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => 'K03.6',
                'code_system' => 'icd10_who',
                'nama_diagnosa' => 'Calculus',
                'jenis' => 'tambahan',
                'dental_region' => 'RA',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $diagnoses = $pemeriksaan->fresh()->diagnosa()->orderBy('id')->get();
        $this->assertCount(3, $diagnoses);
        $this->assertSame('Pulpitis Akut', $diagnoses[0]->nama_diagnosa);
        $this->assertSame('Pulpitis', $diagnoses[0]->coding_display);
        $this->assertSame('16', $diagnoses[0]->tooth_fdi);
        $this->assertSame('Pulpitis Kronis', $diagnoses[1]->nama_diagnosa);
        $this->assertSame('Pulpitis', $diagnoses[1]->coding_display);
        $this->assertSame('Calculus', $diagnoses[2]->nama_diagnosa);
        $this->assertSame('RA', $diagnoses[2]->dental_region);
    }

    public function test_scaling_ra_and_multi_tooth_procedures_create_single_row_and_support_inline_consent_but_reject_written(): void
    {
        [$doctorUser, $visit, , $poliGigi] = $this->seedDentalDoctorVisit();

        $scaling = Tindakan::query()
            ->where('poliklinik_id', $poliGigi->id)
            ->where('kode', 'PG-TDK-19')
            ->firstOrFail();

        $extraction = Tindakan::query()
            ->where('poliklinik_id', $poliGigi->id)
            ->where('kode', 'PG-TDK-11')
            ->firstOrFail();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
                'tindakan_id' => $scaling->id,
                'jumlah' => 1,
                'location_scope' => 'arch',
                'dental_region' => 'RA',
                'execution_role' => 'perawat',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSame(1, $visit->tindakanKunjungan()->count());
        $procedure = $visit->tindakanKunjungan()->firstOrFail();
        $this->assertSame('RA', $procedure->dental_region);
        $this->assertNull($procedure->tooth_fdis);
        $this->assertSame('perawat', $procedure->execution_role);

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $procedure), [
                'confirmed' => true,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSame(1, InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->count());
        $this->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $procedure), ['confirmed' => true])
            ->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame(1, InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->count());

        $oral = InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->firstOrFail();
        $refusal = $oral->replicate(['id', 'request_id']);
        $refusal->forceFill([
            'request_id' => (string) Str::uuid(),
            'supersedes_id' => $oral->id,
            'decision' => 'refused',
        ])->save();
        $this->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $procedure), ['confirmed' => true])
            ->assertStatus(422);
        $this->assertSame('refused', InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->latest('id')->value('decision'));
        $this->assertSame(2, InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->count());

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
                'tindakan_id' => $extraction->id,
                'jumlah' => 1,
                'tooth_fdi' => '38',
                'execution_role' => 'dokter',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $writtenProc = $visit->tindakanKunjungan()->where('tindakan_id', $extraction->id)->firstOrFail();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $writtenProc), [
                'confirmed' => true,
            ])
            ->assertStatus(422);
    }

    public function test_inline_oral_consent_with_published_sop_remains_valid_for_execution(): void
    {
        [$doctor, $visit, , $poliGigi] = $this->seedDentalDoctorVisit();
        $scaling = Tindakan::query()->where('poliklinik_id', $poliGigi->id)->where('kode', 'PG-TDK-19')->firstOrFail();
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
            'tindakan_id' => $scaling->id, 'jumlah' => 1, 'location_scope' => 'arch', 'dental_region' => 'RA',
        ])->assertSessionHasNoErrors();
        $procedure = $visit->tindakanKunjungan()->firstOrFail();
        $procedure->forceFill(['code_system' => 'icd9cm_procedure', 'code_release' => 'TEST', 'kode_icd9cm' => '96.54'])->save();
        $template = ProcedureConsentTemplate::query()->create([
            'code' => '96.54', 'release' => 'TEST', 'clinic_type' => 'gigi', 'version' => 'uji-v1',
            'mode' => 'oral', 'sop_reference' => 'SOP-UJI',
            'explanation' => ['indication' => 'Kalkulus tercatat', 'method' => 'Pembersihan karang gigi'],
        ]);
        $template->forceFill(['published_at' => now()])->save();

        $this->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $procedure), ['confirmed' => true])
            ->assertRedirect()->assertSessionHasNoErrors();
        $consent = InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->sole();
        $this->assertSame($template->id, $consent->procedure_snapshot['consent_template']['id']);
        $this->assertSame($template->revision(), $consent->procedure_snapshot['consent_template']['revision']);
        app(ProcedureConsentService::class)->ensureCanPerform($procedure->fresh());
    }

    public function test_dental_visit_finalizes_with_manual_diagnosis_manual_procedure_rujuk_foto_and_no_odontogram_or_caries_details(): void
    {
        [$doctorUser, $visit, $pemeriksaan] = $this->seedDentalDoctorVisit();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'is_manual' => true,
                'nama_diagnosa' => 'Suspek kelainan periapikal kronis',
                'jenis' => 'utama',
                'dental_region' => 'RB',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
                'nama_tindakan_manual' => 'Pembersihan lokal & irigasi saku gusi',
                'jumlah' => 1,
                'dental_region' => 'RB',
                'execution_role' => 'dokter',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $manualProc = $visit->tindakanKunjungan()->firstOrFail();
        $this->assertSame('manual', $manualProc->coding_status);

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $manualProc), ['confirmed' => true])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        OdontogramFinding::query()->create([
            'kunjungan_id' => $visit->id,
            'tooth_fdi' => '36',
            'surface' => 'O',
            'finding_code' => 'caries',
            'notes' => 'Karies oklusal',
            'recorded_by_user_id' => $doctorUser->id,
        ]);

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.selesai', $visit), [
                'review_dental_assessment' => true,
                'review_performed_procedures' => true,
                'review_final_plan' => true,
                'signature_password' => 'password',
                'dental_follow_up' => 'rujuk_foto',
                'dental_follow_up_notes' => 'Foto panoramik rahang bawah',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $pemeriksaan->refresh();
        $this->assertSame('selesai', $pemeriksaan->status);
        $this->assertSame('rujuk_foto', $pemeriksaan->dental_follow_up);
        $this->assertSame('Foto panoramik rahang bawah', $pemeriksaan->dental_follow_up_notes);
        $this->assertSame('rujukan', $pemeriksaan->disposisi);
    }
}
