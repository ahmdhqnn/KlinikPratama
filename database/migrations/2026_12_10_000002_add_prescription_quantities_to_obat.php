<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('obat', fn (Blueprint $table) => $table->json('pilihan_jumlah')->nullable());
    }

    public function down(): void
    {
        Schema::table('obat', fn (Blueprint $table) => $table->dropColumn('pilihan_jumlah'));
    }
};
