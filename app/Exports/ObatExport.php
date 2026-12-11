<?php

namespace App\Exports;

use App\Models\Obat;
use Illuminate\Database\Eloquent\Builder;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;
use Maatwebsite\Excel\Concerns\WithStyles;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class ObatExport extends SafeSpreadsheetValueBinder implements FromQuery, WithHeadings, WithMapping, WithStyles
{
    public function __construct(private ?string $clinicType = null, private ?int $depoId = null) {}

    public function query(): Builder
    {
        return Obat::forClinicType($this->clinicType)->withSum(['batches as depo_stock' => fn ($query) => $query->forDepo($this->depoId)], 'stok')->orderBy('nama')->orderBy('id');
    }

    public function headings(): array
    {
        return [
            'Kode', 'Kode KFA', 'Nama', 'Satuan Besar', 'Satuan Kecil',
            'Konversi', 'Stok Fisik', 'Stok Minimum',
            'Jenis', 'Indikasi', 'Kandungan', 'Pilihan Jumlah',
        ];
    }

    public function map($obat): array
    {
        return array_map(fn ($value) => is_string($value) && preg_match('/^[=+@-]/', $value) ? chr(39).$value : $value, [
            $obat->kode,
            $obat->kode_kfa,
            $obat->nama,
            $obat->satuan_besar,
            $obat->satuan_kecil,
            $obat->konversi_satuan,
            $this->depoId !== null ? (float) $obat->depo_stock : $obat->stok,
            $obat->stok_minimum,
            $obat->jenis,
            $obat->indikasi,
            $obat->kandungan,
            implode(',', $obat->pilihan_jumlah ?? []),
        ]);
    }

    public function styles(Worksheet $sheet): array
    {
        return [
            1 => ['font' => ['bold' => true]],
        ];
    }
}
