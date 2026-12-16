<?php

namespace App\Exports;

use App\DateRangeFilter;
use App\DentalCatalog;
use App\DoctorExaminationReport;
use Illuminate\Database\Eloquent\Builder;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;
use Maatwebsite\Excel\Concerns\WithStrictNullComparison;
use Maatwebsite\Excel\Concerns\WithStyles;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class PemeriksaanExport extends SafeSpreadsheetValueBinder implements FromQuery, WithHeadings, WithMapping, WithStrictNullComparison, WithStyles
{
    public function __construct(
        private ?int $doctorId,
        private DateRangeFilter $period,
        private string $search = '',
        private ?string $status = null,
        private ?int $clinicId = null,
    ) {}

    public function query(): Builder
    {
        return (new DoctorExaminationReport)->query($this->doctorId, $this->period, $this->search, $this->status, $this->clinicId)
            ->with(['tindakanKunjungan.tindakan', 'pemeriksaan.clinicalNoteVersions'])
            ->when($this->doctorId === null, fn (Builder $query) => $query->with('pemeriksaan.dokter'));
    }

    public function headings(): array
    {
        $headings = ['Tanggal', 'No. Kunjungan', 'No. RM', 'Pasien', 'Poliklinik', 'Jenis Layanan', 'Status Pemeriksaan', 'Waktu Finalisasi', 'Diagnosis', 'Lokasi Gigi / Rahang', 'Tindakan', 'Tindak Lanjut', 'Kontrol Berikutnya'];

        return $this->doctorId === null ? [...$headings, 'Dokter Pemeriksa'] : $headings;
    }

    public function map($visit): array
    {
        $exam = $visit->pemeriksaan;
        $locations = collect()
            ->merge($exam->diagnosa->map(fn ($d) => DentalCatalog::formatLocation($d->dental_region, $d->tooth_fdi, null, $d->surfaces)))
            ->merge(($visit->tindakanKunjungan ?? collect())->map(fn ($t) => DentalCatalog::formatLocation($t->dental_region, $t->tooth_fdi, $t->tooth_fdis, $t->surfaces, $t->tooth_surfaces)))
            ->filter()
            ->unique()
            ->implode('; ');
        $procedures = ($visit->tindakanKunjungan ?? collect())
            ->map(function ($t): string {
                $name = $t->nama_tindakan ?: $t->nama_tindakan_manual ?: $t->tindakan?->nama ?: 'Tindakan';
                $loc = DentalCatalog::formatLocation($t->dental_region, $t->tooth_fdi, $t->tooth_fdis, $t->surfaces, $t->tooth_surfaces);

                return $loc ? "{$name} ({$loc})" : $name;
            })
            ->implode('; ');
        $followUp = DentalCatalog::followUpLabel($exam->dental_follow_up);
        if ($followUp && filled($exam->dental_follow_up_notes)) {
            $followUp .= ' — '.$exam->dental_follow_up_notes;
        }

        $effectiveDiagnoses = $exam->signed_at && $exam->clinicalNoteVersions->isNotEmpty()
            ? collect($exam->clinicalNoteVersions->sortByDesc('version')->first()->payload['diagnoses'] ?? [])
                ->map(fn (array $d): string => trim((! empty($d['code']) ? $d['code'].' - ' : '').($d['name'] ?? '')))
                ->implode('; ')
            : $exam->diagnosa->map(fn ($diagnosis) => trim(($diagnosis->kode_icd10 ? $diagnosis->kode_icd10.' - ' : '').$diagnosis->nama_diagnosa))->implode('; ');

        return array_map(fn ($value) => is_string($value) && preg_match('/^[=+@-]/', $value) ? chr(39).$value : $value, [
            $visit->tanggal?->format('d/m/Y'), $visit->no_kunjungan, $visit->pasien?->no_rm, $visit->pasien?->nama,
            $visit->poliklinik?->nama, $visit->layananPoli?->nama, $exam->signed_at ? 'Final' : 'Draf', $exam->signed_at?->format('d/m/Y H:i'),
            $effectiveDiagnoses,
            $locations !== '' ? $locations : null,
            $procedures !== '' ? $procedures : null,
            $followUp,
            $exam->kontrol_berikutnya?->format('d/m/Y'),
            ...($this->doctorId === null ? [$exam->dokter?->nama] : []),
        ]);
    }

    public function styles(Worksheet $sheet): array
    {
        return [1 => ['font' => ['bold' => true]]];
    }
}
