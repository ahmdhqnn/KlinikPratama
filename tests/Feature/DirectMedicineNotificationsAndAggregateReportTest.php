<?php

namespace Tests\Feature;

use App\Models\DepoObat;
use App\Models\FarmasiMandiri;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PharmacyStaffCredential;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class DirectMedicineNotificationsAndAggregateReportTest extends TestCase
{
    use RefreshDatabase;

    public function test_doctor_and_pharmacy_queues_only_show_items_in_their_poli(): void
    {
        [$umum, $doctor, $pharmacist, $medicine, $patient] = $this->context('umum');
        [, $otherDoctor, $otherPharmacist] = $this->context('gigi');
        $waiting = $this->record($umum, $medicine, $patient, FarmasiMandiri::STATUS_WAITING_VERIFICATION);

        $this->actingAs($doctor)->get('/dokter')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('doctorQueues.directMedicinePending', 1)->has('doctorQueues.notifications', 1));
        $this->actingAs($otherDoctor)->get('/dokter')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('doctorQueues.directMedicinePending', 0)->has('doctorQueues.notifications', 0));

        $waiting->update(['status' => FarmasiMandiri::STATUS_READY_TO_DISPENSE, 'verified_at' => now()]);
        $this->actingAs($pharmacist)->get('/farmasi/dashboard')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('pharmacyQueues.directMedicineReady', 1)->has('pharmacyQueues.notifications', 1));
        $this->actingAs($otherPharmacist)->get('/farmasi/dashboard')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('pharmacyQueues.directMedicineReady', 0)->has('pharmacyQueues.notifications', 0));
    }

    public function test_admin_report_and_export_are_aggregate_and_scoped_to_own_poli(): void
    {
        [$umum, , , $medicine, $patient] = $this->context('umum');
        [$gigi, , , $otherMedicine, $otherPatient] = $this->context('gigi');
        $this->record($umum, $medicine, $patient, FarmasiMandiri::STATUS_DISPENSED);
        $this->record($gigi, $otherMedicine, $otherPatient, FarmasiMandiri::STATUS_WAITING_VERIFICATION);
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $umum->id]);
        $superAdmin = User::factory()->create(['role' => 'super_admin']);

        $response = $this->actingAs($admin)->get(route('admin.laporan.obat-langsung', ['poli' => 'gigi']));
        $response->assertOk()->assertInertia(fn (Assert $page) => $page
            ->has('statuses', 1)->where('statuses.0.clinic', 'Poli umum')->has('medicines', 1));
        $response->assertDontSee('Pasien Rahasia')->assertDontSee('RAHASIA-RM');
        $download = $this->actingAs($admin)->get(route('admin.laporan.obat-langsung.export', ['poli' => 'gigi']));
        $download->assertOk();
        $exportRows = IOFactory::load($download->baseResponse->getFile()->getPathname())->getActiveSheet()->toArray(null, false, false);
        $this->assertCount(2, $exportRows);
        $this->assertSame('Poli umum', $exportRows[1][0]);
        $this->assertSame('umum', $exportRows[1][1]);
        $this->assertSame($medicine->kode, $exportRows[1][4]);
        $exportText = implode(' ', array_map(fn (array $row): string => implode(' ', $row), $exportRows));
        $this->assertStringNotContainsString('Poli gigi', $exportText);
        $this->assertStringNotContainsString($otherMedicine->kode, $exportText);
        $this->assertStringNotContainsString($patient->nama, $exportText);
        $this->assertStringNotContainsString($patient->no_rm, $exportText);
        $this->assertStringNotContainsString($otherPatient->nama, $exportText);
        $this->assertStringNotContainsString($otherPatient->no_rm, $exportText);

        $response = $this->actingAs($superAdmin)->get(route('admin.laporan.obat-langsung'));
        $response->assertOk()->assertInertia(fn (Assert $page) => $page->has('statuses', 2)->has('medicines', 1));
        $response->assertDontSee('Pasien Rahasia')->assertDontSee('RAHASIA-RM');

        $this->actingAs(User::factory()->create(['role' => 'dokter']))
            ->get(route('admin.laporan.obat-langsung'))->assertForbidden();
    }

    public function test_pharmacy_receives_recent_rejection_even_when_ready_queue_is_full(): void
    {
        [$clinic, , $pharmacist, $medicine, $patient] = $this->context('umum');
        for ($index = 0; $index < 6; $index++) {
            $this->record($clinic, $medicine, $patient, FarmasiMandiri::STATUS_READY_TO_DISPENSE);
        }
        $rejected = $this->record($clinic, $medicine, $patient, FarmasiMandiri::STATUS_REJECTED);
        $rejected->update(['verified_at' => now()]);

        $this->actingAs($pharmacist)->get('/farmasi/dashboard')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('pharmacyQueues.directMedicineReady', 6)
            ->has('pharmacyQueues.notifications', 6)
            ->where('pharmacyQueues.notifications.5.key', 'ditolak:'.$rejected->id)
            ->where('pharmacyQueues.notifications.5.actionLabel', 'Lihat'));
    }

    public function test_same_clinic_and_medicine_names_remain_separate_in_report_and_export(): void
    {
        [$umum, , , $medicine, $patient] = $this->context('umum');
        [$gigi, , , $gigiMedicine, $gigiPatient] = $this->context('gigi');
        $umum->update(['nama' => 'Poli Bersama']);
        $gigi->update(['nama' => 'Poli Bersama']);
        $medicine->update(['nama' => 'Obat Bersama']);
        // Legacy rows may have a missing normalized name despite sharing a display name.
        DB::table('obat')->where('id', $medicine->id)->update(['normalized_name' => null]);
        $gigiMedicine->update(['nama' => 'Obat Bersama']);
        DB::table('obat')->where('id', $gigiMedicine->id)->update(['normalized_name' => null]);
        $secondMedicine = Obat::create(['kode' => 'OB-UMUM-2', 'nama' => 'Obat Bersama', 'satuan_kecil' => 'ampul',
            'stok' => 5, 'jenis' => 'obat', 'is_active' => true]);
        $this->record($umum, $medicine, $patient, FarmasiMandiri::STATUS_DISPENSED);
        $this->record($umum, $secondMedicine, $patient, FarmasiMandiri::STATUS_DISPENSED);
        $this->record($gigi, $gigiMedicine, $gigiPatient, FarmasiMandiri::STATUS_DISPENSED);
        $admin = User::factory()->create(['role' => 'super_admin']);

        $this->actingAs($admin)->get(route('admin.laporan.obat-langsung'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->has('statuses', 2)->has('medicines', 3)
                ->where('statuses.0.total', 2)->where('statuses.1.total', 1)
                ->where('medicines.0.quantity', 2)->where('medicines.1.quantity', 2)->where('medicines.2.quantity', 2));

        $download = $this->actingAs($admin)->get(route('admin.laporan.obat-langsung.export'));
        $download->assertOk();
        $rows = IOFactory::load($download->baseResponse->getFile()->getPathname())->getActiveSheet()->toArray(null, false, false);
        $this->assertCount(4, $rows);
        $this->assertSame(['Poliklinik', 'Jenis poli', 'Sumber', 'Status', 'Kode obat', 'Nama obat', 'Satuan', 'Jumlah catatan', 'Jumlah diserahkan'], $rows[0]);
        $this->assertEqualsCanonicalizing(['OB-UMUM', 'OB-UMUM-2', 'OB-GIGI'], array_column(array_slice($rows, 1), 4));
        $this->assertNotContains('Pasien Rahasia', array_merge(...$rows));
    }

    private function context(string $type): array
    {
        $depo = DepoObat::create(['kode' => 'DP-'.strtoupper($type), 'nama' => 'Depo '.$type, 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'PL-'.strtoupper($type), 'nama' => 'Poli '.$type, 'jenis' => $type,
            'depo_obat_id' => $depo->id, 'is_active' => true]);
        $doctor = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        Nakes::create(['kode' => 'DR-'.strtoupper($type), 'nama' => 'Dokter '.$type, 'kategori' => 'medis', 'jabatan' => 'dokter',
            'user_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $nakes = Nakes::create(['kode' => 'AP-'.strtoupper($type), 'nama' => 'Apoteker '.$type, 'kategori' => 'medis', 'jabatan' => 'farmasi',
            'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id, 'no_sip' => 'SIP-'.$type, 'no_str' => 'STR-'.$type, 'is_active' => true]);
        PharmacyStaffCredential::create(['nakes_id' => $nakes->id, 'actor_id' => $pharmacist->id, 'qualification' => 'apoteker',
            'recorded_at' => now(), 'data' => ['user_id' => $pharmacist->id, 'sip' => 'SIP-'.$type, 'str' => 'STR-'.$type,
                'valid_until' => today()->addMonth()->toDateString()]]);
        $medicine = Obat::create(['kode' => 'OB-'.strtoupper($type), 'nama' => 'Obat '.$type, 'satuan_kecil' => 'tablet',
            'stok' => 5, 'jenis' => 'obat', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RAHASIA-RM-'.$type, 'nama' => 'Pasien Rahasia '.$type]);

        return [$clinic, $doctor, $pharmacist, $medicine, $patient];
    }

    private function record(Poliklinik $clinic, Obat $medicine, Pasien $patient, string $status): FarmasiMandiri
    {
        return FarmasiMandiri::create(['nomor' => 'DM-'.Str::random(20), 'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id, 'depo_id' => $clinic->depo_obat_id, 'obat_id' => $medicine->id,
            'petugas_id' => User::factory()->create()->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari',
            'dasar_pemberian' => 'Uji', 'status' => $status, 'initiated_by_role' => 'farmasi',
            'diserahkan_pada' => $status === FarmasiMandiri::STATUS_DISPENSED ? now() : null]);
    }
}
