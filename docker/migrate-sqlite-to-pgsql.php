<?php

declare(strict_types=1);

/**
 * One-off cutover helper: copy every table from a SQLite snapshot into a
 * PostgreSQL database whose schema was created by the current migrations.
 *
 * Safety rules:
 *  - refuses a non-empty target table (never merges or overwrites),
 *  - runs inside a single transaction with session_replication_role=replica so
 *    insert order does not matter, then resets every id sequence,
 *  - verifies row counts and per-column value presence before committing,
 *  - reports (and fails on) SQLite tables that hold rows but have no target.
 *
 * Run inside the app container (it has pdo_sqlite and pdo_pgsql):
 *
 *   php docker/migrate-sqlite-to-pgsql.php /path/snapshot.sqlite [--dry-run] [table...]
 */

$root = dirname(__DIR__);
$sqlitePath = $argv[1] ?? $root.'/database/database.sqlite';
$dryRun = in_array('--dry-run', $argv, true);
// Tables a migration seeds itself (hari_libur_praktik) have to be replaced by
// the snapshot instead of aborting the whole copy.
$replace = array_values(array_filter(array_map(
    static fn (string $arg): string => substr($arg, strlen('--replace=')),
    array_filter($argv, static fn (string $arg): bool => str_starts_with($arg, '--replace=')),
)));
$onlyTables = array_values(array_filter(
    array_slice($argv, 2),
    static fn (string $arg): bool => ! str_starts_with($arg, '--'),
));

if (! is_file($sqlitePath)) {
    fwrite(STDERR, "SQLite snapshot not found: {$sqlitePath}\n");
    exit(1);
}

// Process environment wins over .env so the caller can target another database.
$env = getenv() + (parse_ini_file($root.'/.env', false, INI_SCANNER_RAW) ?: []);

$sqlite = new PDO('sqlite:'.$sqlitePath, null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$sqlite->exec('PRAGMA query_only = ON');

$pg = new PDO(
    sprintf('pgsql:host=%s;port=%s;dbname=%s;sslmode=%s',
        $env['DB_HOST'] ?? '127.0.0.1', $env['DB_PORT'] ?? '5432',
        $env['DB_DATABASE'] ?? 'klinik_pratama', $env['DB_SSLMODE'] ?? 'prefer'),
    $env['DB_USERNAME'] ?? 'root',
    $env['DB_PASSWORD'] ?? '',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
);

$pgColumns = [];
foreach ($pg->query("select table_name, column_name, udt_name from information_schema.columns where table_schema = 'public'") as $row) {
    $pgColumns[$row['table_name']][$row['column_name']] = $row['udt_name'];
}

/** SQLite has no strict typing; map each stored value onto the PostgreSQL type. */
function castValue(mixed $value, string $type): mixed
{
    if ($value === null) {
        return null;
    }

    $string = is_string($value) ? $value : null;
    $blank = $string !== null && trim($string) === '';

    return match (true) {
        // PG boolean text input accepts 't'/'f'/'true'/'false'; '' is not valid.
        $type === 'bool' => $value === true || (int) $value === 1 ? 'true' : 'false',
        in_array($type, ['json', 'jsonb'], true) => $blank ? null : (string) $value,
        $blank && in_array($type, ['date', 'time', 'timetz', 'timestamp', 'timestamptz', 'inet', 'cidr', 'macaddr', 'uuid'], true) => null,
        $blank && in_array($type, ['numeric', 'int2', 'int4', 'int8', 'float4', 'float8'], true) => null,
        $type === 'bytea' => '\x'.bin2hex((string) $value),
        default => is_bool($value) ? ($value ? 'true' : 'false') : $value,
    };
}

/** A column is "present" when it holds a value that survives the cast. */
function isPresent(mixed $value, string $type): bool
{
    return castValue($value, $type) !== null;
}

$quote = static fn (string $identifier): string => '"'.str_replace('"', '""', $identifier).'"';

$sqliteTables = $sqlite->query("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name")
    ->fetchAll(PDO::FETCH_COLUMN);
if ($onlyTables !== []) {
    $sqliteTables = array_values(array_intersect($sqliteTables, $onlyTables));
}

$report = [];
$failures = [];

foreach (array_diff($sqliteTables, array_keys($pgColumns)) as $orphan) {
    $count = (int) $sqlite->query('select count(*) from '.$quote($orphan))->fetchColumn();
    $report[$orphan] = ['sqlite' => $count, 'pg' => 0, 'copied' => 0, 'note' => 'not in schema'];
    if ($count > 0) {
        $failures[] = "{$orphan} has {$count} rows but no PostgreSQL table";
    }
}

// The migration ledger belongs to the fresh schema, not to the SQLite snapshot.
$targets = array_values(array_diff(array_intersect($sqliteTables, array_keys($pgColumns)), ['migrations']));

if (! $dryRun) {
    $pg->exec('BEGIN');
    $pg->exec('SET session_replication_role = replica');
}

try {
    $copied = 0;

    foreach ($targets as $table) {
        $sqliteColumns = array_map(
            static fn (array $column): string => $column['name'],
            $sqlite->query('pragma table_info('.$quote($table).')')->fetchAll(),
        );
        $columns = array_values(array_filter($sqliteColumns, static fn (string $column): bool => isset($pgColumns[$table][$column])));

        $sqliteCount = (int) $sqlite->query('select count(*) from '.$quote($table))->fetchColumn();
        $pgCount = (int) $pg->query('select count(*) from '.$quote($table))->fetchColumn();

        if ($columns === []) {
            $report[$table] = ['sqlite' => $sqliteCount, 'pg' => $pgCount, 'copied' => 0, 'note' => 'no shared columns'];
            continue;
        }
        if ($pgCount > 0 && in_array($table, $replace, true) && ! $dryRun) {
            $pg->exec('delete from '.$quote($table));
            $pgCount = 0;
        }
        if ($pgCount > 0) {
            $failures[] = "{$table} already holds {$pgCount} rows; target must be empty (or pass --replace={$table})";
            $report[$table] = ['sqlite' => $sqliteCount, 'pg' => $pgCount, 'copied' => 0, 'note' => 'target not empty'];
            continue;
        }


        $rows = $sqlite->query('select '.implode(',', array_map($quote, $columns)).' from '.$quote($table))->fetchAll();
        $sqlitePresent = [];
        foreach ($columns as $column) {
            $sqlitePresent[$column] = 0;
            foreach ($rows as $row) {
                $sqlitePresent[$column] += isPresent($row[$column], $pgColumns[$table][$column]) ? 1 : 0;
            }
        }

        if ($rows !== [] && ! $dryRun) {
            $chunkSize = max(1, (int) floor(20000 / count($columns)));
            foreach (array_chunk($rows, $chunkSize) as $chunk) {
                $placeholders = [];
                $bindings = [];
                foreach ($chunk as $row) {
                    $placeholders[] = '('.implode(',', array_fill(0, count($columns), '?')).')';
                    foreach ($columns as $column) {
                        $bindings[] = castValue($row[$column], $pgColumns[$table][$column]);
                    }
                }
                $pg->prepare(sprintf('insert into %s (%s) values %s',
                    $quote($table),
                    implode(',', array_map($quote, $columns)),
                    implode(',', $placeholders),
                ))->execute($bindings);
            }
        }

        if (! $dryRun) {
            $copied += count($rows);
            $pgCountAfter = (int) $pg->query('select count(*) from '.$quote($table))->fetchColumn();
            if ($pgCountAfter !== $sqliteCount) {
                $failures[] = "{$table}: copied {$pgCountAfter} of {$sqliteCount} rows";
            }
            foreach ($columns as $column) {
                $pgPresent = (int) $pg->query('select count('.$quote($column).') from '.$quote($table))->fetchColumn();
                if ($pgPresent !== $sqlitePresent[$column]) {
                    $failures[] = "{$table}.{$column}: {$pgPresent} values present, source expects {$sqlitePresent[$column]}";
                }
            }
        }

        $report[$table] = ['sqlite' => $sqliteCount, 'pg' => $pgCount, 'copied' => count($rows)];
    }

    if (! $dryRun) {
        // New inserts must not collide with copied ids. Not every table has an
        // integer id (cache and sessions are keyed by string), so filter first.
        foreach ($targets as $table) {
            if (! in_array($pgColumns[$table]['id'] ?? null, ['int2', 'int4', 'int8'], true)) {
                continue;
            }
            $sequence = $pg->query('select pg_get_serial_sequence('.$pg->quote('public.'.$table).", 'id')")->fetchColumn();
            $pg->prepare(
                'select setval(?, coalesce((select max("id") from '.$quote($table).'), 1), (select max("id") is not null from '.$quote($table).'))',
            )->execute([$sequence]);
        }
    }

    if (! $dryRun) {
        if ($failures === []) {
            $pg->exec('COMMIT');
        } else {
            $pg->exec('ROLLBACK');
        }
    }
} catch (Throwable $exception) {
    if (! $dryRun) {
        $pg->exec('ROLLBACK');
    }
    fwrite(STDERR, 'FAILED: '.$exception->getMessage()."\n");
    exit(3);
} finally {
    if (! $dryRun) {
        $pg->exec('SET session_replication_role = origin');
    }
}

$line = static fn (string $label, array $cells): string => str_pad($label, 36)
    .implode('  ', array_map(static fn ($value): string => str_pad((string) $value, 10, ' ', STR_PAD_LEFT), $cells));

printf("%s\n", $line('table', ['sqlite', 'pg_before', 'copied']));
foreach ($report as $table => $result) {
    printf("%s%s\n", $line($table, [$result['sqlite'], $result['pg'], $result['copied']]),
        isset($result['note']) ? '  ['.$result['note'].']' : '');
}
printf("\n%d tables, %d rows copied%s\n", count($report), $copied ?? 0, $dryRun ? ' (dry run)' : '');

foreach ($failures as $failure) {
    fwrite(STDERR, "ERROR: {$failure}\n");
}

exit($failures === [] ? 0 : 4);
