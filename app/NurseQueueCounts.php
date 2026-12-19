<?php

namespace App;

use App\Models\Kunjungan;
use Illuminate\Database\Eloquent\Builder;

class NurseQueueCounts
{
    /** @return array{assessment: int, treatments: int} */
    public function forClinic(int $clinicId): array
    {
        return $this->counts(Kunjungan::query()->where('poliklinik_id', $clinicId));
    }

    /** @return array{assessment: int, treatments: int} */
    public function forAllClinics(): array
    {
        return $this->counts(Kunjungan::query());
    }

    /** @return Builder<Kunjungan> */
    public function assessmentVisits(int $clinicId): Builder
    {
        return $this->assessmentQuery(Kunjungan::query()->where('poliklinik_id', $clinicId)
            ->whereHas('poliklinik', fn (Builder $clinic) => $clinic->registrable()));
    }

    /** @return array{assessment: int, treatments: int} */
    private function counts(Builder $visits): array
    {
        $scoped = (clone $visits)->whereHas('poliklinik', fn (Builder $clinic) => $clinic->registrable());

        return [
            'assessment' => $this->assessmentQuery(clone $scoped)->count(),
            'treatments' => (clone $scoped)
                ->where('status', 'tindakan')
                ->whereHas('pemeriksaan', fn ($query) => $query->whereNotNull('signed_at'))
                ->whereHas('tindakanKunjungan', fn ($query) => $query
                    ->where('execution_role', 'perawat')
                    ->where('execution_status', 'pending'))
                ->count(),
        ];
    }

    /** @return Builder<Kunjungan> */
    private function assessmentQuery(Builder $visits): Builder
    {
        return $visits->whereDate('tanggal', '<=', today()->toDateString())
            ->whereIn('status', ['menunggu', 'screening'])->where('kontrol_pending', false)
            ->where(fn (Builder $query) => $query->whereDoesntHave('layananPoli', fn (Builder $service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))
                ->orWhereHas('screening'))
            ->whereDoesntHave('screening', fn ($query) => $query->whereNotNull('submitted_at'));
    }
}
