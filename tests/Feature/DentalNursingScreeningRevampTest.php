<?php

namespace Tests\Feature;

use App\ClinicalSafetyService;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\PostsScreeningWithRevision;
use Tests\TestCase;

class DentalNursingScreeningRevampTest extends TestCase
{
    use PostsScreeningWithRevision;
    use RefreshDatabase;

    private function seedDentalVisit(string $gender = 'P', ?string $kategori = 'asn', ?string $jenisLainnya = null): array
    {
        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $dokter = Nakes::query()->create(['kode' => 'DRG-01', 'nama' => 'Drg. Tan Jane Veronica', 'kategori' => 'dokter', 'jabatan' => 'dokter_gigi', 'poliklinik_id' => $poliGigi->id, 'is_active' => true]);
        $nurseUser = User::factory()->create(['role' => 'perawat', 'is_active' => true, 'poliklinik_id' => $poliGigi->id]);
        $nurse = Nakes::query()->create(['kode' => 'TGM-01', 'nama' => 'Perawat Gigi A', 'kategori' => 'perawat', 'jabatan' => 'terapis_gigi', 'user_id' => $nurseUser->id, 'poliklinik_id' => $poliGigi->id, 'is_active' => true]);

        $kepesertaan = Kepesertaan::query()->create([
            'nip' => '199001012015012001',
            'nama' => 'Siti Aminah',
            'kategori' => $kategori ?? 'asn',
            'jenis_lainnya' => $jenisLainnya,
            'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'D1',
            'referensi_bukti' => 'SK-ASN-001',
        ]);

        $pasien = Pasien::query()->create([
            'no_rm' => 'RM-GIGI-100',
            'nama' => 'Siti Aminah',
            'jenis_kelamin' => $gender,
            'tanggal_lahir' => '1995-05-10',
            'nip' => '199001012015012001',
            'telepon' => '081234567890',
            'unit_kerja' => 'D1',
            'kepesertaan_id' => $kepesertaan->id,
        ]);

        $visit = Kunjungan::query()->create([
            'no_kunjungan' => 'KJ-GIGI-100',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poliGigi->id,
            'dokter_id' => $dokter->id,
            'tanggal' => now()->toDateString(),
            'status' => 'screening',
            'unit_kerja' => 'D1',
            'kategori_peserta' => $kategori ?? 'asn',
            'general_consent_required' => false,
        ]);

        Screening::query()->create([
            'kunjungan_id' => $visit->id,
            'petugas_id' => $nurse->id,
            'started_at' => now(),
        ]);

        return [$nurseUser, $visit, $poliGigi];
    }

    public function test_dental_nurse_can_submit_lean_screening_with_only_bp_temp_and_anticoagulant_without_free_text(): void
    {
        [$nurseUser, $visit] = $this->seedDentalVisit('P');

        $this->actingAs($nurseUser)
            ->post(route('pelayanan.screening.store', $visit), [
                'tindakan' => 'kirim',
                'keluhan' => 'Karang gigi dan gusi mudah berdarah',
                'td_sistole' => 120,
                'td_diastole' => 80,
                'suhu' => 36.6,
                'status_alergi' => 'tidak_ada',
                'risiko_medis_gigi' => ['hipertensi'],
                'kebiasaan_gigi_opsi' => ['teh_kopi'],
                'status_kehamilan' => 'hamil',
                'status_menyusui' => 'tidak',
                'dental_medication_categories' => ['anticoagulant'],
                'diagnosa_asuhan_gigi' => ['integritas_mukosa'],
                'konfirmasi_riwayat' => true,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $screening = $visit->fresh()->screening;
        $this->assertNotNull($screening->submitted_at);
        $this->assertDatabaseHas('kunjungan_perawat', [
            'kunjungan_id' => $visit->id,
            'slot' => 1,
            'nakes_id' => $screening->submitted_petugas_id,
        ]);
        $this->assertSame('Tekanan darah dan suhu tercatat', $screening->vitalMeasurementSummary());
        $this->assertNull($screening->sumber_informasi);
        $this->assertSame('ada', $screening->status_riwayat_penyakit);
        $this->assertSame('ada', $screening->status_riwayat_obat);
        $this->assertSame(['anticoagulant'], $screening->dental_medication_categories);
        $this->assertSame('hamil', $screening->status_kehamilan);
        $this->assertSame('tidak', $screening->status_menyusui);

        $maternal = app(ClinicalSafetyService::class)->maternalSummary($screening, $visit->pasien);
        $this->assertSame('hamil', $maternal['pregnancyStatus']);
        $this->assertSame('tidak', $maternal['lactationStatus']);
        $this->assertTrue($maternal['hasRisk']);
    }

    public function test_screening_show_and_print_expose_patient_employment_context(): void
    {
        [$nurseUser, $visit] = $this->seedDentalVisit('P', 'asn');

        $this->actingAs($nurseUser)
            ->get(route('pelayanan.screening.show', $visit))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('visit.patient.nip', '199001012015012001')
                ->where('visit.patient.phone', '081234567890')
                ->where('visit.patient.workUnit', 'D1')
                ->where('visit.patient.employeeStatusLabel', 'ASN (PNS / PPPK)')
            );

        $this->actingAs($nurseUser)
            ->get(route('pelayanan.screening.print', $visit))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('document.patient.nip', '199001012015012001')
                ->where('document.patient.phone', '081234567890')
                ->where('document.patient.workUnit', 'D1')
                ->where('document.patient.employeeStatusLabel', 'ASN (PNS / PPPK)')
            );
    }

    public function test_general_clinic_screening_accepts_required_vitals_without_optional_pulse_and_respiration(): void
    {
        $poliUmum = Poliklinik::query()->create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $dokter = Nakes::query()->create(['kode' => 'DR-01', 'nama' => 'Dr. Umum', 'kategori' => 'dokter', 'jabatan' => 'dokter_umum', 'poliklinik_id' => $poliUmum->id, 'is_active' => true]);
        $nurseUser = User::factory()->create(['role' => 'perawat', 'is_active' => true, 'poliklinik_id' => $poliUmum->id]);
        $nurse = Nakes::query()->create(['kode' => 'PRW-01', 'nama' => 'Perawat Umum', 'kategori' => 'perawat', 'jabatan' => 'perawat', 'user_id' => $nurseUser->id, 'poliklinik_id' => $poliUmum->id, 'is_active' => true]);
        $pasien = Pasien::query()->create(['no_rm' => 'RM-UMUM-1', 'nama' => 'Andi', 'jenis_kelamin' => 'L', 'tanggal_lahir' => '1990-01-01']);
        $visit = Kunjungan::query()->create(['no_kunjungan' => 'KJ-UMUM-1', 'pasien_id' => $pasien->id, 'poliklinik_id' => $poliUmum->id, 'dokter_id' => $dokter->id, 'tanggal' => now()->toDateString(), 'status' => 'screening', 'general_consent_required' => false]);
        Screening::query()->create(['kunjungan_id' => $visit->id, 'petugas_id' => $nurse->id, 'started_at' => now()]);

        $this->actingAs($nurseUser)
            ->post(route('pelayanan.screening.store', $visit), [
                'tindakan' => 'kirim',
                'keluhan' => 'Demam 2 hari',
                'lama_keluhan' => '2 hari',
                'sumber_informasi' => 'pasien',
                'td_sistole' => 120,
                'td_diastole' => 80,
                'suhu' => 38.0,
                'status_alergi' => 'tidak_ada',
                'status_riwayat_penyakit' => 'tidak_ada',
                'konfirmasi_riwayat' => true,
            ])
            ->assertSessionHasNoErrors();
        $this->assertSame('pemeriksaan', $visit->fresh()->status);
        $this->assertNull($visit->fresh()->screening->nadi);
        $this->assertNull($visit->fresh()->screening->respirasi);
    }
}
