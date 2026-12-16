<?php

namespace App;

use App\Models\OdontogramFinding;

final class DentalCatalog
{
    public const REGIONS = ['RA', 'RB', 'RA+RB', 'Q1', 'Q2', 'Q3', 'Q4'];

    public const REGION_LABELS = [
        'RA' => 'Rahang Atas (RA)',
        'RB' => 'Rahang Bawah (RB)',
        'RA+RB' => 'Rahang Atas & Bawah (RA + RB)',
        'Q1' => 'Kuadran 1 — Kanan Atas (Q1)',
        'Q2' => 'Kuadran 2 — Kiri Atas (Q2)',
        'Q3' => 'Kuadran 3 — Kiri Bawah (Q3)',
        'Q4' => 'Kuadran 4 — Kanan Bawah (Q4)',
    ];

    public const DEFAULT_REGION_OPTIONS = [
        'general' => 'Umum / Opsional',
        'tooth' => 'Per Gigi (FDI)',
        'RA' => 'Rahang Atas (RA)',
        'RB' => 'Rahang Bawah (RB)',
        'RA+RB' => 'Rahang Atas & Bawah (RA + RB)',
    ];

    public const FOLLOW_UP_OPTIONS = [
        'selesai' => 'Selesai',
        'kontrol' => 'Kontrol / Lanjutan',
        'rujuk_foto' => 'Rujuk Foto',
    ];

    public const REGION_TEETH = [
        'Q1' => ['18', '17', '16', '15', '14', '13', '12', '11'],
        'Q2' => ['21', '22', '23', '24', '25', '26', '27', '28'],
        'Q3' => ['31', '32', '33', '34', '35', '36', '37', '38'],
        'Q4' => ['48', '47', '46', '45', '44', '43', '42', '41'],
        'RA' => ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28'],
        'RB' => ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'],
        'RA+RB' => [
            '18', '17', '16', '15', '14', '13', '12', '11',
            '21', '22', '23', '24', '25', '26', '27', '28',
            '48', '47', '46', '45', '44', '43', '42', '41',
            '31', '32', '33', '34', '35', '36', '37', '38',
        ],
    ];

    /**
     * 22 Diagnosis kedokteran gigi (RME Poli Gigi) dengan saran ICD-10 yang tetap ditinjau dokter.
     *
     * @return list<array{key: string, label: string, default_icd10: ?string, icd10_display: ?string, group: string}>
     */
    public static function diagnoses(): array
    {
        return [
            ['key' => 'ip', 'label' => 'IP — Pulpitis Ireversibel (Irreversible Pulpitis)', 'default_icd10' => 'K04.0', 'icd10_display' => 'Pulpitis', 'group' => 'Karies & Pulpa'],
            ['key' => 'hp', 'label' => 'HP — Hiperemia Pulpa (Hyperemic Pulp)', 'default_icd10' => 'K04.0', 'icd10_display' => 'Pulpitis', 'group' => 'Karies & Pulpa'],
            ['key' => 'pulpitis_akut', 'label' => 'Pulpitis Akut', 'default_icd10' => 'K04.0', 'icd10_display' => 'Pulpitis', 'group' => 'Karies & Pulpa'],
            ['key' => 'pulpitis_kronis', 'label' => 'Pulpitis Kronis', 'default_icd10' => 'K04.0', 'icd10_display' => 'Pulpitis', 'group' => 'Karies & Pulpa'],
            ['key' => 'gangren_pulpa', 'label' => 'Gangren Pulpa', 'default_icd10' => 'K04.1', 'icd10_display' => 'Necrosis of pulp', 'group' => 'Karies & Pulpa'],
            ['key' => 'gangren_radiks', 'label' => 'Gangren Radiks', 'default_icd10' => 'K08.3', 'icd10_display' => 'Retained dental root', 'group' => 'Karies & Pulpa'],
            ['key' => 'caries_sekunder', 'label' => 'Karies Sekunder', 'default_icd10' => 'K02.8', 'icd10_display' => 'Other dental caries', 'group' => 'Karies & Pulpa'],
            ['key' => 'fraktur_gigi', 'label' => 'Fraktur Gigi', 'default_icd10' => 'S02.5', 'icd10_display' => 'Fracture of tooth', 'group' => 'Struktur & Posisi Gigi'],
            ['key' => 'abrasi', 'label' => 'Abrasi', 'default_icd10' => 'K03.1', 'icd10_display' => 'Abrasion of teeth', 'group' => 'Struktur & Posisi Gigi'],
            ['key' => 'kegoyangan_gigi', 'label' => 'Kegoyangan Gigi', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Periodontal'],
            ['key' => 'kehilangan_gigi', 'label' => 'Kehilangan Gigi', 'default_icd10' => 'K08.1', 'icd10_display' => 'Loss of teeth due to accident, extraction or local periodontal disease', 'group' => 'Struktur & Posisi Gigi'],
            ['key' => 'calculus', 'label' => 'Kalkulus (karang gigi)', 'default_icd10' => 'K03.6', 'icd10_display' => 'Deposits [accretions] on teeth', 'group' => 'Periodontal'],
            ['key' => 'periodontitis', 'label' => 'Periodontitis', 'default_icd10' => 'K05.3', 'icd10_display' => 'Chronic periodontitis', 'group' => 'Periodontal'],
            ['key' => 'pericoronitis_operculitis', 'label' => 'Pericoronitis, Operculitis', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Periodontal'],
            ['key' => 'impaksi_gigi', 'label' => 'Impaksi Gigi', 'default_icd10' => 'K01.1', 'icd10_display' => 'Impacted teeth', 'group' => 'Struktur & Posisi Gigi'],
            ['key' => 'gingivitis', 'label' => 'Gingivitis', 'default_icd10' => 'K05.1', 'icd10_display' => 'Chronic gingivitis', 'group' => 'Periodontal'],
            ['key' => 'abses_periapikal_gingival', 'label' => 'Abses Periapikal, Abses Gingival', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Infeksi & Abses'],
            ['key' => 'fistel_granuloma', 'label' => 'Fistel, Granuloma', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Infeksi & Abses'],
            ['key' => 'abses_mandibula_maxilla', 'label' => 'Abses Mandibula, Maxilla', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Infeksi & Abses'],
            ['key' => 'sariawan_ulcer_stomatitis', 'label' => 'Sariawan, Ulcer, Stomatitis', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Mukosa & Sendi Rahang'],
            ['key' => 'kelainan_mukosa_lidah_palatum', 'label' => 'Kelainan Gigi, Mukosa Pipi, Lidah & Langit-langit', 'default_icd10' => null, 'icd10_display' => null, 'group' => 'Mukosa & Sendi Rahang'],
            ['key' => 'tmj', 'label' => 'TMJ (Kelainan Sendi Rahang)', 'default_icd10' => 'K07.6', 'icd10_display' => 'Temporomandibular joint disorders', 'group' => 'Mukosa & Sendi Rahang'],
        ];
    }

    /**
     * 19 tindakan/layanan Poli Gigi dengan saran ICD-9-CM, lokasi, persetujuan, dan delegasi.
     *
     * @return list<array{
     *     code: string,
     *     label: string,
     *     default_icd9cm: ?string,
     *     icd9cm_display: ?string,
     *     default_dental_region: string,
     *     consent_mode: string,
     *     can_delegate_to_nurse: bool,
     *     service_tags: list<string>
     * }>
     */
    public static function procedures(): array
    {
        return [
            ['code' => 'PG-TDK-01', 'label' => 'Konsultasi', 'default_icd9cm' => '89.09', 'icd9cm_display' => 'Consultation, not otherwise specified', 'default_dental_region' => 'general', 'consent_mode' => 'general_consent', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-PERIKSA', 'PG-KONTROL']],
            ['code' => 'PG-TDK-02', 'label' => 'Medikasi', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'general', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-PERIKSA', 'PG-KONTROL']],
            ['code' => 'PG-TDK-03', 'label' => 'Pembersihan Karang Gigi RA', 'default_icd9cm' => '96.54', 'icd9cm_display' => 'Dental scaling, polishing, and debridement', 'default_dental_region' => 'RA', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-SCALING']],
            ['code' => 'PG-TDK-04', 'label' => 'Pembersihan Karang Gigi RB', 'default_icd9cm' => '96.54', 'icd9cm_display' => 'Dental scaling, polishing, and debridement', 'default_dental_region' => 'RB', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-SCALING']],
            ['code' => 'PG-TDK-05', 'label' => 'Penambalan Tetap (Composite, GIC)', 'default_icd9cm' => '23.2', 'icd9cm_display' => 'Restoration of tooth by filling', 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-TAMBAL']],
            ['code' => 'PG-TDK-06', 'label' => 'Penambalan Sementara (TS, Cavit, Fletcher, Clip)', 'default_icd9cm' => '23.2', 'icd9cm_display' => 'Restoration of tooth by filling', 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-TAMBAL']],
            ['code' => 'PG-TDK-07', 'label' => 'Perawatan Saluran Akar Gigi (PSA)', 'default_icd9cm' => '23.70', 'icd9cm_display' => 'Root canal, not otherwise specified', 'default_dental_region' => 'tooth', 'consent_mode' => 'written', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-TAMBAL', 'PG-KONTROL']],
            ['code' => 'PG-TDK-08', 'label' => 'Trepanasi (Open Bor), Irigasi', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-TAMBAL', 'PG-KONTROL']],
            ['code' => 'PG-TDK-09', 'label' => 'Pengisian Saluran Akar Gigi', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-TAMBAL', 'PG-KONTROL']],
            ['code' => 'PG-TDK-10', 'label' => 'Pemasangan Pin Crown', 'default_icd9cm' => '23.41', 'icd9cm_display' => 'Application of crown', 'default_dental_region' => 'tooth', 'consent_mode' => 'written', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-TAMBAL']],
            ['code' => 'PG-TDK-11', 'label' => 'Pencabutan Gigi Tetap (Anesthesi Topical / Injeksi)', 'default_icd9cm' => '23.09', 'icd9cm_display' => 'Extraction of other tooth', 'default_dental_region' => 'tooth', 'consent_mode' => 'written', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-CABUT']],
            ['code' => 'PG-TDK-12', 'label' => 'Pencetakan Gigi', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'general', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-KONTROL']],
            ['code' => 'PG-TDK-13', 'label' => 'Pemasangan gigi tiruan lepasan', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-KONTROL']],
            ['code' => 'PG-TDK-14', 'label' => 'Prophylaxis', 'default_icd9cm' => '96.54', 'icd9cm_display' => 'Dental scaling, polishing, and debridement', 'default_dental_region' => 'RA+RB', 'consent_mode' => 'general_consent', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-SCALING']],
            ['code' => 'PG-TDK-15', 'label' => 'Poles gigi (polishing)', 'default_icd9cm' => '96.54', 'icd9cm_display' => 'Dental scaling, polishing, and debridement', 'default_dental_region' => 'general', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-SCALING']],
            ['code' => 'PG-TDK-16', 'label' => 'Kuretase periodontal', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'tooth', 'consent_mode' => 'written', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-SCALING', 'PG-CABUT']],
            ['code' => 'PG-TDK-17', 'label' => 'Sementasi gigi tiruan cekat (GTC)', 'default_icd9cm' => '23.42', 'icd9cm_display' => 'Insertion of fixed bridge', 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-KONTROL']],
            ['code' => 'PG-TDK-18', 'label' => 'Splinting gigi', 'default_icd9cm' => null, 'icd9cm_display' => null, 'default_dental_region' => 'tooth', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => false, 'service_tags' => ['PG-KONTROL']],
            ['code' => 'PG-TDK-19', 'label' => 'Pembersihan Karang Gigi', 'default_icd9cm' => '96.54', 'icd9cm_display' => 'Dental scaling, polishing, and debridement', 'default_dental_region' => 'general', 'consent_mode' => 'oral', 'can_delegate_to_nurse' => true, 'service_tags' => ['PG-SCALING']],
        ];
    }

    /** @return list<string> */
    public static function teethForArchCoverage(string $scope, string $dentition = 'all'): array
    {
        $quadrants = match ($scope) {
            'ra' => [1, 2, 5, 6],
            'rb' => [3, 4, 7, 8],
            'ra_rb' => [1, 2, 3, 4, 5, 6, 7, 8],
            default => [],
        };

        return array_values(array_filter(
            self::teethForDentition($dentition),
            fn (string $tooth): bool => in_array((int) $tooth[0], $quadrants, true),
        ));
    }

    /** @return list<string> */
    public static function teethForDentition(string $dentition = 'all'): array
    {
        return array_values(array_filter(
            OdontogramFinding::toothCodes(),
            fn (string $tooth): bool => match ($dentition) {
                'permanent' => in_array($tooth[0], ['1', '2', '3', '4'], true),
                'primary' => in_array($tooth[0], ['5', '6', '7', '8'], true),
                default => true,
            },
        ));
    }

    /**
     * @return list<string>
     */
    public static function teethForRegion(?string $region): array
    {
        if (! is_string($region) || ! isset(self::REGION_TEETH[$region])) {
            return [];
        }

        return self::REGION_TEETH[$region];
    }

    public static function regionLabel(?string $region): ?string
    {
        if (! is_string($region) || $region === '') {
            return null;
        }

        return self::REGION_LABELS[$region] ?? $region;
    }

    public static function followUpLabel(?string $followUp): ?string
    {
        if (! is_string($followUp) || $followUp === '') {
            return null;
        }

        return self::FOLLOW_UP_OPTIONS[$followUp] ?? $followUp;
    }

    /**
     * @param  list<string>|null  $toothFdis
     * @param  list<string>|string|null  $surfaces
     */
    public static function formatLocation(?string $region, ?string $toothFdi, ?array $toothFdis = null, array|string|null $surfaces = null, ?array $toothSurfaces = null): ?string
    {
        $parts = [];

        $regionLabel = self::regionLabel($region);
        if ($regionLabel !== null) {
            $parts[] = $regionLabel;
        }

        $teeth = collect($toothFdis ?? [])
            ->filter(fn ($value): bool => is_string($value) && trim($value) !== '')
            ->map(fn (string $value): string => trim($value))
            ->values();

        if ($teeth->isEmpty() && is_string($toothFdi) && trim($toothFdi) !== '') {
            $teeth = collect([trim($toothFdi)]);
        }

        if ($teeth->isNotEmpty()) {
            $toothText = 'Gigi '.$teeth->unique()->map(function (string $tooth) use ($toothSurfaces): string {
                $specific = $toothSurfaces[$tooth] ?? [];

                return $tooth.($specific !== [] ? '('.implode('', $specific).')' : '');
            })->implode(', ');
            $surfaceList = is_array($surfaces)
                ? collect($surfaces)
                : collect(is_string($surfaces) ? explode(',', $surfaces) : []);
            $surfaceText = $surfaceList
                ->map(fn ($value): string => strtoupper(trim((string) $value)))
                ->filter(fn (string $value): bool => $value !== '' && $value !== 'W')
                ->unique()
                ->implode(', ');

            if ($surfaceText !== '' && empty($toothSurfaces)) {
                $toothText .= " ({$surfaceText})";
            }

            $parts[] = $toothText;
        }

        return $parts !== [] ? implode(' · ', $parts) : null;
    }

    public static function frontendPayload(): array
    {
        return [
            'regions' => collect(self::REGION_LABELS)
                ->map(fn (string $label, string $code): array => [
                    'code' => $code,
                    'label' => $label,
                    'teeth' => self::REGION_TEETH[$code] ?? [],
                ])
                ->values()
                ->all(),
            'default_region_options' => collect(self::DEFAULT_REGION_OPTIONS)
                ->map(fn (string $label, string $code): array => ['code' => $code, 'label' => $label])
                ->values()
                ->all(),
            'follow_up_options' => collect(self::FOLLOW_UP_OPTIONS)
                ->map(fn (string $label, string $code): array => ['code' => $code, 'label' => $label])
                ->values()
                ->all(),
            'diagnoses' => self::diagnoses(),
            'procedures' => self::procedures(),
        ];
    }
}
