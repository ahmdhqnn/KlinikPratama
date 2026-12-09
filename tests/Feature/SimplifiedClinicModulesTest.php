<?php

namespace Tests\Feature;

use App\Models\DepoObat;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\Tindakan;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class SimplifiedClinicModulesTest extends TestCase
{
    use RefreshDatabase;

    public function test_retired_modules_have_no_routes(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $this->actingAs($admin);

        foreach (['/master/alkes', '/master/depo-obat', '/master/laboratorium', '/master/tindakan', '/laporan/laboratorium'] as $url) {
            $this->get($url)->assertNotFound();
            $this->post($url)->assertNotFound();
        }
    }

    #[TestWith(['obat'])]
    #[TestWith(['bhp'])]
    public function test_super_admin_inventory_receipts_work_without_any_depot_and_ignore_stale_depot_input(string $type): void
    {
        $this->freezeTime();
        $actor = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $medicine = $this->medicine($type);

        $this->actingAs($actor)->post(route('stok.persediaan.receive', $medicine), [
            ...$this->receipt(), 'depo_id' => 99999,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('obat_batch', ['obat_id' => $medicine->id, 'depo_id' => null, 'stok' => 5, 'nomor_batch' => 'BATCH-NEW']);
        $this->assertDatabaseHas('stok_mutasi', ['obat_id' => $medicine->id, 'depo_id' => null, 'jumlah' => 5, 'jenis' => 'masuk', 'actor_id' => $actor->id]);
        $this->assertDatabaseHas('obat', ['id' => $medicine->id, 'stok' => 5]);
        $this->assertDatabaseCount('depo_obat', 0);
        $this->get(route('stok.persediaan.show', $medicine))->assertInertia(fn (Assert $page) => $page
            ->where('batches.0.number', 'BATCH-NEW')->missing('depots'));
    }

    #[TestWith(['admin', 'obat'])]
    #[TestWith(['admin', 'bhp'])]
    #[TestWith(['farmasi', 'obat'])]
    #[TestWith(['farmasi', 'bhp'])]
    public function test_assigned_poli_staff_receive_stock_into_own_depot_ignoring_stale_depot_input(string $role, string $type): void
    {
        $this->freezeTime();
        $depot = DepoObat::create(['kode' => 'POLI-UMUM', 'nama' => 'Depo Poli Umum', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depot->id, 'is_active' => true]);
        $actor = User::factory()->create(['role' => $role, 'poliklinik_id' => $role === 'admin' ? $clinic->id : null, 'is_active' => true]);
        if ($role === 'farmasi') {
            Nakes::create(['kode' => 'FARMASI-UMUM', 'nama' => 'Petugas Farmasi', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $actor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        }
        $medicine = $this->medicine($type);

        $this->actingAs($actor)->post(route('stok.persediaan.receive', $medicine), [
            ...$this->receipt(), 'depo_id' => 99999,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('obat_batch', ['obat_id' => $medicine->id, 'depo_id' => $depot->id, 'stok' => 5, 'nomor_batch' => 'BATCH-NEW']);
        $this->assertDatabaseHas('stok_mutasi', ['obat_id' => $medicine->id, 'depo_id' => $depot->id, 'jumlah' => 5, 'jenis' => 'masuk', 'actor_id' => $actor->id]);
        $this->assertDatabaseHas('obat', ['id' => $medicine->id, 'stok' => 5]);
        $this->get(route('stok.persediaan.show', $medicine))->assertInertia(fn (Assert $page) => $page
            ->where('batches.0.number', 'BATCH-NEW')->has('batches', 1)->missing('depots'));
    }

    public function test_quarantined_legacy_batch_can_be_verified_without_selecting_or_losing_its_old_depot(): void
    {
        $this->freezeTime();
        $actor = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $medicine = $this->medicine('bhp');
        $medicine->update(['stok' => 8]);
        $depot = DepoObat::create(['kode' => 'OLD', 'nama' => 'Depo lama', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depot->id, 'is_active' => true]);
        Nakes::create(['kode' => 'FARMASI-UMUM', 'nama' => 'Petugas Farmasi', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $actor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $batch = ObatBatch::factory()->create(['obat_id' => $medicine->id, 'depo_id' => $depot->id, 'stok' => 8, 'status' => 'karantina']);

        $this->actingAs($actor)->post(route('stok.batch.reconcile', $batch), $this->receipt())->assertRedirect()->assertSessionHasNoErrors();

        $this->assertSame('3.00', $batch->fresh()->stok);
        $this->assertDatabaseHas('obat_batch', ['obat_id' => $medicine->id, 'nomor_batch' => 'BATCH-NEW', 'stok' => 5, 'depo_id' => $depot->id, 'status' => 'tersedia']);
        $this->assertDatabaseHas('obat', ['id' => $medicine->id, 'stok' => 8]);
    }

    public function test_depot_transfer_is_disabled_without_changing_stock(): void
    {
        $actor = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $medicine = $this->medicine('obat');
        $medicine->update(['stok' => 5]);
        $batch = ObatBatch::factory()->create(['obat_id' => $medicine->id, 'stok' => 5]);

        $this->actingAs($actor)->post('/stok/batch/'.$batch->id.'/mutasi', ['depo_id' => 123, 'jumlah' => 2, 'alasan' => 'Pindah stok'])->assertNotFound();

        $this->assertSame('5.00', $batch->fresh()->stok);
        $this->assertDatabaseCount('stok_mutasi', 0);
    }

    public function test_clinic_settings_omit_depots_and_laboratory_and_preserve_existing_depot_links(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $depot = DepoObat::create(['kode' => 'OLD', 'nama' => 'Depo lama', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli umum', 'jenis' => 'umum', 'depo_obat_id' => $depot->id, 'is_active' => true]);
        Poliklinik::create(['kode' => 'LAB', 'nama' => 'Laboratorium', 'jenis' => 'lab', 'is_active' => true]);

        $this->actingAs($admin)->get(route('master.poliklinik.index'))->assertInertia(fn (Assert $page) => $page
            ->has('clinics.data', 1)->missing('depots')
            ->where('clinics.data.0.type', 'umum')->missing('clinicTypes'));
        $this->put('/master/poliklinik/'.$clinic->id, ['nama' => 'Poli Umum Klinik'])->assertMethodNotAllowed();
        $this->post('/master/poliklinik', ['kode' => 'LAB-NEW', 'jenis' => 'lab'])->assertMethodNotAllowed();

        $this->assertDatabaseHas('poliklinik', ['id' => $clinic->id, 'nama' => 'Poli umum', 'depo_obat_id' => $depot->id]);
        $this->assertDatabaseMissing('poliklinik', ['kode' => 'LAB-NEW']);
    }

    public function test_doctor_cannot_add_hidden_laboratory_treatment_but_can_record_medical_treatment(): void
    {
        $doctor = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $staff = Nakes::create(['kode' => 'DOK', 'nama' => 'Dokter', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-TEST', 'nama' => 'Pasien']);
        $visit = Kunjungan::create(['no_kunjungan' => 'KNJ-TEST', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'dokter_id' => $staff->id, 'tanggal' => today(), 'status' => 'pemeriksaan']);
        Screening::create(['kunjungan_id' => $visit->id, 'submitted_at' => now()]);
        Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $staff->id]);
        $lab = Tindakan::create(['kode' => 'LAB', 'nama' => 'Tes lama', 'kategori' => 'lab', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $medical = Tindakan::create(['kode' => 'MEDIS', 'nama' => 'Perawatan luka', 'kategori' => 'medis', 'poliklinik_id' => $clinic->id, 'is_active' => true]);

        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), ['tindakan_id' => $lab->id, 'jumlah' => 1])->assertSessionHasErrors(['tindakan_id' => 'Layanan laboratorium tidak tersedia. Pilih tindakan klinik yang aktif.']);
        $this->assertDatabaseCount('tindakan_kunjungan', 0);
        $this->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), ['tindakan_id' => $medical->id, 'jumlah' => 1])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('tindakan_kunjungan', ['kunjungan_id' => $visit->id, 'tindakan_id' => $medical->id]);
    }

    private function medicine(string $type): Obat
    {
        return Obat::create(['kode' => 'ITEM-TEST', 'nama' => 'Item uji', 'jenis' => $type, 'stok' => 0, 'is_active' => true, 'satuan_kecil' => 'pcs']);
    }

    /** @return array{nomor_batch: string, expired_at: string, jumlah: int, sumber: string, referensi: string} */
    private function receipt(): array
    {
        return ['nomor_batch' => 'BATCH-NEW', 'expired_at' => today()->addYear()->toDateString(), 'jumlah' => 5, 'sumber' => 'distribusi', 'referensi' => 'Penerimaan persediaan klinik'];
    }
}
