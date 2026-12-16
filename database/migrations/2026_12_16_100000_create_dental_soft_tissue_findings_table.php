<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('dental_soft_tissue_findings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('kunjungan_id')->constrained('kunjungan')->restrictOnDelete();
            $table->string('finding_code', 32);
            $table->string('location', 255);
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->timestamp('voided_at')->nullable()->index();
            $table->foreignId('voided_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->text('void_reason')->nullable();
            $table->unsignedTinyInteger('active_slot')->nullable()->default(1);
            $table->timestamps();
            $table->index(['kunjungan_id', 'finding_code', 'active_slot'], 'dental_soft_tissue_visit_code_active_idx');
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'pgsql') {
            DB::unprepared('CREATE TRIGGER protect_dental_soft_tissue_findings_voided_update BEFORE UPDATE ON dental_soft_tissue_findings FOR EACH ROW EXECUTE FUNCTION reject_voided_clinical_update()');
        } elseif (in_array($driver, ['sqlite', 'mysql'], true)) {
            DB::unprepared(match ($driver) {
                'sqlite' => "CREATE TRIGGER protect_dental_soft_tissue_findings_voided_update BEFORE UPDATE ON dental_soft_tissue_findings WHEN OLD.voided_at IS NOT NULL BEGIN SELECT RAISE(ABORT, 'Entri klinis yang dibatalkan dilindungi'); END",
                'mysql' => "CREATE TRIGGER protect_dental_soft_tissue_findings_voided_update BEFORE UPDATE ON dental_soft_tissue_findings FOR EACH ROW BEGIN IF OLD.voided_at IS NOT NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Entri klinis yang dibatalkan dilindungi'; END IF; END",
            });
        } else {
            throw new RuntimeException('Perlindungan riwayat temuan jaringan lunak belum tersedia untuk engine ini.');
        }

        DB::unprepared(match ($driver) {
            'sqlite' => "CREATE TRIGGER protect_dental_soft_tissue_findings_delete BEFORE DELETE ON dental_soft_tissue_findings BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END",
            'mysql' => "CREATE TRIGGER protect_dental_soft_tissue_findings_delete BEFORE DELETE ON dental_soft_tissue_findings FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catatan klinis dilindungi'",
            'pgsql' => 'CREATE TRIGGER protect_dental_soft_tissue_findings_delete BEFORE DELETE ON dental_soft_tissue_findings FOR EACH ROW EXECUTE FUNCTION reject_clinical_mutation()',
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Riwayat temuan jaringan lunak gigi dilindungi; gunakan forward fix.');
    }
};
