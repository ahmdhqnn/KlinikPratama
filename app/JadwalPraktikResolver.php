<?php

namespace App;

use App\Models\JadwalDokter;
use App\Models\Nakes;
use App\Models\Poliklinik;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class JadwalPraktikResolver
{
    public function applyAsnTemplate(int $doctorId, int $clinicId, string $validFrom): int
    {
        $added = 0;
        foreach (['senin', 'selasa', 'rabu', 'kamis'] as $day) {
            if (JadwalDokter::where('dokter_id', $doctorId)->where('poliklinik_id', $clinicId)->where('hari', $day)->exists()) {
                continue;
            }
            JadwalDokter::create([
                'dokter_id' => $doctorId, 'poliklinik_id' => $clinicId, 'hari' => $day,
                'berlaku_mulai' => $validFrom, 'jam_mulai' => null, 'jam_selesai' => null, 'is_active' => true,
            ]);
            $added++;
        }

        return $added;
    }

    private function whereExactDate(mixed $query, string $column, string $date): mixed
    {
        return DB::connection()->getDriverName() === 'sqlite'
            ? $query->whereDate($column, $date)
            : $query->where($column, $date);
    }

    private function orWhereDateBound(mixed $query, string $column, string $operator, string $date): mixed
    {
        return DB::connection()->getDriverName() === 'sqlite'
            ? $query->orWhereDate($column, $operator, $date)
            : $query->orWhere($column, $operator, $date);
    }

    /**
     * @return Collection<int, Nakes>
     */
    public function doctors(int $clinicId, Carbon $date): Collection
    {
        $day = $date->toDateString();
        $doctorIds = ($this->isHoliday($day) || ! in_array($date->dayOfWeekIso, [1, 2, 3, 4], true))
            ? collect()
            : JadwalDokter::query()
                ->where('poliklinik_id', $clinicId)
                ->where('hari', strtolower($date->locale('id')->dayName))
                ->where('is_active', true)
                ->where(fn ($query) => $this->orWhereDateBound($query->whereNull('berlaku_mulai'), 'berlaku_mulai', '<=', $day))
                ->where(fn ($query) => $this->orWhereDateBound($query->whereNull('berlaku_sampai'), 'berlaku_sampai', '>=', $day))
                ->pluck('dokter_id');

        $exceptions = $this->whereExactDate(DB::table('jadwal_khusus_dokter')->where('poliklinik_id', $clinicId), 'tanggal', $day)->get();
        foreach ($exceptions as $exception) {
            $doctorIds = $doctorIds->reject(fn ($id): bool => (int) $id === (int) $exception->dokter_id);
            if ($exception->is_active) {
                $doctorIds->push((int) $exception->dokter_id);
            }
        }

        return Nakes::query()->whereIn('id', $doctorIds->unique()->all())
            ->where(fn ($query) => $query->whereNull('poliklinik_id')->orWhere('poliklinik_id', $clinicId))
            ->where('is_active', true)->where('jabatan', 'dokter')->orderBy('nama')->get(['id', 'nama']);
    }

    public function isHoliday(string $date): bool
    {
        return $this->whereExactDate(DB::table('hari_libur_praktik'), 'tanggal', substr($date, 0, 10))->exists();
    }

    /**
     * @return Collection<int, array{id: int, clinic: string, start: string, end: string}>
     */
    public function doctorSchedule(int $doctorId, Carbon $date): Collection
    {
        $doctor = Nakes::whereKey($doctorId)->where('jabatan', 'dokter')->where('is_active', true)->first();
        if (! $doctor) {
            return collect();
        }
        $day = $date->toDateString();
        $entries = ($this->isHoliday($day) || ! in_array($date->dayOfWeekIso, [1, 2, 3, 4], true)) ? collect() : JadwalDokter::query()
            ->with('poliklinik:id,nama')
            ->whereHas('poliklinik', fn ($query) => $query->registrable())
            ->where('dokter_id', $doctorId)
            ->where('hari', strtolower($date->locale('id')->dayName))
            ->where('is_active', true)
            ->where(fn ($query) => $this->orWhereDateBound($query->whereNull('berlaku_mulai'), 'berlaku_mulai', '<=', $day))
            ->where(fn ($query) => $this->orWhereDateBound($query->whereNull('berlaku_sampai'), 'berlaku_sampai', '>=', $day))
            ->get()
            ->mapWithKeys(fn (JadwalDokter $schedule): array => [$schedule->poliklinik_id => [
                'id' => $schedule->poliklinik_id, 'clinic' => $schedule->poliklinik?->nama ?? 'Poliklinik',
                'start' => '', 'end' => '',
            ]]);

        $exceptions = $this->whereExactDate(DB::table('jadwal_khusus_dokter')->where('dokter_id', $doctorId), 'tanggal', $day)->get();
        $clinics = Poliklinik::registrable()->whereIn('id', $exceptions->pluck('poliklinik_id'))->pluck('nama', 'id');
        foreach ($exceptions as $exception) {
            $entries->forget($exception->poliklinik_id);
            if ($exception->is_active && $clinics->has($exception->poliklinik_id)) {
                $entries->put($exception->poliklinik_id, [
                    'id' => (int) $exception->poliklinik_id, 'clinic' => $clinics[$exception->poliklinik_id] ?? 'Poliklinik',
                    'start' => substr((string) $exception->jam_mulai, 0, 5), 'end' => substr((string) $exception->jam_selesai, 0, 5),
                ]);
            }
        }

        return $entries->filter(fn (array $entry): bool => ! $doctor->poliklinik_id || (int) $entry['id'] === (int) $doctor->poliklinik_id)->values();
    }
}
