<?php

namespace Tests\Feature;

use App\Models\DepoObat;
use App\Models\Farmasi;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\ResepObat;
use App\Models\User;
use App\PersediaanRecorder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PharmacyPoliSeparationTest extends TestCase
{
    use RefreshDatabase;

    public function test_patient_history_uses_clinic_id_when_two_clinics_share_the_same_type(): void
    {
        $depoA = DepoObat::create(['kode' => 'DEPO-A', 'nama' => 'Depo A', 'is_active' => true]);
        $depoB = DepoObat::create(['kode' => 'DEPO-B', 'nama' => 'Depo B', 'is_active' => true]);
        $clinicA = Poliklinik::create(['kode' => 'UMUM-A', 'nama' => 'Umum A', 'jenis' => 'umum', 'depo_obat_id' => $depoA->id, 'is_active' => true]);
        $clinicB = Poliklinik::create(['kode' => 'UMUM-B', 'nama' => 'Umum B', 'jenis' => 'umum', 'depo_obat_id' => $depoB->id, 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        Nakes::create(['kode' => 'APT-A', 'nama' => 'Apoteker A', 'kategori' => 'medis', 'jabatan' => 'farmasi',
            'user_id' => $pharmacist->id, 'poliklinik_id' => $clinicA->id, 'is_active' => true]);
        $patientA = Pasien::create(['no_rm' => 'RM-A', 'nama' => 'Pasien A']);
        $patientB = Pasien::create(['no_rm' => 'RM-B', 'nama' => 'Pasien B']);
        $visitA = Kunjungan::create(['no_kunjungan' => 'VISIT-A', 'pasien_id' => $patientA->id, 'poliklinik_id' => $clinicA->id, 'tanggal' => today(), 'status' => 'selesai']);
        $visitB = Kunjungan::create(['no_kunjungan' => 'VISIT-B', 'pasien_id' => $patientB->id, 'poliklinik_id' => $clinicB->id, 'tanggal' => today(), 'status' => 'selesai']);
        Farmasi::create(['kunjungan_id' => $visitA->id, 'status' => 'selesai', 'dispensed_at' => now()]);
        Farmasi::create(['kunjungan_id' => $visitB->id, 'status' => 'selesai', 'dispensed_at' => now()]);

        $this->actingAs($pharmacist)->get(route('farmasi.pasien', ['poli' => 'umum']))->assertInertia(fn (Assert $page) => $page
            ->where('stats.allPrescriptions', 1)->where('visits.total', 1)->where('visits.data.0.number', 'VISIT-A')
            ->has('directRecords', 0));

        $service = $clinicA->layananPoli()->create(['kode' => 'PU-UJI', 'nama' => 'Konsultasi uji', 'is_active' => true]);
        foreach ([$clinicA, $clinicB] as $clinic) {
            $visit = Kunjungan::create(['no_kunjungan' => 'QUEUE-'.$clinic->kode, 'pasien_id' => $clinic->is($clinicA) ? $patientA->id : $patientB->id,
                'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'farmasi']);
            if ($clinic->is($clinicA)) {
                $visit->update(['layanan_poli_id' => $service->id]);
                $visit->screening()->create(['submitted_at' => now(), 'kesimpulan_triase' => 'hijau', 'prioritas_layanan' => 'rutin']);
            }
        }
        $this->get(route('farmasi.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('stats.completedToday', 1)->where('stats.waitingVisits', 1)->where('recentVisits.total', 1)
            ->where('recentVisits.data.0.number', 'QUEUE-UMUM-A')->where('recentVisits.data.0.serviceName', 'Konsultasi uji')
            ->where('recentVisits.data.0.triage', 'hijau')->where('recentVisits.data.0.priority', 'rutin'));
        $this->get(route('pelayanan.farmasi.index'))->assertInertia(fn (Assert $page) => $page
            ->where('stats.completed', 1)->where('stats.waiting', 1)->where('stats.today', 2));
    }

    public function test_pharmacists_are_strictly_isolated_by_assigned_poliklinik_and_depo(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);

        $depoUmum = DepoObat::create(['kode' => 'DEPO-PU', 'nama' => 'Depo Poli Umum', 'is_default' => true, 'is_active' => true]);
        $depoGigi = DepoObat::create(['kode' => 'DEPO-PG', 'nama' => 'Depo Poli Gigi', 'is_default' => false, 'is_active' => true]);

        $poliUmum = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depoUmum->id, 'is_active' => true]);
        $poliGigi = Poliklinik::create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'depo_obat_id' => $depoGigi->id, 'is_active' => true]);

        $aptUmum = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $nakesUmum = Nakes::create(['kode' => 'APT-PU', 'nama' => 'Apoteker Umum', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $aptUmum->id, 'poliklinik_id' => $poliUmum->id, 'is_active' => true]);

        $aptGigi = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $nakesGigi = Nakes::create(['kode' => 'APT-PG', 'nama' => 'Apoteker Gigi', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $aptGigi->id, 'poliklinik_id' => $poliGigi->id, 'is_active' => true]);

        $unassignedApt = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        Nakes::create(['kode' => 'APT-NONE', 'nama' => 'Apoteker Tanpa Poli', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $unassignedApt->id, 'poliklinik_id' => null, 'is_active' => true]);

        $docUmum = Nakes::create(['kode' => 'DR-PU', 'nama' => 'Dokter Umum', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $poliUmum->id, 'is_active' => true]);
        $docGigi = Nakes::create(['kode' => 'DR-PG', 'nama' => 'Dokter Gigi', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $poliGigi->id, 'is_active' => true]);

        $patientUmum = Pasien::create(['no_rm' => 'RM-ISO-PU', 'nama' => 'Pasien Umum']);
        $patientGigi = Pasien::create(['no_rm' => 'RM-ISO-PG', 'nama' => 'Pasien Gigi']);

        $visitUmum = Kunjungan::create(['no_kunjungan' => 'KNJ-ISO-PU', 'pasien_id' => $patientUmum->id, 'poliklinik_id' => $poliUmum->id, 'dokter_id' => $docUmum->id, 'tanggal' => today(), 'status' => 'farmasi']);
        $visitGigi = Kunjungan::create(['no_kunjungan' => 'KNJ-ISO-PG', 'pasien_id' => $patientGigi->id, 'poliklinik_id' => $poliGigi->id, 'dokter_id' => $docGigi->id, 'tanggal' => today(), 'status' => 'farmasi']);

        Pemeriksaan::create(['kunjungan_id' => $visitUmum->id, 'dokter_id' => $docUmum->id, 'anamnesis' => 'Demam', 'status' => 'selesai', 'signed_at' => now()]);
        Pemeriksaan::create(['kunjungan_id' => $visitGigi->id, 'dokter_id' => $docGigi->id, 'anamnesis' => 'Sakit gigi', 'status' => 'selesai', 'signed_at' => now()]);

        $med = Obat::create([
            'kode' => 'OBT-ISO', 'nama' => 'Paracetamol 500 mg', 'satuan_besar' => 'Box', 'satuan_kecil' => 'Tablet',
            'konversi_satuan' => 10, 'stok' => 0, 'stok_minimum' => 5, 'jenis' => 'obat', 'is_active' => true,
        ]);

        app(PersediaanRecorder::class)->receive($med->id, [
            'nomor_batch' => 'B-PU-01', 'expired_at' => today()->addYear()->toDateString(),
            'jumlah' => 40, 'sumber' => 'distribusi', 'referensi' => 'BAST-PU', 'depo_id' => $depoUmum->id,
        ], $admin);
        app(PersediaanRecorder::class)->receive($med->id, [
            'nomor_batch' => 'B-PG-01', 'expired_at' => today()->addYear()->toDateString(),
            'jumlah' => 15, 'sumber' => 'distribusi', 'referensi' => 'BAST-PG', 'depo_id' => $depoGigi->id,
        ], $admin);

        $resepUmum = Resep::create(['no_resep' => 'RSP-ISO-PU', 'kunjungan_id' => $visitUmum->id, 'dokter_id' => $docUmum->id, 'status' => 'menunggu']);
        ResepObat::create(['resep_id' => $resepUmum->id, 'obat_id' => $med->id, 'nama_obat' => $med->nama, 'jumlah' => 6, 'satuan' => 'Tablet', 'aturan_pakai' => '3x1', 'jenis' => 'jadi']);

        $resepGigi = Resep::create(['no_resep' => 'RSP-ISO-PG', 'kunjungan_id' => $visitGigi->id, 'dokter_id' => $docGigi->id, 'status' => 'menunggu']);
        ResepObat::create(['resep_id' => $resepGigi->id, 'obat_id' => $med->id, 'nama_obat' => $med->nama, 'jumlah' => 4, 'satuan' => 'Tablet', 'aturan_pakai' => '3x1', 'jenis' => 'jadi']);

        FarmasiMandiri::create([
            'nomor' => 'FMD-ISO-PU', 'pasien_id' => $patientUmum->id, 'poliklinik_id' => $poliUmum->id, 'depo_id' => $depoUmum->id,
            'obat_id' => $med->id, 'jumlah' => 2, 'aturan_pakai' => '1x1', 'dasar_pemberian' => 'Keluhan ringan',
            'petugas_id' => $aptUmum->id, 'diserahkan_pada' => now(),
        ]);
        FarmasiMandiri::create([
            'nomor' => 'FMD-ISO-PG', 'pasien_id' => $patientGigi->id, 'poliklinik_id' => $poliGigi->id, 'depo_id' => $depoGigi->id,
            'obat_id' => $med->id, 'jumlah' => 2, 'aturan_pakai' => '1x1', 'dasar_pemberian' => 'Nyeri gigi ringan',
            'petugas_id' => $aptGigi->id, 'diserahkan_pada' => now(),
        ]);

        // Unassigned pharmacist is blocked with 403
        $this->actingAs($unassignedApt)->get(route('farmasi.dashboard'))->assertForbidden();
        $this->actingAs($unassignedApt)->get(route('pelayanan.farmasi.index'))->assertForbidden();
        $this->actingAs($unassignedApt)->get(route('stok.persediaan.index'))->assertForbidden();

        // Apoteker Poli Umum can access Poli Umum visit & cannot access Poli Gigi visit (404)
        $this->actingAs($aptUmum)->get(route('pelayanan.farmasi.show', $visitUmum))->assertOk();
        $this->actingAs($aptUmum)->get(route('pelayanan.farmasi.show', $visitGigi))->assertNotFound();
        $this->actingAs($aptUmum)->get(route('pelayanan.farmasi.review.show', $visitGigi))->assertNotFound();

        // Apoteker Poli Gigi can access Poli Gigi visit & cannot access Poli Umum visit (404)
        $this->actingAs($aptGigi)->get(route('pelayanan.farmasi.show', $visitGigi))->assertOk();
        $this->actingAs($aptGigi)->get(route('pelayanan.farmasi.show', $visitUmum))->assertNotFound();

        // Queue index only lists assigned poli visits even if ?poli=gigi is tampered
        $this->actingAs($aptUmum)->get(route('pelayanan.farmasi.index', ['poli' => 'gigi']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('clinicType', 'umum')
                ->where('visits.total', 1)
                ->where('visits.data.0.prescriptionNumber', 'RSP-ISO-PU'));

        // Direct medicine records are isolated by poli
        $this->actingAs($aptGigi)->get(route('farmasi.pemberian-obat.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('historyRecords.total', 1)
                ->where('historyRecords.data.0.number', 'FMD-ISO-PG'));

        // Depo stock isolation: Poli Umum sees 40 usable stock, Poli Gigi sees 15 usable stock
        $this->actingAs($aptUmum)->get(route('stok.persediaan.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('medicines.data.0.usable', 40));

        $this->actingAs($aptGigi)->get(route('stok.persediaan.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('medicines.data.0.usable', 15));

        // Stock export works for both pharmacists and super admin
        $this->actingAs($aptUmum)->get(route('stok.persediaan.export'))->assertOk();
        $this->actingAs($admin)->get(route('stok.persediaan.export', ['poliklinik_id' => $poliGigi->id]))->assertOk();

        // Super admin can supervise across both clinics
        $this->actingAs($admin)->get(route('stok.persediaan.index', ['poliklinik_id' => $poliUmum->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('medicines.data.0.usable', 40));
        $this->actingAs($admin)->get(route('stok.persediaan.index', ['poliklinik_id' => $poliGigi->id]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('medicines.data.0.usable', 15));
    }
}
