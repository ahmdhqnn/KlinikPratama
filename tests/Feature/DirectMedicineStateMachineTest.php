<?php

namespace Tests\Feature;

use App\DirectMedicineWorkflowService;
use App\Models\DepoObat;
use App\Models\FarmasiMandiri;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\PharmacyDirectReview;
use App\Models\PharmacyStaffCredential;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class DirectMedicineStateMachineTest extends TestCase
{
    use RefreshDatabase;

    public function test_pharmacist_request_waits_for_doctor_and_handover_uses_fefo(): void
    {
        [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $record = $service->requestByPharmacist($request, $pharmacist, [
            'request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 10,
            'aturan_pakai' => 'Satu tablet sehari',
        ]);
        $this->assertSame(FarmasiMandiri::STATUS_WAITING_VERIFICATION, $record->status);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
        $request->setUserResolver(fn () => $doctor);
        $record = $service->verifyByDoctor($request, $record, $doctor, $doctorNakes->id, [
            'decision' => 'approve', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true,
            'jumlah' => 6, 'aturan_pakai' => 'Dua tablet sehari',
        ]);
        $this->assertSame(FarmasiMandiri::STATUS_READY_TO_DISPENSE, $record->status);
        $this->assertSame(10, $record->adjusted_from['jumlah']);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
        $request->setUserResolver(fn () => $pharmacist);
        $service->handoverByPharmacist($request, $record, $pharmacist, $this->handoverData());
        $this->assertSame(6, (int) $medicine->fresh()->stok);
        $this->assertSame(FarmasiMandiri::STATUS_DISPENSED, $record->fresh()->status);
        $this->assertNotNull($record->fresh()->diserahkan_pada);
        $this->assertDatabaseCount('pharmacy_direct_reviews', 1);
        $handoverAudit = DB::table('clinical_audit_events')->where('action', 'pharmacy.direct_dispensed')->sole();
        $this->assertSame($pharmacist->id, $handoverAudit->actor_id);
        $this->assertSame($patient->id, $handoverAudit->patient_id);
        $this->assertSame($record->id, json_decode($handoverAudit->metadata, true)['record_id']);
        $this->assertSame(0, (int) $medicine->batches()->orderBy('expired_at')->first()->stok);
    }

    public function test_doctor_recommendation_requires_both_checks(): void
    {
        [$request, , $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $request->setUserResolver(fn () => $doctor);
        $service = app(DirectMedicineWorkflowService::class);
        $data = ['pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 2,
            'aturan_pakai' => 'Satu tablet sehari', 'doctor_clinical_checked' => true];
        try {
            $service->recommendByDoctor($request, $doctor, $doctorNakes->id, $data);
            $this->fail('Konseling dokter wajib.');
        } catch (ValidationException) {
            $this->assertDatabaseCount('farmasi_mandiris', 0);
        }
        $record = $service->recommendByDoctor($request, $doctor, $doctorNakes->id,
            [...$data, 'doctor_counseling_given' => true]);
        $this->assertSame(FarmasiMandiri::STATUS_READY_TO_DISPENSE, $record->status);
        $this->assertSame(FarmasiMandiri::INITIATED_BY_DOCTOR, $record->initiated_by_role);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
        $cancelled = $service->cancel($request, $record, $doctor, 'Rencana terapi berubah');
        $this->assertSame(FarmasiMandiri::STATUS_CANCELLED, $cancelled->status);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
    }

    public function test_handover_review_defaults_null_or_blank_recipient_fields(): void
    {
        [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $request->setUserResolver(fn () => $doctor);
        $service = app(DirectMedicineWorkflowService::class);
        $record = $service->recommendByDoctor($request, $doctor, $doctorNakes->id, [
            'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 1,
            'aturan_pakai' => 'Satu tablet sehari', 'doctor_clinical_checked' => true,
            'doctor_counseling_given' => true,
        ]);
        $request->setUserResolver(fn () => $pharmacist);
        $service->handoverByPharmacist($request, $record, $pharmacist, [
            ...$this->handoverData(), 'recipient_name' => null, 'recipient_relationship' => '   ',
        ]);
        $review = PharmacyDirectReview::where('farmasi_mandiri_id', $record->id)->sole()->data['review'];
        $this->assertSame($patient->nama, $review['recipient_name']);
        $this->assertSame('Pasien sendiri', $review['recipient_relationship']);
        $this->assertSame(11, (int) $medicine->fresh()->stok);
    }

    public function test_doctor_verification_does_not_record_adjustment_for_same_quantity_sent_as_string(): void
    {
        [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $record = $service->requestByPharmacist($request, $pharmacist, [
            'request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id,
            'obat_id' => $medicine->id, 'jumlah' => 10, 'aturan_pakai' => 'Satu tablet sehari',
        ]);
        $request->setUserResolver(fn () => $doctor);
        $verified = $service->verifyByDoctor($request, $record, $doctor, $doctorNakes->id, [
            'decision' => 'approve', 'doctor_clinical_checked' => true,
            'doctor_counseling_given' => true, 'jumlah' => '10',
            'aturan_pakai' => 'Satu tablet sehari',
        ]);
        $this->assertSame(10, $verified->jumlah);
        $this->assertNull($verified->adjusted_from);
        $audit = DB::table('clinical_audit_events')->where('action', 'doctor.direct_medicine_approved')->sole();
        $this->assertNull(json_decode($audit->metadata, true)['adjusted_from']);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
    }

    public function test_double_handover_and_stock_drop_are_rejected_without_partial_review(): void
    {
        [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $request->setUserResolver(fn () => $doctor);
        $service = app(DirectMedicineWorkflowService::class);
        $record = $service->recommendByDoctor($request, $doctor, $doctorNakes->id, [
            'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 8,
            'aturan_pakai' => 'Satu tablet sehari', 'doctor_clinical_checked' => true,
            'doctor_counseling_given' => true,
        ]);
        $request->setUserResolver(fn () => $pharmacist);
        $batch = $medicine->batches()->orderBy('expired_at')->first();
        $batch->update(['stok' => 0]);
        $medicine->update(['stok' => 7]);
        try {
            $service->handoverByPharmacist($request, $record, $pharmacist, $this->handoverData());
            $this->fail('Stok tidak cukup.');
        } catch (ValidationException) {
            $this->assertSame(FarmasiMandiri::STATUS_READY_TO_DISPENSE, $record->fresh()->status);
            $this->assertDatabaseCount('pharmacy_direct_reviews', 0);
        }
        $batch->update(['stok' => 5]);
        $medicine->update(['stok' => 12]);
        $service->handoverByPharmacist($request, $record, $pharmacist, $this->handoverData());
        $this->assertSame(4, (int) $medicine->fresh()->stok);
        try {
            $service->handoverByPharmacist($request, $record, $pharmacist, $this->handoverData());
            $this->fail('Penyerahan ganda harus ditolak.');
        } catch (ValidationException) {
            $this->assertSame(4, (int) $medicine->fresh()->stok);
            $this->assertDatabaseCount('pharmacy_direct_reviews', 1);
        }
    }

    public function test_retention_trigger_survives_schema_upgrade(): void
    {
        [$request, $pharmacist, , , $patient, $medicine] = $this->context();
        $record = app(DirectMedicineWorkflowService::class)->requestByPharmacist($request, $pharmacist, [
            'request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 1,
            'aturan_pakai' => 'Satu tablet sehari',
        ]);
        $this->assertDatabaseRejects(fn () => DB::table('farmasi_mandiris')->where('id', $record->id)->delete(), 'Catatan klinis dilindungi');

        $record->forceFill(['status' => FarmasiMandiri::STATUS_DISPENSED, 'petugas_id' => $pharmacist->id, 'diserahkan_pada' => now()])->save();
        $visitLinkMigration = require database_path('migrations/2026_12_17_060000_link_direct_medicine_to_visits.php');
        $migration = require database_path('migrations/2026_12_08_120000_upgrade_farmasi_mandiris_for_two_way_verification.php');
        $visitLinkMigration->down();
        $migration->down();
        $this->assertDatabaseRejects(fn () => DB::table('farmasi_mandiris')->where('id', $record->id)->delete(), 'Catatan klinis dilindungi');
        $migration->up();
        $visitLinkMigration->up();
        $this->assertDatabaseRejects(fn () => DB::table('farmasi_mandiris')->where('id', $record->id)->delete(), 'Catatan klinis dilindungi');
    }

    public function test_request_key_is_idempotent_and_doctor_rejection_and_cancellation_preserve_stock(): void
    {
        [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $data = ['request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id,
            'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari'];
        $first = $service->requestByPharmacist($request, $pharmacist, $data);
        $retry = $service->requestByPharmacist($request, $pharmacist, $data);
        $this->assertSame($first->id, $retry->id);
        $this->assertSame(1, DB::table('clinical_audit_events')->where('action', 'pharmacy.direct_requested')->count());
        $request->setUserResolver(fn () => $doctor);
        $rejected = $service->verifyByDoctor($request, $first, $doctor, $doctorNakes->id,
            ['decision' => 'reject', 'rejection_reason' => 'Alergi obat']);
        $this->assertSame(FarmasiMandiri::STATUS_REJECTED, $rejected->status);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
        $request->setUserResolver(fn () => $pharmacist);
        $another = $service->requestByPharmacist($request, $pharmacist,
            [...$data, 'request_key' => (string) Str::uuid()]);
        $cancelled = $service->cancel($request, $another, $pharmacist, 'Pasien membatalkan');
        $this->assertSame(FarmasiMandiri::STATUS_CANCELLED, $cancelled->status);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
        $audit = DB::table('clinical_audit_events')->where('action', 'direct_medicine.cancelled')->sole();
        $this->assertSame($another->poliklinik_id, $audit->actor_poliklinik_id);
        $this->assertSame($pharmacist->id, $audit->actor_id);
    }

    public function test_request_key_is_required_and_replay_uses_original_even_after_stock_changes(): void
    {
        [$request, $pharmacist, , , $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $data = ['pasien_id' => $patient->id, 'obat_id' => $medicine->id,
            'jumlah' => 10, 'aturan_pakai' => 'Satu tablet sehari'];
        try {
            $service->requestByPharmacist($request, $pharmacist, $data);
            $this->fail('Kunci permintaan wajib.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('request_key', $exception->errors());
        }
        $data['request_key'] = (string) Str::uuid();
        $original = $service->requestByPharmacist($request, $pharmacist, $data);
        $medicine->batches()->update(['expired_at' => today()]);
        $replay = $service->requestByPharmacist($request, $pharmacist,
            array_reverse([...$data, 'pasien_id' => (string) $patient->id,
                'obat_id' => (string) $medicine->id, 'jumlah' => '10',
                'dokter_id' => null, 'catatan' => null], true));
        $this->assertSame($original->id, $replay->id);
        try {
            $service->requestByPharmacist($request, $pharmacist, [...$data, 'jumlah' => 2]);
            $this->fail('Kunci dengan isi berbeda harus konflik.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $this->assertDatabaseCount('farmasi_mandiris', 1);
        $this->assertSame(1, DB::table('clinical_audit_events')->where('action', 'pharmacy.direct_requested')->count());
    }

    public function test_doctor_cancellation_requires_active_account_and_original_active_nakes_assignment(): void
    {
        [$request, , $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $request->setUserResolver(fn () => $doctor);
        $service = app(DirectMedicineWorkflowService::class);
        $record = $service->recommendByDoctor($request, $doctor, $doctorNakes->id, [
            'pasien_id' => $patient->id, 'obat_id' => $medicine->id, 'jumlah' => 2,
            'aturan_pakai' => 'Satu tablet sehari', 'doctor_clinical_checked' => true,
            'doctor_counseling_given' => true,
        ]);
        $doctorNakes->update(['is_active' => false]);
        try {
            $service->cancel($request, $record, $doctor, 'Rencana berubah');
            $this->fail('Penugasan dokter nonaktif harus ditolak.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
        $doctorNakes->update(['is_active' => true]);
        $doctor->update(['is_active' => false]);
        try {
            $service->cancel($request, $record, $doctor, 'Rencana berubah');
            $this->fail('Akun dokter nonaktif harus ditolak.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
        $this->assertSame(FarmasiMandiri::STATUS_READY_TO_DISPENSE, $record->fresh()->status);
    }

    public function test_request_replay_is_rejected_after_pharmacist_moves_clinic_or_clinic_changes_depot(): void
    {
        [$request, $pharmacist, , , $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $data = ['request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id,
            'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari'];
        $record = $service->requestByPharmacist($request, $pharmacist, $data);
        $originalClinic = $pharmacist->nakes()->first()->poliklinik;
        $otherDepot = DepoObat::create(['kode' => 'DM-DEPO-2', 'nama' => 'Depo Lain', 'is_active' => true]);
        $otherClinic = Poliklinik::create(['kode' => 'DM-GIGI', 'nama' => 'Poli Gigi', 'jenis' => 'gigi',
            'depo_obat_id' => $otherDepot->id, 'is_active' => true]);
        $pharmacist->nakes()->update(['poliklinik_id' => $otherClinic->id]);
        try {
            $service->requestByPharmacist($request, $pharmacist, $data);
            $this->fail('Permintaan poli lama tidak boleh diulang dari poli baru.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $pharmacist->nakes()->update(['poliklinik_id' => $originalClinic->id]);
        $originalClinic->update(['depo_obat_id' => $otherDepot->id]);
        try {
            $service->requestByPharmacist($request, $pharmacist, $data);
            $this->fail('Permintaan depo lama tidak boleh diulang dari depo baru.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $this->assertSame($originalClinic->id, $record->fresh()->poliklinik_id);
        $this->assertDatabaseCount('farmasi_mandiris', 1);
        $this->assertSame(1, DB::table('clinical_audit_events')->where('action', 'pharmacy.direct_requested')->count());
    }

    public function test_stale_depot_request_cannot_be_verified_or_handed_over(): void
    {
        [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine] = $this->context();
        $service = app(DirectMedicineWorkflowService::class);
        $record = $service->requestByPharmacist($request, $pharmacist, [
            'request_key' => (string) Str::uuid(), 'pasien_id' => $patient->id,
            'obat_id' => $medicine->id, 'jumlah' => 2, 'aturan_pakai' => 'Satu tablet sehari',
        ]);
        $clinic = $doctorNakes->poliklinik;
        $originalDepotId = $clinic->depo_obat_id;
        $otherDepot = DepoObat::create(['kode' => 'DM-DEPO-3', 'nama' => 'Depo Baru', 'is_active' => true]);
        $clinic->update(['depo_obat_id' => $otherDepot->id]);
        $request->setUserResolver(fn () => $doctor);
        $approval = ['decision' => 'approve', 'doctor_clinical_checked' => true, 'doctor_counseling_given' => true];
        try {
            $service->verifyByDoctor($request, $record, $doctor, $doctorNakes->id, $approval);
            $this->fail('Dokter tidak boleh memverifikasi permintaan dari depo lama.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $this->assertSame(FarmasiMandiri::STATUS_WAITING_VERIFICATION, $record->fresh()->status);
        $clinic->update(['depo_obat_id' => $originalDepotId]);
        $service->verifyByDoctor($request, $record, $doctor, $doctorNakes->id, $approval);
        $clinic->update(['depo_obat_id' => $otherDepot->id]);
        $request->setUserResolver(fn () => $pharmacist);
        try {
            $service->handoverByPharmacist($request, $record, $pharmacist, $this->handoverData());
            $this->fail('Apoteker tidak boleh menyerahkan obat dari depo lama.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $this->assertSame(FarmasiMandiri::STATUS_READY_TO_DISPENSE, $record->fresh()->status);
        $this->assertSame(12, (int) $medicine->fresh()->stok);
        $this->assertDatabaseCount('pharmacy_direct_reviews', 0);
    }

    private function context(): array
    {
        $depo = DepoObat::create(['kode' => 'DM-DEPO', 'nama' => 'Depo Uji', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'DM-UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum',
            'depo_obat_id' => $depo->id, 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        $pharmacyNakes = Nakes::create(['kode' => 'DM-FARMASI', 'nama' => 'Apoteker Uji', 'kategori' => 'medis',
            'jabatan' => 'farmasi', 'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id,
            'no_sip' => 'SIP-UJI', 'no_str' => 'STR-UJI', 'is_active' => true]);
        PharmacyStaffCredential::create(['nakes_id' => $pharmacyNakes->id, 'actor_id' => $pharmacist->id,
            'qualification' => 'apoteker', 'recorded_at' => now(), 'data' => [
                'user_id' => $pharmacist->id, 'sip' => 'SIP-UJI', 'str' => 'STR-UJI',
                'valid_until' => today()->addMonth()->toDateString(),
            ]]);
        $doctor = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctorNakes = Nakes::create(['kode' => 'DM-DOKTER', 'nama' => 'Dokter Uji', 'kategori' => 'medis',
            'jabatan' => 'dokter', 'user_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'DM-RM', 'nama' => 'Pasien Uji']);
        $medicine = Obat::create(['kode' => 'DM-OB', 'nama' => 'Obat Uji', 'satuan_kecil' => 'tablet',
            'stok' => 12, 'jenis' => 'obat', 'is_active' => true, 'boleh_diberikan_langsung' => false]);
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'depo_id' => $depo->id,
            'stok' => 5, 'expired_at' => today()->addMonth()]);
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'depo_id' => $depo->id,
            'stok' => 7, 'expired_at' => today()->addMonths(2)]);
        $request = Request::create('/test', 'POST');
        $request->setUserResolver(fn () => $pharmacist);

        return [$request, $pharmacist, $doctor, $doctorNakes, $patient, $medicine];
    }

    private function handoverData(): array
    {
        return [...$this->syntheticDirectPharmacyReview(), 'recipient_name' => 'Pasien Uji',
            'recipient_relationship' => 'Pasien sendiri'];
    }
}
