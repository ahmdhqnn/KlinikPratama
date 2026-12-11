<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class PrescriptionQuantities implements ValidationRule
{
    public static function parse(mixed $value): ?array
    {
        if ($value === null || $value === '') {
            return null;
        }

        return array_map('intval', is_array($value) ? $value : explode(',', (string) $value));
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $values = is_array($value) ? $value : explode(',', (string) $value);
        if (count($values) > 8 || count($values) < 1) {
            $fail('Isi maksimal 8 pilihan jumlah, dipisahkan koma.');

            return;
        }
        foreach ($values as $quantity) {
            if (! is_scalar($quantity) || ! preg_match('/^[1-9][0-9]{0,3}$/', trim((string) $quantity))) {
                $fail('Pilihan jumlah harus berupa bilangan bulat 1–9999, dipisahkan koma.');

                return;
            }
        }
        if (count(array_unique(self::parse($values))) !== count($values)) {
            $fail('Pilihan jumlah tidak boleh berulang.');
        }
    }
}
