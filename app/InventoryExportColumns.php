<?php

namespace App;

use App\Models\Obat;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class InventoryExportColumns
{
    public const LABELS = [
        'kode' => 'Kode', 'nama' => 'Nama item', 'jenis' => 'Jenis', 'satuan' => 'Satuan',
        'stok_fisik' => 'Stok fisik', 'stok_layak' => 'Stok layak pakai',
        'stok_minimum' => 'Stok minimum', 'status' => 'Status', 'kedaluwarsa' => 'Kedaluwarsa terdekat',
    ];

    public static function fromRequest(Request $request): array
    {
        $data = $request->validate([
            'kolom' => ['sometimes', 'array', 'min:1', 'max:'.count(self::LABELS)],
            'kolom.*' => ['required', 'string', Rule::in(array_keys(self::LABELS))],
        ]);

        return array_values(array_unique($data['kolom'] ?? array_keys(self::LABELS)));
    }

    public static function headings(array $columns): array
    {
        return array_map(fn (string $key): string => self::LABELS[$key], $columns);
    }

    public static function row(Obat $item, ?int $depoId, array $columns): array
    {
        $usable = (float) $item->usable_stock;
        $values = [
            'kode' => $item->kode, 'nama' => $item->nama, 'jenis' => strtoupper($item->jenis),
            'satuan' => $item->satuan_kecil,
            'stok_fisik' => $depoId !== null ? (float) $item->depo_stock : (float) $item->stok,
            'stok_layak' => $usable, 'stok_minimum' => (float) $item->stok_minimum,
            'status' => $usable <= 0 ? 'Habis' : ($usable <= (float) $item->stok_minimum ? 'Kritis' : 'Aman'),
            'kedaluwarsa' => $item->next_expiry,
        ];

        return array_map(fn (string $key): mixed => $values[$key], $columns);
    }
}
