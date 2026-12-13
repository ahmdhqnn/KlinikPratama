<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $dentalClinicIds = DB::table('poliklinik')->where('jenis', 'gigi')->select('id');

        DB::table('tindakan')->whereIn('poliklinik_id', $dentalClinicIds)
            ->where('kode', 'PG-TDK-01')->where('nama', 'Konsultasi')->where('kode_icd9', '89.03')
            ->update(['kode_icd9' => '89.09', 'updated_at' => now()]);

        DB::table('tindakan')->whereIn('poliklinik_id', $dentalClinicIds)
            ->where('kode', 'PG-TDK-12')->where('nama', 'Pencetakan Gigi')->where('kode_icd9', '24.99')
            ->update(['kode_icd9' => null, 'updated_at' => now()]);

        DB::table('tindakan')->whereIn('poliklinik_id', $dentalClinicIds)
            ->where('kode', 'PG-TDK-08')->where('nama', 'Trepanasi (Open Bor), Irigasi')->where('kode_icd9', '23.71')
            ->update(['kode_icd9' => null, 'updated_at' => now()]);

        DB::table('tindakan')->whereIn('poliklinik_id', $dentalClinicIds)
            ->where('kode', 'PG-TDK-13')->where('nama', 'Pemasangan Gigi Palsu / Cementing GTC')
            ->update(['nama' => 'Pemasangan gigi tiruan lepasan', 'updated_at' => now()]);

        DB::table('tindakan')->whereIn('poliklinik_id', $dentalClinicIds)
            ->where('kode', 'PG-TDK-15')->where('nama', 'Polishing, Splinting')
            ->update(['nama' => 'Poles gigi (polishing)', 'kode_icd9' => DB::raw("CASE WHEN kode_icd9 IS NULL THEN '96.54' ELSE kode_icd9 END"), 'updated_at' => now()]);

        DB::table('tindakan')->whereIn('poliklinik_id', $dentalClinicIds)
            ->where('kode', 'PG-TDK-16')->where('nama', 'Curretage')
            ->update(['nama' => 'Kuretase periodontal', 'kode_icd9' => DB::raw("CASE WHEN kode_icd9 = '24.31' THEN NULL ELSE kode_icd9 END"), 'updated_at' => now()]);

        $dentalClinicId = DB::table('poliklinik')->where('jenis', 'gigi')->value('id');
        if ($dentalClinicId === null) {
            return;
        }

        foreach ([
            [
                'kode' => 'PG-TDK-17',
                'kode_icd9' => '23.42',
                'nama' => 'Sementasi gigi tiruan cekat (GTC)',
                'default_dental_region' => 'tooth',
                'consent_mode' => 'oral',
                'can_delegate_to_nurse' => false,
            ],
            [
                'kode' => 'PG-TDK-18',
                'kode_icd9' => null,
                'nama' => 'Splinting gigi',
                'default_dental_region' => 'tooth',
                'consent_mode' => 'oral',
                'can_delegate_to_nurse' => false,
            ],
        ] as $service) {
            DB::table('tindakan')->insertOrIgnore([
                ...$service,
                'kategori' => 'medis',
                'poliklinik_id' => $dentalClinicId,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        // Keep corrected catalog and history intact; use a forward migration for later clinical changes.
    }
};
