<?php

namespace App;

use App\Models\User;

final class PracticeScheduleAccess
{
    public function __construct(private PerawatClinicResolver $nurses) {}

    public function canManage(User $user): bool
    {
        $mode = ClinicalWorkflowSettings::current()['practice_schedule_manage'];

        return $user->is_active && ($user->isAdmin()
            || ($user->role === 'pendaftaran' && in_array($mode, ['pendaftaran', 'keduanya'], true))
            || ($user->role === 'perawat' && in_array($mode, ['perawat', 'keduanya'], true)));
    }

    public function authorizeClinic(User $user, int $clinicId): void
    {
        abort_unless($this->canManage($user), 403);
        if ($user->role === 'perawat') {
            abort_unless($this->nurses->clinicId($user) === $clinicId, 404);
        }

    }
}
