<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Farmasi extends Model
{
    protected $table = 'farmasi';

    protected $fillable = [
        'kunjungan_id',
        'resep_id',
        'petugas_id',
        'status',
        'prepared_at',
        'recipient_name',
        'recipient_relationship',
        'recipient_verified',
        'counseling_completed',
        'counseling_notes',
        'catatan',
        'dispensed_by',
        'dispensed_at',
    ];

    protected $casts = [
        'prepared_at' => 'datetime',
        'dispensed_at' => 'datetime',
        'recipient_verified' => 'boolean',
        'counseling_completed' => 'boolean',
    ];

    public function kunjungan(): BelongsTo
    {
        return $this->belongsTo(Kunjungan::class);
    }

    public function resep(): BelongsTo
    {
        return $this->belongsTo(Resep::class);
    }

    public function petugas(): BelongsTo
    {
        return $this->belongsTo(Nakes::class, 'petugas_id');
    }

    public function dispensingPharmacist(): BelongsTo
    {
        return $this->belongsTo(User::class, 'dispensed_by');
    }

    public function items(): HasMany
    {
        return $this->hasMany(FarmasiItem::class);
    }
}
