<?php

namespace Tests\Feature;

use App\DirectMedicineWorkflowService;
use App\Models\DepoObat;
use App\Models\FarmasiMandiri;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\PharmacyStaffCredential;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class FarmasiDirectMedicineFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_registered_direct_visit_uses_doctor_medicine_queue_then_pharmacist_handover(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $visit = $this->directVisit($doctorNakes, $patient);

        $this->actingAs($doctor)->get(route('dokter.obat-langsung.index'))
            ->assertInertia(fn (Assert $page) => $page->where('directVisits.total', 1));
        $this->get(route('dokter.obat-langsung.create', ['kunjungan_id' => $visit->id]))
            ->assertInertia(fn (Assert $page) => $page->where('visit.id', $visit->id)
                ->where('initialPatient.id', $patient->id));
        $this->get(route('pelayanan.pasien.show', $patient))
            ->assertInertia(fn (Assert $page) => $page->where('directMedicineUrl', route('dokter.obat-langsung.create', ['kunjungan_id' => $visit->id])));
        $recommendation = [
            'request_key' => (string) Str::uuid(),
            'kunjungan_id' => $visit->id, 'pasien_id' => $patient->id,
            'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari',
            'doctor_notes' => 'Obat diberikan sesuai indikasi setelah penilaian klinis.',
            'doctor_clinical_checked' => true, 'doctor_counseling_given' => true,
        ];
        $this->post(route('dokter.obat-langsung.store'), $recommendation)->assertSessionHasNoErrors();
        $this->post(route('dokter.obat-langsung.store'), $recommendation)->assertSessionHasNoErrors();

        $record = FarmasiMandiri::sole();
        $this->assertSame($visit->id, $record->kunjungan_id);
        $this->assertSame('farmasi', $visit->fresh()->status);
        $this->assertSame('recommended', $visit->fresh()->direct_medicine_decision);
        $this->assertNull($visit->fresh()->pemeriksaan);
        $this->get(route('pelayanan.pasien.show', $patient))
            ->assertInertia(fn (Assert $page) => $page->where('directMedicineUrl', route('dokter.obat-langsung.index')));
        $this->get(route('pelayanan.pasien.rekam-medis', $patient))
            ->assertInertia(fn (Assert $page) => $page->where('visits.0.directMedicine.medicine', 'Obat Uji'));

        $this->actingAs($pharmacist)->get(route('pelayanan.farmasi.index'))
            ->assertInertia(fn (Assert $page) => $page->where('todayVisits.total', 0));
        $this->get(route('pelayanan.farmasi.show', $visit))->assertNotFound();
        $this->post(route('farmasi.pemberian-obat.handover', $record), $this->handoverData())
            ->assertSessionHasNoErrors();
        $this->assertSame('selesai', $visit->fresh()->status);
        $this->assertNotNull($visit->fresh()->finished_at);
        $this->assertSame(6, (int) $medicine->fresh()->stok);
        $this->assertDatabaseHas('clinical_audit_events', [
            'action' => 'pharmacy.direct_dispensed', 'kunjungan_id' => $visit->id,
        ]);
    }

    public function test_registered_direct_visit_rejects_wrong_patient_and_can_be_reassessed_after_cancellation(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $visit = $this->directVisit($doctorNakes, $patient);
        $otherPatient = Pasien::create(['no_rm' => 'FLOW-OTHER', 'nama' => 'Pasien Lain']);
        $payload = [
            'kunjungan_id' => $visit->id, 'pasien_id' => $patient->id,
            'obat_id' => $medicine->id, 'jumlah' => 1, 'aturan_pakai' => 'Satu tablet sehari',
            'doctor_notes' => 'Sesuai indikasi setelah asesmen dokter.',
            'doctor_clinical_checked' => true, 'doctor_counseling_given' => true,
        ];

        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->requestData($patient, $medicine))
            ->assertSessionHasErrors('pasien_id');
        $this->actingAs($doctor)->post(route('dokter.obat-langsung.store'), collect($payload)->except('kunjungan_id')->all())
            ->assertSessionHasErrors('pasien_id');
        $this->actingAs($doctor)->post(route('dokter.obat-langsung.store'), [
            ...$payload, 'pasien_id' => $otherPatient->id,
        ])->assertForbidden();
        $this->post(route('dokter.obat-langsung.store'), [...$payload, 'doctor_notes' => ''])
            ->assertSessionHasErrors('doctor_notes');
        $this->post(route('dokter.obat-langsung.store'), $payload)->assertSessionHasNoErrors();
        $record = FarmasiMandiri::sole();
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.cancel', $record), [
            'rejection_reason' => 'Rekomendasi perlu diperbarui dokter.',
        ])->assertSessionHasNoErrors();
        $this->assertSame('pemeriksaan', $visit->fresh()->status);
        $this->assertNull($visit->fresh()->direct_medicine_decision);
        $this->actingAs($doctor)->post(route('dokter.obat-langsung.store'), $payload)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('farmasi_mandiris', 2);
        $this->assertSame('farmasi', $visit->fresh()->status);
    }

    public function test_request_waits_without_stock_movement_and_cannot_print_or_handover(): void
    {
        [$pharmacist, , , $patient, $medicine] = $this->context();
        $this->actingAs($pharmacist)->get(route('farmasi.pemberian-obat.create'))->assertInertia(fn (Assert $page) => $page
            ->component('farmasi/pemberian-obat/form')->where('medicines.0.name', 'Obat Uji'));
        $this->post(route('farmasi.pemberian-obat.store'), $this->requestData($patient, $medicine))
            ->assertRedirect(route('farmasi.pemberian-obat.index'));
        $record = FarmasiMandiri::sole();
        $this->assertSame(FarmasiMandiri::STATUS_WAITING_VERIFICATION, $record->status);
        $this->assertSame(8, (int) $medicine->fresh()->stok);
        $this->assertDatabaseCount('pharmacy_direct_reviews', 0);
        $this->get(route('farmasi.pemberian-obat.cetak', $record))->assertNotFound();
        $this->get(route('farmasi.pemberian-obat.handover.form', $record))->assertNotFound();
        $this->get(route('farmasi.laporan.pemberian-langsung'))->assertInertia(fn (Assert $page) => $page->where('stats.total', 0));
        $this->get(route('farmasi.pasien'))->assertInertia(fn (Assert $page) => $page->has('directRecords', 0));
    }

    public function test_verified_handover_deducts_stock_once_and_prints_doctor_details(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $record = $this->requestAndApprove($pharmacist, $doctor, $doctorNakes, $patient, $medicine);
        $this->actingAs($pharmacist)->get(route('farmasi.pemberian-obat.handover.form', $record))
            ->assertInertia(fn (Assert $page) => $page->component('farmasi/pemberian-obat/serahkan')
                ->where('record.doctor', $doctor->name)->where('record.doctorClinicalChecked', true));
        $this->post(route('farmasi.pemberian-obat.handover', $record), $this->handoverData())
            ->assertRedirect(route('farmasi.pemberian-obat.index'));
        $this->assertSame(6, (int) $medicine->fresh()->stok);
        $this->assertDatabaseCount('pharmacy_direct_reviews', 1);
        $this->post(route('farmasi.pemberian-obat.handover', $record), $this->handoverData())->assertSessionHasErrors('status');
        $this->assertSame(6, (int) $medicine->fresh()->stok);
        $this->assertDatabaseCount('pharmacy_direct_reviews', 1);
        $this->get(route('farmasi.pemberian-obat.cetak', $record))->assertInertia(fn (Assert $page) => $page
            ->where('record.doctor', $doctor->name)->where('record.doctorClinicalChecked', true)
            ->where('record.source', 'Permintaan apoteker'));
        $this->get(route('farmasi.laporan.pemberian-langsung'))->assertInertia(fn (Assert $page) => $page
            ->where('stats.total', 1)->where('rows.data.0.doctor', $doctor->name));
        $this->get(route('farmasi.laporan.pemberian-langsung.export'))->assertDownload();
    }

    public function test_handover_accepts_empty_additional_notes_but_still_requires_all_reviews(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $record = $this->requestAndApprove($pharmacist, $doctor, $doctorNakes, $patient, $medicine);
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.handover', $record), [
            ...$this->handoverData(), 'clinical_review' => false, 'counseling_notes' => '',
        ])->assertSessionHasErrors('clinical_review');
        $this->assertSame(8, (int) $medicine->fresh()->stok);
        $this->post(route('farmasi.pemberian-obat.handover', $record), [
            ...$this->handoverData(), 'counseling_notes' => '',
        ])->assertSessionHasNoErrors();
        $this->assertSame(6, (int) $medicine->fresh()->stok);
    }

    public function test_cancellation_and_changed_medicine_classification_prevent_handover(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $record = $this->requestAndApprove($pharmacist, $doctor, $doctorNakes, $patient, $medicine);
        $medicine->update(['nama' => 'Obat Uji (gigi)']);
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.handover', $record), $this->handoverData())
            ->assertSessionHasErrors('obat_id');
        $this->assertDatabaseCount('pharmacy_direct_reviews', 0);
        $this->assertSame(8, (int) $medicine->fresh()->stok);
        $this->post(route('farmasi.pemberian-obat.cancel', $record), ['rejection_reason' => 'Terapi berubah'])
            ->assertRedirect(route('farmasi.pemberian-obat.index'));
        $this->assertSame(FarmasiMandiri::STATUS_CANCELLED, $record->fresh()->status);
        $this->get(route('farmasi.laporan.pemberian-langsung'))->assertInertia(fn (Assert $page) => $page->where('stats.total', 0));
    }

    public function test_report_and_patient_history_only_include_dispensed_records_across_all_statuses(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $request = Request::create('/test', 'POST');
        $request->setUserResolver(fn () => $pharmacist);
        $waiting = $service->requestByPharmacist($request, $pharmacist, $this->requestData($patient, $medicine));
        $ready = $service->requestByPharmacist($request, $pharmacist, $this->requestData($patient, $medicine));
        $rejected = $service->requestByPharmacist($request, $pharmacist, $this->requestData($patient, $medicine));
        $cancelled = $service->requestByPharmacist($request, $pharmacist, $this->requestData($patient, $medicine));
        $dispensed = $service->requestByPharmacist($request, $pharmacist, $this->requestData($patient, $medicine));
        $service->cancel($request, $cancelled, $pharmacist, 'Terapi berubah');
        $request->setUserResolver(fn () => $doctor);
        foreach ([$ready, $dispensed] as $record) {
            $service->verifyByDoctor($request, $record, $doctor, $doctorNakes->id, ['decision' => 'approve', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true]);
        }
        $service->verifyByDoctor($request, $rejected, $doctor, $doctorNakes->id, ['decision' => 'reject', 'rejection_reason' => 'Tidak sesuai indikasi']);
        $request->setUserResolver(fn () => $pharmacist);
        $service->handoverByPharmacist($request, $dispensed, $pharmacist, $this->handoverData());
        $this->actingAs($pharmacist)->get(route('farmasi.pemberian-obat.index'))->assertInertia(fn (Assert $page) => $page
            ->where('stats.ready', 1)->where('stats.waiting', 1)->where('stats.allDispensed', 1));
        $this->get(route('farmasi.laporan.pemberian-langsung'))->assertInertia(fn (Assert $page) => $page
            ->where('stats.total', 1)->has('rows.data', 1)->where('rows.data.0.number', $dispensed->nomor));
        $this->get(route('farmasi.pasien'))->assertInertia(fn (Assert $page) => $page
            ->has('directRecords', 1)->where('directRecords.0.number', $dispensed->nomor));
        $this->get(route('farmasi.pemberian-obat.cetak', $waiting))->assertNotFound();
        $this->get(route('farmasi.pemberian-obat.cetak', $ready))->assertNotFound();
        $this->get(route('farmasi.pemberian-obat.cetak', $rejected))->assertNotFound();
        $this->get(route('farmasi.pemberian-obat.cetak', $cancelled))->assertNotFound();
    }

    public function test_target_doctor_requires_active_linked_doctor_account(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $orphan = Nakes::create(['kode' => 'FLOW-ORPHAN', 'nama' => 'Dokter Tanpa Akun', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $doctorNakes->poliklinik_id, 'is_active' => true]);
        $inactiveAccount = User::factory()->create(['role' => 'dokter', 'is_active' => false, 'poliklinik_id' => $doctorNakes->poliklinik_id]);
        $inactive = Nakes::create(['kode' => 'FLOW-INACTIVE', 'nama' => 'Dokter Nonaktif', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $inactiveAccount->id, 'poliklinik_id' => $doctorNakes->poliklinik_id, 'is_active' => true]);
        $wrongRoleAccount = User::factory()->create(['role' => 'perawat', 'is_active' => true, 'poliklinik_id' => $doctorNakes->poliklinik_id]);
        $wrongRole = Nakes::create(['kode' => 'FLOW-WRONG', 'nama' => 'Akun Bukan Dokter', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $wrongRoleAccount->id, 'poliklinik_id' => $doctorNakes->poliklinik_id, 'is_active' => true]);
        $this->actingAs($pharmacist)->get(route('farmasi.pemberian-obat.create'))->assertInertia(fn (Assert $page) => $page
            ->has('doctors', 1)->where('doctors.0.id', $doctorNakes->id));
        foreach ([$orphan, $inactive, $wrongRole] as $invalidDoctor) {
            $this->post(route('farmasi.pemberian-obat.store'), [...$this->requestData($patient, $medicine), 'dokter_id' => $invalidDoctor->id])->assertForbidden();
        }
        $this->assertDatabaseCount('farmasi_mandiris', 0);
        $this->post(route('farmasi.pemberian-obat.store'), [...$this->requestData($patient, $medicine), 'dokter_id' => $doctorNakes->id])->assertRedirect();
        $this->assertSame($doctorNakes->id, FarmasiMandiri::sole()->dokter_id);
    }

    public function test_ttk_can_view_queue_but_has_no_direct_medicine_actions(): void
    {
        [$pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $record = $this->requestAndApprove($pharmacist, $doctor, $doctorNakes, $patient, $medicine);
        $credential = PharmacyStaffCredential::query()->latest('id')->firstOrFail();
        PharmacyStaffCredential::create(['nakes_id' => $credential->nakes_id, 'actor_id' => $pharmacist->id,
            'qualification' => 'ttk', 'recorded_at' => now(), 'data' => $credential->data]);
        $this->actingAs($pharmacist)->get(route('farmasi.pemberian-obat.index'))->assertInertia(fn (Assert $page) => $page
            ->where('canManageDirectMedicine', false)->where('readyRecords.data.0.handoverUrl', null)
            ->where('readyRecords.data.0.cancelUrl', null));
        $this->get(route('farmasi.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('canManageDirectMedicine', false)->where('readyDirectMedicines', 1));
        $this->get(route('farmasi.pemberian-obat.create'))->assertForbidden();
        $this->get(route('farmasi.pemberian-obat.handover.form', $record))->assertForbidden();
        $this->post(route('farmasi.pemberian-obat.handover', $record), $this->handoverData())->assertForbidden();
        $this->post(route('farmasi.pemberian-obat.cancel', $record), ['rejection_reason' => 'Terapi berubah'])->assertForbidden();
        $this->getJson(route('farmasi.pemberian-obat.patients.search', ['q' => 'Pasien']))->assertForbidden();
        $this->getJson(route('farmasi.pemberian-obat.members.search', ['q' => 'Peserta']))->assertForbidden();
    }

    public function test_pharmacist_searches_registered_patients_and_membership_directory(): void
    {
        [$pharmacist, , , $patient] = $this->context();
        $linkedMember = Kepesertaan::create([
            'nama' => 'Peserta Terdaftar RM',
            'nik' => '3171000000000001',
            'nip' => '199001012015011001',
            'kategori' => 'asn',
            'status_kepegawaian' => 'aktif',
            'hak_layanan' => true,
            'unit_kerja' => 'Biro Umum',
            'referensi_bukti' => 'SK-UJI-001',
        ]);
        $patient->update(['kepesertaan_id' => $linkedMember->id, 'nama' => 'Peserta Terdaftar RM', 'nik' => $linkedMember->nik, 'nip' => $linkedMember->nip]);
        Kepesertaan::create([
            'nama' => 'Peserta Tanpa RM',
            'nik' => '3171000000000002',
            'nip' => '199001012015011002',
            'kategori' => 'asn',
            'status_kepegawaian' => 'aktif',
            'hak_layanan' => true,
            'unit_kerja' => 'Biro Hukum',
            'referensi_bukti' => 'SK-UJI-002',
        ]);

        $this->actingAs($pharmacist)->getJson(route('farmasi.pemberian-obat.patients.search', ['q' => 'Terdaftar']))
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $patient->id)
            ->assertJsonPath('0.medicalRecordNumber', 'FLOW-RM')
            ->assertJsonPath('0.unit', 'Biro Umum');

        $this->actingAs($pharmacist)->getJson(route('farmasi.pemberian-obat.members.search', ['q' => 'Peserta']))
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonPath('0.name', 'Peserta Tanpa RM')
            ->assertJsonPath('0.patient', null)
            ->assertJsonPath('0.reason', 'Peserta belum memiliki rekam medis. Daftarkan terlebih dahulu melalui Pendaftaran.')
            ->assertJsonPath('1.name', 'Peserta Terdaftar RM')
            ->assertJsonPath('1.patient.id', $patient->id)
            ->assertJsonPath('1.reason', null);
    }

    private function context(): array
    {
        $depo = DepoObat::create(['kode' => 'FLOW-DEPO', 'nama' => 'Depo Uji', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'FLOW-UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depo->id, 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $pharmacyNakes = Nakes::create(['kode' => 'FLOW-FARMASI', 'nama' => 'Apoteker Uji', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id, 'no_sip' => 'SIP-UJI', 'no_str' => 'STR-UJI', 'is_active' => true]);
        PharmacyStaffCredential::create(['nakes_id' => $pharmacyNakes->id, 'actor_id' => $pharmacist->id, 'qualification' => 'apoteker', 'recorded_at' => now(), 'data' => ['user_id' => $pharmacist->id, 'sip' => 'SIP-UJI', 'str' => 'STR-UJI', 'valid_until' => today()->addMonth()->toDateString()]]);
        $doctor = User::factory()->create(['role' => 'dokter', 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        $doctorNakes = Nakes::create(['kode' => 'FLOW-DOKTER', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'FLOW-RM', 'nama' => 'Pasien Uji']);
        $medicine = Obat::create(['kode' => 'FLOW-OB', 'nama' => 'Obat Uji', 'satuan_kecil' => 'tablet', 'stok' => 8, 'jenis' => 'obat', 'is_active' => true, 'boleh_diberikan_langsung' => false]);
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'depo_id' => $depo->id, 'stok' => 8, 'expired_at' => today()->addMonth()]);

        return [$pharmacist, $doctor, $doctorNakes, $patient, $medicine];
    }

    private function directVisit(Nakes $doctor, Pasien $patient): Kunjungan
    {
        LayananPoli::seedDefaults($doctor->poliklinik);

        return Kunjungan::create([
            'no_kunjungan' => 'KNJ-DIRECT-'.str_pad((string) $patient->id, 4, '0', STR_PAD_LEFT),
            'pasien_id' => $patient->id, 'poliklinik_id' => $doctor->poliklinik_id,
            'layanan_poli_id' => $doctor->poliklinik->layananPoli()->where('kode', 'PU-OBAT')->value('id'),
            'dokter_id' => $doctor->id, 'tanggal' => today(), 'status' => 'pemeriksaan', 'jenis_pasien' => 'lama',
        ]);
    }

    private function requestData(Pasien $patient, Obat $medicine): array
    {
        return ['request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari'];
    }

    private function requestAndApprove(User $pharmacist, User $doctor, Nakes $doctorNakes, Pasien $patient, Obat $medicine): FarmasiMandiri
    {
        $this->actingAs($pharmacist)->post(route('farmasi.pemberian-obat.store'), $this->requestData($patient, $medicine))->assertRedirect();
        $record = FarmasiMandiri::sole();
        $request = Request::create('/test', 'POST');
        $request->setUserResolver(fn () => $doctor);
        app(DirectMedicineWorkflowService::class)->verifyByDoctor($request, $record, $doctor, $doctorNakes->id, ['decision' => 'approve', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true]);

        return $record->fresh();
    }

    private function handoverData(): array
    {
        return ['administrative_review' => true, 'pharmaceutical_review' => true, 'clinical_review' => true, 'recipient_verified' => true, 'counseling_completed' => true, 'counseling_notes' => 'Pasien paham dosis dan penyimpanan.'];
    }
}
