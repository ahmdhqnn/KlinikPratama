<?php

namespace Tests\Feature;

use App\Models\DepoObat;
use App\Models\FarmasiMandiri;
use App\Models\Kepesertaan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\PharmacyStaffCredential;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class DokterDirectMedicineFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_doctor_recommends_and_cancels_before_handover(): void
    {
        [$doctor, , $patient, $medicine] = $this->context();
        $this->actingAs($doctor)->get(route('dokter.obat-langsung.create', ['pasien_id' => $patient->id]))
            ->assertInertia(fn (Assert $page) => $page->component('dokter/obat-langsung/form')->where('selectedPatientId', $patient->id));
        $data = $this->recommendation($patient, $medicine);
        $this->post(route('dokter.obat-langsung.store'), [...$data, 'doctor_counseling_given' => false])->assertSessionHasErrors('doctor_counseling_given');
        $this->post(route('dokter.obat-langsung.store'), $data)->assertRedirect(route('dokter.obat-langsung.index'));
        $record = FarmasiMandiri::sole();
        $this->assertSame(FarmasiMandiri::STATUS_READY_TO_DISPENSE, $record->status);
        $this->assertSame(FarmasiMandiri::INITIATED_BY_DOCTOR, $record->initiated_by_role);
        $this->get(route('dokter.obat-langsung.print', $record))->assertNotFound();
        $this->post(route('dokter.obat-langsung.cancel', $record), ['rejection_reason' => 'Terapi pasien berubah'])->assertRedirect();
        $this->assertSame(FarmasiMandiri::STATUS_CANCELLED, $record->fresh()->status);
        $this->post(route('dokter.obat-langsung.cancel', $record), ['rejection_reason' => 'Terapi pasien berubah'])->assertForbidden();
    }

    public function test_doctor_approves_adjusts_and_rejects_pharmacy_requests_only_in_own_clinic(): void
    {
        [$doctor, $pharmacist, $patient, $medicine] = $this->context();
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->pharmacyRequest($patient, $medicine))->assertRedirect();
        $record = FarmasiMandiri::sole();
        $this->actingAs($doctor)->get(route('dokter.obat-langsung.index'))->assertInertia(fn (Assert $page) => $page
            ->component('dokter/obat-langsung/index')->where('stats.waiting', 1)->where('pendingRequests.data.0.id', $record->id));
        $this->post(route('dokter.obat-langsung.verify', $record), ['decision' => 'approve'])->assertSessionHasErrors(['doctor_clinical_checked', 'doctor_counseling_given']);
        $this->post(route('dokter.obat-langsung.verify', $record), ['decision' => 'approve', 'jumlah' => 3, 'aturan_pakai' => 'Tiga tablet sehari', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true])->assertRedirect();
        $this->assertSame(2, $record->fresh()->adjusted_from['jumlah']);
        $this->assertSame(3, $record->fresh()->jumlah);
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->pharmacyRequest($patient, $medicine))->assertRedirect();
        $second = FarmasiMandiri::latest('id')->firstOrFail();
        $this->actingAs($doctor)->post(route('dokter.obat-langsung.verify', $second), ['decision' => 'reject', 'rejection_reason' => 'Alergi terhadap obat'])->assertRedirect();
        $this->assertSame(FarmasiMandiri::STATUS_REJECTED, $second->fresh()->status);
        $otherClinic = $this->clinic('GIGI', 'gigi');
        $otherDoctor = $this->doctor($otherClinic, 'GIGI');
        $this->actingAs($otherDoctor)->post(route('dokter.obat-langsung.verify', $record), ['decision' => 'approve', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true])->assertNotFound();
        $this->get(route('dokter.obat-langsung.print', $record))->assertNotFound();
    }

    public function test_direct_only_patient_profile_is_visible_in_own_clinic_and_hidden_from_admin(): void
    {
        [$doctor, $pharmacist, $patient, $medicine] = $this->context();
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->pharmacyRequest($patient, $medicine))->assertRedirect();
        $this->assertDatabaseCount('kunjungan', 0);
        $this->actingAs($doctor)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat-langsung']))
            ->assertInertia(fn (Assert $page) => $page->component('pelayanan/pasien/show')->has('directRecords', 1)
                ->where('recordUrl', null)
                ->where('directMedicineUrl', route('dokter.obat-langsung.create', ['pasien_id' => $patient->id])));
        $this->get(route('pelayanan.pasien.show', $patient))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/pasien/show')->where('recordUrl', null)->has('menu', 2));
        $this->get(route('pelayanan.pasien.rekam-medis', $patient))->assertForbidden();
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'dokumen']))->assertForbidden();
        $otherDoctor = $this->doctor($this->clinic('GIGI', 'gigi'), 'GIGI');
        $this->actingAs($otherDoctor)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat-langsung']))->assertForbidden();
        foreach (['admin', 'super_admin'] as $role) {
            $admin = User::factory()->create(['role' => $role, 'poliklinik_id' => $doctor->poliklinik_id, 'is_active' => true]);
            $this->actingAs($admin)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat-langsung']))->assertForbidden();
        }
    }

    public function test_doctor_can_print_only_dispensed_records_in_own_clinic(): void
    {
        [$doctor, $pharmacist, $patient, $medicine] = $this->context();
        $this->actingAs($doctor)->post(route('dokter.obat-langsung.store'), $this->recommendation($patient, $medicine))->assertRedirect();
        $record = FarmasiMandiri::sole();
        $this->get(route('dokter.obat-langsung.print', $record))->assertNotFound();
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.handover', $record), [
            'administrative_review' => true, 'pharmaceutical_review' => true, 'clinical_review' => true,
            'recipient_verified' => true, 'counseling_completed' => true,
            'counseling_notes' => 'Pasien memahami dosis dan penyimpanan obat.',
        ])->assertRedirect();
        $this->actingAs($doctor)->get(route('dokter.obat-langsung.print', $record))
            ->assertInertia(fn (Assert $page) => $page->component('farmasi/pemberian-obat/cetak')
                ->where('record.patient', $patient->nama)->where('record.doctor', $doctor->name)
                ->where('record.doctorClinicalChecked', true)->where('backUrl', route('dokter.obat-langsung.index')));
        $otherDoctor = $this->doctor($this->clinic('GIGI', 'gigi'), 'GIGI');
        $this->actingAs($otherDoctor)->get(route('dokter.obat-langsung.print', $record))->assertNotFound();
    }

    public function test_request_addressed_to_another_doctor_in_same_clinic_cannot_be_verified(): void
    {
        [$doctor, $pharmacist, $patient, $medicine] = $this->context();
        $otherDoctor = $this->doctor(Poliklinik::findOrFail($doctor->poliklinik_id), 'SECOND');
        $targetNakesId = Nakes::where('user_id', $otherDoctor->id)->value('id');
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), [
            ...$this->pharmacyRequest($patient, $medicine), 'dokter_id' => $targetNakesId,
        ])->assertRedirect();
        $record = FarmasiMandiri::sole();
        $this->actingAs($doctor)->get(route('dokter.obat-langsung.index'))
            ->assertInertia(fn (Assert $page) => $page->where('stats.waiting', 0)
                ->has('pendingRequests.data', 0)->where('records.data.0.verifyUrl', null));
        $this->post(route('dokter.obat-langsung.verify', $record), [
            'decision' => 'approve', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true,
        ])->assertSessionHasErrors('decision');
        $this->assertSame(FarmasiMandiri::STATUS_WAITING_VERIFICATION, $record->fresh()->status);
        $this->actingAs($otherDoctor)->get(route('dokter.obat-langsung.index'))
            ->assertInertia(fn (Assert $page) => $page->where('stats.waiting', 1)
                ->where('pendingRequests.data.0.verifyUrl', route('dokter.obat-langsung.verify', $record)));
    }

    public function test_doctor_searches_patients_members_and_filters_direct_medicine_history(): void
    {
        [$doctor, $pharmacist, $patient, $medicine] = $this->context();
        $memberWithoutRm = Kepesertaan::create([
            'nama' => 'Pegawai Belum Daftar',
            'nik' => '3171000000000099',
            'nip' => '199201012016011099',
            'kategori' => 'asn',
            'status_kepegawaian' => 'aktif',
            'hak_layanan' => true,
            'unit_kerja' => 'Sekretariat',
            'referensi_bukti' => 'SK-UJI-099',
        ]);
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->pharmacyRequest($patient, $medicine))->assertRedirect();

        $this->actingAs($doctor)->getJson(route('dokter.obat-langsung.patients.search', ['q' => 'DIRECT-RM']))
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $patient->id);
        $this->actingAs($doctor)->getJson(route('dokter.obat-langsung.patients.search', ['q' => '   ']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('q');

        $this->actingAs($doctor)->getJson(route('dokter.obat-langsung.members.search', ['q' => $memberWithoutRm->nip]))
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.patient', null)
            ->assertJsonPath('0.reason', 'Peserta belum memiliki rekam medis. Daftarkan terlebih dahulu melalui Pendaftaran.');

        $this->actingAs($doctor)->get(route('dokter.obat-langsung.index', [
            'search' => 'Obat Uji',
            'status' => FarmasiMandiri::STATUS_WAITING_VERIFICATION,
            'dari' => today()->toDateString(),
            'sampai' => today()->toDateString(),
        ]))->assertInertia(fn (Assert $page) => $page
            ->where('filters.search', 'Obat Uji')
            ->where('filters.status', FarmasiMandiri::STATUS_WAITING_VERIFICATION)
            ->has('records.data', 1));
    }

    public function test_doctor_can_view_filter_and_export_own_direct_medicine_report(): void
    {
        [$doctor, $pharmacist, $patient, $medicine] = $this->context();
        $otherDoctor = $this->doctor(Poliklinik::findOrFail($doctor->poliklinik_id), 'OTHER');

        // Doctor's own recommendation -> dispensed
        $this->actingAs($doctor)->post(route('dokter.obat-langsung.store'), $this->recommendation($patient, $medicine))->assertRedirect();
        $dispensed = FarmasiMandiri::latest('id')->firstOrFail();
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.handover', $dispensed), [
            'administrative_review' => true, 'pharmaceutical_review' => true, 'clinical_review' => true,
            'recipient_verified' => true, 'counseling_completed' => true,
            'counseling_notes' => 'Pasien memahami dosis dan penyimpanan obat.',
        ])->assertRedirect();

        // Pharmacist request still waiting verification (must NOT appear in doctor's completed/decided report)
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->pharmacyRequest($patient, $medicine))->assertRedirect();

        // Another doctor's recommendation in same clinic (must NOT appear in $doctor's personal report)
        $this->actingAs($otherDoctor)->post(route('dokter.obat-langsung.store'), $this->recommendation($patient, $medicine))->assertRedirect();

        $this->actingAs($doctor)->get(route('dokter.laporan.obat-langsung'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('dokter/obat-langsung/laporan')
                ->where('stats.total', 1)
                ->where('stats.dispensed', 1)
                ->where('stats.patients', 1)
                ->where('stats.items', 1)
                ->has('rows.data', 1)
                ->where('rows.data.0.number', $dispensed->nomor)
                ->where('rows.data.0.source', 'Rekomendasi dokter')
                ->where('rows.data.0.printUrl', route('dokter.obat-langsung.print', [$dispensed, 'asal' => 'laporan'])));

        $this->actingAs($doctor)->get(route('dokter.obat-langsung.print', [$dispensed, 'asal' => 'laporan']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('farmasi/pemberian-obat/cetak')
                ->where('backUrl', route('dokter.laporan.obat-langsung')));

        $this->actingAs($doctor)->get(route('dokter.laporan.obat-langsung', [
            'status' => FarmasiMandiri::STATUS_REJECTED,
        ]))->assertInertia(fn (Assert $page) => $page->where('stats.total', 0)->has('rows.data', 0));

        $this->actingAs($doctor)->get(route('dokter.laporan.obat-langsung.export'))->assertDownload();

        $verifiedAt = today()->subDay()->setTime(23, 55);
        $dispensed->forceFill(['verified_at' => $verifiedAt, 'diserahkan_pada' => today()->setTime(0, 5)])->save();
        $this->actingAs($doctor)->get(route('dokter.laporan.obat-langsung', [
            'dari' => $verifiedAt->toDateString(), 'sampai' => $verifiedAt->toDateString(),
        ]))->assertInertia(fn (Assert $page) => $page
            ->where('stats.total', 1)
            ->where('rows.data.0.date', $verifiedAt->format('d/m/Y H:i')));
        $this->actingAs($doctor)->get(route('dokter.laporan.obat-langsung', [
            'dari' => today()->toDateString(), 'sampai' => today()->toDateString(),
        ]))->assertInertia(fn (Assert $page) => $page->where('stats.total', 0));
    }

    private function context(): array
    {
        $clinic = $this->clinic('UMUM', 'umum');
        $doctor = $this->doctor($clinic, 'UMUM');
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $nakes = Nakes::create(['kode' => 'DIRECT-FARM', 'nama' => 'Apoteker Uji', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id, 'no_sip' => 'SIP-UJI', 'no_str' => 'STR-UJI', 'is_active' => true]);
        PharmacyStaffCredential::create(['nakes_id' => $nakes->id, 'actor_id' => $pharmacist->id, 'qualification' => 'apoteker', 'recorded_at' => now(), 'data' => ['user_id' => $pharmacist->id, 'sip' => 'SIP-UJI', 'str' => 'STR-UJI', 'valid_until' => today()->addMonth()->toDateString()]]);
        $patient = Pasien::create(['no_rm' => 'DIRECT-RM', 'nama' => 'Pasien Uji']);
        $medicine = Obat::create(['kode' => 'DIRECT-OB', 'nama' => 'Obat Uji', 'satuan_kecil' => 'tablet', 'stok' => 8, 'jenis' => 'obat', 'is_active' => true]);
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'depo_id' => $clinic->depo_obat_id, 'stok' => 8, 'expired_at' => today()->addMonth()]);

        return [$doctor, $pharmacist, $patient, $medicine];
    }

    private function clinic(string $code, string $type): Poliklinik
    {
        $depo = DepoObat::create(['kode' => 'DIRECT-DEPO-'.$code, 'nama' => 'Depo '.$code, 'is_active' => true]);

        return Poliklinik::create(['kode' => 'DIRECT-'.$code, 'nama' => 'Poli '.$code, 'jenis' => $type, 'depo_obat_id' => $depo->id, 'is_active' => true]);
    }

    private function doctor(Poliklinik $clinic, string $code): User
    {
        $doctor = User::factory()->create(['role' => 'dokter', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        Nakes::create(['kode' => 'DIRECT-DOC-'.$code, 'nama' => 'Dokter '.$code, 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);

        return $doctor;
    }

    private function recommendation(Pasien $patient, Obat $medicine): array
    {
        return ['pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true];
    }

    private function pharmacyRequest(Pasien $patient, Obat $medicine): array
    {
        return ['request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari'];
    }
}
