<?php

namespace App\Exports;

use App\Models\Kepesertaan;
use App\Models\Pasien;
use Illuminate\Database\Eloquent\Builder;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;
use Maatwebsite\Excel\Concerns\WithStyles;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class PasienExport extends SafeSpreadsheetValueBinder implements FromQuery, WithHeadings, WithMapping, WithStyles
{
    public const COLUMNS = [
        'no_rm' => 'No. RM', 'nik' => 'NIK', 'nama' => 'Nama', 'tanggal_lahir' => 'Tanggal Lahir',
        'jenis_kelamin' => 'Jenis Kelamin', 'golongan_darah' => 'Golongan Darah', 'alamat' => 'Alamat',
        'telepon' => 'Telepon', 'email' => 'Email', 'agama' => 'Agama',
        'kategori' => 'Kategori Peserta', 'jenis_lainnya' => 'Jenis Peserta Lainnya',
        'nip' => 'NIP', 'unit_kerja' => 'Unit Kerja',
    ];

    public function __construct(private array $filters = [], private ?array $columns = null) {}

    public function query(): Builder
    {
        return Pasien::with('kepesertaan')
            ->when($this->filters['search'] ?? null, fn (Builder $query, string $search) => $query->where(fn (Builder $match) => $match
                ->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")
                ->orWhere('nik', 'like', "%{$search}%")->orWhere('nip', 'like', "%{$search}%")
                ->orWhere('telepon', 'like', "%{$search}%")))
            ->when($this->filters['kategori'] ?? null, fn (Builder $query, string $category) => $query
                ->whereHas('kepesertaan', fn (Builder $members) => $members->whereIn('kategori', Kepesertaan::persistedCategoryKeys($category))))
            ->when($this->filters['jenis_kelamin'] ?? null, fn (Builder $query, string $gender) => $query->where('jenis_kelamin', $gender))
            ->orderBy('no_rm')->orderBy('id');
    }

    public function headings(): array
    {
        return array_map(fn (string $key): string => self::COLUMNS[$key], $this->columns ?? array_keys(self::COLUMNS));
    }

    public function map($pasien): array
    {
        $values = [
            'no_rm' => $pasien->no_rm, 'nik' => $pasien->nik, 'nama' => $pasien->nama,
            'tanggal_lahir' => $pasien->tanggal_lahir?->format('d/m/Y'),
            'jenis_kelamin' => match ($pasien->jenis_kelamin) {
                'L' => 'Laki-laki', 'P' => 'Perempuan', default => null
            },
            'golongan_darah' => $pasien->golongan_darah, 'alamat' => $pasien->alamat,
            'telepon' => $pasien->telepon, 'email' => $pasien->email, 'agama' => $pasien->agama,
            'kategori' => $pasien->kepesertaan?->categoryKey(),
            'jenis_lainnya' => $pasien->kepesertaan?->otherTypeKey(),
            'nip' => $pasien->nip ?? $pasien->kepesertaan?->nip,
            'unit_kerja' => $pasien->kepesertaan?->unit_kerja ?? $pasien->unit_kerja,
        ];

        return array_map(fn (string $key): mixed => $values[$key], $this->columns ?? array_keys(self::COLUMNS));
    }

    public function styles(Worksheet $sheet): array
    {
        return [
            1 => ['font' => ['bold' => true]],
        ];
    }
}
