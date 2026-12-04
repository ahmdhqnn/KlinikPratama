<?php

use Symfony\Component\Process\Process;

$root = dirname(__DIR__);

require $root.'/vendor/autoload.php';

if (! is_file($root.'/.env')) {
    if (! copy($root.'/.env.example', $root.'/.env')) {
        exit(1);
    }

    $key = new Process([PHP_BINARY, 'artisan', 'key:generate', '--no-interaction'], $root);
    $key->mustRun(static function (string $type, string $output): void {
        fwrite($type === Process::ERR ? STDERR : STDOUT, $output);
    });
}

// PostgreSQL is the configured engine; its schema is created by `artisan migrate`.
// Only a `.env` that still points at SQLite needs the empty database file.
$env = parse_ini_file($root.'/.env', false, INI_SCANNER_RAW) ?: [];
if (($env['DB_CONNECTION'] ?? '') === 'sqlite') {
    $database = $root.'/database/database.sqlite';

    if (! is_file($database) && ! touch($database)) {
        exit(1);
    }
}
