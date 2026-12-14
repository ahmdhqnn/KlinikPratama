<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('poliklinik')->where('jenis', 'gigi')->pluck('id') as $clinicId) {
            DB::table('tindakan')->insertOrIgnore([
                'kode' => 'PG-TDK-19',
                'kode_icd9' => '96.54',
                'nama' => 'Pembersihan Karang Gigi',
                'kategori' => 'medis',
                'poliklinik_id' => $clinicId,
                'default_dental_region' => 'general',
                'consent_mode' => 'oral',
                'can_delegate_to_nurse' => true,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        // Keep an action that may already appear in a clinical record.
    }
};
