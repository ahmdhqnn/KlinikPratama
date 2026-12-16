<?php

declare(strict_types=1);

/**
 * One-off reconciliation before 2026_11_29_090000_prevent_duplicate_active_clinic_names.
 *
 * The clinical data carries two active clinics per specialty:
 *   umum: POLI-UMM (manual, id 1) and PU (KemenparPreReleaseSeeder, id 3)
 *   gigi: POLI-GGI (manual, id 2) and PG (KemenparPreReleaseSeeder, id 4)
 *
 * The seeded rows are the canonical identity: every current staff assignment,
 * the per-clinic pharmacy depot (and therefore all usable stock) and the patient
 * registration flow point at them. The manual rows hold older visits, so their
 * references are moved onto the canonical clinic; no clinical row is deleted.
 *
 * Run inside the app container, idempotent:
 *
 *   php docker/reconcile-duplicate-poliklinik.php [--dry-run]
 */
$root = dirname(__DIR__);
$dryRun = in_array('--dry-run', $argv, true);

require $root.'/vendor/autoload.php';
$app = require $root.'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;

$merges = [
    ['jenis' => 'umum', 'canonical' => 'PU', 'duplicate' => 'POLI-UMM'],
    ['jenis' => 'gigi', 'canonical' => 'PG', 'duplicate' => 'POLI-GGI'],
];

$plan = [];
$problems = [];

foreach ($merges as $merge) {
    $canonical = DB::table('poliklinik')->where('kode', $merge['canonical'])->where('jenis', $merge['jenis'])->first();
    $duplicate = DB::table('poliklinik')->where('kode', $merge['duplicate'])->where('jenis', $merge['jenis'])->first();

    if (! $canonical || ! $duplicate) {
        $problems[] = "{$merge['jenis']}: canonical {$merge['canonical']} or duplicate {$merge['duplicate']} missing";

        continue;
    }

    // Guard rails: the surviving clinic must be active, and it must already own
    // the depot; otherwise stock would silently disappear from its pharmacy view.
    if (! $canonical->is_active || $canonical->deleted_at !== null) {
        $problems[] = "{$canonical->kode} is not active; refusing to merge into it";
    }
    if ($canonical->depo_obat_id === null) {
        $problems[] = "{$canonical->kode} has no depo_obat_id; refusing to merge into it";
    }

    // Every foreign key that points at poliklinik, discovered at runtime so a new
    // relation is never silently left behind on the retired row.
    $columns = [];
    foreach (DB::select("
        select tc.table_name, kcu.column_name
        from information_schema.table_constraints tc
        join information_schema.key_column_usage kcu
          on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
        join information_schema.constraint_column_usage ccu
          on tc.constraint_name = ccu.constraint_name and tc.table_schema = ccu.table_schema
        where tc.constraint_type = 'FOREIGN KEY' and ccu.table_name = 'poliklinik'
        order by 1, 2") as $reference) {
        $columns[] = [$reference->table_name, $reference->column_name];
    }

    $moves = [];
    foreach ($columns as [$table, $column]) {
        $count = (int) DB::table($table)->where($column, $duplicate->id)->count();
        if ($count > 0) {
            $moves[] = ['table' => $table, 'column' => $column, 'rows' => $count];
        }
    }

    $plan[] = ['canonical' => $canonical, 'duplicate' => $duplicate, 'moves' => $moves];
}

if ($problems !== []) {
    fwrite(STDERR, "ABORTED:\n - ".implode("\n - ", $problems)."\n");
    exit(2);
}

$format = static fn (string $label, array $cells): string => str_pad($label, 34).implode('  ', array_map(
    static fn ($value): string => str_pad((string) $value, 9, ' ', STR_PAD_LEFT), $cells));

foreach ($plan as $item) {
    printf("%s -> %s (%s)\n", $item['duplicate']->kode, $item['canonical']->kode, $item['duplicate']->jenis);
    printf("%s\n", $format('  table.column', ['rows']));
    foreach ($item['moves'] as $move) {
        printf("%s\n", $format('  '.$move['table'].'.'.$move['column'], [$move['rows']]));
    }
    if ($item['moves'] === []) {
        printf("  (no references; nothing to move)\n");
    }
    printf("  depo_obat_id %s -> %s, is_active -> false\n\n", $item['duplicate']->depo_obat_id ?? 'null', $item['canonical']->depo_obat_id);
}

if ($dryRun) {
    echo "Dry run: no changes written.\n";
    exit(0);
}

DB::transaction(function () use ($plan): void {
    foreach ($plan as $item) {
        foreach ($item['moves'] as $move) {
            DB::table($move['table'])->where($move['column'], $item['duplicate']->id)
                ->update([$move['column'] => $item['canonical']->id]);
        }

        // Release the depot and retire the duplicate so the guard migration can
        // create its unique index. The row is kept for audit and history.
        DB::table('poliklinik')->where('id', $item['duplicate']->id)->update([
            'is_active' => false,
            'depo_obat_id' => null,
            'updated_at' => now(),
        ]);
    }
});

echo "Reconciliation written.\n";
