<?php

namespace App;

use Closure;

final class WorkUnit
{
    public const CODES = ['SETMEN', 'D1', 'D2', 'D3', 'D4', 'D5', 'PT', 'Magang'];

    public static function rule(?string $legacy = null, bool $allowGeneral = true): Closure
    {
        $allowed = [...self::CODES, ...($allowGeneral ? ['Umum / Non-Pegawai'] : []), ...($legacy ? [$legacy] : [])];

        return static function (string $attribute, mixed $value, Closure $fail) use ($allowed): void {
            if (! in_array($value, $allowed, true)) {
                $fail('Pilih kode unit kerja yang tersedia. Nilai lama hanya dapat dipertahankan pada pasien atau peserta yang sama.');
            }
        };
    }
}
