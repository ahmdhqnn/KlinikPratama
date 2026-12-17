<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('clinic:prune-expired-schedules')->dailyAt('00:10')->withoutOverlapping();
if (config('clinical_backup.enabled')) {
    $scope = config('clinical_backup.offsite_confirmed') ? '' : ' --local-only';
    Schedule::command('clinic:backup'.$scope)->dailyAt('01:00')->timezone('Asia/Jakarta')->withoutOverlapping();
}
