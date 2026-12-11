<?php

namespace App\Imports;

use App\Models\Obat;
use App\Rules\PrescriptionQuantities;
use App\Rules\UniqueMedicineName;
use Maatwebsite\Excel\Concerns\SkipsEmptyRows;
use Maatwebsite\Excel\Concerns\ToModel;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Concerns\WithMultipleSheets;
use Maatwebsite\Excel\Concerns\WithValidation;

class ObatImport implements SkipsEmptyRows, ToModel, WithHeadingRow, WithMultipleSheets, WithValidation
{
    public int $count = 0;

    public function sheets(): array
    {
        return [0 => $this];
    }

    public function model(array $row): ?Obat
    {
        $this->count++;

        return new Obat([
            'kode' => $row['kode'],
            'kode_kfa' => $row['kode_kfa'] ?? null,
            'nama' => $row['nama'],
            'satuan_besar' => $row['satuan_besar'] ?? null,
            'satuan_kecil' => $row['satuan_kecil'] ?? null,
            'pilihan_jumlah' => ($row['jenis'] ?? 'obat') === 'obat' ? PrescriptionQuantities::parse($row['pilihan_jumlah'] ?? null) : [],
            'konversi_satuan' => $row['konversi_satuan'] ?? 1,
            'indikasi' => $row['indikasi'] ?? null,
            'kandungan' => $row['kandungan'] ?? null,
            'stok' => 0,
            'stok_minimum' => $row['stok_minimum'] ?? 0,
            'jenis' => $row['jenis'] ?? 'obat',
            'is_active' => true,
        ]);
    }

    public function prepareForValidation(array $data, int $index): array
    {
        if (is_string($data['nama'] ?? null)) {
            $data['nama'] = preg_replace('/\s+/u', ' ', trim($data['nama']));
        }

        return $data;
    }

    public function rules(): array
    {
        return [
            'kode' => ['required', 'string', 'max:30', 'distinct', 'unique:obat,kode'],
            'kode_kfa' => ['nullable', 'string', 'max:30'],
            'nama' => ['required', 'string', 'max:200', 'distinct:ignore_case', new UniqueMedicineName],
            'satuan_besar' => ['nullable', 'string', 'max:50'],
            'satuan_kecil' => ['required', 'string', 'max:50'],
            'pilihan_jumlah' => ['nullable', new PrescriptionQuantities],
            'jenis' => ['nullable', 'in:obat,bhp'],
            'konversi_satuan' => ['nullable', 'numeric', 'min:1'],
            'stok_minimum' => ['nullable', 'integer', 'min:0'],
        ];
    }
}
