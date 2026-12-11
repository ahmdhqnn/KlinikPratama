<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('clinic:prune-expired-schedules')->dailyAt('00:10')->withoutOverlapping();
if (config('clinical_backup.enabled')) {
    // Lokasi off-site belum disahkan (CLINIC_BACKUP_OFFSITE_CONFIRMED=false), jadi
    // jadwal ini hanya checkpoint lokal. Hapus --local-only setelah tujuan off-site diverifikasi.
    Schedule::command('clinic:backup --local-only')->dailyAt('01:00')->timezone('Asia/Jakarta')->withoutOverlapping();
}
