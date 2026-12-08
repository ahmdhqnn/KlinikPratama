<?php

namespace App;

use App\Models\User;

final class PracticeScheduleAccess
{
    public function __construct(private ClinicScopeResolver $clinics) {}

    public function canManage(User $user): bool
    {
        $mode = ClinicalWorkflowSettings::current()['practice_schedule_manage'];

        return $user->is_active && ($user->isAnyAdmin()
            || ($user->role === 'pendaftaran' && in_array($mode, ['pendaftaran', 'keduanya'], true))
            || ($user->role === 'perawat' && in_array($mode, ['perawat', 'keduanya'], true)));
    }

    public function authorizeClinic(User $user, int $clinicId): void
    {
        abort_unless($this->canManage($user), 403);
        if (in_array($user->role, ['admin', 'pendaftaran', 'perawat'], true)) {
            $this->clinics->authorizeClinic($user, $clinicId);
        }

    }
}
