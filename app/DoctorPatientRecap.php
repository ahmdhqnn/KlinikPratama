<?php

namespace App;

use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

final class DoctorPatientRecap
{
    public const COLUMNS = [
        'nomor' => 'No.', 'tanggal' => 'Tanggal kunjungan', 'no_kunjungan' => 'No. kunjungan',
        'nama' => 'Nama pasien', 'no_rm' => 'No. RM', 'jenis_kelamin' => 'Jenis kelamin',
        'usia' => 'Usia saat kunjungan', 'status' => 'Status peserta', 'satker' => 'Satker / unit kerja',
        'status_aktif' => 'Status kepegawaian', 'poliklinik' => 'Poliklinik', 'dokter' => 'Dokter pemeriksa',
    ];

    public const DEFAULT_COLUMNS = ['nomor', 'nama', 'no_rm', 'jenis_kelamin', 'usia', 'status', 'satker'];

    public function query(?int $doctorId, ?int $clinicId, DateRangeFilter $period, array $filters): Builder
    {
        $base = $period->apply(Kunjungan::query()
            ->where('status', '!=', 'batal')->where('kontrol_pending', false)
            ->when($doctorId !== null, fn (Builder $query) => $query->where('dokter_id', $doctorId))
            ->when($clinicId !== null, fn (Builder $query) => $query->where('poliklinik_id', $clinicId))
            ->whereHas('pemeriksaan', fn (Builder $query) => $query->whereNotNull('signed_at')
                ->when($doctorId !== null, fn (Builder $exam) => $exam->where('dokter_id', $doctorId)))
            ->when($filters['search'] ?? null, fn (Builder $query, string $search) => $query->where(fn (Builder $match) => $match
                ->where('no_kunjungan', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patient) => $patient->withTrashed()->where(fn (Builder $name) => $name
                    ->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))))
            ->when($filters['jenis_kelamin'] ?? null, fn (Builder $query, string $gender) => $query
                ->whereHas('pasien', fn (Builder $patient) => $patient->withTrashed()->where('jenis_kelamin', $gender)))
            ->when($filters['kategori'] ?? null, fn (Builder $query, string $category) => $query
                ->where(fn (Builder $match) => $match->whereIn('kategori_peserta', Kepesertaan::persistedCategoryKeys($category))
                    ->orWhere(fn (Builder $snapshot) => $snapshot->whereNull('kategori_peserta')
                        ->whereIn('hak_layanan_snapshot->kategori', Kepesertaan::persistedCategoryKeys($category)))))
            ->when($filters['unit_kerja'] ?? null, fn (Builder $query, string $unit) => ReportWorkUnit::apply($query, 'kunjungan.unit_kerja', $unit)));

        if (($filters['granularitas'] ?? 'kunjungan') === 'pasien') {
            $rankedVisits = (clone $base)->reorder()->select('kunjungan.id')
                ->selectRaw('ROW_NUMBER() OVER (PARTITION BY kunjungan.pasien_id ORDER BY kunjungan.tanggal DESC, kunjungan.id DESC) AS visit_rank');
            $latestVisitIds = DB::query()->fromSub($rankedVisits, 'ranked_visits')
                ->where('visit_rank', 1)->select('id');
            $base->whereIn('kunjungan.id', $latestVisitIds);
        }

        return $base->with(['pasien' => fn ($patient) => $patient->withTrashed(), 'poliklinik' => fn ($clinic) => $clinic->withTrashed(), 'dokter'])
            ->latest('tanggal')->latest('id');
    }

    public function row(Kunjungan $visit, int $number, array $columns): array
    {
        $patient = $visit->pasien;
        $birthDate = $patient?->tanggal_lahir;
        $age = $birthDate && $birthDate->lte($visit->tanggal) ? (int) $birthDate->diffInYears($visit->tanggal) : null;
        $snapshot = $visit->hak_layanan_snapshot ?? [];
        $category = $visit->kategori_peserta ?? $snapshot['kategori'] ?? null;
        $type = $snapshot['jenis_lainnya'] ?? null;
        $membership = new Kepesertaan(['kategori' => $category, 'jenis_lainnya' => $type]);
        $categoryLabel = $category ? $membership->categoryLabel() : 'Belum tercatat';
        $typeLabel = $category ? $membership->otherTypeLabel() : null;
        $values = [
            'nomor' => $number, 'tanggal' => $visit->tanggal?->format('d/m/Y'), 'no_kunjungan' => $visit->no_kunjungan,
            'nama' => $patient?->nama ?? 'Pasien tidak tersedia', 'no_rm' => $patient?->no_rm,
            'jenis_kelamin' => match ($patient?->jenis_kelamin) {
                'L' => 'Laki-laki', 'P' => 'Perempuan', default => 'Belum tercatat'
            },
            'usia' => $age, 'status' => $typeLabel ? $categoryLabel.' / '.$typeLabel : $categoryLabel,
            'satker' => $visit->unit_kerja ?: 'Belum tercatat',
            'status_aktif' => $snapshot['status_kepegawaian'] ?? 'Belum tercatat',
            'poliklinik' => $visit->poliklinik?->nama ?? 'Poliklinik tidak tersedia',
            'dokter' => $visit->dokter?->nama ?? 'Dokter tidak tersedia',
        ];

        return array_map(fn (string $column): mixed => $values[$column], $columns);
    }
}
