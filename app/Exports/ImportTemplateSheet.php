<?php

namespace App\Exports;

use Maatwebsite\Excel\Concerns\FromArray;
use Maatwebsite\Excel\Concerns\WithColumnFormatting;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithStyles;
use Maatwebsite\Excel\Concerns\WithTitle;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Style\NumberFormat;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class ImportTemplateSheet extends SafeSpreadsheetValueBinder implements FromArray, WithColumnFormatting, WithHeadings, WithStyles, WithTitle
{
    public function __construct(private readonly array $columns, private readonly bool $guide = false) {}

    public function title(): string
    {
        return $this->guide ? 'Panduan' : 'Data';
    }

    public function headings(): array
    {
        return $this->guide ? ['Kolom Excel', 'Nama pada aplikasi', 'Pengisian', 'Contoh (tidak diimpor)'] : array_column($this->columns, 0);
    }

    public function array(): array
    {
        return $this->guide ? [
            ['PETUNJUK', 'Isi lembar Data', 'Pertahankan nama kolom baris 1. Isi mulai baris 2. Hanya lembar pertama yang diimpor; jangan pindahkan Panduan ke depan.', ''],
            ['FORMAT', 'Identitas dan kode', 'Gunakan Teks untuk kode, NIK, NIP, dan tanggal. Jangan gunakan rumus. Contoh di lembar ini bukan data peserta atau katalog resmi.', ''],
            ...$this->columns,
        ] : [];
    }

    public function columnFormats(): array
    {
        $formats = [];
        foreach ($this->headings() as $index => $heading) {
            $column = Coordinate::stringFromColumnIndex($index + 1);
            $formats[$column.':'.$column] = in_array($heading, ['konversi_satuan', 'stok_minimum', 'hak_layanan'], true)
                ? NumberFormat::FORMAT_NUMBER : NumberFormat::FORMAT_TEXT;
        }

        return $formats;
    }

    public function styles(Worksheet $sheet): array
    {
        $sheet->freezePane('A2');
        $sheet->setAutoFilter($sheet->calculateWorksheetDimension());
        foreach ($this->headings() as $index => $heading) {
            $width = $this->guide ? [26, 32, 85, 32][$index] : max(24, mb_strlen($heading) + 4);
            $sheet->getColumnDimension(Coordinate::stringFromColumnIndex($index + 1))->setWidth($width);
        }
        $sheet->getStyle($sheet->calculateWorksheetDimension())->getAlignment()->setWrapText(true)->setVertical('top');
        $sheet->getDefaultRowDimension()->setRowHeight(-1);
        $sheet->getPageSetup()->setOrientation('landscape')->setFitToWidth(1)->setFitToHeight(0)->setRowsToRepeatAtTopByStartAndEnd(1, 1);

        return [1 => ['font' => ['bold' => true], 'fill' => ['fillType' => 'solid', 'color' => ['rgb' => 'E5E7EB']]]];
    }
}
