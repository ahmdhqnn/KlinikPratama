<?php

namespace App;

use App\Models\Kunjungan;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class DoctorExaminationReport
{
    public function query(?int $doctorId, DateRangeFilter $period, string $search = '', ?string $status = null, ?int $clinicId = null, ?string $diseaseCategory = null, ?string $toothFdi = null): Builder
    {
        $visits = $period->apply(DB::table('kunjungan')
            ->when($doctorId !== null, fn ($query) => $query->where('dokter_id', $doctorId))
            ->when($clinicId !== null, fn ($query) => $query->where('poliklinik_id', $clinicId)));
        $diagnoses = ($diseaseCategory || $toothFdi) ? app(EffectiveDiagnosisReport::class)->query($visits) : null;
        if ($diagnoses && $diseaseCategory) {
            $diagnoses->where(fn ($query) => $diseaseCategory === 'belum_tercatat'
                ? $query->whereNull('disease_category')->orWhere('disease_category', '')
                : $query->where('disease_category', $diseaseCategory));
        }
        if ($diagnoses && $toothFdi) {
            $diagnoses->where(fn ($query) => $toothFdi === 'belum_tercatat'
                ? $query->whereNull('tooth_fdi')->orWhere('tooth_fdi', '')
                : $query->where('tooth_fdi', $toothFdi));
        }

        return $period->apply(Kunjungan::query()
            ->when($doctorId !== null, fn (Builder $visits) => $visits->where('dokter_id', $doctorId))
            ->when($clinicId !== null, fn (Builder $visits) => $visits->where('poliklinik_id', $clinicId))
            ->when($diseaseCategory, fn (Builder $visits) => $visits->whereHas('poliklinik', fn (Builder $clinic) => $clinic->where('jenis', 'umum')))
            ->when($toothFdi, fn (Builder $visits) => $visits->whereHas('poliklinik', fn (Builder $clinic) => $clinic->where('jenis', 'gigi')))
            ->when($diagnoses, fn (Builder $visits) => $visits->whereHas('pemeriksaan', fn (Builder $exams) => $exams->whereIn('pemeriksaan.id', (clone $diagnoses)->select('pemeriksaan_id'))))
            ->whereHas('pemeriksaan', fn (Builder $exams) => $exams
                ->when($doctorId !== null, fn (Builder $query) => $query->where('dokter_id', $doctorId))
                ->when($status === 'final', fn (Builder $query) => $query->whereNotNull('signed_at'))
                ->when($status === 'draf', fn (Builder $query) => $query->whereNull('signed_at'))))
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $matches) => $matches
                ->where('no_kunjungan', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patients) => $patients
                    ->where(fn (Builder $names) => $names->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))))
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'pemeriksaan.diagnosa'])->latest('tanggal')->latest('id');
    }
}
