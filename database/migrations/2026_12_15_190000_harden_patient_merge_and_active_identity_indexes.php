<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();

        Schema::table('pasien', function (Blueprint $table): void {
            $table->foreignId('merged_into_pasien_id')->nullable()->after('kepesertaan_id')->constrained('pasien')->nullOnDelete();
            $table->timestamp('merged_at')->nullable()->after('merged_into_pasien_id');
        });

        // Replace full UNIQUE indexes on nip & kepesertaan_id with partial UNIQUE indexes (WHERE deleted_at IS NULL)
        if ($driver === 'pgsql') {
            DB::statement('ALTER TABLE pasien DROP CONSTRAINT IF EXISTS pasien_nip_unique');
            DB::statement('DROP INDEX IF EXISTS pasien_nip_unique');
            DB::statement('ALTER TABLE pasien DROP CONSTRAINT IF EXISTS pasien_kepesertaan_id_unique');
            DB::statement('DROP INDEX IF EXISTS pasien_kepesertaan_id_unique');
            DB::statement('CREATE UNIQUE INDEX pasien_nip_active_unique ON pasien (nip) WHERE deleted_at IS NULL AND nip IS NOT NULL');
            DB::statement('CREATE UNIQUE INDEX pasien_kepesertaan_id_active_unique ON pasien (kepesertaan_id) WHERE deleted_at IS NULL AND kepesertaan_id IS NOT NULL');
            DB::statement('CREATE INDEX pasien_nik_active_index ON pasien (nik) WHERE deleted_at IS NULL AND nik IS NOT NULL');
        } elseif ($driver === 'sqlite') {
            Schema::table('pasien', function (Blueprint $table): void {
                $table->dropUnique(['nip']);
                $table->dropUnique(['kepesertaan_id']);
            });
            DB::statement('CREATE UNIQUE INDEX pasien_nip_active_unique ON pasien (nip) WHERE deleted_at IS NULL AND nip IS NOT NULL');
            DB::statement('CREATE UNIQUE INDEX pasien_kepesertaan_id_active_unique ON pasien (kepesertaan_id) WHERE deleted_at IS NULL AND kepesertaan_id IS NOT NULL');
            DB::statement('CREATE INDEX pasien_nik_active_index ON pasien (nik) WHERE deleted_at IS NULL AND nik IS NOT NULL');

            // SQLite table rebuilds drop table triggers; restore protect_pasien_delete immediately.
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_pasien_delete BEFORE DELETE ON pasien BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END;");
        }

        Schema::create('patient_merge_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('primary_pasien_id')->constrained('pasien')->restrictOnDelete();
            $table->foreignId('merged_pasien_id')->constrained('pasien')->restrictOnDelete();
            $table->foreignId('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->json('moved_counts')->nullable();
            $table->json('inherited_fields')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['primary_pasien_id', 'created_at']);
            $table->index('merged_pasien_id');
        });

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_patient_merge_events_update BEFORE UPDATE ON patient_merge_events BEGIN SELECT RAISE(ABORT, 'Riwayat penggabungan pasien bersifat append-only'); END;");
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_patient_merge_events_delete BEFORE DELETE ON patient_merge_events BEGIN SELECT RAISE(ABORT, 'Riwayat penggabungan pasien bersifat append-only'); END;");
        } elseif ($driver === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION protect_patient_merge_events_immutable() RETURNS trigger AS \$\$ BEGIN RAISE EXCEPTION 'Riwayat penggabungan pasien bersifat append-only'; END; \$\$ LANGUAGE plpgsql;");
            DB::unprepared('CREATE TRIGGER protect_patient_merge_events_update BEFORE UPDATE ON patient_merge_events FOR EACH ROW EXECUTE FUNCTION protect_patient_merge_events_immutable();');
            DB::unprepared('CREATE TRIGGER protect_patient_merge_events_delete BEFORE DELETE ON patient_merge_events FOR EACH ROW EXECUTE FUNCTION protect_patient_merge_events_immutable();');
        }
    }

    public function down(): void
    {
        $driver = DB::connection()->getDriverName();

        if ($driver === 'sqlite') {
            DB::unprepared('DROP TRIGGER IF EXISTS protect_patient_merge_events_update');
            DB::unprepared('DROP TRIGGER IF EXISTS protect_patient_merge_events_delete');
        } elseif ($driver === 'pgsql') {
            DB::unprepared('DROP TRIGGER IF EXISTS protect_patient_merge_events_update ON patient_merge_events');
            DB::unprepared('DROP TRIGGER IF EXISTS protect_patient_merge_events_delete ON patient_merge_events');
            DB::unprepared('DROP FUNCTION IF EXISTS protect_patient_merge_events_immutable()');
        }

        Schema::dropIfExists('patient_merge_events');

        if ($driver === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS pasien_nip_active_unique');
            DB::statement('DROP INDEX IF EXISTS pasien_kepesertaan_id_active_unique');
            DB::statement('DROP INDEX IF EXISTS pasien_nik_active_index');
        } elseif ($driver === 'sqlite') {
            DB::statement('DROP INDEX IF EXISTS pasien_nip_active_unique');
            DB::statement('DROP INDEX IF EXISTS pasien_kepesertaan_id_active_unique');
            DB::statement('DROP INDEX IF EXISTS pasien_nik_active_index');
        }

        Schema::table('pasien', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('merged_into_pasien_id');
            $table->dropColumn('merged_at');
            $table->unique('nip');
            $table->unique('kepesertaan_id');
        });

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_pasien_delete BEFORE DELETE ON pasien BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END;");
        }
    }
};
