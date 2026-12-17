<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class KunjunganPerawat extends Model
{
    protected $table = 'kunjungan_perawat';

    protected $fillable = ['kunjungan_id', 'nakes_id', 'slot', 'assigned_by_user_id', 'assigned_at'];

    protected $casts = ['slot' => 'integer', 'assigned_at' => 'datetime'];

    public function kunjungan(): BelongsTo
    {
        return $this->belongsTo(Kunjungan::class);
    }

    public function nakes(): BelongsTo
    {
        return $this->belongsTo(Nakes::class)->withTrashed();
    }

    public function assignedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_by_user_id');
    }
}
