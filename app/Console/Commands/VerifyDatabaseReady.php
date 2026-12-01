<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class VerifyDatabaseReady extends Command
{
    protected $signature = 'clinic:verify-database';

    protected $description = 'Pastikan skema dan buku migrasi konsisten sebelum aplikasi melayani trafik';

    public function handle(): int
    {
        $connection = DB::connection();
        $driver = $connection->getDriverName();
        // getTableListing() returns schema-qualified names (public.users).
        $tables = array_map(
            static fn (string $table): string => str_contains($table, '.') ? substr($table, strrpos($table, '.') + 1) : $table,
            Schema::getTableListing(),
        );
        $hasSchema = $tables !== [];
        $ledger = in_array('migrations', $tables, true);
        $applied = $ledger ? DB::table('migrations')->count() : 0;

        if ($hasSchema && $applied === 0) {
            $this->error('Skema sudah ada tetapi buku migrasi kosong ('.$driver.'). Jalankan pemulihan/cutover terkontrol; `migrate` akan gagal pada tabel yang sudah ada.');

            return self::FAILURE;
        }

        if (! $hasSchema) {
            $this->info('Database kosong; migrasi akan membuat skema awal.');

            return self::SUCCESS;
        }

        $this->info('Database siap: '.$applied.' migrasi tercatat pada '.$driver.'.');

        return self::SUCCESS;
    }
}
