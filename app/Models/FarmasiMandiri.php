<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FarmasiMandiri extends Model
{
    public const STATUS_WAITING_VERIFICATION = 'menunggu_verifikasi';

    public const STATUS_READY_TO_DISPENSE = 'siap_diserahkan';

    public const STATUS_DISPENSED = 'diserahkan';

    public const STATUS_REJECTED = 'ditolak';

    public const STATUS_CANCELLED = 'dibatalkan';

    public const INITIATED_BY_PHARMACY = 'farmasi';

    public const INITIATED_BY_DOCTOR = 'dokter';

    protected $table = 'farmasi_mandiris';

    protected $fillable = [
        'request_key', 'request_fingerprint', 'nomor', 'pasien_id', 'poliklinik_id', 'depo_id', 'kunjungan_id',
        'obat_id', 'petugas_id', 'jumlah', 'aturan_pakai', 'dasar_pemberian', 'catatan', 'diserahkan_pada',
        'status', 'initiated_by_role', 'requested_by', 'dokter_id', 'verified_by', 'verified_at',
        'doctor_clinical_checked', 'doctor_counseling_given', 'doctor_notes', 'rejection_reason',
        'adjusted_from', 'cancelled_by', 'cancelled_at',
    ];

    protected $casts = [
        'diserahkan_pada' => 'datetime', 'verified_at' => 'datetime', 'cancelled_at' => 'datetime',
        'doctor_clinical_checked' => 'boolean', 'doctor_counseling_given' => 'boolean', 'adjusted_from' => 'array',
    ];

    public function sourceLabel(): string
    {
        return $this->initiated_by_role === self::INITIATED_BY_DOCTOR ? 'Rekomendasi dokter' : 'Permintaan apoteker';
    }

    public function scopeDispensed(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_DISPENSED);
    }

    public function scopeWaitingVerification(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_WAITING_VERIFICATION);
    }

    public function scopeReadyToDispense(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_READY_TO_DISPENSE);
    }

    public function pasien(): BelongsTo
    {
        return $this->belongsTo(Pasien::class)->withTrashed();
    }

    public function kunjungan(): BelongsTo
    {
        return $this->belongsTo(Kunjungan::class);
    }

    public function poliklinik(): BelongsTo
    {
        return $this->belongsTo(Poliklinik::class);
    }

    public function depo(): BelongsTo
    {
        return $this->belongsTo(DepoObat::class, 'depo_id');
    }

    public function scopeForClinic(Builder $query, ?int $poliklinikId): Builder
    {
        return $poliklinikId !== null ? $query->where('poliklinik_id', $poliklinikId) : $query;
    }

    public function obat(): BelongsTo
    {
        return $this->belongsTo(Obat::class);
    }

    public function petugas(): BelongsTo
    {
        return $this->belongsTo(User::class, 'petugas_id');
    }

    public function requestedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function dokter(): BelongsTo
    {
        return $this->belongsTo(Nakes::class, 'dokter_id');
    }

    public function verifiedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
