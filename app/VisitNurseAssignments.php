<?php

namespace App;

use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Poliklinik;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class VisitNurseAssignments
{
    public function selection(Request $request, int $clinicId, ?int $serviceId): array
    {
        $data = $request->validate([
            'perawat_1_id' => ['nullable', 'integer', 'min:1'],
            'perawat_2_id' => ['nullable', 'integer', 'min:1'],
        ]);
        $first = isset($data['perawat_1_id']) ? (int) $data['perawat_1_id'] : null;
        $second = isset($data['perawat_2_id']) ? (int) $data['perawat_2_id'] : null;
        $this->validateIds($clinicId, $serviceId, $first, $second);

        return [$first, $second];
    }

    public function eligiblePositions(int $clinicId, ?int $serviceId): array
    {
        $service = $serviceId ? LayananPoli::query()->with('poliklinik')->find($serviceId) : null;
        if ($serviceId && (! $service || (int) $service->poliklinik_id !== $clinicId)) {
            throw ValidationException::withMessages(['layanan_poli_id' => 'Jenis layanan tidak sesuai dengan poli tujuan.']);
        }
        $clinicType = $service?->poliklinik?->jenis;
        if ($clinicType === null) {
            $clinicType = Poliklinik::query()->whereKey($clinicId)->value('jenis');
        }

        return $this->positionsForClinicType($clinicType);
    }

    public function positionsForClinicType(?string $clinicType): array
    {
        return match ($clinicType) {
            'gigi' => ['perawat', 'terapis_gigi'],
            'umum' => ['perawat', 'bidan'],
            default => [],
        };
    }

    public function candidates(?int $clinicId = null): array
    {
        return Nakes::query()->where('is_active', true)->whereIn('jabatan', ['perawat', 'bidan', 'terapis_gigi'])
            ->whereHas('poliklinik', fn ($query) => $query->where('is_active', true)->whereIn('jenis', ['umum', 'gigi']))
            ->when($clinicId, fn ($query) => $query->where('poliklinik_id', $clinicId))
            ->when($clinicId, fn ($query) => $query->whereIn('jabatan', $this->eligiblePositions($clinicId, null)))
            ->orderBy('nama')->get(['id', 'nama', 'jabatan', 'poliklinik_id'])
            ->map(fn (Nakes $staff) => ['id' => $staff->id, 'name' => $staff->nama, 'position' => $staff->jabatan, 'clinicId' => $staff->poliklinik_id])->all();
    }

    public function validateIds(int $clinicId, ?int $serviceId, ?int $firstId, ?int $secondId): void
    {
        if ($serviceId && LayananPoli::query()->whereKey($serviceId)->whereIn('kode', ['PU-OBAT', 'PG-OBAT'])->exists() && ($firstId || $secondId)) {
            throw ValidationException::withMessages(['perawat_1_id' => 'Layanan Obat Langsung tidak memerlukan pengkajian perawat.']);
        }
        if ($secondId && ! $firstId) {
            throw ValidationException::withMessages(['perawat_2_id' => 'Pilih Perawat 1 sebelum Perawat 2.']);
        }
        if ($firstId && $secondId && $firstId === $secondId) {
            throw ValidationException::withMessages(['perawat_2_id' => 'Perawat 2 harus berbeda dari Perawat 1.']);
        }
        $positions = $this->eligiblePositions($clinicId, $serviceId);
        foreach (['perawat_1_id' => $firstId, 'perawat_2_id' => $secondId] as $field => $id) {
            if ($id && ! Nakes::query()->whereKey($id)->where('poliklinik_id', $clinicId)
                ->where('is_active', true)->whereIn('jabatan', $positions)->exists()) {
                throw ValidationException::withMessages([$field => 'Pilih petugas pengkajian aktif sesuai jenis layanan dan poli.']);
            }
        }
    }

    /** Caller holds a locked visit row inside a transaction. */
    public function sync(Kunjungan $visit, ?int $firstId, ?int $secondId, int $actorId, ?string $expectedRevision = null): void
    {
        $this->assertEditable($visit);
        if ($expectedRevision !== null && $expectedRevision !== $this->revision($visit)) {
            throw ValidationException::withMessages(['nurse_assignment_revision' => 'Penugasan perawat berubah. Muat ulang halaman sebelum menyimpan.']);
        }
        $this->validateIds((int) $visit->poliklinik_id, $visit->layanan_poli_id, $firstId, $secondId);
        $chosen = array_filter([1 => $firstId, 2 => $secondId]);
        $visit->perawatAssignments()->where(function ($query) use ($chosen): void {
            foreach ([1, 2] as $slot) {
                if (! isset($chosen[$slot])) {
                    $query->orWhere('slot', $slot);
                } else {
                    $query->orWhere(fn ($part) => $part->where('slot', $slot)->where('nakes_id', '!=', $chosen[$slot]));
                }
            }
        })->delete();
        foreach ($chosen as $slot => $id) {
            $existing = $visit->perawatAssignments()->where('slot', $slot)->first();
            if ($existing && (int) $existing->nakes_id === $id) {
                continue;
            }
            $visit->perawatAssignments()->create(['nakes_id' => $id, 'slot' => $slot, 'assigned_by_user_id' => $actorId, 'assigned_at' => now()]);
        }
        $visit->unsetRelation('perawatAssignments');
    }

    /** Caller holds a locked visit row inside a transaction. */
    public function ensurePrimary(Kunjungan $visit, int $submitterId, int $actorId): void
    {
        $this->assertEditable($visit);
        $first = $visit->perawatAssignments()->where('slot', 1)->first();
        if ($first) {
            $this->validateIds((int) $visit->poliklinik_id, $visit->layanan_poli_id,
                (int) $first->nakes_id, $visit->perawatAssignments()->where('slot', 2)->value('nakes_id'));

            return;
        }
        if ($visit->perawatAssignments()->where('nakes_id', $submitterId)->exists()) {
            throw ValidationException::withMessages(['perawat_1_id' => 'Petugas pengirim sudah menjadi Perawat 2. Sesuaikan penugasan sebelum mengirim pengkajian.']);
        }
        $this->validateIds((int) $visit->poliklinik_id, $visit->layanan_poli_id, $submitterId, null);
        $visit->perawatAssignments()->create(['nakes_id' => $submitterId, 'slot' => 1, 'assigned_by_user_id' => $actorId, 'assigned_at' => now()]);
        $visit->unsetRelation('perawatAssignments');
    }

    public function revision(Kunjungan $visit): string
    {
        $rows = $visit->perawatAssignments()->orderBy('slot')->get(['id', 'slot', 'nakes_id', 'updated_at']);

        return hash('sha256', json_encode([$visit->id, $rows->map(fn ($row) => [$row->id, $row->slot, $row->nakes_id, $row->updated_at?->format('Y-m-d H:i:s.u')])->all()]));
    }

    public function summary(Kunjungan $visit): array
    {
        $rows = $visit->relationLoaded('perawatAssignments')
            ? $visit->perawatAssignments->loadMissing('nakes')
            : $visit->perawatAssignments()->with('nakes')->orderBy('slot')->get();
        if ($rows->isNotEmpty()) {
            return collect([1, 2])->map(fn (int $slot) => [
                'slot' => $slot,
                'id' => $rows->firstWhere('slot', $slot)?->nakes_id,
                'name' => $rows->firstWhere('slot', $slot)?->nakes?->nama,
                'position' => $rows->firstWhere('slot', $slot)?->nakes?->jabatan,
                'historical' => false,
            ])->all();
        }
        $legacyId = $visit->screening?->submitted_petugas_id ?? $visit->screening?->petugas_id;
        $legacy = $legacyId ? Nakes::withTrashed()->find($legacyId) : null;

        return [
            ['slot' => 1, 'id' => $legacy?->id, 'name' => $legacy?->nama, 'position' => $legacy?->jabatan, 'historical' => $legacy !== null],
            ['slot' => 2, 'id' => null, 'name' => null, 'position' => null, 'historical' => false],
        ];
    }

    private function assertEditable(Kunjungan $visit): void
    {
        abort_if($visit->pemeriksaan()->whereNotNull('signed_at')->exists() || in_array($visit->status, ['tindakan', 'farmasi', 'selesai', 'batal'], true), 422, 'Penugasan perawat terkunci setelah kunjungan difinalisasi.');
    }
}
