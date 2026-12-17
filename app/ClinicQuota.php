<?php

namespace App;

use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Poliklinik;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use LogicException;

class ClinicQuota
{
    public function activeCount(int $clinicId, string $date, ?int $exceptVisitId = null): int
    {
        return Kunjungan::query()->where('poliklinik_id', $clinicId)->whereDate('tanggal', $date)
            ->where('status', '!=', 'batal')->where('kontrol_pending', false)
            ->when($exceptVisitId, fn ($query) => $query->whereKeyNot($exceptVisitId))->count();
    }

    /** Call inside the visit transaction, before writing a new active slot. */
    public function check(Request $request, int $clinicId, string $date, ?Kunjungan $existing = null): ?string
    {
        $request->validate([
            'urgent_registration' => ['sometimes', 'boolean'],
            'urgent_reason' => ['nullable', 'string', 'max:500'],
        ]);
        if (DB::transactionLevel() === 0) {
            throw new LogicException('Pemeriksaan kuota harus berada dalam transaksi pendaftaran.');
        }
        $clinic = Poliklinik::whereKey($clinicId)->lockForUpdate()->firstOrFail();
        $urgent = $request->boolean('urgent_registration');
        $reason = trim((string) $request->input('urgent_reason', ''));
        if ($urgent && LayananPoli::query()->whereKey($request->integer('layanan_poli_id'))
            ->whereIn('kode', ['PU-OBAT', 'PG-OBAT'])->exists()) {
            throw ValidationException::withMessages(['urgent_registration' => 'Layanan Obat Langsung tidak menggunakan kategori operasional urgent.']);
        }
        if ($urgent) {
            abort_unless(in_array($request->user()?->role, ['super_admin', 'admin', 'pendaftaran', 'dokter'], true), 403);
            if ($clinic->urgent_reason_required && $reason === '') {
                throw ValidationException::withMessages(['urgent_reason' => 'Isi alasan singkat untuk penanda urgent.']);
            }
            if (! $existing?->urgent_registration || $existing->urgent_reason !== ($reason ?: null)
                || (int) $existing->poliklinik_id !== $clinicId || $existing->tanggal?->toDateString() !== $date) {
                app(ClinicalAuditRecorder::class)->record($request, 'visit.urgent_marked', $existing?->pasien_id, $existing?->id, [
                    'clinic_id' => $clinicId, 'date' => $date, 'reason' => $reason,
                ]);
            }
        }
        if ($existing && ! $existing->kontrol_pending && $existing->status !== 'batal'
            && (int) $existing->poliklinik_id === $clinicId && $existing->tanggal?->toDateString() === $date) {
            return null;
        }
        $limit = $clinic->daily_quota;
        if ($limit === null || $limit <= 0) {
            return null;
        }
        $count = $this->activeCount($clinicId, $date, $existing?->id);
        if ($count < $limit) {
            return null;
        }
        if ($clinic->quota_mode !== 'lock') {
            app(ClinicalAuditRecorder::class)->record($request, 'clinic_quota.warning', metadata: [
                'clinic_id' => $clinicId, 'date' => $date, 'limit' => $limit, 'active' => $count,
            ]);

            return "Kuota {$clinic->nama} pada {$date} sudah mencapai {$limit} kunjungan. Pendaftaran tetap diizinkan dalam mode peringatan.";
        }
        if ($urgent && $clinic->urgent_override_enabled) {
            app(ClinicalAuditRecorder::class)->record($request, 'clinic_quota.urgent_override', metadata: [
                'clinic_id' => $clinicId, 'date' => $date, 'limit' => $limit, 'active' => $count,
                'reason' => $reason,
            ]);

            return 'Kunjungan urgent melewati kuota poli sesuai pengaturan dan dicatat dalam audit.';
        }

        throw ValidationException::withMessages(['poliklinik_id' => "Kuota {$clinic->nama} pada {$date} sudah penuh. Pilih tanggal atau poli lain, atau gunakan pengecualian urgent jika diizinkan."]);
    }

    public function urgentData(Request $request, ?Kunjungan $existing = null): array
    {
        if ($existing && ! $request->exists('urgent_registration')) {
            return $existing->only(['urgent_registration', 'urgent_reason', 'urgent_marked_by']);
        }

        return $request->boolean('urgent_registration') ? [
            'urgent_registration' => true,
            'urgent_reason' => trim((string) $request->input('urgent_reason')) ?: null,
            'urgent_marked_by' => $request->user()->id,
        ] : ['urgent_registration' => false, 'urgent_reason' => null, 'urgent_marked_by' => null];
    }
}
