<?php

namespace App;

final class GeneralDiseaseCategory
{
    public const OPTIONS = [
        'respiratologi' => 'Respiratologi',
        'kardiovaskular' => 'Kardiovaskular',
        'neurologi' => 'Neurologi',
        'oftalmologi' => 'Oftalmologi',
        'tht' => 'THT',
        'gastroenterologi' => 'Gastroenterologi',
        'endokrinologi' => 'Endokrinologi',
        'bedah' => 'Bedah',
        'onkologi' => 'Onkologi',
        'ortopedi' => 'Ortopedi',
        'dermatologi' => 'Dermatologi',
        'muskuloskeletal' => 'Muskuloskeletal',
        'reproduksi' => 'Reproduksi',
        'urologi' => 'Urologi',
        'hematologi' => 'Hematologi',
        'reumatologi' => 'Reumatologi',
        'lainnya' => 'Lainnya',
    ];

    public static function label(?string $category, ?string $other = null): ?string
    {
        if (! $category) {
            return null;
        }

        $label = self::OPTIONS[$category] ?? null;

        return $label === 'Lainnya' && filled($other) ? 'Lainnya: '.trim($other) : $label;
    }
}
