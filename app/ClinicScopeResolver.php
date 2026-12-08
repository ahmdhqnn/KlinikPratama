<?php

namespace App;

use App\Models\Poliklinik;
use App\Models\User;

class ClinicScopeResolver
{
    public function __construct(private PerawatClinicResolver $nurses, private FarmasiClinicResolver $pharmacists) {}

    public function clinicId(User $user): ?int
    {
        return match ($user->role) {
            'super_admin' => null,
            'admin', 'pendaftaran' => $user->poliklinik_id,
            'perawat' => $this->nurses->assignedNakes($user)?->poliklinik_id,
            'farmasi' => $this->pharmacists->optionalClinicId($user),
            'dokter' => $user->nakes()->where('jabatan', 'dokter')->where('is_active', true)->first()?->poliklinik_id,
            default => null,
        };
    }

    public function requireClinicId(User $user): int
    {
        $clinic = $this->clinic($user);
        abort_unless($clinic !== null, 403, 'Akun belum terhubung dengan poli aktif. Hubungi admin untuk melengkapi penugasan poli.');

        return $clinic->id;
    }

    public function scopedClinicIdOrFail(User $user): ?int
    {
        return $user->isSuperAdmin() ? null : $this->requireClinicId($user);
    }

    public function clinic(User $user): ?Poliklinik
    {
        $clinicId = $this->clinicId($user);

        return $clinicId === null ? null : Poliklinik::registrable()->find($clinicId);
    }

    public function depoId(User $user): ?int
    {
        $depoId = $this->clinic($user)?->depo_obat_id;

        return $depoId === null ? null : (int) $depoId;
    }

    public function authorizeClinic(User $user, ?int $poliklinikId): void
    {
        if ($user->isSuperAdmin()) {
            return;
        }

        abort_unless($this->requireClinicId($user) === $poliklinikId, 403, 'Akses dibatasi pada poli penugasan akun.');
    }
}
