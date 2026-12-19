<?php

namespace App\Exports;

use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;
use Maatwebsite\Excel\Concerns\WithStrictNullComparison;
use Maatwebsite\Excel\Concerns\WithStyles;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/** Selects only columns already provided by an authorized report export. */
class SelectedColumnsExport extends SafeSpreadsheetValueBinder implements FromQuery, WithHeadings, WithMapping, WithStrictNullComparison, WithStyles
{
    public function __construct(private FromQuery&WithHeadings&WithMapping $source, private array $indexes) {}

    public static function indexesFromRequest(Request $request, array $headings): ?array
    {
        $data = $request->validate([
            'kolom' => ['sometimes', 'array', 'min:1', 'max:'.count($headings)],
            'kolom.*' => ['required', 'integer', Rule::in(array_keys($headings))],
        ]);

        return isset($data['kolom']) ? array_values(array_unique(array_map('intval', $data['kolom']))) : null;
    }

    public static function options(array $headings): array
    {
        return collect($headings)->map(fn (string $label, int $index): array => ['key' => (string) $index, 'label' => $label])->values()->all();
    }

    public function query(): EloquentBuilder|QueryBuilder
    {
        return $this->source->query();
    }

    public function headings(): array
    {
        $headings = $this->source->headings();

        return array_map(fn (int $index): string => $headings[$index], $this->indexes);
    }

    public function map($row): array
    {
        $values = $this->source->map($row);

        return array_map(fn (int $index): mixed => $values[$index], $this->indexes);
    }

    public function styles(Worksheet $sheet): array
    {
        $sheet->freezePane('A2');
        $sheet->setAutoFilter($sheet->calculateWorksheetDimension());

        return [1 => ['font' => ['bold' => true]]];
    }
}
