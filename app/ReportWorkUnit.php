<?php

namespace App;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;

final class ReportWorkUnit
{
    public const OPTIONS = [
        'SETMEN/STAFSUS/SAM' => 'SETMEN/STAFSUS/SAM',
        'D1' => 'D1', 'D2' => 'D2', 'D3' => 'D3',
        'D4' => 'D4', 'D5' => 'D5', 'LAINNYA' => 'LAINNYA',
    ];

    private const ALIASES = [
        'SETMEN/STAFSUS/SAM' => ['SETMEN', 'STAFSUS', 'SAM', 'SETMEN/STAFSUS/SAM', 'Sekretariat Kementerian', 'Sekretariat Kementerian/Sekretariat Utama'],
        'D1' => ['D1', 'Deputi Bidang Sumber Daya dan Kelembagaan'],
        'D2' => ['D2', 'Deputi Bidang Pengembangan Destinasi dan Infrastruktur'],
        'D3' => ['D3', 'Deputi Bidang Industri dan Investasi'],
        'D4' => ['D4', 'Deputi Bidang Pemasaran'],
        'D5' => ['D5', 'Deputi Produk Wisata dan Penyelenggara Kegiatan ( Event )', 'Deputi Bidang Produk Wisata dan Penyelenggara Kegiatan', 'Deputi Bidang Produk Wisata dan Penyelenggara Kegiatan (Events)', 'Deputi Bidang Pengembangan Penyelenggara Kegiatan (Events)'],
    ];

    public static function apply(Builder|QueryBuilder $query, string $column, string $group): Builder|QueryBuilder
    {
        if ($group === 'LAINNYA') {
            return $query->whereNotNull($column)->where($column, '!=', '')
                ->whereNotIn($column, array_merge(...array_values(self::ALIASES)));
        }

        return $query->whereIn($column, self::ALIASES[$group]);
    }

    public static function options(): array
    {
        return collect(self::OPTIONS)->map(fn (string $label, string $value): array => ['value' => $value, 'label' => $label])->values()->all();
    }
}
