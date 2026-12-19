<?php

namespace Tests\Feature;

use App\Models\ClinicalTerminology;
use App\Models\JadwalDokter;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\Tindakan;
use App\Models\User;
use App\VisitNurseAssignments;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DentalEncounterEndToEndTest extends TestCase
{
    use RefreshDatabase;

    public function test_dental_registration_screening_doctor_tgm_pharmacy_and_rme_remain_connected(): void
    {
        $this->travelTo('2026-12-07 09:00:00');
        // 1. Setup Admin & Master Data
        $admin = User::create([
            'name' => 'Admin Klinik',
            'email' => 'admin@klinik.com',
            'password' => bcrypt('password'),
            'role' => 'super_admin',
            'is_active' => true,
        ]);
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);

        $doctor = Nakes::create([
            'kode' => 'DOK-E2E',
            'nama' => 'Dokter Gigi Uji',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'user_id' => $doctorUser->id,
            'is_active' => true,
        ]);

        $poli = Poliklinik::create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        LayananPoli::seedDefaults($poli);
        $doctor->update(['poliklinik_id' => $poli->id]);
        Nakes::create([
            'kode' => 'FAR-E2E', 'nama' => $pharmacist->name, 'kategori' => 'medis',
            'jabatan' => 'farmasi', 'poliklinik_id' => $poli->id,
            'user_id' => $pharmacist->id, 'is_active' => true,
        ]);
        Nakes::create([
            'kode' => 'PRW-E2E',
            'nama' => $nurse->name,
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $poli->id,
            'user_id' => $nurse->id,
            'is_active' => true,
        ]);
        JadwalDokter::create([
            'dokter_id' => $doctor->id,
            'poliklinik_id' => $poli->id,
            'hari' => strtolower(now()->locale('id')->dayName),
            'jam_mulai' => '08:00',
            'jam_selesai' => '12:00',
            'is_active' => true,
        ]);
        $obat = Obat::create([
            'kode' => 'OBT01',
            'nama' => 'Paracetamol 500mg',
            'satuan_besar' => 'Box',
            'satuan_kecil' => 'Tablet',
            'konversi_satuan' => 10,
            'stok' => 100,
            'stok_minimum' => 10,
            'jenis' => 'obat',
            'is_active' => true,
        ]);
        ObatBatch::factory()->create(['obat_id' => $obat->id, 'stok' => 100]);
        $member = Kepesertaan::factory()->create(['nama' => 'Ahmad Pasien', 'nik' => '3201234567890001']);
        $tindakan = Tindakan::create([
            'kode' => 'TDK01',
            'nama' => 'Pembersihan Karang Gigi RA',
            'default_dental_region' => 'RA',
            'can_delegate_to_nurse' => true,
            'kategori' => 'medis',
            'poliklinik_id' => $poli->id,
            'is_active' => true,
        ]);

        $supply = Obat::create(['kode' => 'BHP-E2E', 'nama' => 'Kasa', 'satuan_kecil' => 'lembar', 'jenis' => 'bhp', 'stok' => 5, 'is_active' => true]);
        ObatBatch::factory()->create(['obat_id' => $supply->id, 'stok' => 5]);
        $tindakan->bhp()->create(['obat_id' => $supply->id, 'jumlah' => 2]);

        // 2. Registrasi Pasien Baru
        $resPasien = $this->actingAs($admin)->post('/pelayanan/pasien', [
            'kepesertaan_id' => $member->id,
            'nama' => 'Ahmad Pasien',
            'nik' => '3201234567890001',
            'tanggal_lahir' => '1995-08-17',
            'jenis_kelamin' => 'L',
            'telepon' => '08123456789',
        ]);
        $resPasien->assertRedirect();
        $this->assertDatabaseHas('pasien', ['nama' => 'Ahmad Pasien']);
        $pasien = Pasien::where('nama', 'Ahmad Pasien')->first();

        // 3. Pendaftaran Kunjungan
        $resKunjungan = $this->actingAs($admin)->post('/pelayanan/kunjungan', [
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poli->id,
            'layanan_poli_id' => $poli->layananPoli()->where('kode', 'PG-SCALING')->firstOrFail()->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today()->toDateString(),
            'jenis_pasien' => 'baru',
        ]);
        $resKunjungan->assertRedirect();
        $kunjungan = Kunjungan::where('pasien_id', $pasien->id)->first();
        $this->assertNotNull($kunjungan);
        $this->assertEquals('menunggu', $kunjungan->status);
        $this->recordSyntheticGeneralConsent($kunjungan, $admin);

        // 4. Screening Tanda Vital
        $resScreening = $this->actingAs($nurse)->beginNursingAssessment($kunjungan)->post("/pelayanan/kunjungan/{$kunjungan->id}/screening", [
            'screening_revision' => $kunjungan->fresh()->screening?->revisionToken() ?? 'new',
            'td_sistole' => 120,
            'td_diastole' => 80,
            'nadi' => 78,
            'suhu' => 36.6, 'respirasi' => 18,
            'keluhan' => 'Karang gigi dan gusi berdarah',
            'risiko_medis_gigi' => ['tidak_ada'],
            'kebiasaan_gigi_opsi' => ['teh_kopi'],
            'diagnosa_asuhan_gigi' => ['integritas_mukosa'],
            'lama_keluhan' => 'Dua hari', 'sumber_informasi' => 'pasien',
            'status_alergi' => 'tidak_ada', 'status_riwayat_penyakit' => 'tidak_ada', 'konfirmasi_riwayat' => true,
            'nyeri_dada' => 'tidak',
            'kondisi_psikiatri' => 'normal',
            'nadi_teraba' => 'teraba',
            'kejang' => 'tidak',
            'pola_pernapasan' => 'normal',
            'kesadaran' => 'sadar',
            'risiko_jatuh_visual' => 'rendah',
        ]);
        $resScreening->assertRedirect()->assertSessionHasNoErrors();
        $kunjungan->refresh();
        $this->assertEquals('pemeriksaan', $kunjungan->status);
        $this->assertDatabaseHas('screening', ['kunjungan_id' => $kunjungan->id, 'td_sistole' => 120]);

        // 5. Dokter Konsultasi: Diagnosa, Tindakan, Resep
        $this->actingAs($doctorUser)->post("/pelayanan/pemeriksaan/{$kunjungan->id}", [
            'anamnesis' => 'Gusi berdarah saat menyikat gigi',
            'catatan' => 'Scaling dan edukasi kebersihan mulut',
            'pemeriksaan_fisik' => 'Kalkulus supragingiva RA dan RB',
        ]);

        ClinicalTerminology::create(['code_system' => 'icd10_who', 'release' => 'WHO 2016', 'code' => 'K03.6', 'display' => 'Kalkulus gigi', 'code_type' => 'diagnosis', 'is_active' => true]);
        $this->actingAs($doctorUser)->post("/pelayanan/pemeriksaan/{$kunjungan->id}/diagnosa", [
            'kode_icd10' => 'K03.6',
            'nama_diagnosa' => 'Kalkulus gigi',
            'jenis' => 'utama',
        ]);

        $this->actingAs($doctorUser)->post("/pelayanan/pemeriksaan/{$kunjungan->id}/tindakan", [
            'tindakan_id' => $tindakan->id,
            'jumlah' => 1,
            'execution_role' => 'perawat',
            'location_scope' => 'arch',
            'dental_region' => 'RA+RB',
        ]);

        $this->actingAs($doctorUser)->post("/pelayanan/pemeriksaan/{$kunjungan->id}/resep", [
            'obat_id' => $obat->id,
            'jumlah' => 10,
            'aturan_pakai' => '3 x 1 tablet sehari sesudah makan',
            'jenis' => 'jadi',
        ]);

        // Pemeriksaan dokter -> tindakan perawat -> farmasi
        $this->classifySyntheticProceduresAsNotRequiringConsent($kunjungan, $doctorUser);
        $this->actingAs($doctorUser)->post("/pelayanan/pemeriksaan/{$kunjungan->id}/selesai", ['review_final_plan' => true, 'review_performed_procedures' => true, 'review_dental_assessment' => true, 'screening_revision' => $kunjungan->fresh()->screening?->revisionToken(), 'nurse_assignment_revision' => app(VisitNurseAssignments::class)->revision($kunjungan), 'signature_password' => 'password']);
        $kunjungan->refresh();
        $this->assertSame('tindakan', $kunjungan->status);
        $this->assertEquals(5, $supply->fresh()->stok);
        $procedure = $kunjungan->tindakanKunjungan()->sole();
        $this->assertSame('RA+RB', $procedure->dental_region);
        $this->assertSame('Pembersihan Karang Gigi RA & RB', $procedure->nama_tindakan);
        $this->actingAs($nurse)->post(route('pelayanan.tindakan.start', $kunjungan))->assertSessionHasNoErrors();
        $this->post(route('pelayanan.tindakan.complete', [$kunjungan, $procedure]), [
            'execution_result' => 'Tindakan dilaksanakan, kondisi pasien baik.',
        ])->assertSessionHasNoErrors();
        $this->assertSame('farmasi', $kunjungan->fresh()->status);
        $this->actingAs($doctorUser);
        $this->assertEquals(100, $obat->fresh()->stok);
        $this->assertEquals(3, $supply->fresh()->stok);
        $this->post('/pelayanan/pemeriksaan/'.$kunjungan->id.'/selesai', ['review_final_plan' => true, 'review_performed_procedures' => true, 'review_dental_assessment' => true, 'screening_revision' => $kunjungan->fresh()->screening?->revisionToken(), 'signature_password' => 'password'])->assertUnprocessable();
        $this->assertEquals(3, $supply->fresh()->stok);

        $this->actingAs($nurse)->post("/pelayanan/kunjungan/{$kunjungan->id}/screening", [
            'nyeri_dada' => 'tidak',
            'kondisi_psikiatri' => 'normal',
            'nadi_teraba' => 'teraba',
            'kejang' => 'tidak',
            'pola_pernapasan' => 'normal',
            'kesadaran' => 'sadar',
            'risiko_jatuh_visual' => 'rendah',
        ])->assertUnprocessable();
        $this->get(route('pelayanan.screening.show', $kunjungan))->assertUnprocessable();
        $this->assertDatabaseHas('kunjungan', ['id' => $kunjungan->id, 'status' => 'farmasi']);

        // 6. Farmasi Dispensing & Potong Stok
        $resFarmasiStore = $this->actingAs($pharmacist)->post("/pelayanan/farmasi/{$kunjungan->id}", [
            'items' => [
                [
                    'obat_id' => $obat->id,
                    'jumlah_diberikan' => 10,
                    'aturan_pakai' => '3 x 1 tablet sehari',
                ],
            ],
        ]);
        $resFarmasiStore->assertSessionHasNoErrors();

        $this->reviewSyntheticPharmacyPlan($kunjungan, $pharmacist);
        $resFarmasiSelesai = $this->actingAs($pharmacist)->post("/pelayanan/farmasi/{$kunjungan->id}/selesai", $this->syntheticPharmacyHandover());
        $resFarmasiSelesai->assertRedirect(route('pelayanan.farmasi.index'));
        $kunjungan->refresh();
        $this->assertEquals('selesai', $kunjungan->status);

        // Verifikasi stok obat berkurang dari 100 menjadi 90
        $obat->refresh();
        $this->assertEquals(90, $obat->stok);

        $this->post('/pelayanan/farmasi/'.$kunjungan->id.'/selesai')->assertRedirect();
        $this->assertEquals(90, $obat->fresh()->stok);
        $this->assertDatabaseCount('stok_mutasi', 2);
        $this->actingAs($doctorUser)->get(route('pelayanan.pasien.rekam-medis', $pasien))->assertInertia(fn ($page) => $page
            ->where('visits.0.treatments.0.dentalRegion', 'RA+RB')
            ->where('visits.0.examination.physicalExamination', 'Kalkulus supragingiva RA dan RB'));
        $this->assertSame(['integritas_mukosa'], $kunjungan->fresh()->screening->diagnosa_asuhan_gigi);
        $this->assertSame('PG-SCALING', $kunjungan->layananPoli->kode);
    }
}
