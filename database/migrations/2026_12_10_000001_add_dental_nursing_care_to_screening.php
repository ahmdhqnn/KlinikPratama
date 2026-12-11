<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('screening', function (Blueprint $table): void {
            $table->json('diagnosa_asuhan_gigi')->nullable();
            $table->string('dhe_status', 20)->nullable();
            $table->text('dhe_catatan')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('screening', function (Blueprint $table): void {
            $table->dropColumn(['diagnosa_asuhan_gigi', 'dhe_status', 'dhe_catatan']);
        });
    }
};
