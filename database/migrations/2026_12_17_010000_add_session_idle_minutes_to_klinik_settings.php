<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('klinik_settings', function (Blueprint $table): void {
            $table->unsignedSmallInteger('session_idle_minutes')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('klinik_settings', function (Blueprint $table): void {
            $table->dropColumn('session_idle_minutes');
        });
    }
};
