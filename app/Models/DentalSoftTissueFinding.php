<?php

namespace App\Models;

use App\Models\Concerns\RetainsCancelledClinicalEntries;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DentalSoftTissueFinding extends Model
{
    use RetainsCancelledClinicalEntries;

    protected function clinicalCancellationAttributes(): array
    {
        return ['active_slot' => null];
    }

    protected $fillable = ['kunjungan_id', 'finding_code', 'location', 'notes', 'recorded_by_user_id'];

    /** @return array<string, string> */
    public static function findingLabels(): array
    {
        return [
            'sariawan' => 'Sariawan',
            'lesi_mukosa' => 'Lesi mukosa',
            'radang_gusi' => 'Radang gusi',
            'pembengkakan_gusi' => 'Pembengkakan gusi',
            'perdarahan_gusi' => 'Perdarahan gusi',
            'abses_gusi' => 'Abses gusi',
            'lainnya' => 'Temuan jaringan lunak lainnya',
        ];
    }

    public function kunjungan(): BelongsTo
    {
        return $this->belongsTo(Kunjungan::class);
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }
}
