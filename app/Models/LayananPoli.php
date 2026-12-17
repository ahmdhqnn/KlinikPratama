<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LayananPoli extends Model
{
    protected $table = 'layanan_poli';

    protected $fillable = ['kode', 'nama', 'deskripsi', 'urutan', 'is_active'];

    protected $casts = ['is_active' => 'boolean', 'urutan' => 'integer'];

    public function poliklinik(): BelongsTo
    {
        return $this->belongsTo(Poliklinik::class);
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('urutan')->orderBy('nama');
    }

    public static function seedDefaults(Poliklinik $clinic): void
    {
        $defaults = match ($clinic->jenis) {
            'umum' => [
                'PU-UMUM' => 'Pemeriksaan Umum & Konsultasi',
                'PU-TIND' => 'Tindakan Medis Ringan',
                'PU-KONTROL' => 'Kontrol & Tindak Lanjut',
                'PU-SURAT' => 'Pemeriksaan & Surat Keterangan Medis',
                'PU-OBAT' => 'Layanan Obat Langsung',
            ],
            'gigi' => [
                'PG-PERIKSA' => 'Pemeriksaan & Konsultasi Gigi',
                'PG-SCALING' => 'Pembersihan Karang Gigi (Scaling)',
                'PG-TAMBAL' => 'Penambalan Gigi',
                'PG-CABUT' => 'Pencabutan Gigi',
                'PG-KONTROL' => 'Kontrol Gigi',
                'PG-OBAT' => 'Layanan Obat Langsung',
            ],
            default => [],
        };

        foreach ($defaults as $code => $name) {
            $clinic->layananPoli()->firstOrCreate(['kode' => $code], [
                'nama' => $name,
                'urutan' => array_search($code, array_keys($defaults), true) + 1,
                'is_active' => true,
            ]);
        }
    }
}
