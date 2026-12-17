<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Poliklinik extends Model
{
    use SoftDeletes;

    protected $table = 'poliklinik';

    protected $fillable = ['kode', 'nama', 'jenis', 'satusehat_org_id', 'depo_obat_id', 'is_active', 'daily_quota', 'quota_mode', 'urgent_override_enabled', 'urgent_reason_required'];

    protected $casts = ['is_active' => 'boolean', 'daily_quota' => 'integer', 'urgent_override_enabled' => 'boolean', 'urgent_reason_required' => 'boolean'];

    public function scopeRegistrable(Builder $query): Builder
    {
        return $query->where('is_active', true)->whereIn('jenis', ['umum', 'gigi']);
    }

    public static function forSeeding(string $type, string $name, string $defaultCode): self
    {
        $matches = self::registrable()->where('jenis', $type)
            ->whereRaw('lower(trim(nama)) = ?', [mb_strtolower(trim($name))])->get();

        if ($matches->count() > 1) {
            throw new \RuntimeException('Tinjau duplikasi poli aktif sebelum seeding: '.$matches->pluck('kode')->join(', '));
        }

        return $matches->first() ?? self::firstOrCreate(
            ['kode' => $defaultCode, 'jenis' => $type, 'is_active' => true],
            ['nama' => $name],
        );
    }

    public function depoObat(): BelongsTo
    {
        return $this->belongsTo(DepoObat::class, 'depo_obat_id');
    }

    public function ruangPoli(): HasMany
    {
        return $this->hasMany(RuangPoli::class);
    }

    public function layananPoli(): HasMany
    {
        return $this->hasMany(LayananPoli::class);
    }

    public function tindakan(): HasMany
    {
        return $this->hasMany(Tindakan::class);
    }

    public function kunjungan(): HasMany
    {
        return $this->hasMany(Kunjungan::class);
    }
}
