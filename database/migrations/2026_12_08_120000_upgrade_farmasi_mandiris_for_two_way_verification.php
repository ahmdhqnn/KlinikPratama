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
            $table->string('status', 32)->default('diserahkan');
            $table->string('initiated_by_role', 20)->default('farmasi');
            $table->foreignId('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('dokter_id')->nullable()->constrained('nakes')->nullOnDelete();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->boolean('doctor_clinical_checked')->default(false);
            $table->boolean('doctor_counseling_given')->default(false);
            $table->text('doctor_notes')->nullable();
            $table->text('rejection_reason')->nullable();
            $table->json('adjusted_from')->nullable();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->index(['poliklinik_id', 'status', 'created_at']);
            $table->index(['dokter_id', 'status']);
            $table->index(['pasien_id', 'status']);
        });
        DB::table('farmasi_mandiris')->whereNull('requested_by')->update(['requested_by' => DB::raw('petugas_id')]);
        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->foreignId('petugas_id')->nullable()->change();
            $table->timestamp('diserahkan_pada')->nullable()->change();
        });
        $this->restoreSqliteRetentionTrigger();
    }

    public function down(): void
    {
        if (DB::table('farmasi_mandiris')->whereNull('petugas_id')->orWhereNull('diserahkan_pada')->exists()) {
            throw new RuntimeException('Catatan obat belum diserahkan tidak dapat dikembalikan ke skema lama.');
        }
        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->foreignId('petugas_id')->nullable(false)->change();
            $table->timestamp('diserahkan_pada')->nullable(false)->change();
        });
        Schema::table('farmasi_mandiris', function (Blueprint $table): void {
            $table->dropIndex(['poliklinik_id', 'status', 'created_at']);
            $table->dropIndex(['dokter_id', 'status']);
            $table->dropIndex(['pasien_id', 'status']);
            $table->dropConstrainedForeignId('requested_by');
            $table->dropConstrainedForeignId('dokter_id');
            $table->dropConstrainedForeignId('verified_by');
            $table->dropConstrainedForeignId('cancelled_by');
            $table->dropColumn(['status', 'initiated_by_role', 'verified_at', 'doctor_clinical_checked',
                'doctor_counseling_given', 'doctor_notes', 'rejection_reason', 'adjusted_from', 'cancelled_at']);
        });
        $this->restoreSqliteRetentionTrigger();
    }

    private function restoreSqliteRetentionTrigger(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_farmasi_mandiris_delete BEFORE DELETE ON farmasi_mandiris BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }
};
