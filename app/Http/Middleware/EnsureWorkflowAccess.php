<?php

namespace App\Http\Middleware;

use App\ClinicalWorkflowSettings;
use App\ClinicScopeResolver;
use App\PracticeScheduleAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureWorkflowAccess
{
    public function handle(Request $request, Closure $next, string $feature): Response
    {
        abort_unless($request->user() && match ($feature) {
            'medicine-read' => $request->user()->isAnyAdmin() || ClinicalWorkflowSettings::canManageMedicines($request->user()),
            'medicine' => ClinicalWorkflowSettings::canManageMedicines($request->user()),
            'schedule' => app(PracticeScheduleAccess::class)->canManage($request->user()),
            'membership' => ClinicalWorkflowSettings::canManageMembership($request->user()),
            default => false,
        }, 403);

        if ($feature === 'medicine-read' && $request->user()->isPoliAdmin()) {
            app(ClinicScopeResolver::class)->requireClinicId($request->user());
        }

        return $next($request);
    }
}
