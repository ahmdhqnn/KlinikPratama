<?php

namespace App\Exports;

use App\DateRangeFilter;
use App\VisitQueryService;
use Illuminate\Database\Eloquent\Builder;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;
use Maatwebsite\Excel\Concerns\WithStrictNullComparison;
use Maatwebsite\Excel\Concerns\WithStyles;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class KunjunganExport extends SafeSpreadsheetValueBinder implements FromQuery, WithHeadings, WithMapping, WithStrictNullComparison, WithStyles
{
    public function __construct(
        private readonly ?string $dari = null,
        private readonly ?string $sampai = null,
        private readonly ?int $clinicId = null,
        private readonly ?string $status = null,
        private readonly ?string $search = null,
        private readonly ?string $date = null,
        private readonly ?int $registrarId = null,
        private readonly ?int $doctorId = null,
        private readonly ?int $serviceId = null,
    ) {}

    public function query(): Builder
    {
        return (new VisitQueryService)->filtered(
            ['poliklinik_id' => $this->clinicId, 'dokter_id' => $this->doctorId, 'layanan_poli_id' => $this->serviceId, 'status' => $this->status, 'search' => $this->search, 'tanggal' => $this->date],
            period: new DateRangeFilter($this->dari, $this->sampai),
        )->when($this->registrarId, fn (Builder $query, int $id) => $query->where('registered_by', $id))
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter'])->latest('tanggal')->latest('id');
    }

    public function headings(): array
    {
        return [
            'No. Kunjungan', 'Tanggal', 'No. RM', 'Nama Pasien', 'Poliklinik', 'Jenis Layanan',
            'Dokter', 'Kategori Peserta', 'Unit Kerja', 'Status', 'Verifikasi Hak Layanan', 'Perkiraan Jam Kedatangan',
        ];
    }

    public function map($kunjungan): array
    {
        return array_map(fn ($value) => is_string($value) && preg_match('/^[=+@-]/', $value) ? chr(39).$value : $value, [
            $kunjungan->no_kunjungan,
            $kunjungan->tanggal->format('d/m/Y'),
            $kunjungan->pasien?->no_rm ?? '-',
            $kunjungan->pasien?->nama ?? '-',
            $kunjungan->poliklinik?->nama ?? '-',
            $kunjungan->layananPoli?->nama ?? '-',
            $kunjungan->dokter?->nama ?? '-',
            $kunjungan->kategori_peserta ?? 'Historis',
            $kunjungan->unit_kerja,
            ucfirst($kunjungan->status),
            $kunjungan->verified_at?->format('d/m/Y H:i'),
            $kunjungan->estimated_arrival_time ? substr($kunjungan->estimated_arrival_time, 0, 5) : null,
        ]);
    }

    public function styles(Worksheet $sheet): array
    {
        return [
            1 => ['font' => ['bold' => true]],
        ];
    }
}
