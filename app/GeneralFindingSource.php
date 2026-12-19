<?php

namespace App;

final class GeneralFindingSource
{
    public static function find(?array $bodyMap, ?string $id): ?array
    {
        if (! $id) {
            return null;
        }

        return collect($bodyMap['findings'] ?? [])->first(fn ($finding): bool => is_array($finding) && ($finding['id'] ?? null) === $id);
    }

    public static function fingerprint(array $finding): string
    {
        return hash('sha256', json_encode($finding, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    }

    public static function matches(?array $bodyMap, ?string $id, ?string $fingerprint): bool
    {
        $finding = self::find($bodyMap, $id);

        return $finding !== null && $fingerprint !== null && hash_equals($fingerprint, self::fingerprint($finding));
    }
}
