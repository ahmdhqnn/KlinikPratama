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
    }

    public function down(): void
    {
        DB::table('farmasi_mandiris')->whereNull('dasar_pemberian')->update(['dasar_pemberian' => '']);

        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->text('dasar_pemberian')->nullable(false)->change();
        });
    }
};
