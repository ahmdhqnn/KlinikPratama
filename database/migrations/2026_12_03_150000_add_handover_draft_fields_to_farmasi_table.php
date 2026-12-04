<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('farmasi', function (Blueprint $table): void {
            if (! Schema::hasColumn('farmasi', 'recipient_name')) {
                $table->string('recipient_name', 200)->nullable()->after('prepared_at');
            }
            if (! Schema::hasColumn('farmasi', 'recipient_relationship')) {
                $table->string('recipient_relationship', 200)->nullable()->after('recipient_name');
            }
            if (! Schema::hasColumn('farmasi', 'recipient_verified')) {
                $table->boolean('recipient_verified')->default(false)->after('recipient_relationship');
            }
            if (! Schema::hasColumn('farmasi', 'counseling_completed')) {
                $table->boolean('counseling_completed')->default(false)->after('recipient_verified');
            }
            if (! Schema::hasColumn('farmasi', 'counseling_notes')) {
                $table->text('counseling_notes')->nullable()->after('counseling_completed');
            }
        });
    }

    public function down(): void
    {
        Schema::table('farmasi', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['recipient_name', 'recipient_relationship', 'recipient_verified', 'counseling_completed', 'counseling_notes'],
                fn (string $column): bool => Schema::hasColumn('farmasi', $column),
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        if (DB::connection()->getDriverName() === 'sqlite' && Schema::hasTable('farmasi')) {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_farmasi_delete BEFORE DELETE ON farmasi BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }
};
