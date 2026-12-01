<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * `2026_11_29_100000` memakai `change()`, yang membangun ulang tabel di
     * SQLite dan membuang `protect_farmasi_mandiris_delete` pada database yang
     * sudah terlanjur dimigrasikan. Migrasi ini memulihkan trigger tersebut.
     */
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! Schema::hasTable('farmasi_mandiris')) {
            return;
        }

        match ($driver) {
            'sqlite' => DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_farmasi_mandiris_delete BEFORE DELETE ON farmasi_mandiris BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END"),
            'pgsql' => DB::unprepared(<<<'SQL'
                DO $$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1 FROM pg_trigger t
                        JOIN pg_class c ON c.oid = t.tgrelid
                        JOIN pg_namespace n ON n.oid = c.relnamespace
                        WHERE NOT t.tgisinternal AND n.nspname = current_schema()
                          AND c.relname = 'farmasi_mandiris'
                          AND t.tgname = 'protect_farmasi_mandiris_delete'
                    ) THEN
                        CREATE TRIGGER protect_farmasi_mandiris_delete
                            BEFORE DELETE ON farmasi_mandiris
                            FOR EACH ROW EXECUTE FUNCTION reject_clinical_mutation();
                    END IF;
                END
                $$;
                SQL),
            default => throw new RuntimeException('Proteksi retensi farmasi_mandiris belum disiapkan untuk engine database ini.'),
        };
    }

    public function down(): void
    {
        throw new RuntimeException('Proteksi retensi tidak dilepas melalui rollback aplikasi; gunakan perubahan terkontrol oleh pengelola database.');
    }
};
