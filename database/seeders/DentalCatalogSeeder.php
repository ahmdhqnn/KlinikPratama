<?php

namespace Database\Seeders;

use App\DentalCatalog;
use App\Models\ClinicalTerminology;
use App\Models\Icd10;
use App\Models\Poliklinik;
use App\Models\Tindakan;
use Illuminate\Database\Seeder;

class DentalCatalogSeeder extends Seeder
{
    public const DEFAULT_RELEASE = '2026-dental-rme';

    public function run(): void
    {
        $icd10Release = ClinicalTerminology::query()
            ->where('code_system', 'icd10_who')
            ->where('is_active', true)
            ->latest('id')
            ->value('release') ?: self::DEFAULT_RELEASE;

        $icd9Release = ClinicalTerminology::query()
            ->where('code_system', 'icd9cm_procedure')
            ->where('is_active', true)
            ->latest('id')
            ->value('release') ?: self::DEFAULT_RELEASE;

        $seenIcd10 = [];
        foreach (DentalCatalog::diagnoses() as $item) {
            $code = $item['default_icd10'];
            if ($code === null || isset($seenIcd10[$code])) {
                continue;
            }
            $seenIcd10[$code] = true;

            ClinicalTerminology::query()->firstOrCreate(
                [
                    'code_system' => 'icd10_who',
                    'release' => $icd10Release,
                    'code' => $code,
                ],
                [
                    'display' => $item['icd10_display'],
                    'code_type' => 'diagnosis',
                    'source_file' => 'DentalCatalogSeeder',
                    'is_active' => true,
                ]
            );

            Icd10::query()->firstOrCreate(
                ['kode' => $code],
                ['nama' => $item['icd10_display']]
            );
        }

        $seenIcd9 = [];
        foreach (DentalCatalog::procedures() as $item) {
            $code = $item['default_icd9cm'];
            if ($code === null || isset($seenIcd9[$code])) {
                continue;
            }
            $seenIcd9[$code] = true;

            ClinicalTerminology::query()->firstOrCreate(
                [
                    'code_system' => 'icd9cm_procedure',
                    'release' => $icd9Release,
                    'code' => $code,
                ],
                [
                    'display' => $item['icd9cm_display'],
                    'code_type' => 'procedure',
                    'source_file' => 'DentalCatalogSeeder',
                    'is_active' => true,
                ]
            );
        }

        $dentalClinics = Poliklinik::query()
            ->where('jenis', 'gigi')
            ->get();

        foreach ($dentalClinics as $clinic) {
            foreach (DentalCatalog::procedures() as $procedure) {
                $existing = Tindakan::withTrashed()
                    ->where('poliklinik_id', $clinic->id)
                    ->where('kode', $procedure['code'])
                    ->first();

                if ($existing !== null) {
                    continue;
                }

                Tindakan::query()->create([
                    'kode' => $procedure['code'],
                    'kode_icd9' => $procedure['default_icd9cm'],
                    'nama' => $procedure['label'],
                    'kategori' => 'medis',
                    'poliklinik_id' => $clinic->id,
                    'default_dental_region' => $procedure['default_dental_region'],
                    'consent_mode' => $procedure['consent_mode'],
                    'can_delegate_to_nurse' => $procedure['can_delegate_to_nurse'],
                    'is_active' => ! in_array($procedure['code'], ['PG-TDK-03', 'PG-TDK-04'], true),
                ]);
            }
        }
    }
}
