<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $bundle = json_decode(file_get_contents(database_path('data/procedure-consent-drafts-2026-12-07.json')), true, flags: JSON_THROW_ON_ERROR);

        // Workbook review explicitly requires approval before clinical use.
        DB::transaction(function () use ($bundle): void {
            foreach ($bundle['templates'] as $template) {
                $identity = array_intersect_key($template, array_flip(['code', 'release', 'clinic_type', 'version']));
                if (DB::table('procedure_consent_templates')->where($identity)->exists()) {
                    continue;
                }

                DB::table('procedure_consent_templates')->insert([
                    ...$template,
                    'explanation' => json_encode($template['explanation'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                    'published_at' => null,
                    'published_by' => null,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        throw new RuntimeException('Draf SOP dapat sudah ditinjau atau diterbitkan; pertahankan riwayat dan gunakan forward fix.');
    }
};
