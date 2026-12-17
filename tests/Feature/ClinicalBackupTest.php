<?php

namespace Tests\Feature;

use App\ClinicalBackup;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class ClinicalBackupTest extends TestCase
{
    #[TestWith([null])]
    #[TestWith(['clinical-attachments/synthetic/report.pdf'])]
    #[TestWith(['signatures/synthetic/signature.png'])]
    #[TestWith(['consents/synthetic/general.pdf'])]
    public function test_backup_verification_checks_all_clinical_file_references_before_reporting_success(?string $missingPath): void
    {
        Storage::fake('local');
        Storage::fake('public');
        Storage::fake('clinical_backups');
        $database = storage_path('framework/testing/backup-references-'.Str::uuid().'.sqlite');
        $key = storage_path('framework/testing/backup-key-'.Str::uuid());
        file_put_contents($key, bin2hex(random_bytes(32)));
        $pdo = new \PDO('sqlite:'.$database);
        $pdo->exec('CREATE TABLE kunjungan (id INTEGER PRIMARY KEY, lampiran TEXT)');
        $pdo->exec('CREATE TABLE users (id INTEGER PRIMARY KEY, signature_path TEXT)');
        $pdo->exec('CREATE TABLE general_consents (id INTEGER PRIMARY KEY, evidence_path TEXT)');
        $pdo->prepare('INSERT INTO kunjungan (lampiran) VALUES (?)')->execute([json_encode([['path' => 'clinical-attachments/synthetic/report.pdf', 'voided_at' => '2026-11-19']])]);
        $pdo->exec("INSERT INTO users (signature_path) VALUES ('signatures/synthetic/signature.png')");
        $pdo->exec("INSERT INTO general_consents (evidence_path) VALUES ('consents/synthetic/general.pdf')");
        $pdo = null;
        config(['database.default' => 'backup_test', 'database.connections.backup_test' => ['driver' => 'sqlite', 'database' => $database], 'clinical_backup.key_file' => $key]);
        foreach (['clinical-attachments/synthetic/report.pdf', 'signatures/synthetic/signature.png', 'consents/synthetic/general.pdf'] as $path) {
            if ($path !== $missingPath) {
                Storage::disk('local')->put($path, 'synthetic evidence');
            }
        }
        try {
            if ($missingPath) {
                try {
                    app(ClinicalBackup::class)->create(localOnly: true);
                    $this->fail('Backup dengan referensi berkas hilang tidak boleh dinyatakan lulus.');
                } catch (\RuntimeException $error) {
                    $this->assertStringContainsString('referensi berkas klinis', $error->getMessage());
                }
                Storage::disk('clinical_backups')->assertMissing('last-success.json');
            } else {
                $name = app(ClinicalBackup::class)->create(localOnly: true);
                app(ClinicalBackup::class)->verify($name);
                Storage::disk('clinical_backups')->assertExists('last-success.json');
                $this->assertTrue(json_decode(Storage::disk('clinical_backups')->get('last-success.json'), true)['local_only']);
            }
        } finally {
            DB::purge('backup_test');
            @unlink($database);
            @unlink($key);
        }
    }

    public function test_encrypted_backup_is_read_back_and_database_and_file_checksums_are_verified(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        Storage::fake('clinical_backups');
        $database = storage_path('framework/testing/backup-source-'.Str::uuid().'.sqlite');
        $key = storage_path('framework/testing/backup-key-'.Str::uuid());
        file_put_contents($key, bin2hex(random_bytes(32)));
        $pdo = new \PDO('sqlite:'.$database);
        $pdo->exec('CREATE TABLE synthetic_records (id INTEGER PRIMARY KEY, note TEXT)');
        $pdo->exec("INSERT INTO synthetic_records (note) VALUES ('synthetic only')");
        $pdo = null;
        config(['database.default' => 'backup_test', 'database.connections.backup_test' => ['driver' => 'sqlite', 'database' => $database], 'clinical_backup.key_file' => $key]);
        Storage::disk('local')->put('clinical-attachments/synthetic/report.pdf', 'synthetic attachment');
        Storage::disk('public')->put('clinic/legacy-logo.png', 'synthetic logo');
        try {
            $service = app(ClinicalBackup::class);
            $name = $service->create(localOnly: true);
            Storage::disk('clinical_backups')->assertExists($name);
            $service->verify($name);
            $zip = new \ZipArchive;
            $this->assertTrue($zip->open(Storage::disk('clinical_backups')->path($name)));
            $this->assertFalse($zip->getFromName('database.sqlite'));
            $this->assertTrue($zip->setPassword(file_get_contents($key)));
            $this->assertSame('synthetic logo', $zip->getFromName('public/clinic/legacy-logo.png'));
            $zip->close();
            $status = json_decode(Storage::disk('clinical_backups')->get('last-success.json'), true);
            $this->assertTrue($status['local_only']);
            file_put_contents($key, bin2hex(random_bytes(32)));
            $this->expectException(\RuntimeException::class);
            $service->verify($name);
        } finally {
            DB::purge('backup_test');
            @unlink($database);
            @unlink($key);
        }
    }

    public function test_scheduled_backup_refuses_to_claim_unverified_local_storage_is_offsite(): void
    {
        config(['clinical_backup.offsite_confirmed' => false]);
        $this->expectException(\RuntimeException::class);
        app(ClinicalBackup::class)->create();
    }

    public function test_postgres_dump_uses_native_custom_format_without_password_in_arguments(): void
    {
        $path = storage_path('framework/testing/pg-dump-'.Str::uuid().'.dump');
        file_put_contents($path, 'synthetic dump for process assertion');
        config(['database.default' => 'backup_pg_test', 'database.connections.backup_pg_test' => [
            'driver' => 'pgsql', 'host' => '127.0.0.1', 'port' => '5432',
            'database' => 'clinic_source', 'username' => 'clinic_user', 'password' => 'private-password',
        ]]);
        Process::fake();
        try {
            (new \ReflectionMethod(ClinicalBackup::class, 'dumpPostgres'))->invoke(app(ClinicalBackup::class), $path);
            Process::assertRan(fn ($process) => is_array($process->command)
                && in_array('--format=custom', $process->command, true)
                && in_array('--dbname=clinic_source', $process->command, true)
                && ! in_array('private-password', $process->command, true)
                && ($process->environment['PGPASSWORD'] ?? null) === 'private-password');
        } finally {
            DB::purge('backup_pg_test');
            @unlink($path);
        }
    }

    public function test_native_postgres_archive_verifies_without_touching_service_database_and_rejects_unsafe_restore_target(): void
    {
        Storage::fake('clinical_backups');
        $key = storage_path('framework/testing/backup-key-'.Str::uuid());
        file_put_contents($key, bin2hex(random_bytes(32)));
        config(['clinical_backup.key_file' => $key]);
        $name = 'clinical-20261217-010000-'.Str::uuid().'.zip';
        $zip = new \ZipArchive;
        $this->assertTrue($zip->open(Storage::disk('clinical_backups')->path($name), \ZipArchive::CREATE));
        $dump = 'synthetic pg dump';
        $manifest = ['format' => 2, 'driver' => 'pgsql', 'files' => ['database.pgsql.dump' => hash('sha256', $dump)]];
        foreach (['database.pgsql.dump' => $dump, 'manifest.json' => json_encode($manifest, JSON_THROW_ON_ERROR)] as $entry => $content) {
            $this->assertTrue($zip->addFromString($entry, $content));
            $this->assertTrue($zip->setEncryptionName($entry, \ZipArchive::EM_AES_256, file_get_contents($key)));
        }
        $this->assertTrue($zip->close());
        Process::fake();
        try {
            app(ClinicalBackup::class)->verify($name);
            Process::assertRan(fn ($process) => in_array('--list', $process->command, true));
            $this->expectExceptionMessage('clinic_restore_*');
            app(ClinicalBackup::class)->verify($name, 'clinic_source');
        } finally {
            @unlink($key);
        }
    }
}
