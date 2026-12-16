<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\DateRangeFilter;
use App\Exports\NursingProcedureExport;
use App\Exports\PemeriksaanExport;
use App\Exports\ScreeningExport;
use App\MedicalLetterData;
use App\Models\ClinicalTerminology;
use App\Models\Diagnosa;
use App\Models\Farmasi;
use App\Models\InformedConsent;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\OdontogramFinding;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\ResepObat;
use App\Models\Screening;
use App\Models\TindakanKunjungan;
use App\Models\User;
use App\NursingProcedureReportQuery;
use App\PatientOdontogramProjection;
use App\ProcedureConsentService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AuditClinicalAndDentalSyncTest extends TestCase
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

    private function createDoctor(Poliklinik $clinic, string $code = 'DR-B2'): array
    {
        $user = User::factory()->create([
            'role' => 'dokter',
            'is_active' => true,
            'signing_pin_hash' => Hash::make('654321'),
        ]);
        $nakes = Nakes::create([
            'kode' => $code,
            'nama' => 'dr. Uji Batch2',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $clinic->id,
            'user_id' => $user->id,
            'no_sip' => 'SIP-'.$code,
            'is_active' => true,
        ]);

        return [$user, $nakes];
    }

    private function createNurse(Poliklinik $clinic, string $code = 'PRW-B2'): array
    {
        $user = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $nakes = Nakes::create([
            'kode' => $code,
            'nama' => 'Perawat Batch2',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $clinic->id,
            'user_id' => $user->id,
            'no_sip' => 'SIP-'.$code,
            'is_active' => true,
        ]);

        return [$user, $nakes];
    }

    private function createFinalizedVisit(Poliklinik $clinic, Nakes $doctor, User $doctorUser, Pasien $patient, string $visitNo, ?Carbon $date = null): array
    {
        $visit = Kunjungan::create([
            'no_kunjungan' => $visitNo,
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'dokter_id' => $doctor->id,
            'tanggal' => $date ?? today(),
            'status' => 'selesai',
        ]);
        Screening::create([
            'kunjungan_id' => $visit->id,
            'keluhan' => 'Keluhan awal',
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'td_sistole' => 120,
            'td_diastole' => 80,
            'nadi' => 80,
            'suhu' => 36.6,
            'respirasi' => 18,
            'started_at' => now()->subHour(),
            'submitted_at' => now()->subMinutes(50),
        ]);
        $exam = Pemeriksaan::create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $doctor->id,
            'anamnesis' => 'Anamnesis awal',
            'riwayat_penyakit_sekarang' => 'RPS awal',
            'pemeriksaan_fisik' => 'Pemeriksaan fisik normal',
            'status' => 'selesai',
            'started_at' => now()->subMinutes(40),
            'signed_by_user_id' => $doctorUser->id,
            'signed_at' => now()->subMinutes(30),
        ]);

        return [$visit, $exam];
    }

    public function test_aud_crit_03_refused_delegated_procedure_can_be_resolved_and_advances_visit_to_pharmacy(): void
    {
        $clinic = $this->createClinic('UMUM-REF', 'Poli Umum', 'umum');
        [$doctorUser, $doctor] = $this->createDoctor($clinic, 'DR-REF');
        [$nurseUser] = $this->createNurse($clinic, 'PRW-REF');
        $patient = Pasien::create(['no_rm' => 'RM-REF-01', 'nama' => 'Pasien Tolak', 'jenis_kelamin' => 'L', 'tanggal_lahir' => '1990-01-01']);

        [$visit, $exam] = $this->createFinalizedVisit($clinic, $doctor, $doctorUser, $patient, 'KJ-REF-01');
        $visit->update(['status' => 'tindakan']);

        $procedure = TindakanKunjungan::create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $doctor->id,
            'nama_tindakan' => 'Nebulisasi',
            'jumlah' => 1,
            'execution_role' => 'perawat',
            'execution_status' => 'pending',
            'consent_review_required' => true,
        ]);

        $obat = Obat::create([
            'kode' => 'OBT-REF-1',
            'nama' => 'Paracetamol 500mg',
            'jenis' => 'obat',
            'satuan_kecil' => 'Tablet',
            'stok' => 50,
            'is_active' => true,
        ]);
        $resep = Resep::create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $doctor->id,
            'no_resep' => 'RSP-REF-01',
            'status' => 'menunggu',
        ]);
        ResepObat::create([
            'resep_id' => $resep->id,
            'obat_id' => $obat->id,
            'nama_obat' => $obat->nama,
            'jumlah' => 10,
            'satuan' => 'Tablet',
            'aturan_pakai' => '3x1',
            'is_resep_luar' => false,
        ]);

        $recorder = app(ClinicalNoteRecorder::class);
        $recorder->recordFinal($exam, $recorder->snapshot($visit->fresh(), $exam), $doctorUser->id);

        // Nurse records refusal
        $this->actingAs($nurseUser)->post(route('pelayanan.tindakan.refuse', [$visit, $procedure]), [
            'decision' => 'refused',
            'signer_name' => 'Pasien Tolak',
            'signer_relationship' => 'patient',
            'reason' => 'Pasien menolak tindakan nebulisasi setelah penjelasan risiko dan manfaat.',
            'confirmed' => true,
        ])->assertSessionHasNoErrors();

        // Nurse resolves refusal after coordinating with doctor -> procedure cancelled & visit advances to farmasi
        $this->actingAs($nurseUser)->post(route('pelayanan.tindakan.resolve-refusal', [$visit, $procedure]), [
            'doctor_coordination_note' => 'Sudah dikoordinasikan ke dr. Uji Batch2, tindakan dibatalkan dan pasien lanjut ambil resep obat.',
        ])->assertSessionHasNoErrors();

        $this->assertSame('cancelled', $procedure->fresh()->execution_status);
        $this->assertSame('farmasi', $visit->fresh()->status);
        $this->assertDatabaseHas('farmasi', ['kunjungan_id' => $visit->id, 'status' => 'menunggu']);
    }

    public function test_aud_high_05_icd10_correction_preserves_custom_name_and_syncs_to_exports_and_profile(): void
    {
        $clinic = $this->createClinic('GIGI-ICD', 'Poli Gigi', 'gigi');
        [$doctorUser, $doctor] = $this->createDoctor($clinic, 'DR-ICD');
        $patient = Pasien::create(['no_rm' => 'RM-ICD-01', 'nama' => 'Pasien ICD', 'jenis_kelamin' => 'P', 'tanggal_lahir' => '1993-02-02']);

        $termOld = ClinicalTerminology::create([
            'code_system' => 'icd10_who',
            'code_type' => 'diagnosis',
            'code' => 'K02.9',
            'display' => 'Dental caries, unspecified',
            'release' => '2019',
            'is_active' => true,
        ]);
        $termNew = ClinicalTerminology::create([
            'code_system' => 'icd10_who',
            'code_type' => 'diagnosis',
            'code' => 'K02.1',
            'display' => 'Caries of dentine',
            'release' => '2019',
            'is_active' => true,
        ]);

        [$visit, $exam] = $this->createFinalizedVisit($clinic, $doctor, $doctorUser, $patient, 'KJ-ICD-01');
        Diagnosa::create([
            'pemeriksaan_id' => $exam->id,
            'kode_icd10' => $termOld->code,
            'code_system' => 'icd10_who',
            'code_release' => '2019',
            'nama_diagnosa' => 'Karies Dentin Gigi 16 Oklusal',
            'jenis' => 'utama',
            'tooth_fdi' => '16',
            'surfaces' => 'O',
            'coding_status' => 'unresolved',
        ]);
        $recorder = app(ClinicalNoteRecorder::class);
        $version = $recorder->recordFinal($exam, $recorder->snapshot($visit->fresh(), $exam), $doctorUser->id);

        $this->actingAs($doctorUser)->post(route('pelayanan.pemeriksaan.diagnosa.correction.store', $visit), [
            'base_hash' => $version->content_hash,
            'request_id' => (string) Str::uuid(),
            'diagnosis_key' => 0,
            'terminology_id' => $termNew->id,
            'reason' => 'Pemetaan ulang ke kode spesifik karies dentin K02.1.',
            'review_clinical_impact' => true,
            'signature_password' => '654321',
        ])->assertSessionHasNoErrors();

        $latestPayload = $exam->clinicalNoteVersions()->latest('version')->firstOrFail()->payload;
        // Custom clinical name preserved, official WHO display stored in coding_display, code updated to K02.1
        $this->assertSame('K02.1', $latestPayload['diagnoses'][0]['code']);
        $this->assertSame('Karies Dentin Gigi 16 Oklusal', $latestPayload['diagnoses'][0]['name']);
        $this->assertSame('Caries of dentine', $latestPayload['diagnoses'][0]['coding_display']);

        // PemeriksaanExport reflects corrected K02.1
        $export = new PemeriksaanExport($doctor->id, new DateRangeFilter(today()->toDateString(), today()->toDateString()));
        $row = $export->map($export->query()->firstOrFail());
        $this->assertStringContainsString('K02.1', (string) $row[8]);

        // DokterDashboardController@appointments reflects corrected K02.1
        $this->actingAs($doctorUser)->get(route('dokter.kunjungan'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('visits.data.0.diagnoses', fn ($val) => str_contains((string) $val, 'K02.1'))
            );

        // PasienController@show clinicalNotes reflects corrected K02.1
        $this->actingAs($doctorUser)->get(route('pelayanan.pasien.show', $patient))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('clinicalNotes.0.title', fn ($val) => str_contains((string) $val, 'K02.1'))
            );

        // PasienController@rekamMedis search finds corrected K02.1
        $this->actingAs($doctorUser)->get(route('pelayanan.pasien.rekam-medis', [$patient, 'search' => 'K02.1']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('pagination.total', 1));
    }

    public function test_aud_high_06_07_and_med_05_dental_locations_screening_export_and_nurse_pending_report(): void
    {
        $gigi = $this->createClinic('GIGI-LOC', 'Poli Gigi', 'gigi');
        [$doctorUser, $doctor] = $this->createDoctor($gigi, 'DR-LOC');
        [$nurseUser, $nurse] = $this->createNurse($gigi, 'PRW-LOC');
        $patient = Pasien::create(['no_rm' => 'RM-LOC-01', 'nama' => 'Pasien Lokasi', 'jenis_kelamin' => 'P', 'tanggal_lahir' => '1994-03-03']);

        [$visit, $exam] = $this->createFinalizedVisit($gigi, $doctor, $doctorUser, $patient, 'KJ-LOC-01');
        $visit->update(['status' => 'tindakan']);
        $visit->screening->update([
            'petugas_id' => $nurse->id,
            'status_kehamilan' => 'hamil',
            'usia_kehamilan_minggu' => 20,
            'status_menyusui' => 'tidak',
            'diagnosa_asuhan_gigi' => ['kebersihan_mulut_buruk'],
            'dhe_status' => 'ya',
            'dhe_catatan' => 'Edukasi menyikat gigi 2x sehari.',
        ]);

        $proc = TindakanKunjungan::create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $doctor->id,
            'nama_tindakan' => 'Scaling Rahang Atas',
            'jumlah' => 1,
            'dental_region' => 'RA',
            'execution_role' => 'perawat',
            'execution_status' => 'pending',
        ]);
        $recorder = app(ClinicalNoteRecorder::class);
        $recorder->recordFinal($exam, $recorder->snapshot($visit->fresh(), $exam), $doctorUser->id);

        // AUD-HIGH-06: NursingProcedureExport & MedicalLetterData include formatted regional location (Rahang Atas / RA)
        $exportRow = (new NursingProcedureExport([], $gigi->id))->map($proc->load(['kunjungan.pasien', 'kunjungan.poliklinik', 'kunjungan.dokter', 'performedBy', 'tindakan']));
        $this->assertNotEmpty($exportRow[9]);
        $this->assertStringContainsString('Rahang Atas', (string) $exportRow[9]);

        $letterSnapshot = app(MedicalLetterData::class)->snapshot($visit->fresh(), $doctor, today());
        $this->assertStringContainsString('Rahang Atas', implode(' ', $letterSnapshot['clinical']['procedures']));

        // AUD-MED-05: Nurse personal report includes pending (performed_by = NULL) procedures in her clinic
        $personalProcedures = (new NursingProcedureReportQuery)->query([], $gigi->id, $nurseUser->id)->get();
        $this->assertTrue($personalProcedures->contains('id', $proc->id));

        // AUD-HIGH-07: ScreeningExport does not truncate maternal status or DHE
        $screeningExport = new ScreeningExport([], $nurse);
        $screeningRow = $screeningExport->map($visit->screening->fresh()->load(['kunjungan.pasien', 'kunjungan.poliklinik', 'kunjungan.layananPoli', 'petugas']));
        $notesCol = (string) $screeningRow[24];
        $this->assertStringContainsString('Status kehamilan', $notesCol);
        $this->assertStringContainsString('Pelaksanaan DHE', $notesCol);
    }

    public function test_aud_high_09_10_med_01_and_exp_02_profile_sync_addendum_and_cumulative_odontogram(): void
    {
        $gigi = $this->createClinic('GIGI-EXP2', 'Poli Gigi', 'gigi');
        [$doctorUser, $doctor] = $this->createDoctor($gigi, 'DR-EXP2');
        $patient = Pasien::create(['no_rm' => 'RM-EXP2-01', 'nama' => 'Pasien Odontogram', 'jenis_kelamin' => 'L', 'tanggal_lahir' => '1989-04-04']);

        // Visit 1 (yesterday): tooth 16 O caries
        [$visit1, $exam1] = $this->createFinalizedVisit($gigi, $doctor, $doctorUser, $patient, 'KJ-OD-01', today()->subDays(10));
        OdontogramFinding::create([
            'kunjungan_id' => $visit1->id,
            'tooth_fdi' => '16',
            'surface' => 'O',
            'finding_code' => 'caries',
            'notes' => 'Karies awal',
            'recorded_by_user_id' => $doctorUser->id,
        ]);
        $recorder = app(ClinicalNoteRecorder::class);
        $recorder->recordFinal($exam1, $recorder->snapshot($visit1->fresh(), $exam1), $doctorUser->id);

        // Visit 2 (today): tooth 16 O restored (composite), tooth 26 M caries
        [$visit2, $exam2] = $this->createFinalizedVisit($gigi, $doctor, $doctorUser, $patient, 'KJ-OD-02', today()->subDays(2));
        OdontogramFinding::create([
            'kunjungan_id' => $visit2->id,
            'tooth_fdi' => '16',
            'surface' => 'O',
            'finding_code' => 'filling',
            'notes' => 'Tambalan komposit',
            'recorded_by_user_id' => $doctorUser->id,
        ]);
        OdontogramFinding::create([
            'kunjungan_id' => $visit2->id,
            'tooth_fdi' => '26',
            'surface' => 'M',
            'finding_code' => 'caries',
            'recorded_by_user_id' => $doctorUser->id,
        ]);
        $recorder->recordFinal($exam2, $recorder->snapshot($visit2->fresh(), $exam2), $doctorUser->id);

        // AUD-EXP-02: Cumulative odontogram projection shows 16-O = filling (from visit2) and 26-M = caries (from visit2)
        $projection = app(PatientOdontogramProjection::class)->forPatient($patient->id);
        $byKey = collect($projection)->keyBy(fn (array $row) => $row['tooth_fdi'].':'.$row['surface']);
        $this->assertSame('filling', $byKey['16:O']['finding_code']);
        $this->assertSame('KJ-OD-02', $byKey['16:O']['source_visit_number']);
        $this->assertSame('caries', $byKey['26:M']['finding_code']);

        // Patient profile odontogram section forwards cumulativeOdontogram to Inertia
        $this->actingAs($doctorUser)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'odontogram']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('cumulativeOdontogram', 2)
                ->where('cumulativeOdontogram', fn ($rows) => collect($rows)->contains(fn ($r) => ($r['tooth_fdi'] ?? null) === '16' && ($r['finding_code'] ?? null) === 'filling'))
            );

        // AUD-MED-01: ProcedureConsentService::plan includes surfaces
        $proc = TindakanKunjungan::create([
            'kunjungan_id' => $visit2->id,
            'dokter_id' => $doctor->id,
            'nama_tindakan' => 'Penambalan Komposit',
            'jumlah' => 1,
            'tooth_fdi' => '16',
            'surfaces' => 'O',
            'execution_role' => 'dokter',
            'execution_status' => 'completed',
        ]);
        $plan = app(ProcedureConsentService::class)->plan($proc);
        $this->assertSame('O', $plan['surfaces'] ?? null);

        // AUD-HIGH-09: Profile persetujuan maps oral/not_required/emergency properly
        InformedConsent::create([
            'kunjungan_id' => $visit2->id,
            'pasien_id' => $patient->id,
            'dokter_id' => $doctor->id,
            'tindakan_kunjungan_id' => $proc->id,
            'tanggal' => today(),
            'jenis' => 'oral',
            'decision' => 'oral',
            'nama_penandatangan' => $patient->nama,
            'hubungan_pasien' => 'patient',
            'recorded_by' => $doctorUser->id,
            'recorded_at' => now(),
        ]);
        $this->actingAs($doctorUser)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'persetujuan']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('patient.visits.0.records.1.summary', 'Disetujui lisan')
            );
    }
}
