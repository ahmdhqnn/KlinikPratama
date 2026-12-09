<?php

namespace App;

use App\Models\Kunjungan;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

final class VisitQueryService
{
    /**
     * @return array{search?: string|null, tanggal?: string|null, status?: string|null, poliklinik_id?: int|string|null, dokter_id?: int|string|null, layanan_poli_id?: int|string|null}
     */
    public function filters(Request $request): array
    {
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());
        $scope = $request->validate(['scope' => ['nullable', 'in:all,today']]);
        if (($scope['scope'] ?? 'all') === 'today') {
            return ['tanggal' => today()->toDateString(), ...($clinicId !== null ? ['poliklinik_id' => $clinicId] : [])];
        }

        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'tanggal' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', 'in:'.implode(',', Kunjungan::STATUSES)],
            'poliklinik_id' => ['nullable', 'integer', 'exists:poliklinik,id'],
            'dokter_id' => ['nullable', 'integer', 'exists:nakes,id'],
            'layanan_poli_id' => ['nullable', 'integer', 'exists:layanan_poli,id'],
        ]);

        return [...$filters, ...($clinicId !== null ? ['poliklinik_id' => $clinicId] : [])];
    }

    /**
     * @param  array{search?: string|null, tanggal?: string|null, status?: string|null, poliklinik_id?: int|string|null, dokter_id?: int|string|null, layanan_poli_id?: int|string|null}  $filters
     * @return Builder<Kunjungan>
     */
    public function filtered(array $filters, ?int $assignedClinicId = null, ?DateRangeFilter $period = null): Builder
    {
        $query = Kunjungan::query()
            ->when($filters['search'] ?? null, fn (Builder $query, string $search) => $query->where(fn (Builder $matches) => $matches
                ->where('no_kunjungan', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patients) => $patients
                    ->where(fn (Builder $names) => $names->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))))
            ->when($filters['tanggal'] ?? null, fn (Builder $query, string $date) => $query->getConnection()->getDriverName() === 'sqlite'
                ? $query->whereDate('tanggal', $date)
                : $query->where('tanggal', $date))
            ->when($filters['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
            ->when($assignedClinicId ?? ($filters['poliklinik_id'] ?? null), fn (Builder $query, int|string $clinicId) => $query->where('poliklinik_id', $clinicId))
            ->when($filters['dokter_id'] ?? null, fn (Builder $query, int|string $doctorId) => $query->where('dokter_id', $doctorId));
        $query->when($filters['layanan_poli_id'] ?? null, fn (Builder $query, int|string $serviceId) => $query->where('layanan_poli_id', $serviceId));

        return ($period ?? new DateRangeFilter)->apply($query);
    }
}
