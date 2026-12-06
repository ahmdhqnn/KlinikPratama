<?php

namespace App\Http\Middleware;

use App\ClinicalWorkflowSettings;
use App\PracticeScheduleAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureWorkflowAccess
{
    public function handle(Request $request, Closure $next, string $feature): Response
    {
        abort_unless($request->user() && match ($feature) {
            'medicine' => ClinicalWorkflowSettings::canManageMedicines($request->user()),
            'schedule' => app(PracticeScheduleAccess::class)->canManage($request->user()),
            'membership' => ClinicalWorkflowSettings::canManageMembership($request->user()),
            default => false,
        }, 403);

        return $next($request);
    }
}
