<?php

namespace Tests\Feature;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DatabaseMaintenanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_fresh_database_has_no_broken_foreign_keys(): void
    {
        $this->artisan('clinic:audit-database')
            ->expectsOutputToContain('Tidak ditemukan pelanggaran foreign key.')
            ->assertSuccessful();
    }

    public function test_audit_reports_orphans_without_deleting_them(): void
    {
        Schema::create('audit_parents', function (Blueprint $table): void {
            $table->id();
        });
        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::create('audit_children', function (Blueprint $table) use ($sqlite): void {
            $table->id();
            $table->foreignId('parent_id')->nullable();
            if ($sqlite) {
                $table->foreign('parent_id')->references('id')->on('audit_parents');
            }
        });

        // Both drivers must store a row pointing at a missing parent so the audit
        // has something to report. PostgreSQL only allows that for a deferrable
        // constraint, so it is added explicitly; SQLite defers its own keys.
        if ($sqlite) {
            DB::statement('PRAGMA defer_foreign_keys = ON');
        } else {
            DB::statement('ALTER TABLE audit_children ADD CONSTRAINT audit_children_parent_id_foreign FOREIGN KEY (parent_id) REFERENCES audit_parents(id) DEFERRABLE INITIALLY DEFERRED');
        }

        try {
            DB::table('audit_children')->insert([['parent_id' => 999], ['parent_id' => null]]);

            // The audit exits non-zero on violations; roll back its savepoint so
            // the surrounding test transaction stays usable.
            $this->app['db']->statement('SAVEPOINT audit_run');
            try {
                $this->artisan('clinic:audit-database')
                    ->expectsOutputToContain('Ditemukan 1 pelanggaran foreign key.')
                    ->assertFailed();

                $this->assertDatabaseCount('audit_children', 2);
            } finally {
                $this->app['db']->statement($sqlite ? 'ROLLBACK TO audit_run' : 'ROLLBACK TO SAVEPOINT audit_run');
                $this->app['db']->statement($sqlite ? 'RELEASE audit_run' : 'RELEASE SAVEPOINT audit_run');
            }
        } finally {
            if ($sqlite) {
                DB::statement('PRAGMA defer_foreign_keys = OFF');
            } else {
                // A queued deferred violation blocks DROP; clearing the row and
                // forcing the constraint immediate flushes that queue.
                DB::table('audit_children')->whereNotNull('parent_id')->update(['parent_id' => null]);
                DB::statement('SET CONSTRAINTS audit_children_parent_id_foreign IMMEDIATE');
            }
            Schema::dropIfExists('audit_children');
            Schema::dropIfExists('audit_parents');
        }
    }

    public function test_membership_audit_context_can_be_rolled_back_and_reapplied(): void
    {
        $migration = require database_path('migrations/2026_10_08_160020_add_membership_audit_context.php');

        $migration->down();

        $this->assertFalse(Schema::hasColumn('clinical_audit_events', 'membership_id'));
        $this->assertFalse(Schema::hasColumn('clinical_audit_events', 'metadata'));

        $migration->up();

        $this->assertTrue(Schema::hasIndex('clinical_audit_events', ['membership_id']));
        $this->assertTrue(Schema::hasColumn('clinical_audit_events', 'metadata'));
    }

    public function test_clinical_relationship_lookups_have_indexes(): void
    {
        foreach (['diagnosa' => 'pemeriksaan_id', 'tindakan_kunjungan' => 'kunjungan_id', 'resep_obat' => 'resep_id', 'farmasi_item' => 'farmasi_id'] as $table => $column) {
            $this->assertTrue(Schema::hasIndex($table, [$column]), $table.'.'.$column);
        }
    }
}
