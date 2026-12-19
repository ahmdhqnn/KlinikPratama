<?php

namespace App\Exports;

use App\DateRangeFilter;
use App\DentalCatalog;
use App\DoctorExaminationReport;
use App\GeneralDiseaseCategory;
use Carbon\Carbon;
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
        private ?string $diseaseCategory = null,
        private ?string $toothFdi = null,
        private ?string $clinicType = null,
    ) {}

    public function query(): Builder
    {
        return (new DoctorExaminationReport)->query($this->doctorId, $this->period, $this->search, $this->status, $this->clinicId, $this->diseaseCategory, $this->toothFdi)
            ->with(['tindakanKunjungan.tindakan', 'pemeriksaan.clinicalNoteVersions'])
            ->when($this->doctorId === null, fn (Builder $query) => $query->with('pemeriksaan.dokter'));
    }

    public function headings(): array
    {
        $headings = ['Tanggal', 'No. Kunjungan', 'No. RM', 'Pasien', 'Poliklinik', 'Jenis Layanan', 'Status Pemeriksaan', 'Waktu Finalisasi', 'Diagnosis',
            ...($this->clinicType !== 'gigi' ? ['Kategori penyakit (Poli Umum)'] : []),
            ...($this->clinicType !== 'umum' ? ['Lokasi Gigi / Rahang'] : []),
            'Tindakan', 'Tindak Lanjut', 'Kontrol Berikutnya'];

        return $this->doctorId === null ? [...$headings, 'Dokter Pemeriksa'] : $headings;
    }

    public function map($visit): array
    {
        $exam = $visit->pemeriksaan;
        $payload = $exam->signed_at && $exam->clinicalNoteVersions->isNotEmpty()
            ? $exam->clinicalNoteVersions->sortByDesc('version')->first()->payload : null;
        $diagnoses = $payload !== null
            ? collect($payload['diagnoses'] ?? [])
            : $exam->diagnosa->map(fn ($diagnosis): array => [
                'code' => $diagnosis->kode_icd10, 'name' => $diagnosis->nama_diagnosa,
                'disease_category' => $diagnosis->disease_category, 'disease_category_other' => $diagnosis->disease_category_other,
                'dental_region' => $diagnosis->dental_region, 'tooth_fdi' => $diagnosis->tooth_fdi, 'surfaces' => $diagnosis->surfaces,
            ]);
        $treatments = $payload !== null
            ? collect($payload['treatments'] ?? [])
            : ($visit->tindakanKunjungan ?? collect())->map(fn ($t): array => [
                'name' => $t->nama_tindakan ?: $t->nama_tindakan_manual ?: $t->tindakan?->nama ?: 'Tindakan',
                'dental_region' => $t->dental_region, 'tooth_fdi' => $t->tooth_fdi, 'tooth_fdis' => $t->tooth_fdis,
                'surfaces' => $t->surfaces, 'tooth_surfaces' => $t->tooth_surfaces,
            ]);
        $locations = collect()
            ->merge($diagnoses->map(fn (array $d) => DentalCatalog::formatLocation($d['dental_region'] ?? null, $d['tooth_fdi'] ?? null, null, $d['surfaces'] ?? null)))
            ->merge($treatments->map(fn (array $t) => DentalCatalog::formatLocation($t['dental_region'] ?? null, $t['tooth_fdi'] ?? null, $t['tooth_fdis'] ?? null, $t['surfaces'] ?? null, $t['tooth_surfaces'] ?? null)))
            ->filter()
            ->unique()
            ->implode('; ');
        $procedures = $treatments
            ->map(function (array $t): string {
                $name = $t['name'] ?? 'Tindakan';
                $loc = DentalCatalog::formatLocation($t['dental_region'] ?? null, $t['tooth_fdi'] ?? null, $t['tooth_fdis'] ?? null, $t['surfaces'] ?? null, $t['tooth_surfaces'] ?? null);

                return $loc ? "{$name} ({$loc})" : $name;
            })
            ->implode('; ');
        $followUp = DentalCatalog::followUpLabel($payload !== null ? ($payload['dental_follow_up'] ?? null) : $exam->dental_follow_up);
        $followUpNotes = $payload !== null ? ($payload['dental_follow_up_notes'] ?? null) : $exam->dental_follow_up_notes;
        $controlDate = $payload !== null ? ($payload['kontrol_berikutnya'] ?? null) : $exam->kontrol_berikutnya?->toDateString();
        if ($followUp && filled($followUpNotes)) {
            $followUp .= ' — '.$followUpNotes;
        }

        $effectiveDiagnoses = $diagnoses->map(fn (array $d): string => trim((! empty($d['code']) ? $d['code'].' - ' : '').($d['name'] ?? '').(GeneralDiseaseCategory::label($d['disease_category'] ?? null, $d['disease_category_other'] ?? null) ? ' [Kategori penyakit: '.GeneralDiseaseCategory::label($d['disease_category'] ?? null, $d['disease_category_other'] ?? null).']' : '')))->implode('; ');
        $categories = $diagnoses->map(fn (array $d) => GeneralDiseaseCategory::label($d['disease_category'] ?? null, $d['disease_category_other'] ?? null))->filter()->unique()->implode('; ');

        return array_map(fn ($value) => is_string($value) && preg_match('/^[=+@-]/', $value) ? chr(39).$value : $value, [
            $visit->tanggal?->format('d/m/Y'), $visit->no_kunjungan, $visit->pasien?->no_rm, $visit->pasien?->nama,
            $visit->poliklinik?->nama, $visit->layananPoli?->nama, $exam->signed_at ? 'Final' : 'Draf', $exam->signed_at?->format('d/m/Y H:i'),
            $effectiveDiagnoses,
            ...($this->clinicType !== 'gigi' ? [$categories !== '' ? $categories : null] : []),
            ...($this->clinicType !== 'umum' ? [$locations !== '' ? $locations : null] : []),
            $procedures !== '' ? $procedures : null,
            $followUp,
            filled($controlDate) ? Carbon::parse($controlDate)->format('d/m/Y') : null,
            ...($this->doctorId === null ? [$exam->dokter?->nama] : []),
        ]);
    }

    public function styles(Worksheet $sheet): array
    {
        return [1 => ['font' => ['bold' => true]]];
    }
}
