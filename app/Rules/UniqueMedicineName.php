<?php

namespace App\Rules;

use App\Models\Obat;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

class UniqueMedicineName implements ValidationRule
{
    public function __construct(private ?int $exceptId = null) {}

    public static function normalize(string $name): string
    {
        return mb_strtolower(preg_replace('/\s+/u', ' ', trim($name)));
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value)) {
            return;
        }
        if (Obat::withTrashed()->when($this->exceptId, fn ($query) => $query->whereKeyNot($this->exceptId))
            ->where('normalized_name', self::normalize($value))->exists()) {
            $fail('Nama obat/BHP sudah terdaftar, termasuk arsip. Gunakan item yang ada atau hubungi admin.');
        }
    }
}
