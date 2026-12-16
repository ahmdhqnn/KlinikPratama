<?php

namespace App;

use App\Models\Poliklinik;
use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class StaffAccountAccess
{
    public function allowedRoles(User $actor): array
    {
        return $actor->isSuperAdmin() ? User::ROLES : ['dokter', 'perawat', 'farmasi', 'pendaftaran'];
    }

    public function manageableUsers(User $actor): Builder
    {
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($actor);

        return User::query()->when($clinicId !== null, fn (Builder $query) => $query
            ->whereIn('role', $this->allowedRoles($actor))
            ->where(fn (Builder $scope) => $scope
                ->where(fn (Builder $registration) => $registration->where('role', 'pendaftaran')->where('poliklinik_id', $clinicId))
                ->orWhere(fn (Builder $clinical) => $clinical->whereIn('role', ['dokter', 'perawat', 'farmasi'])
                    ->whereHas('nakes', fn (Builder $staff) => $staff->withTrashed()->where('poliklinik_id', $clinicId)))));
    }

    public function save(string $role, bool $needsSlot, ?int $except, Closure $save, string $field = 'role', ?int $poliklinikId = null): void
    {
        if (! $needsSlot || ! in_array($role, ['super_admin', ...User::POLI_SLOT_ROLES], true)) {
            DB::transaction($save, attempts: 3);

            return;
        }

        try {
            DB::transaction(function () use ($role, $except, $field, $save, $poliklinikId): void {
                $this->assertAvailable($role, $except, $field, $poliklinikId);
                $save();
            }, attempts: 3);
        } catch (UniqueConstraintViolationException $exception) {
            $this->assertAvailable($role, $except, $field, $poliklinikId);

            throw $exception;
        }
    }

    private function assertAvailable(string $role, ?int $except, string $field, ?int $poliklinikId): void
    {
        if ($role === 'super_admin' && $poliklinikId !== null) {
            throw ValidationException::withMessages([$field => 'Super Administrator tidak boleh ditugaskan ke satu poli.']);
        }

        if (in_array($role, User::POLI_SLOT_ROLES, true)
            && ($poliklinikId === null || ! Poliklinik::registrable()->whereKey($poliklinikId)->exists())) {
            throw ValidationException::withMessages([$field => 'Pilih poli aktif untuk akun Admin Poli atau Pendaftaran.']);
        }

        $slots = User::occupiedRoleSlots($except);
        $occupied = $role === 'super_admin' ? $slots['super_admin'] : in_array($poliklinikId, $slots[$role], true);
        if ($occupied) {
            $label = match ($role) {
                'super_admin' => 'Super Administrator',
                'admin' => 'Admin Poli pada poli ini',
                default => 'Pendaftaran pada poli ini',
            };

            throw ValidationException::withMessages([$field => "Sudah ada akun {$label} aktif. Gunakan akun yang tersedia."]);
        }
    }
}
