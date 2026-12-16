<?php

namespace Tests\Feature;

use App\ClinicalWorkflowSettings;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\PatientDocument;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AuditRbacAndAssistanceSyncTest extends TestCase
{
    use RefreshDatabase;

    private function createClinic(string $code, string $name, string $type): Poliklinik
    {
        return Poliklinik::create([
            'kode' => $code,
            'nama' => $name,
            'jenis' => $type,
            'is_active' => true,
        ]);
    }

    private function createPatient(string $rm, string $name): Pasien
    {
        return Pasien::create([
            'no_rm' => $rm,
            'nama' => $name,
            'jenis_kelamin' => 'L',
            'tanggal_lahir' => '1992-05-10',
        ]);
    }

    public function test_aud_crit_01_general_consent_blocks_cross_poli_admin_and_registration_access(): void
    {
        $umum = $this->createClinic('UMUM-GC', 'Poli Umum', 'umum');
        $gigi = $this->createClinic('GIGI-GC', 'Poli Gigi', 'gigi');

        $adminUmum = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $regUmum = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $unscopedAdmin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => null, 'is_active' => true]);
        $regGigi = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $gigi->id, 'is_active' => true]);

        $patient = $this->createPatient('RM-GC-01', 'Pasien Gigi');
        $gigiVisit = Kunjungan::create([
            'no_kunjungan' => 'KJ-GC-01',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $gigi->id,
            'tanggal' => today(),
            'status' => 'menunggu',
        ]);

        // Cross-poli admin & registration & unscoped admin must be 403 on show and store
        foreach ([$adminUmum, $regUmum, $unscopedAdmin] as $actor) {
            $this->actingAs($actor)->get(route('general-consent.show', $gigiVisit))->assertForbidden();
            $this->actingAs($actor)->post(route('general-consent.store', $gigiVisit), [
                'decision' => 'agreed',
                'signer_name' => 'Pasien Gigi',
                'signer_relation' => 'pasien',
                'method' => 'in_person',
            ])->assertForbidden();
        }

        // Same-poli registration can record consent
        $this->actingAs($regGigi)->get(route('general-consent.show', $gigiVisit))->assertOk();
    }

    public function test_aud_high_01_nakes_reassignment_and_pharmacy_credential_bump_session_version(): void
    {
        $umum = $this->createClinic('UMUM-SV', 'Poli Umum', 'umum');
        $gigi = $this->createClinic('GIGI-SV', 'Poli Gigi', 'gigi');
        $superAdmin = User::factory()->create([
            'role' => 'super_admin',
            'is_active' => true,
            'signing_pin_hash' => Hash::make('654321'),
        ]);

        $nurseUser = User::factory()->create(['role' => 'perawat', 'is_active' => true, 'session_version' => 1]);
        $nurse = Nakes::create([
            'kode' => 'PRW-SV1',
            'nama' => 'Perawat Mutasi',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $umum->id,
            'user_id' => $nurseUser->id,
            'no_sip' => 'SIP-001',
            'no_str' => 'STR-001',
            'is_active' => true,
        ]);

        $this->actingAs($superAdmin)->put(route('master.nakes.update', $nurse), [
            'nama' => 'Perawat Mutasi',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $gigi->id,
            'no_sip' => 'SIP-001',
            'no_str' => 'STR-001',
            'is_active' => true,
        ])->assertSessionHasNoErrors();

        $this->assertSame(2, $nurseUser->fresh()->session_version);

        $pharmUser = User::factory()->create(['role' => 'farmasi', 'is_active' => true, 'session_version' => 1]);
        $pharm = Nakes::create([
            'kode' => 'FRM-SV1',
            'nama' => 'Apoteker Uji',
            'kategori' => 'medis',
            'jabatan' => 'farmasi',
            'poliklinik_id' => $umum->id,
            'user_id' => $pharmUser->id,
            'no_sip' => 'SIPA-001',
            'no_str' => 'STRA-001',
            'is_active' => true,
        ]);

        $this->actingAs($superAdmin)->post(route('master.nakes.pharmacy-credential.store', $pharm), [
            'qualification' => 'apoteker',
            'reference' => 'SIPA Terverifikasi 2026',
            'valid_until' => today()->addYear()->toDateString(),
            'documents_verified' => true,
            'signature_password' => '654321',
        ])->assertSessionHasNoErrors();

        $this->assertSame(2, $pharmUser->fresh()->session_version);
    }

    public function test_aud_high_02_poli_admin_cannot_destroy_nakes_and_inactive_user_cannot_switch_to_clinical_role_without_nakes(): void
    {
        $umum = $this->createClinic('UMUM-ORPH', 'Poli Umum', 'umum');
        $adminUmum = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $superAdmin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);

        $nurseUser = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $nurse = Nakes::create([
            'kode' => 'PRW-ORPH',
            'nama' => 'Perawat Lokal',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $umum->id,
            'user_id' => $nurseUser->id,
            'is_active' => true,
        ]);

        // Poli Admin cannot delete local Nakes (only Super Admin can)
        $this->actingAs($adminUmum)->delete(route('master.nakes.destroy', $nurse))->assertForbidden();
        $this->assertDatabaseHas('nakes', ['id' => $nurse->id, 'deleted_at' => null]);

        // Even if Super Admin soft-deletes Nakes, Poli Admin still sees the linked user in StaffAccountAccess
        $this->actingAs($superAdmin)->delete(route('master.nakes.destroy', $nurse))->assertSessionHasNoErrors();
        $this->assertSoftDeleted('nakes', ['id' => $nurse->id]);
        $this->actingAs($adminUmum)->get(route('users.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('users.total', 1));

        // Inactive non-clinical user cannot be changed to dokter/perawat/farmasi without nakes_id
        $regUser = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $umum->id, 'is_active' => false]);
        $this->actingAs($superAdmin)->put(route('users.update', $regUser), [
            'name' => $regUser->name,
            'email' => $regUser->email,
            'role' => 'dokter',
            'is_active' => false,
        ])->assertSessionHasErrors('nakes_id');
    }

    public function test_aud_high_03_patient_documents_enforce_nurse_clinic_scope_and_record_registration_clinic(): void
    {
        Storage::fake('local');
        $umum = $this->createClinic('UMUM-DOC', 'Poli Umum', 'umum');
        $gigi = $this->createClinic('GIGI-DOC', 'Poli Gigi', 'gigi');

        $nurseUmumUser = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        Nakes::create([
            'kode' => 'PRW-DOC-U',
            'nama' => 'Perawat Umum',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $umum->id,
            'user_id' => $nurseUmumUser->id,
            'is_active' => true,
        ]);

        $regUmum = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $patient = $this->createPatient('RM-DOC-01', 'Pasien Dokumen');

        $gigiVisit = Kunjungan::create([
            'no_kunjungan' => 'KJ-DOC-G1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $gigi->id,
            'tanggal' => today(),
            'status' => 'selesai',
        ]);

        $pdfContent = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF";
        $storedPath = 'patient-documents/test-gigi.pdf';
        Storage::disk('local')->put($storedPath, $pdfContent);

        $gigiDoc = PatientDocument::create([
            'pasien_id' => $patient->id,
            'kunjungan_id' => $gigiVisit->id,
            'poliklinik_id' => $gigi->id,
            'category' => PatientDocument::CATEGORY_RADIOLOGI_GIGI,
            'title' => 'Foto Panoramik Gigi',
            'document_date' => today()->toDateString(),
            'file_path' => $storedPath,
            'original_name' => 'panoramik.pdf',
            'mime_type' => 'application/pdf',
            'file_size' => strlen($pdfContent),
            'sha256' => hash('sha256', $pdfContent),
            'uploaded_by' => $regUmum->id,
        ]);

        // Nurse from Poli Umum cannot preview or download Poli Gigi document (denyAsNotFound -> 404)
        $this->actingAs($nurseUmumUser)->get(route('pelayanan.pasien.documents.preview', [$patient, $gigiDoc]))->assertNotFound();
        $this->actingAs($nurseUmumUser)->get(route('pelayanan.pasien.documents.download', [$patient, $gigiDoc]))->assertNotFound();

        // Nurse from Poli Umum cannot upload a document linked to Poli Gigi visit
        $file = UploadedFile::fake()->createWithContent('lab.pdf', $pdfContent);
        $this->actingAs($nurseUmumUser)->post(route('pelayanan.pasien.documents.store', $patient), [
            'file' => $file,
            'title' => 'Hasil Lab',
            'category' => PatientDocument::CATEGORY_HASIL_LAB,
            'document_date' => today()->toDateString(),
            'kunjungan_id' => $gigiVisit->id,
        ])->assertSessionHasErrors('kunjungan_id');

        // Registration unlinked upload stores poliklinik_id from ClinicScopeResolver
        $regFile = UploadedFile::fake()->createWithContent('admin.pdf', $pdfContent);
        $this->actingAs($regUmum)->post(route('pelayanan.pasien.documents.store', $patient), [
            'file' => $regFile,
            'title' => 'Surat Pengantar',
            'category' => PatientDocument::CATEGORY_DOKUMEN_IDENTITAS,
            'document_date' => today()->toDateString(),
        ])->assertSessionHasNoErrors()->assertRedirect();

        $this->assertDatabaseHas('patient_documents', [
            'pasien_id' => $patient->id,
            'title' => 'Surat Pengantar',
            'poliklinik_id' => $umum->id,
        ]);
    }

    public function test_aud_med_02_and_04_direct_medicine_search_and_admin_props(): void
    {
        $umum = $this->createClinic('UMUM-MED', 'Poli Umum', 'umum');
        $adminUmum = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $unassignedPharm = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);

        // Unassigned farmasi user (no active nakes/poli) cannot search direct medicine patients
        $this->actingAs($unassignedPharm)->getJson(route('farmasi.pemberian-obat.patients.search', ['q' => 'Pasien']))
            ->assertForbidden();

        // Admin cannot access farmasi direct medicine patient search (ProtectClinicalInformation)
        $this->actingAs($adminUmum)->getJson(route('farmasi.pemberian-obat.patients.search', ['q' => 'Pasien']))
            ->assertForbidden();

        // KepesertaanController sends canDelete = false for Poli Admin
        $this->actingAs($adminUmum)->get(route('kepesertaan.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('canDelete', false));
    }

    public function test_aud_exp_01_scoped_admin_assistance_lifecycle_and_strict_guardrails(): void
    {
        $umum = $this->createClinic('UMUM-EXP', 'Poli Umum', 'umum');
        $gigi = $this->createClinic('GIGI-EXP', 'Poli Gigi', 'gigi');

        $superAdmin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $adminUmum = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $doctorUser = User::factory()->create([
            'role' => 'dokter',
            'is_active' => true,
            'signing_pin_hash' => Hash::make('654321'),
        ]);
        $doctor = Nakes::create([
            'kode' => 'DR-EXP-U',
            'nama' => 'dr. Umum EXP',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $umum->id,
            'user_id' => $doctorUser->id,
            'no_sip' => 'SIP-EXP-1',
            'is_active' => true,
        ]);
        $doctorGigi = Nakes::create([
            'kode' => 'DR-EXP-G',
            'nama' => 'drg. Gigi EXP',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $gigi->id,
            'no_sip' => 'SIP-EXP-2',
            'is_active' => true,
        ]);

        $patient = $this->createPatient('RM-EXP-01', 'Pasien Bantuan');
        $visitUmum = Kunjungan::create([
            'no_kunjungan' => 'KJ-EXP-U1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $umum->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today(),
            'status' => 'pemeriksaan',
        ]);
        Screening::create([
            'kunjungan_id' => $visitUmum->id,
            'keluhan' => 'Demam sejak kemarin',
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'td_sistole' => 120,
            'td_diastole' => 80,
            'nadi' => 80,
            'suhu' => 37.5,
            'respirasi' => 18,
            'started_at' => now()->subMinutes(10),
            'submitted_at' => now()->subMinutes(5),
        ]);
        $visitGigi = Kunjungan::create([
            'no_kunjungan' => 'KJ-EXP-G1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $gigi->id,
            'dokter_id' => $doctorGigi->id,
            'tanggal' => today(),
            'status' => 'pemeriksaan',
        ]);
        Screening::create([
            'kunjungan_id' => $visitGigi->id,
            'keluhan' => 'Sakit gigi',
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'td_sistole' => 120,
            'td_diastole' => 80,
            'suhu' => 36.8,
            'started_at' => now()->subMinutes(10),
            'submitted_at' => now()->subMinutes(5),
        ]);

        // Default is nonaktif -> Admin Poli is blocked 403
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.assist', $visitUmum), [
            'reason' => 'Membantu pencatatan draf anamnesis atas permintaan dokter jaga.',
        ])->assertForbidden();

        // Enable draf_scribe_pemeriksaan via setting
        $clinicSetting = KlinikSetting::create([
            'nama_klinik' => 'Klinik Uji',
            'pelaksana_ttv' => 'perawat',
            'clinical_workflow' => array_replace(ClinicalWorkflowSettings::defaults(), [
                'scoped_admin_clinical_assistance' => 'draf_scribe_pemeriksaan',
            ]),
        ]);

        // Super Admin is STILL 403 even when enabled
        $this->actingAs($superAdmin)->post(route('pelayanan.pemeriksaan.assist', $visitUmum), [
            'reason' => 'Super admin tidak boleh membuka sesi bantuan klinis.',
        ])->assertForbidden();

        // Admin Poli Umum is 403 on Poli Gigi (cross-poli)
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.assist', $visitGigi), [
            'reason' => 'Mencoba lintas poli ke Poli Gigi harus ditolak.',
        ])->assertForbidden();

        // Short reason (< 15 chars) rejected with 422
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.assist', $visitUmum), [
            'reason' => 'Singkat aja',
        ])->assertSessionHasErrors('reason');

        // Admin Poli Umum activates assistance on Poli Umum visit
        $reason = 'Membantu input draf pemeriksaan saat antrean padat atas arahan dokter.';
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.assist', $visitUmum), [
            'reason' => $reason,
        ])->assertSessionHasNoErrors();

        // Subjective-only mode requires an explicit section; a full exam payload cannot bypass the scope.
        $clinicSetting->update(['clinical_workflow' => array_replace(ClinicalWorkflowSettings::defaults(), [
            'scoped_admin_clinical_assistance' => 'draf_subjektif_administratif',
        ])]);
        $this->actingAs($adminUmum)->put(route('pelayanan.pemeriksaan.update', $visitUmum), [
            'pemeriksaan_fisik' => 'Temuan objektif yang tidak boleh tersimpan.',
        ])->assertForbidden();
        $this->assertDatabaseMissing('pemeriksaan', [
            'kunjungan_id' => $visitUmum->id,
            'pemeriksaan_fisik' => 'Temuan objektif yang tidak boleh tersimpan.',
        ]);
        $clinicSetting->update(['clinical_workflow' => array_replace(ClinicalWorkflowSettings::defaults(), [
            'scoped_admin_clinical_assistance' => 'draf_scribe_pemeriksaan',
        ])]);

        // Admin Poli Umum can start and save draft
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.start', $visitUmum))->assertSessionHasNoErrors();
        $this->actingAs($adminUmum)->put(route('pelayanan.pemeriksaan.update', $visitUmum), [
            'section' => 'anamnesis',
            'anamnesis' => 'Demam ringan sejak 2 hari, tidak ada sesak.',
            'riwayat_penyakit_sekarang' => 'Pasien mengeluh demam ringan sejak 2 hari.',
        ])->assertSessionHasNoErrors();

        // Admin Poli Umum is STILL 403 on finalization, addendum, letters, referrals
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.selesai', $visitUmum), [])->assertForbidden();
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.addendum', $visitUmum), [])->assertForbidden();
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.surat.store', $visitUmum), [])->assertForbidden();
        $this->actingAs($adminUmum)->post(route('pelayanan.pemeriksaan.rujukan.store', $visitUmum), [])->assertForbidden();

        // Audit page exposes non-PHI reason
        $this->actingAs($adminUmum)->get(route('admin.audit-bantuan'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('events.data', fn ($rows) => collect($rows)->contains(fn ($row) => ($row['action'] ?? null) === 'admin_assistance.started' && ($row['reason'] ?? null) === $reason))
            );

        // Session expires after 2 hours -> Admin Poli Umum blocked 403 on further draft write
        DB::table('admin_clinical_assistances')
            ->where('actor_id', $adminUmum->id)
            ->where('kunjungan_id', $visitUmum->id)
            ->update(['expires_at' => now()->subMinute()]);

        $this->actingAs($adminUmum)->put(route('pelayanan.pemeriksaan.update', $visitUmum), [
            'section' => 'anamnesis',
            'anamnesis' => 'Perubahan setelah sesi kedaluwarsa.',
        ])->assertForbidden();
    }

    public function test_aud_med_03_pelaksana_ttv_pendaftaran_records_objective_draft_only_within_clinic(): void
    {
        $umum = $this->createClinic('UMUM-TTV', 'Poli Umum', 'umum');
        $gigi = $this->createClinic('GIGI-TTV', 'Poli Gigi', 'gigi');

        $regUmum = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $umum->id, 'is_active' => true]);
        $patient = $this->createPatient('RM-TTV-01', 'Pasien TTV');

        $visitUmum = Kunjungan::create([
            'no_kunjungan' => 'KJ-TTV-U1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $umum->id,
            'tanggal' => today(),
            'status' => 'menunggu',
        ]);
        $visitGigi = Kunjungan::create([
            'no_kunjungan' => 'KJ-TTV-G1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $gigi->id,
            'tanggal' => today(),
            'status' => 'menunggu',
        ]);

        // Default pelaksana_ttv = perawat -> 403 and no initialVitals link on visit show
        $this->actingAs($regUmum)->get(route('pendaftaran.kunjungan.show', $visitUmum))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('links.initialVitals', null));

        $this->actingAs($regUmum)->post(route('pendaftaran.kunjungan.ttv-awal', $visitUmum), [
            'td_sistole' => 118,
            'td_diastole' => 76,
            'nadi' => 78,
            'suhu' => 36.6,
            'respirasi' => 18,
        ])->assertForbidden();

        // Activate pelaksana_ttv = pendaftaran
        KlinikSetting::create([
            'nama_klinik' => 'Klinik Uji',
            'pelaksana_ttv' => 'pendaftaran',
        ]);

        $this->actingAs($regUmum)->get(route('pendaftaran.kunjungan.show', $visitUmum))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('links.initialVitals', route('pendaftaran.kunjungan.ttv-awal', $visitUmum)));

        // Cross-poli is 403
        $this->actingAs($regUmum)->post(route('pendaftaran.kunjungan.ttv-awal', $visitGigi), [
            'td_sistole' => 118,
            'td_diastole' => 76,
        ])->assertForbidden();

        // Same-poli waiting visit succeeds, saves objective draft only, submitted_at remains null
        $this->actingAs($regUmum)->post(route('pendaftaran.kunjungan.ttv-awal', $visitUmum), [
            'td_sistole' => 118,
            'td_diastole' => 76,
            'nadi' => 78,
            'suhu' => 36.6,
            'respirasi' => 18,
            'berat_badan' => 65,
            'tinggi_badan' => 170,
        ])->assertSessionHasNoErrors();

        $screening = Screening::where('kunjungan_id', $visitUmum->id)->first();
        $this->assertNotNull($screening);
        $this->assertSame(118, $screening->td_sistole);
        $this->assertSame(76, $screening->td_diastole);
        $this->assertNull($screening->submitted_at);
        $this->assertSame('menunggu', $visitUmum->fresh()->status);

        // Once nurse submits screening, initialVitals link disappears
        $screening->forceFill(['submitted_at' => now()])->save();
        $this->actingAs($regUmum)->get(route('pendaftaran.kunjungan.show', $visitUmum))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('links.initialVitals', null));
    }
}
