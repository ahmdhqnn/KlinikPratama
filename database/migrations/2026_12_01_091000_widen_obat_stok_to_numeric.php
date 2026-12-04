<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * `obat.stok` was declared integer while `obat_batch.stok` and
     * `stok_mutasi` are decimal(12,2). `PersediaanRecorder::change()` recomputes
     * the ledger balance with two decimals, which PostgreSQL rejects on an
     * integer column as soon as a fractional balance appears. The batch ledger
     * is the source of truth, so widen the parent column to match it.
     */
    public function up(): void
    {
        Schema::table('obat', function (Blueprint $table): void {
            $table->decimal('stok', 12, 2)->default(0)->change();
        });
    }

    public function down(): void
    {
        DB::table('obat')->update(['stok' => DB::raw('ROUND(stok)')]);

        Schema::table('obat', function (Blueprint $table): void {
            $table->integer('stok')->default(0)->change();
        });
    }
};
