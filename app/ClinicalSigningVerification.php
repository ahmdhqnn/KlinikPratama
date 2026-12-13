<?php

namespace App;

use App\Models\Kunjungan;
use Illuminate\Http\Request;

class ClinicalSigningVerification
{
    private const SESSION_KEY = 'clinical_signing.verification';

    private const LEGACY_SESSION_KEY = 'procedure_consent.verification';

    public function isVerified(Request $request, Kunjungan $visit): bool
    {
        $verification = $request->session()->get(self::SESSION_KEY)
            ?? $request->session()->get(self::LEGACY_SESSION_KEY, []);

        return ($verification['doctor'] ?? null) === $request->user()?->getAuthIdentifier()
            && (int) ($verification['visit'] ?? 0) === (int) $visit->id
            && (int) ($verification['expires'] ?? 0) > now()->timestamp;
    }

    public function remember(Request $request, Kunjungan $visit, int $minutes = 15): void
    {
        $request->session()->put(self::SESSION_KEY, [
            'doctor' => $request->user()?->getAuthIdentifier(),
            'visit' => (int) $visit->id,
            'expires' => now()->addMinutes($minutes)->timestamp,
        ]);
        $request->session()->forget(self::LEGACY_SESSION_KEY);
    }

    public function forget(Request $request): void
    {
        $request->session()->forget([self::SESSION_KEY, self::LEGACY_SESSION_KEY]);
    }
}
