<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $names = DB::table('obat')->get(['id', 'nama'])->mapWithKeys(fn ($item) => [$item->id => mb_strtolower(preg_replace('/\s+/u', ' ', trim($item->nama)))]);
        if ($names->duplicates()->isNotEmpty()) {
            throw new RuntimeException('Nama obat/BHP ganda ditemukan, termasuk arsip. Tinjau ID: '.$names->filter(fn ($name) => $names->duplicates()->contains($name))->keys()->implode(', ').'. Migrasi tidak menggabungkan data klinis.');
        }
        Schema::table('obat', function (Blueprint $table): void {
            $table->string('normalized_name', 200)->nullable();
        });
        foreach ($names as $id => $name) {
            DB::table('obat')->where('id', $id)->update(['normalized_name' => $name]);
        }
        Schema::table('obat', function (Blueprint $table): void {
            $table->unique('normalized_name');
        });
    }

    public function down(): void
    {
        Schema::table('obat', function (Blueprint $table): void {
            $table->dropUnique(['normalized_name']);
            $table->dropColumn('normalized_name');
        });
    }
};
