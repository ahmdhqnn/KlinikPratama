<?php

namespace App;

use App\Models\KlinikSetting;

class ClinicalSessionSettings
{
    public static function defaultMinutes(): int
    {
        return self::validMinutes(config('clinical_security.idle_minutes')) ?? 15;
    }

    public static function minutes(): int
    {
        return self::validMinutes(KlinikSetting::query()->value('session_idle_minutes')) ?? self::defaultMinutes();
    }

    private static function validMinutes(mixed $value): ?int
    {
        if (! is_int($value) && ! (is_string($value) && ctype_digit($value))) {
            return null;
        }

        $minutes = (int) $value;

        return $minutes >= 5 && $minutes <= 120 ? $minutes : null;
    }
}
