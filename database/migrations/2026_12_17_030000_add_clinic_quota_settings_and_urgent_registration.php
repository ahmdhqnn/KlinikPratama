<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('poliklinik', function (Blueprint $table): void {
            $table->unsignedSmallInteger('daily_quota')->nullable();
            $table->string('quota_mode', 16)->default('warning');
            $table->boolean('urgent_override_enabled')->default(false);
            $table->boolean('urgent_reason_required')->default(true);
        });
        Schema::table('kunjungan', function (Blueprint $table): void {
            $table->boolean('urgent_registration')->default(false);
            $table->string('urgent_reason', 500)->nullable();
            $table->foreignId('urgent_marked_by')->nullable()->constrained('users')->nullOnDelete();
        });
        $this->restoreSqliteVisitRetentionTrigger();
    }

    public function down(): void
    {
        Schema::table('kunjungan', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('urgent_marked_by');
            $table->dropColumn(['urgent_registration', 'urgent_reason']);
        });
        $this->restoreSqliteVisitRetentionTrigger();
        Schema::table('poliklinik', function (Blueprint $table): void {
            $table->dropColumn(['daily_quota', 'quota_mode', 'urgent_override_enabled', 'urgent_reason_required']);
        });
    }

    private function restoreSqliteVisitRetentionTrigger(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_kunjungan_delete BEFORE DELETE ON kunjungan BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }
};
