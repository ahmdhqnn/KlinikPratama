<?php

use App\Models\Kunjungan;
use App\Models\Pasien;
use App\VisitSchedulingService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

// Dedicated subprocess for the opt-in PostgreSQL concurrency regression.
if (PHP_SAPI !== 'cli') {
    exit(1);
}

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

try {
    $database = json_decode(getenv('CLINIC_TEST_DB_CONFIG') ?: '', true, flags: JSON_THROW_ON_ERROR);
    if (($database['driver'] ?? null) !== 'pgsql' || ! str_ends_with($database['database'] ?? '', '_test')) {
        throw new LogicException('An isolated PostgreSQL test database is required.');
    }
    config(['database.default' => 'pgsql', 'database.connections.pgsql' => $database]);
    DB::purge('pgsql');
    DB::setDefaultConnection('pgsql');
    DB::statement("SET application_name TO 'clinic_registration_race'");
    DB::transaction(function () use ($argv): void {
        $patient = Pasien::whereKey((int) $argv[1])->lockForUpdate()->firstOrFail();
        $clinicId = (int) $argv[2];
        $date = $argv[3];
        app(VisitSchedulingService::class)->ensureNoDuplicate($patient->id, $clinicId, $date);
        Kunjungan::create([
            'no_kunjungan' => 'RACE-'.Str::uuid(),
            'pasien_id' => $patient->id, 'poliklinik_id' => $clinicId,
            'tanggal' => $date, 'status' => 'menunggu', 'jenis_pasien' => 'lama',
        ]);
    }, attempts: 5);
    echo 'created';
} catch (ValidationException) {
    echo 'blocked';
} catch (Throwable $error) {
    // Never print connection configuration or credentials from a child process.
    fwrite(STDERR, get_class($error));
    exit(1);
}
