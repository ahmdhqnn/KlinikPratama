<?php

namespace App;

use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use ZipArchive;

class ClinicalBackup
{
    private const REFERENCED_FILE_COLUMNS = [
        ['kunjungan', 'lampiran'],
        ['users', 'signature_path'],
        ['pemeriksaan', 'signature_path_snapshot'],
        ['screening', 'signature_path_snapshot'],
        ['general_consents', 'evidence_path'],
        ['informed_consent', 'evidence_path'],
        ['patient_documents', 'file_path'],
    ];

    private function password(): string
    {
        $path = config('clinical_backup.key_file');
        if (! is_string($path) || ! is_file($path)) {
            throw new RuntimeException('Berkas kunci backup terpisah belum dikonfigurasi.');
        }
        $password = trim(file_get_contents($path));
        if (strlen($password) < 32) {
            throw new RuntimeException('Kunci backup harus memiliki sedikitnya 32 karakter acak.');
        }

        return $password;
    }

    public function create(bool $localOnly = false): string
    {
        if (! $localOnly && ! config('clinical_backup.offsite_confirmed')) {
            throw new RuntimeException('Lokasi off-site belum diverifikasi; gunakan --local-only hanya untuk checkpoint lokal.');
        }
        $password = $this->password();
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'pgsql'], true)) {
            throw new RuntimeException('Backup engine ini belum dikonfigurasi; gunakan backup native yang konsisten dan uji restore sebelum rilis.');
        }

        $work = storage_path('app/backup-work/'.Str::uuid());
        File::ensureDirectoryExists($work, 0700);
        $zip = new ZipArchive;
        $zipOpen = false;
        try {
            if ($driver === 'sqlite') {
                $dbArchiveName = 'database.sqlite';
                $dbArchivePath = $work.'/database.sqlite';
                DB::connection()->getPdo()->exec('VACUUM INTO '.DB::connection()->getPdo()->quote($dbArchivePath));
            } else {
                $dbArchiveName = 'database.pgsql.dump';
                $dbArchivePath = $work.'/database.pgsql.dump';
                $this->dumpPostgres($dbArchivePath);
            }

            if ($zip->open($work.'/backup.zip', ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('Arsip backup tidak dapat dibuat.');
            }
            $zipOpen = true;
            $files = [$dbArchiveName => $dbArchivePath];
            foreach (['clinical-attachments', 'signatures', 'consents', 'documents'] as $folder) {
                foreach (Storage::disk('local')->allFiles($folder) as $path) {
                    $files['private/'.$path] = Storage::disk('local')->path($path);
                }
            }
            foreach (Storage::disk('public')->allFiles('clinic') as $path) {
                $files['public/'.$path] = Storage::disk('public')->path($path);
            }
            if ($driver === 'pgsql') {
                $this->verifyCurrentReferencedFiles($files);
            }
            $manifest = [
                'format' => $driver === 'pgsql' ? 2 : 1,
                'driver' => $driver,
                'created_at' => now()->toIso8601String(),
                'local_only' => $localOnly,
                'files' => [],
            ];
            foreach ($files as $name => $path) {
                $manifest['files'][$name] = hash_file('sha256', $path);
                if (! $zip->addFile($path, $name) || ! $zip->setEncryptionName($name, ZipArchive::EM_AES_256, $password)) {
                    throw new RuntimeException('Enkripsi berkas backup gagal.');
                }
            }
            if (! $zip->addFromString('manifest.json', json_encode($manifest, JSON_THROW_ON_ERROR))
                || ! $zip->setEncryptionName('manifest.json', ZipArchive::EM_AES_256, $password)) {
                throw new RuntimeException('Enkripsi manifest backup gagal.');
            }
            if (! $zip->close()) {
                throw new RuntimeException('Penutupan arsip backup gagal.');
            }
            $zipOpen = false;
            $name = 'clinical-'.now()->format('Ymd-His').'-'.Str::uuid().'.zip';
            $stream = fopen($work.'/backup.zip', 'rb');
            try {
                if (! Storage::disk(config('clinical_backup.disk'))->put($name, $stream)) {
                    throw new RuntimeException('Penulisan backup ke lokasi tujuan gagal.');
                }
            } finally {
                fclose($stream);
            }
            // Read back from the destination: a successful upload alone is not verification.
            $this->verify($name);
            if (! Storage::disk(config('clinical_backup.disk'))->put('last-success.json', json_encode(['at' => now()->toIso8601String(), 'archive' => $name, 'driver' => $driver, 'local_only' => $localOnly, 'archive_verified' => true, 'restore_verified' => $driver === 'sqlite'], JSON_THROW_ON_ERROR))) {
                throw new RuntimeException('Status pemantauan backup belum dapat disimpan.');
            }
            $this->pruneOldArchives($name);

            return $name;
        } finally {
            try {
                if ($zipOpen) {
                    $zip->close();
                }
            } finally {
                $this->removeWorkspace($work);
            }
        }
    }

    public function verify(string $name, ?string $restoreDatabase = null): void
    {
        if (! preg_match('/^clinical-[A-Za-z0-9-]+\.zip$/D', $name)) {
            throw new RuntimeException('Nama arsip tidak valid.');
        }
        $password = $this->password();
        $work = storage_path('app/backup-work/'.Str::uuid());
        File::ensureDirectoryExists($work, 0700);
        $zip = new ZipArchive;
        $zipOpen = false;
        $restored = null;
        try {
            $source = Storage::disk(config('clinical_backup.disk'))->readStream($name);
            if (! is_resource($source)) {
                throw new RuntimeException('Arsip backup tidak tersedia.');
            }
            $target = fopen($work.'/backup.zip', 'wb');
            stream_copy_to_stream($source, $target);
            fclose($source);
            fclose($target);
            if ($zip->open($work.'/backup.zip') !== true) {
                throw new RuntimeException('Arsip backup tidak dapat dibuka.');
            }
            $zipOpen = true;
            if (! $zip->setPassword($password)) {
                throw new RuntimeException('Kunci arsip backup tidak dapat digunakan.');
            }
            $raw = $zip->getFromName('manifest.json');
            if ($raw === false) {
                throw new RuntimeException('Manifest tidak dapat didekripsi.');
            }
            $manifest = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
            $driver = $manifest['driver'] ?? 'sqlite';
            $format = $manifest['format'] ?? null;
            $dbEntryName = match (true) {
                $driver === 'sqlite' && $format === 1 => 'database.sqlite',
                $driver === 'pgsql' && $format === 1 => 'database.pgsql.json',
                $driver === 'pgsql' && $format === 2 => 'database.pgsql.dump',
                default => null,
            };
            if ($dbEntryName === null || empty($manifest['files'][$dbEntryName])) {
                throw new RuntimeException('Manifest backup tidak lengkap.');
            }
            foreach ($manifest['files'] as $path => $expected) {
                if ($path !== $dbEntryName && ((! str_starts_with($path, 'private/') && ! str_starts_with($path, 'public/clinic/')) || str_contains($path, '..') || str_contains($path, '\\'))) {
                    throw new RuntimeException('Path arsip tidak diizinkan.');
                }
                $entry = $zip->getStream($path);
                if (! is_resource($entry)) {
                    throw new RuntimeException('Berkas dalam arsip tidak dapat dibaca.');
                }
                $digest = hash_init('sha256');
                hash_update_stream($digest, $entry);
                fclose($entry);
                if (! hash_equals($expected, hash_final($digest))) {
                    throw new RuntimeException('Checksum backup tidak sesuai.');
                }
            }

            if ($driver === 'sqlite') {
                if ($restoreDatabase !== null) {
                    throw new RuntimeException('Uji restore PostgreSQL hanya berlaku untuk arsip PostgreSQL native.');
                }
                $entry = $zip->getStream('database.sqlite');
                $dbFile = fopen($work.'/restored.sqlite', 'wb');
                stream_copy_to_stream($entry, $dbFile);
                fclose($entry);
                fclose($dbFile);
                $restored = new \PDO('sqlite:'.$work.'/restored.sqlite');
                if ($restored->query('PRAGMA integrity_check')->fetchColumn() !== 'ok' || $restored->query('PRAGMA foreign_key_check')->fetchAll() !== []) {
                    throw new RuntimeException('Verifikasi database hasil pemulihan gagal.');
                }
                $this->verifyReferencedFilesFromSqlite($restored, $manifest['files']);
                $restored = null;
            } elseif ($format === 1) {
                $snapshotRaw = $zip->getFromName('database.pgsql.json');
                if ($snapshotRaw === false) {
                    throw new RuntimeException('Snapshot PostgreSQL tidak dapat dibaca.');
                }
                $snapshot = json_decode($snapshotRaw, true, flags: JSON_THROW_ON_ERROR);
                if (($snapshot['engine'] ?? null) !== 'pgsql' || ! is_array($snapshot['tables'] ?? null)) {
                    throw new RuntimeException('Format snapshot PostgreSQL tidak valid.');
                }
                $this->verifyReferencedFilesFromSnapshot($snapshot['tables'], $manifest['files']);
                if ($restoreDatabase !== null) {
                    throw new RuntimeException('Snapshot PostgreSQL lama tidak mendukung uji restore native.');
                }
            } else {
                $entry = $zip->getStream($dbEntryName);
                $dumpFile = fopen($work.'/database.pgsql.dump', 'wb');
                stream_copy_to_stream($entry, $dumpFile);
                fclose($entry);
                fclose($dumpFile);
                if (! Process::timeout(120)->run([config('clinical_backup.pg_restore_binary'), '--list', $work.'/database.pgsql.dump'])->successful()) {
                    throw new RuntimeException('Arsip PostgreSQL tidak dapat dibaca oleh pg_restore.');
                }
                if ($restoreDatabase !== null) {
                    $this->restorePostgresToIsolatedDatabase($work.'/database.pgsql.dump', $restoreDatabase, $manifest['files']);
                    if (! Storage::disk(config('clinical_backup.disk'))->put('last-restore-test.json', json_encode([
                        'at' => now()->toIso8601String(), 'archive' => $name, 'target' => $restoreDatabase,
                    ], JSON_THROW_ON_ERROR))) {
                        throw new RuntimeException('Status uji restore tidak dapat disimpan.');
                    }
                }
            }

            $zip->close();
            $zipOpen = false;
        } finally {
            $restored = null;
            try {
                if ($zipOpen) {
                    $zip->close();
                }
            } finally {
                $this->removeWorkspace($work);
            }
        }
    }

    private function dumpPostgres(string $destination): void
    {
        $config = DB::connection()->getConfig();
        $command = [
            config('clinical_backup.pg_dump_binary'), '--format=custom', '--no-owner', '--no-acl', '--no-password',
            '--host='.(string) $config['host'], '--port='.(string) $config['port'],
            '--username='.(string) $config['username'], '--file='.$destination,
            '--dbname='.(string) $config['database'],
        ];
        if (! Process::env($this->pgEnvironment($config))->timeout(600)->run($command)->successful() || ! is_file($destination) || filesize($destination) === 0) {
            throw new RuntimeException('pg_dump gagal membuat cadangan PostgreSQL yang dapat dibaca.');
        }
    }

    /** @param array<string, mixed> $config */
    private function pgEnvironment(array $config): array
    {
        return [
            'PGPASSWORD' => (string) ($config['password'] ?? ''),
            'PGSSLMODE' => (string) ($config['sslmode'] ?? 'prefer'),
        ];
    }

    /** @param array<string, string> $files */
    private function verifyCurrentReferencedFiles(array $files, ?Connection $connection = null): void
    {
        $connection ??= DB::connection();
        $schema = $connection->getSchemaBuilder();
        $missing = 0;
        foreach (self::REFERENCED_FILE_COLUMNS as [$table, $column]) {
            if (! $schema->hasTable($table) || ! $schema->hasColumn($table, $column)) {
                continue;
            }
            foreach ($connection->table($table)->whereNotNull($column)->cursor() as $row) {
                $value = $row->{$column};
                if ($value !== '') {
                    $missing += $this->countMissingArchivePaths($column, (string) $value, $files);
                }
            }
        }
        if ($schema->hasTable('klinik_settings') && $schema->hasColumn('klinik_settings', 'logo')) {
            foreach ($connection->table('klinik_settings')->whereNotNull('logo')->pluck('logo') as $logo) {
                $missing += array_key_exists('public/'.$logo, $files) ? 0 : 1;
            }
        }
        if ($missing > 0) {
            throw new RuntimeException('Backup belum lengkap: '.$missing.' referensi berkas klinis tidak tercakup arsip.');
        }
    }

    /** @param array<string, string> $files */
    private function restorePostgresToIsolatedDatabase(string $dump, string $targetDatabase, array $files): void
    {
        $source = DB::connection()->getConfig();
        if (! preg_match('/^clinic_restore_[a-z0-9_]{1,48}$/D', $targetDatabase) || $targetDatabase === $source['database']) {
            throw new RuntimeException('Database uji restore harus bernama clinic_restore_* dan berbeda dari database layanan.');
        }
        $target = DB::build([...$source, 'url' => null, 'database' => $targetDatabase, 'name' => 'clinical_restore_'.Str::uuid()]);
        try {
            if ($target->selectOne('SELECT current_database() AS name')->name !== $targetDatabase
                || (int) $target->selectOne("SELECT count(*) AS total FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema')")->total !== 0) {
                throw new RuntimeException('Database uji restore harus terpisah dan kosong.');
            }
            $command = [
                config('clinical_backup.pg_restore_binary'), '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', '--no-password',
                '--host='.(string) $source['host'], '--port='.(string) $source['port'],
                '--username='.(string) $source['username'], '--dbname='.$targetDatabase, $dump,
            ];
            if (! Process::env($this->pgEnvironment($source))->timeout(900)->run($command)->successful()) {
                throw new RuntimeException('Pemulihan PostgreSQL ke database uji gagal.');
            }
            if (! $target->getSchemaBuilder()->hasTable('pasien') || ! $target->getSchemaBuilder()->hasTable('kunjungan')) {
                throw new RuntimeException('Tabel klinis tidak ditemukan setelah uji restore.');
            }
            $this->verifyCurrentReferencedFiles($files, $target);
        } finally {
            $target->disconnect();
        }
    }

    private function verifyReferencedFilesFromSqlite(\PDO $database, array $files): void
    {
        $missing = 0;
        foreach (self::REFERENCED_FILE_COLUMNS as [$table, $column]) {
            $columns = $database->query("PRAGMA table_info($table)")->fetchAll(\PDO::FETCH_COLUMN, 1);
            if (! in_array($column, $columns, true)) {
                continue;
            }
            foreach ($database->query("SELECT $column FROM $table WHERE $column IS NOT NULL AND $column != ''", \PDO::FETCH_COLUMN, 0) as $value) {
                $missing += $this->countMissingArchivePaths($column, $value, $files);
            }
        }
        if ($missing > 0) {
            throw new RuntimeException('Backup belum lengkap: '.$missing.' referensi berkas klinis tidak tercakup arsip.');
        }
    }

    /**
     * @param  array<string, array{count: int, rows: list<array<string, mixed>>}>  $tables
     * @param  array<string, string>  $files
     */
    private function verifyReferencedFilesFromSnapshot(array $tables, array $files): void
    {
        $missing = 0;
        foreach (self::REFERENCED_FILE_COLUMNS as [$table, $column]) {
            foreach ($tables[$table]['rows'] ?? [] as $row) {
                $value = $row[$column] ?? null;
                if ($value !== null && $value !== '') {
                    $missing += $this->countMissingArchivePaths($column, (string) $value, $files);
                }
            }
        }
        if ($missing > 0) {
            throw new RuntimeException('Backup belum lengkap: '.$missing.' referensi berkas klinis tidak tercakup arsip.');
        }
    }

    /**
     * @param  array<string, string>  $files
     */
    private function countMissingArchivePaths(string $column, string $value, array $files): int
    {
        $missing = 0;
        $paths = [$value];
        if ($column === 'lampiran') {
            $attachments = json_decode($value, true, flags: JSON_THROW_ON_ERROR);
            if (! is_array($attachments) || ! array_is_list($attachments)) {
                throw new RuntimeException('Metadata lampiran pada backup perlu direkonsiliasi.');
            }
            $paths = [];
            foreach ($attachments as $attachment) {
                if (! is_array($attachment) || ! is_string($attachment['path'] ?? null)) {
                    throw new RuntimeException('Referensi lampiran pada backup belum lengkap.');
                }
                $paths[] = $attachment['path'];
            }
        }
        foreach ($paths as $path) {
            if (! is_string($path) || ! array_key_exists('private/'.$path, $files)) {
                $missing++;
            }
        }

        return $missing;
    }

    private function pruneOldArchives(string $keepArchive): void
    {
        $maxArchives = (int) config('clinical_backup.retain_archives', 30);
        if ($maxArchives <= 0) {
            return;
        }
        $disk = Storage::disk(config('clinical_backup.disk'));
        $archives = collect($disk->files())
            ->filter(fn (string $file): bool => (bool) preg_match('/^clinical-\d{8}-\d{6}-[A-Za-z0-9-]+\.zip$/D', $file))
            ->sortDesc()
            ->values();

        foreach ($archives->slice($maxArchives) as $expired) {
            if ($expired !== $keepArchive) {
                $disk->delete($expired);
            }
        }
    }

    private function removeWorkspace(string $work): void
    {
        $root = realpath(storage_path('app/backup-work'));
        $resolved = realpath($work);
        if ($root === false || $resolved === false || ! str_starts_with($resolved, $root.DIRECTORY_SEPARATOR) || is_link($work)) {
            throw new RuntimeException('Lokasi kerja backup tidak dapat diverifikasi untuk dibersihkan.');
        }
        if (! File::deleteDirectory($resolved)) {
            throw new RuntimeException('Workspace backup privat belum dapat dibersihkan. Periksa penyimpanan server.');
        }
    }
}
