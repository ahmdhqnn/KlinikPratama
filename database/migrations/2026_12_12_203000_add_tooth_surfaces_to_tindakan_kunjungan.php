<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tindakan_kunjungan', function (Blueprint $table) {
            $table->json('tooth_surfaces')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tindakan_kunjungan', function (Blueprint $table) {
            $table->dropColumn('tooth_surfaces');
        });
    }
};
