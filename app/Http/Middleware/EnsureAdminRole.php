<?php

namespace App\Http\Middleware;

use App\ClinicScopeResolver;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAdminRole
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless($request->user()?->isAnyAdmin(), 403, 'Akun Anda tidak memiliki akses ke layanan ini.');

        if ($request->user()->isPoliAdmin()) {
            app(ClinicScopeResolver::class)->requireClinicId($request->user());
        }

        return $next($request);
    }
}
