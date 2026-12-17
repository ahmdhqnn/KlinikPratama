<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('kunjungan', function (Blueprint $table): void {
            $table->string('direct_medicine_decision', 20)->nullable();
            $table->text('direct_medicine_note')->nullable();
            $table->timestamp('direct_medicine_decided_at')->nullable();
            $table->foreignId('direct_medicine_decided_by')->nullable()->constrained('users')->nullOnDelete();
        });

        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->foreignId('kunjungan_id')->nullable()->constrained('kunjungan')->restrictOnDelete();
            $table->index(['kunjungan_id', 'status']);
        });

        $this->restoreSqliteRetentionTriggers();
    }

    public function down(): void
    {
        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->dropIndex(['kunjungan_id', 'status']);
            $table->dropConstrainedForeignId('kunjungan_id');
        });

        Schema::table('kunjungan', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('direct_medicine_decided_by');
            $table->dropColumn(['direct_medicine_decision', 'direct_medicine_note', 'direct_medicine_decided_at']);
        });

        $this->restoreSqliteRetentionTriggers();
    }

    private function restoreSqliteRetentionTriggers(): void
    {
        if (DB::connection()->getDriverName() !== 'sqlite') {
            return;
        }

        foreach (['kunjungan', 'farmasi_mandiris'] as $table) {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_{$table}_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }
};
