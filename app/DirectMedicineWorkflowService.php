<?php

namespace App;

use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PharmacyDirectReview;
use App\Models\PharmacyStaffCredential;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DirectMedicineWorkflowService
{
    public function __construct(
        private ClinicScopeResolver $clinics,
        private PharmacyStaffAccess $pharmacyStaff,
        private PersediaanRecorder $inventory,
        private ClinicalAuditRecorder $audit,
    ) {}

    public function requestByPharmacist(Request $request, User $pharmacist, array $data): FarmasiMandiri
    {
        $this->assertPharmacist($pharmacist);
        $data = Validator::make($data, [
            'request_key' => ['required', 'uuid'], 'pasien_id' => ['required', 'integer', 'exists:pasien,id'],
            'obat_id' => ['required', 'integer', 'exists:obat,id'], 'jumlah' => ['required', 'integer', 'min:1'],
            'aturan_pakai' => ['required', 'string', 'max:255'], 'dokter_id' => ['nullable', 'integer', 'exists:nakes,id'],
            'catatan' => ['nullable', 'string', 'max:2000'],
        ])->validate();
        $clinicId = $this->clinics->requireClinicId($pharmacist);
        $depoId = $this->requiredDepoId($pharmacist);
        if ($this->hasActiveDirectVisit((int) $data['pasien_id'], $clinicId)) {
            throw ValidationException::withMessages(['pasien_id' => 'Pasien memiliki kunjungan obat langsung aktif. Tunggu rekomendasi dari dokter pada kunjungan tersebut.']);
        }
        $note = isset($data['catatan']) ? trim($data['catatan']) : '';
        $fingerprint = hash('sha256', json_encode([
            'pasien_id' => (int) $data['pasien_id'],
            'obat_id' => (int) $data['obat_id'],
            'jumlah' => (int) $data['jumlah'],
            'aturan_pakai' => $data['aturan_pakai'],
            'dokter_id' => isset($data['dokter_id']) ? (int) $data['dokter_id'] : null,
            'catatan' => $note === '' ? null : $note,
        ], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($request, $pharmacist, $data, $clinicId, $depoId, $fingerprint): FarmasiMandiri {
            $record = FarmasiMandiri::query()->createOrFirst(['request_key' => $data['request_key']], [
                ...$data, 'request_fingerprint' => $fingerprint,
                'nomor' => 'FMD-'.today()->format('Ymd').'-'.Str::ulid(),
                'poliklinik_id' => $clinicId, 'depo_id' => $depoId,
                'status' => FarmasiMandiri::STATUS_WAITING_VERIFICATION,
                'initiated_by_role' => FarmasiMandiri::INITIATED_BY_PHARMACY,
                'requested_by' => $pharmacist->id, 'petugas_id' => null, 'diserahkan_pada' => null,
            ]);
            if (! $record->wasRecentlyCreated) {
                abort_unless($record->requested_by === $pharmacist->id
                    && (int) $record->poliklinik_id === $clinicId
                    && (int) $record->depo_id === $depoId
                    && hash_equals($record->request_fingerprint ?? '', $fingerprint), 409,
                    'Identitas transaksi sudah digunakan untuk data lain.');

                return $record;
            }
            $this->assertMedicineStock($data['obat_id'], $data['jumlah'], $pharmacist, $depoId);
            if (! empty($data['dokter_id'])) {
                $this->assertDoctorNakes((int) $data['dokter_id'], $clinicId);
            }
            $this->audit->record($request, 'pharmacy.direct_requested', $record->pasien_id,
                metadata: ['record_id' => $record->id, 'clinic_id' => $clinicId, 'medicine_id' => $record->obat_id]);

            return $record;
        });
    }

    public function recommendByDoctor(Request $request, User $doctorUser, int $doctorNakesId, array $data): FarmasiMandiri
    {
        $clinicId = $this->assertDoctor($doctorUser, $doctorNakesId);
        $data = Validator::make($data, [
            'request_key' => ['nullable', 'uuid'],
            'kunjungan_id' => ['nullable', 'integer', 'exists:kunjungan,id'],
            'pasien_id' => ['required', 'integer', 'exists:pasien,id'], 'obat_id' => ['required', 'integer', 'exists:obat,id'],
            'jumlah' => ['required', 'integer', 'min:1'], 'aturan_pakai' => ['required', 'string', 'max:255'],
            'doctor_clinical_checked' => ['required', 'accepted'], 'doctor_counseling_given' => ['required', 'accepted'],
            'doctor_notes' => ['nullable', 'string', 'max:2000'],
        ])->validate();
        if (! empty($data['kunjungan_id']) && blank($data['doctor_notes'] ?? null)) {
            throw ValidationException::withMessages(['doctor_notes' => 'Catat indikasi dan rencana singkat untuk kunjungan obat langsung.']);
        }
        if (empty($data['kunjungan_id']) && $this->hasActiveDirectVisit((int) $data['pasien_id'], $clinicId)) {
            throw ValidationException::withMessages(['pasien_id' => 'Pasien memiliki kunjungan obat langsung aktif. Buka asesmen dari antrean Obat langsung.']);
        }
        $depoId = $this->requiredDepoId($doctorUser);
        $requestKey = $data['request_key'] ?? (string) Str::uuid();
        $notes = isset($data['doctor_notes']) ? trim($data['doctor_notes']) : '';
        $fingerprint = hash('sha256', json_encode([
            'kunjungan_id' => $data['kunjungan_id'] ?? null,
            'pasien_id' => (int) $data['pasien_id'],
            'obat_id' => (int) $data['obat_id'],
            'jumlah' => (int) $data['jumlah'],
            'aturan_pakai' => $data['aturan_pakai'],
            'doctor_notes' => $notes === '' ? null : $notes,
        ], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($request, $doctorUser, $doctorNakesId, $data, $clinicId, $depoId, $requestKey, $fingerprint): FarmasiMandiri {
            $existing = FarmasiMandiri::query()->where('request_key', $requestKey)->first();
            if ($existing) {
                abort_unless($existing->requested_by === $doctorUser->id
                    && (int) $existing->poliklinik_id === $clinicId
                    && (int) $existing->depo_id === $depoId
                    && hash_equals($existing->request_fingerprint ?? '', $fingerprint), 409,
                    'Identitas transaksi sudah digunakan untuk data lain.');
                abort_if($existing->status === FarmasiMandiri::STATUS_CANCELLED, 409,
                    'Rekomendasi lama sudah dibatalkan. Muat ulang formulir untuk membuat rekomendasi baru.');

                return $existing;
            }
            $visit = null;
            if (! empty($data['kunjungan_id'])) {
                $visit = Kunjungan::query()->with('layananPoli:id,kode')->lockForUpdate()->findOrFail($data['kunjungan_id']);
                $this->assertDirectVisit($visit, $doctorNakesId, $clinicId, (int) $data['pasien_id']);
                if ($visit->directMedicineRecords()->where('status', '!=', FarmasiMandiri::STATUS_CANCELLED)->exists()) {
                    throw ValidationException::withMessages(['kunjungan_id' => 'Kunjungan ini sudah memiliki rekomendasi obat langsung yang aktif.']);
                }
            }
            $record = FarmasiMandiri::query()->createOrFirst(['request_key' => $requestKey], [
                ...$data,
                'request_fingerprint' => $fingerprint,
                'nomor' => 'FMD-'.today()->format('Ymd').'-'.Str::ulid(),
                'poliklinik_id' => $clinicId, 'depo_id' => $depoId,
                'status' => FarmasiMandiri::STATUS_READY_TO_DISPENSE,
                'initiated_by_role' => FarmasiMandiri::INITIATED_BY_DOCTOR,
                'requested_by' => $doctorUser->id, 'dokter_id' => $doctorNakesId,
                'verified_by' => $doctorUser->id, 'verified_at' => now(),
                'petugas_id' => null, 'diserahkan_pada' => null,
            ]);
            if (! $record->wasRecentlyCreated) {
                abort_unless($record->requested_by === $doctorUser->id
                    && (int) $record->poliklinik_id === $clinicId
                    && (int) $record->depo_id === $depoId
                    && hash_equals($record->request_fingerprint ?? '', $fingerprint), 409,
                    'Identitas transaksi sudah digunakan untuk data lain.');

                return $record;
            }
            $this->assertMedicineStock($data['obat_id'], $data['jumlah'], $doctorUser, $depoId);
            if ($visit) {
                $visit->update([
                    'status' => 'farmasi',
                    'direct_medicine_decision' => 'recommended',
                    'direct_medicine_note' => trim($data['doctor_notes']),
                    'direct_medicine_decided_at' => now(),
                    'direct_medicine_decided_by' => $doctorUser->id,
                ]);
            }
            $this->audit->record($request, 'doctor.direct_medicine_recommended', $record->pasien_id,
                $visit?->id, ['record_id' => $record->id, 'clinic_id' => $clinicId, 'medicine_id' => $record->obat_id]);

            return $record;
        });
    }

    public function closeWithoutMedicine(Request $request, Kunjungan $visit, User $doctorUser, int $doctorNakesId, string $reason): void
    {
        $clinicId = $this->assertDoctor($doctorUser, $doctorNakesId);
        $reason = trim($reason);
        if (mb_strlen($reason) < 10) {
            throw ValidationException::withMessages(['reason' => 'Catat alasan klinis minimal 10 karakter.']);
        }

        DB::transaction(function () use ($request, $visit, $doctorUser, $doctorNakesId, $clinicId, $reason): void {
            $locked = Kunjungan::query()->with('layananPoli:id,kode')->lockForUpdate()->findOrFail($visit->id);
            $this->assertDirectVisit($locked, $doctorNakesId, $clinicId, (int) $locked->pasien_id);
            abort_if($locked->directMedicineRecords()->where('status', '!=', FarmasiMandiri::STATUS_CANCELLED)->exists(), 409,
                'Kunjungan sudah memiliki rekomendasi aktif.');
            $locked->update([
                'status' => 'selesai', 'finished_at' => now(),
                'direct_medicine_decision' => 'no_medicine', 'direct_medicine_note' => $reason,
                'direct_medicine_decided_at' => now(), 'direct_medicine_decided_by' => $doctorUser->id,
            ]);
            $this->audit->record($request, 'doctor.direct_medicine_no_medicine', $locked->pasien_id, $locked->id,
                ['clinic_id' => $clinicId, 'reason' => $reason]);
        });
    }

    private function assertDirectVisit(Kunjungan $visit, int $doctorNakesId, int $clinicId, int $patientId): void
    {
        abort_unless($visit->isDirectMedicine() && (int) $visit->poliklinik_id === $clinicId
            && (int) $visit->pasien_id === $patientId && (int) $visit->dokter_id === $doctorNakesId, 403);
        abort_unless($visit->status === 'pemeriksaan' && ! $visit->tanggal?->isFuture()
            && ! $visit->pemeriksaan()->exists(), 409, 'Kunjungan obat langsung tidak lagi menunggu keputusan dokter.');
    }

    private function hasActiveDirectVisit(int $patientId, int $clinicId): bool
    {
        return Kunjungan::query()->where('pasien_id', $patientId)->where('poliklinik_id', $clinicId)
            ->whereIn('status', ['pemeriksaan', 'farmasi'])->whereDoesntHave('pemeriksaan')
            ->whereHas('layananPoli', fn ($service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))
            ->exists();
    }

    public function verifyByDoctor(Request $request, FarmasiMandiri $record, User $doctorUser, int $doctorNakesId, array $data): FarmasiMandiri
    {
        $clinicId = $this->assertDoctor($doctorUser, $doctorNakesId);
        $data = Validator::make($data, [
            'decision' => ['required', 'in:approve,reject'], 'jumlah' => ['nullable', 'integer', 'min:1'],
            'aturan_pakai' => ['nullable', 'string', 'max:255'],
            'doctor_clinical_checked' => ['required_if:decision,approve', 'accepted_if:decision,approve'],
            'doctor_counseling_given' => ['required_if:decision,approve', 'accepted_if:decision,approve'],
            'doctor_notes' => ['nullable', 'string', 'max:2000'],
            'rejection_reason' => ['required_if:decision,reject', 'nullable', 'string', 'min:5', 'max:2000'],
        ])->validate();

        return DB::transaction(function () use ($request, $record, $doctorUser, $doctorNakesId, $data, $clinicId): FarmasiMandiri {
            $locked = FarmasiMandiri::query()->lockForUpdate()->findOrFail($record->id);
            $this->assertRecordClinic($locked, $clinicId);
            abort_unless((int) $locked->depo_id === $this->requiredDepoId($doctorUser), 409,
                'Depo obat poli telah berubah. Permintaan lama tidak dapat diverifikasi.');
            if ($locked->status !== FarmasiMandiri::STATUS_WAITING_VERIFICATION
                || ($locked->dokter_id !== null && (int) $locked->dokter_id !== $doctorNakesId)) {
                throw ValidationException::withMessages(['decision' => 'Permintaan ini tidak tersedia untuk verifikasi dokter.']);
            }
            $changes = ['dokter_id' => $doctorNakesId, 'verified_by' => $doctorUser->id,
                'verified_at' => now(), 'doctor_notes' => $data['doctor_notes'] ?? null];
            if ($data['decision'] === 'reject') {
                $changes += ['status' => FarmasiMandiri::STATUS_REJECTED,
                    'rejection_reason' => $data['rejection_reason']];
                $action = 'doctor.direct_medicine_rejected';
            } else {
                $quantity = (int) ($data['jumlah'] ?? $locked->jumlah);
                $instructions = $data['aturan_pakai'] ?? $locked->aturan_pakai;
                $this->assertMedicineStock($locked->obat_id, $quantity, $doctorUser, $locked->depo_id);
                if ($quantity !== $locked->jumlah || $instructions !== $locked->aturan_pakai) {
                    $changes['adjusted_from'] = ['jumlah' => $locked->jumlah, 'aturan_pakai' => $locked->aturan_pakai,
                        'adjusted_at' => now()->toIso8601String()];
                }
                $changes += ['status' => FarmasiMandiri::STATUS_READY_TO_DISPENSE, 'jumlah' => $quantity,
                    'aturan_pakai' => $instructions, 'doctor_clinical_checked' => true,
                    'doctor_counseling_given' => true];
                $action = 'doctor.direct_medicine_approved';
            }
            $locked->update($changes);
            $this->audit->record($request, $action, $locked->pasien_id,
                metadata: ['record_id' => $locked->id, 'clinic_id' => $clinicId,
                    'adjusted_from' => $locked->adjusted_from]);

            return $locked;
        });
    }

    public function handoverByPharmacist(Request $request, FarmasiMandiri $record, User $pharmacist, array $data): FarmasiMandiri
    {
        $credential = $this->assertPharmacist($pharmacist);
        $clinicId = $this->clinics->requireClinicId($pharmacist);
        $data = Validator::make($data, [
            'administrative_review' => ['required', 'accepted'], 'pharmaceutical_review' => ['required', 'accepted'],
            'clinical_review' => ['required', 'accepted'], 'recipient_verified' => ['required', 'accepted'],
            'counseling_completed' => ['required', 'accepted'],
            'counseling_notes' => ['nullable', 'string', 'max:2000'],
            'recipient_name' => ['nullable', 'string', 'max:255'],
            'recipient_relationship' => ['nullable', 'string', 'max:255'],
        ])->validate();

        return DB::transaction(function () use ($request, $record, $pharmacist, $credential, $clinicId, $data): FarmasiMandiri {
            $locked = FarmasiMandiri::query()->lockForUpdate()->findOrFail($record->id);
            $this->assertRecordClinic($locked, $clinicId);
            abort_unless((int) $locked->depo_id === $this->requiredDepoId($pharmacist), 409,
                'Depo obat poli telah berubah. Permintaan lama tidak dapat diserahkan.');
            if ($locked->status !== FarmasiMandiri::STATUS_READY_TO_DISPENSE
                || ! $locked->doctor_clinical_checked || ! $locked->doctor_counseling_given || $locked->verified_by === null) {
                throw ValidationException::withMessages(['status' => 'Obat belum siap diserahkan atau sudah diproses.']);
            }
            $patient = Pasien::withTrashed()->findOrFail($locked->pasien_id);
            $medicine = Obat::findOrFail($locked->obat_id);
            if (! $medicine->is_active || $medicine->jenis !== 'obat'
                || ! Obat::query()->whereKey($medicine->id)->forClinicType($this->clinics->clinic($pharmacist)?->jenis)->exists()) {
                throw ValidationException::withMessages(['obat_id' => 'Obat tidak lagi aktif atau sesuai dengan poli.']);
            }
            $recipientName = trim($data['recipient_name'] ?? '');
            $recipientRelationship = trim($data['recipient_relationship'] ?? '');
            $data['recipient_name'] = $recipientName === '' ? $patient->nama : $recipientName;
            $data['recipient_relationship'] = $recipientRelationship === '' ? 'Pasien sendiri' : $recipientRelationship;
            PharmacyDirectReview::create(['farmasi_mandiri_id' => $locked->id, 'credential_id' => $credential->id,
                'actor_id' => $pharmacist->id, 'recorded_at' => now(), 'data' => [
                    'review' => $data,
                    'patient_id' => $patient->id, 'allergy' => app(PatientAllergyHistory::class)->forPatient($patient),
                    'medicine_id' => $medicine->id, 'medicine_name' => $medicine->nama,
                    'quantity' => $locked->jumlah, 'instructions' => $locked->aturan_pakai,
                    'doctor_id' => $locked->dokter_id, 'verified_by' => $locked->verified_by,
                    'verified_at' => $locked->verified_at?->toIso8601String(),
                ]]);
            $this->inventory->issueWithoutVisit($medicine->id, (int) $locked->jumlah, $pharmacist,
                $patient, 'FarmasiMandiri', $locked->id, $locked->depo_id);
            $locked->update(['status' => FarmasiMandiri::STATUS_DISPENSED,
                'petugas_id' => $pharmacist->id, 'diserahkan_pada' => now()]);
            if ($locked->kunjungan_id) {
                $visit = Kunjungan::query()->lockForUpdate()->findOrFail($locked->kunjungan_id);
                abort_unless($visit->status === 'farmasi' && $visit->direct_medicine_decision === 'recommended', 409);
                $visit->update(['status' => 'selesai', 'finished_at' => now()]);
            }
            $this->audit->record($request, 'pharmacy.direct_dispensed', $patient->id, $locked->kunjungan_id,
                ['record_id' => $locked->id, 'clinic_id' => $clinicId, 'medicine_id' => $medicine->id]);

            return $locked;
        });
    }

    public function cancel(Request $request, FarmasiMandiri $record, User $actor, string $reason): FarmasiMandiri
    {
        $reason = trim($reason);
        if (mb_strlen($reason) < 5) {
            throw ValidationException::withMessages(['rejection_reason' => 'Alasan pembatalan minimal 5 karakter.']);
        }
        $clinicId = $this->clinics->requireClinicId($actor);

        return DB::transaction(function () use ($request, $record, $actor, $reason, $clinicId): FarmasiMandiri {
            $locked = FarmasiMandiri::query()->lockForUpdate()->findOrFail($record->id);
            $this->assertRecordClinic($locked, $clinicId);
            $allowed = $actor->role === 'farmasi'
                ? in_array($locked->status, [FarmasiMandiri::STATUS_WAITING_VERIFICATION, FarmasiMandiri::STATUS_READY_TO_DISPENSE], true)
                : $actor->role === 'dokter' && $locked->status === FarmasiMandiri::STATUS_READY_TO_DISPENSE
                    && $locked->initiated_by_role === FarmasiMandiri::INITIATED_BY_DOCTOR
                    && $locked->requested_by === $actor->id;
            abort_unless($allowed, 403);
            if ($actor->role === 'farmasi') {
                $this->assertPharmacist($actor);
            } else {
                $this->assertDoctor($actor, (int) $locked->dokter_id);
            }
            $locked->update(['status' => FarmasiMandiri::STATUS_CANCELLED, 'rejection_reason' => $reason,
                'cancelled_by' => $actor->id, 'cancelled_at' => now()]);
            if ($locked->kunjungan_id) {
                $visit = Kunjungan::query()->lockForUpdate()->findOrFail($locked->kunjungan_id);
                abort_unless($visit->status === 'farmasi', 409);
                $visit->update([
                    'status' => 'pemeriksaan', 'direct_medicine_decision' => null,
                    'direct_medicine_note' => null, 'direct_medicine_decided_at' => null,
                    'direct_medicine_decided_by' => null,
                ]);
            }
            $this->audit->record($request, 'direct_medicine.cancelled', $locked->pasien_id, $locked->kunjungan_id,
                ['record_id' => $locked->id, 'clinic_id' => $clinicId]);

            return $locked;
        });
    }

    private function assertPharmacist(User $user): PharmacyStaffCredential
    {
        $credential = $this->pharmacyStaff->current($user);
        abort_unless($credential?->qualification === 'apoteker', 403);
        $this->clinics->requireClinicId($user);

        return $credential;
    }

    private function assertDoctor(User $user, int $doctorNakesId): int
    {
        abort_unless($user->is_active && $user->role === 'dokter', 403);
        $clinicId = $this->clinics->requireClinicId($user);
        $doctor = $this->assertDoctorNakes($doctorNakesId, $clinicId);
        abort_unless($doctor->user_id === $user->id, 403);

        return $clinicId;
    }

    private function assertDoctorNakes(int $id, int $clinicId): Nakes
    {
        $doctor = Nakes::whereKey($id)->where('jabatan', 'dokter')->where('is_active', true)
            ->where('poliklinik_id', $clinicId)
            ->whereHas('user', fn ($query) => $query->where('role', 'dokter')->where('is_active', true))
            ->first();
        abort_unless($doctor !== null, 403);

        return $doctor;
    }

    private function requiredDepoId(User $user): int
    {
        $depoId = $this->clinics->depoId($user);
        abort_unless($depoId !== null, 403, 'Depo obat poli belum ditetapkan.');

        return $depoId;
    }

    private function assertRecordClinic(FarmasiMandiri $record, int $clinicId): void
    {
        abort_unless((int) $record->poliklinik_id === $clinicId, 404);
    }

    private function assertMedicineStock(int $medicineId, int $quantity, User $actor, int $depoId): void
    {
        $medicine = Obat::query()->whereKey($medicineId)->where('is_active', true)->where('jenis', 'obat')
            ->forClinicType($this->clinics->clinic($actor)?->jenis)->first();
        if (! $medicine || blank($medicine->satuan_kecil)) {
            throw ValidationException::withMessages(['obat_id' => 'Pilih obat aktif sesuai poli dengan satuan master yang lengkap.']);
        }
        $usable = (float) $medicine->batches()->usable()->forDepo($depoId)->sum('stok');
        if ($usable < $quantity) {
            throw ValidationException::withMessages(['jumlah' => 'Stok layak pakai obat tidak mencukupi.']);
        }
    }
}
