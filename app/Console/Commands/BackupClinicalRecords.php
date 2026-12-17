<?php

namespace App\Console\Commands;

use App\ClinicalBackup;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class BackupClinicalRecords extends Command
{
    protected $signature = 'clinic:backup {--local-only : Checkpoint lokal, bukan bukti off-site} {--verify= : Verifikasi arsip di lokasi tujuan tanpa menimpa database layanan} {--restore-test-db= : Pulihkan arsip PostgreSQL ke database kosong bernama clinic_restore_*}';

    protected $description = 'Cadangkan database dan berkas klinis ke arsip terenkripsi; uji restore PostgreSQL hanya ke database terpisah';

    public function handle(ClinicalBackup $backup): int
    {
        try {
            $restoreDatabase = $this->option('restore-test-db');
            if ($name = $this->option('verify')) {
                $backup->verify($name, $restoreDatabase ?: null);
                $this->info($restoreDatabase ? 'Uji restore ke database terpisah lulus.' : 'Verifikasi integritas arsip lulus; uji restore PostgreSQL dijalankan terpisah.');
            } else {
                if ($restoreDatabase) {
                    throw new \RuntimeException('Pilih arsip dengan --verify sebelum uji restore.');
                }
                $name = $backup->create((bool) $this->option('local-only'));
                $this->info('Backup terenkripsi dan verifikasi integritas arsip lulus: '.$name);
            }

            return self::SUCCESS;
        } catch (\Throwable $exception) {
            Log::critical('clinical_backup_failed', ['error_class' => $exception::class]);
            $this->error('Backup/verifikasi gagal. Periksa lokasi penyimpanan, kunci, kapasitas, dan runbook.');

            return self::FAILURE;
        }
    }
}
