<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tindakan_kunjungan', function (Blueprint $table): void {
            if (! Schema::hasColumn('tindakan_kunjungan', 'dental_region')) {
                $table->string('dental_region', 20)->nullable()->after('tooth_fdi');
            }
            if (! Schema::hasColumn('tindakan_kunjungan', 'tooth_fdis')) {
                $table->json('tooth_fdis')->nullable()->after('dental_region');
            }
        });

        Schema::table('diagnosa', function (Blueprint $table): void {
            if (! Schema::hasColumn('diagnosa', 'dental_region')) {
                $table->string('dental_region', 20)->nullable()->after('tooth_fdi');
            }
            if (! Schema::hasColumn('diagnosa', 'coding_display')) {
                $table->string('coding_display', 255)->nullable()->after('nama_diagnosa');
            }
        });

        Schema::table('pemeriksaan', function (Blueprint $table): void {
            if (! Schema::hasColumn('pemeriksaan', 'dental_follow_up')) {
                $table->string('dental_follow_up', 32)->nullable()->after('disposisi');
            }
            if (! Schema::hasColumn('pemeriksaan', 'dental_follow_up_notes')) {
                $table->text('dental_follow_up_notes')->nullable()->after('dental_follow_up');
            }
        });

        Schema::table('tindakan', function (Blueprint $table): void {
            if (! Schema::hasColumn('tindakan', 'default_dental_region')) {
                $table->string('default_dental_region', 20)->nullable()->after('consent_mode');
            }
        });
    }

    public function down(): void
    {
        Schema::table('tindakan', function (Blueprint $table): void {
            if (Schema::hasColumn('tindakan', 'default_dental_region')) {
                $table->dropColumn('default_dental_region');
            }
        });

        Schema::table('pemeriksaan', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['dental_follow_up', 'dental_follow_up_notes'],
                fn (string $column): bool => Schema::hasColumn('pemeriksaan', $column)
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        Schema::table('diagnosa', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['dental_region', 'coding_display'],
                fn (string $column): bool => Schema::hasColumn('diagnosa', $column)
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        Schema::table('tindakan_kunjungan', function (Blueprint $table): void {
            $columns = array_values(array_filter(
                ['dental_region', 'tooth_fdis'],
                fn (string $column): bool => Schema::hasColumn('tindakan_kunjungan', $column)
            ));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
