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
        // Clear only the unchanged presets from the dental revamp. Historical
        // procedures and administrator-customized names/codes are not rewritten.
        foreach ([
            ['PG-TDK-02', 'Medikasi', '99.29'],
            ['PG-TDK-09', 'Pengisian Saluran Akar Gigi', '23.72'],
            ['PG-TDK-13', 'Pemasangan Gigi Palsu / Cementing GTC', '23.42'],
            ['PG-TDK-15', 'Polishing, Splinting', '24.7'],
        ] as [$code, $name, $previousCode]) {
            DB::table('tindakan')->where('kode', $code)->where('nama', $name)
                ->where('kode_icd9', $previousCode)
                ->whereIn('poliklinik_id', DB::table('poliklinik')->select('id')->where('jenis', 'gigi'))
                ->update(['kode_icd9' => null]);
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Data correction is intentionally not reversed: restoring an inferred
        // code would reintroduce an unsupported clinical assertion.
    }
};
