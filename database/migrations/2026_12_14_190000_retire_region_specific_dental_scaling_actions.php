<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('tindakan')
            ->whereIn('kode', ['PG-TDK-03', 'PG-TDK-04'])
            ->whereIn('poliklinik_id', DB::table('poliklinik')->where('jenis', 'gigi')->select('id'))
            ->update(['is_active' => false, 'updated_at' => now()]);
    }

    public function down(): void
    {
        // Clinical master changes may have been made since this migration; do not reactivate them automatically.
    }
};
