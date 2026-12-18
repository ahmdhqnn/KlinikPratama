<?php

namespace Tests\Feature;

use App\CorrespondenceService;
use App\Models\DepoObat;
use App\Models\JadwalDokter;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\ResepObat;
use App\Models\Screening;
use App\Models\SuratMedis;
use App\Models\User;
use App\NurseQueueCounts;
use App\PatientRegistrationService;
use App\VisitSchedulingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class AuditConcurrencyAndContractSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_aud_crit_05_sync_followup_clears_stale_queue_number_on_reactivation_and_protects_arrived_visits(): void
    {
        $poli = Poliklinik::create(['kode' => 'PU-FU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $doctor = Nakes::create([
            'kode' => 'DOK-FU',
            'nama' => 'Dr. Kontrol',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $poli->id,
            'is_active' => true,
        ]);
        $patient = Pasien::create(['no_rm' => 'RM-FU-1', 'nama' => 'Pasien Kontrol']);
        $otherPatient = Pasien::create(['no_rm' => 'RM-FU-2', 'nama' => 'Pasien Lain']);

        $source = Kunjungan::create([
            'no_kunjungan' => 'KNJ-SRC-1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $poli->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today(),
            'status' => 'selesai',
        ]);

        $targetDate = today()->addDays(5)->toDateString();

        // Previously cancelled follow-up on an earlier date that still held no_antrian = 1 and cancelled_at
        $cancelledFollowUp = Kunjungan::create([
            'no_kunjungan' => 'KNJ-FU-OLD',
            'kontrol_asal_id' => $source->id,
            'pasien_id' => $patient->id,
            'poliklinik_id' => $poli->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today()->addDays(3)->toDateString(),
            'no_antrian' => 1,
            'status' => 'batal',
            'kontrol_pending' => false,
            'arrived_at' => now()->subDay(),
            'cancelled_at' => now()->subHours(2),
            'cancellation_reason' => 'Dibatalkan sebelumnya',
        ]);

        // Another active visit now holds no_antrian = 1 on the same clinic/date
        Kunjungan::create([
            'no_kunjungan' => 'KNJ-OTH-1',
            'pasien_id' => $otherPatient->id,
            'poliklinik_id' => $poli->id,
            'dokter_id' => $doctor->id,
            'tanggal' => $targetDate,
            'no_antrian' => 1,
            'status' => 'menunggu',
        ]);

        // Reactivating the cancelled follow-up MUST clear no_antrian/arrived_at/cancelled_at instead of crashing
        app(VisitSchedulingService::class)->syncFollowUp($source, $targetDate, 'Kontrol ulang', null);

        $cancelledFollowUp->refresh();
        $this->assertSame('menunggu', $cancelledFollowUp->status);
        $this->assertTrue((bool) $cancelledFollowUp->kontrol_pending);
        $this->assertNull($cancelledFollowUp->no_antrian);
        $this->assertNull($cancelledFollowUp->arrived_at);
        $this->assertNull($cancelledFollowUp->cancelled_at);
        $this->assertNull($cancelledFollowUp->cancellation_reason);

        // Once the follow-up patient has arrived (arrived_at !== null), removing kontrol_berikutnya must NOT cancel it
        $cancelledFollowUp->update([
            'kontrol_pending' => false,
            'arrived_at' => now(),
            'no_antrian' => 2,
        ]);

        app(VisitSchedulingService::class)->syncFollowUp($source, null, null, $targetDate);

        $cancelledFollowUp->refresh();
        $this->assertSame('menunggu', $cancelledFollowUp->status);
        $this->assertNotNull($cancelledFollowUp->arrived_at);
        $this->assertSame(2, $cancelledFollowUp->no_antrian);
    }

    public function test_aud_high_14_patient_deduplication_and_clinical_write_idempotency(): void
    {
        $depo = DepoObat::create(['kode' => 'DEPO-IDEM', 'nama' => 'Depo Idem', 'is_active' => true]);
        $poli = Poliklinik::create(['kode' => 'PU-IDEM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depo->id, 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create([
            'user_id' => $doctorUser->id,
            'poliklinik_id' => $poli->id,
            'kode' => 'DOK-IDEM',
            'nama' => 'Dr. Idempotent',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'is_active' => true,
        ]);
        $nurseUser = User::factory()->create(['role' => 'perawat']);
        Nakes::create([
            'user_id' => $nurseUser->id,
            'poliklinik_id' => $poli->id,
            'kode' => 'PRW-IDEM',
            'nama' => 'Ns. Idempotent',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'is_active' => true,
        ]);

        // 1. Existing NIK-less patient blocks creating duplicate even when a new NIK (with spaces/hyphens) is supplied
        Pasien::create([
            'no_rm' => 'RM-NONIK-1',
            'nama' => 'Siti Aminah',
            'nik' => null,
            'tanggal_lahir' => '1992-08-17',
            'jenis_kelamin' => 'P',
        ]);

        $service = app(PatientRegistrationService::class);
        $request = Request::create('/pelayanan/pasien', 'POST', [
            'nama' => '  Siti   Aminah ',
            'nik' => '3201-0101-0101-0077',
            'tanggal_lahir' => '1992-08-17',
            'jenis_kelamin' => 'P',
        ]);
        $request->setUserResolver(fn () => User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $poli->id]));

        $validated = $service->validateManual($request, includeClinicalHistory: false);
        $this->assertSame('3201010101010077', $validated['nik']);

        try {
            $service->createManual($validated);
            $this->fail('Expected ValidationException blocking demographic duplicate even when NIK is newly provided');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('nama', $e->errors());
        }

        // 2. PemeriksaanController@storeSurat idempotency on request_id (never burns second letter number)
        $patient = Pasien::create(['no_rm' => 'RM-IDEM-1', 'nama' => 'Pasien Surat']);
        $visit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-IDEM-1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $poli->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today(),
            'status' => 'pemeriksaan',
        ]);
        Screening::create([
            'kunjungan_id' => $visit->id,
            'submitted_at' => now(),
        ]);
        Pemeriksaan::create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $doctor->id,
            'started_at' => now(),
            'keluhan_utama' => 'Demam',
        ]);

        $letterRequestId = (string) Str::uuid();
        $letterPayload = [
            'request_id' => $letterRequestId,
            'jenis' => 'sakit',
            'tanggal' => today()->toDateString(),
            'details' => [
                'rest_start' => today()->toDateString(),
                'rest_end' => today()->addDays(2)->toDateString(),
            ],
            'catatan' => 'Istirahat cukup',
        ];
        $this->actingAs($doctorUser)->post(route('pelayanan.pemeriksaan.surat.store', $visit), $letterPayload)->assertSessionHasNoErrors();
        $this->actingAs($doctorUser)->post(route('pelayanan.pemeriksaan.surat.store', $visit), $letterPayload)->assertSessionHasNoErrors();
        $this->assertSame(1, SuratMedis::where('kunjungan_id', $visit->id)->count());

        // 3. PemeriksaanController@storeResep blocks duplicate external prescription item
        $extPayload = [
            'jenis' => 'jadi',
            'is_resep_luar' => true,
            'nama_obat' => 'Vitamin D3 1000 IU',
            'jumlah' => 10,
            'satuan' => 'tablet',
            'aturan_pakai' => '1x1 sesudah makan',
        ];
        $this->actingAs($doctorUser)->post(route('pelayanan.pemeriksaan.resep.store', $visit), $extPayload)->assertRedirect()->assertSessionHasNoErrors();
        $this->actingAs($doctorUser)->post(route('pelayanan.pemeriksaan.resep.store', $visit), $extPayload)->assertSessionHasErrors('nama_obat');
        $resep = Resep::where('kunjungan_id', $visit->id)->firstOrFail();
        $this->assertSame(1, ResepObat::where('resep_id', $resep->id)->where('is_resep_luar', true)->count());

        // 4. DokterObatLangsungController@store idempotency on request_key
        $obat = Obat::create([
            'kode' => 'OBT-IDEM-1',
            'nama' => 'Paracetamol Idem',
            'jenis' => 'obat',
            'satuan_kecil' => 'tablet',
            'stok' => 20,
            'stok_minimum' => 2,
            'is_active' => true,
        ]);
        ObatBatch::create([
            'obat_id' => $obat->id,
            'depo_id' => $depo->id,
            'nomor_batch' => 'B-IDEM-1',
            'expired_at' => today()->addYear(),
            'stok' => 20,
            'sumber' => 'distribusi',
            'referensi' => 'REF-IDEM',
            'status' => 'tersedia',
        ]);
        $directKey = (string) Str::uuid();
        $directPayload = [
            'request_key' => $directKey,
            'pasien_id' => $patient->id,
            'obat_id' => $obat->id,
            'jumlah' => 2,
            'aturan_pakai' => '3x1',
            'doctor_clinical_checked' => true,
            'doctor_counseling_given' => true,
        ];
        $this->actingAs($doctorUser)->post(route('dokter.obat-langsung.store'), $directPayload)->assertSessionHasNoErrors();
        $this->actingAs($doctorUser)->post(route('dokter.obat-langsung.store'), $directPayload)->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('farmasi_mandiris')->where('request_key', $directKey)->count());

        // 5. CorrespondenceService::defaultTemplate idempotent
        $tpl1 = app(CorrespondenceService::class)->defaultTemplate('sakit');
        $tpl2 = app(CorrespondenceService::class)->defaultTemplate('sakit');
        $this->assertSame($tpl1->id, $tpl2->id);
    }

    public function test_aud_high_15_and_med_10_queue_badge_parity_active_clinic_scoping_and_dashboard_query_bound(): void
    {
        $activePoli = Poliklinik::create(['kode' => 'PU-ACT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $inactivePoli = Poliklinik::create(['kode' => 'PU-OFF', 'nama' => 'Poli Nonaktif', 'jenis' => 'umum', 'is_active' => false]);
        $patient = Pasien::create(['no_rm' => 'RM-Q-1', 'nama' => 'Pasien Antrean']);

        // Visit in inactive clinic MUST NOT inflate NurseQueueCounts
        Kunjungan::create([
            'no_kunjungan' => 'KNJ-INACT-1',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $inactivePoli->id,
            'tanggal' => today(),
            'status' => 'menunggu',
        ]);
        $this->assertSame(0, app(NurseQueueCounts::class)->forAllClinics()['assessment']);

        // Carry-over visit from yesterday in status 'pemeriksaan' appears in BOTH doctorQueues badge AND PemeriksaanController@index todayQueue
        $doctorUser = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create([
            'user_id' => $doctorUser->id,
            'poliklinik_id' => $activePoli->id,
            'kode' => 'DOK-Q1',
            'nama' => 'Dr. Antrean',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'is_active' => true,
        ]);
        Kunjungan::create([
            'no_kunjungan' => 'KNJ-CARRY-DOC',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $activePoli->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today()->subDay(),
            'status' => 'pemeriksaan',
        ]);

        $this->actingAs($doctorUser)->get(route('pelayanan.pemeriksaan.index'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('doctorQueues.examinations', 1)
                ->where('doctorQueues.notifications.0.key', 'examination:'.Kunjungan::where('no_kunjungan', 'KNJ-CARRY-DOC')->value('id'))
                ->where('todayVisits.total', 1)
            );

        // AUD-MED-10: RegistrationController@dashboard batch schedule query stays bounded O(1) as doctor count grows
        $regUser = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $activePoli->id]);
        for ($i = 1; $i <= 10; $i++) {
            $doc = Nakes::create([
                'poliklinik_id' => $activePoli->id,
                'kode' => 'DOK-BATCH-'.$i,
                'nama' => 'Dr. Batch '.$i,
                'kategori' => 'medis',
                'jabatan' => 'dokter',
                'is_active' => true,
            ]);
            JadwalDokter::create([
                'dokter_id' => $doc->id,
                'poliklinik_id' => $activePoli->id,
                'hari' => strtolower(today()->locale('id')->dayName),
                'is_active' => true,
            ]);
        }

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->actingAs($regUser)->get(route('pendaftaran.dashboard'))->assertOk();
        $queryCount = count(DB::getQueryLog());
        DB::disableQueryLog();

        // Without batching, 11 doctors * 4 queries/doctor = 44+ extra queries (> 55 total). With batching, total stays well under 30.
        $this->assertLessThan(30, $queryCount, "Expected batched dashboard queries < 30, got {$queryCount}");
    }
}
