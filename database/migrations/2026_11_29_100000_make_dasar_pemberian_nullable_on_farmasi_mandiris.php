<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->text('dasar_pemberian')->nullable()->change();
        });

        // `change()` membuat Laravel membangun ulang tabel di SQLite, dan
        // pembangunan ulang itu membuang trigger retensi yang sudah terpasang.
        if (Schema::getConnection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_farmasi_mandiris_delete BEFORE DELETE ON farmasi_mandiris BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }

    public function down(): void
    {
        DB::table('farmasi_mandiris')->whereNull('dasar_pemberian')->update(['dasar_pemberian' => '']);

        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->text('dasar_pemberian')->nullable(false)->change();
        });

        if (Schema::getConnection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_farmasi_mandiris_delete BEFORE DELETE ON farmasi_mandiris BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }
};
