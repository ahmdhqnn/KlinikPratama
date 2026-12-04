<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $active = DB::table('poliklinik')->where('is_active', true)
                ->whereNull('deleted_at')->whereIn('jenis', ['umum', 'gigi']);
            $groups = (clone $active)->selectRaw('jenis, lower(trim(nama)) as label')
                ->groupByRaw('jenis, lower(trim(nama))')->havingRaw('count(*) > 1')->get();

            if ($groups->isNotEmpty()) {
                $references = [];
                foreach (Schema::getTableListing(schemaQualified: false) as $table) {
                    foreach (Schema::getForeignKeys($table) as $foreign) {
                        if ($foreign['foreign_table'] === 'poliklinik') {
                            $references[] = [$table, $foreign['columns'][0]];
                        }
                    }
                }

                foreach ($groups as $group) {
                    $rows = (clone $active)->where('jenis', $group->jenis)
                        ->whereRaw('lower(trim(nama)) = ?', [$group->label])->orderBy('id')->lockForUpdate()->get();
                    $used = $rows->filter(function ($row) use ($references): bool {
                        if ($row->depo_obat_id || filled($row->satusehat_org_id)) {
                            return true;
                        }
                        foreach ($references as [$table, $column]) {
                            if (DB::table($table)->where($column, $row->id)->exists()) {
                                return true;
                            }
                        }

                        return false;
                    });
                    if ($used->count() > 1) {
                        throw new RuntimeException('Poli aktif bernama sama memiliki relasi. Tinjau kode dan ID sebelum migrasi: '.$used->map(fn ($row) => $row->kode.' (#'.$row->id.')')->join(', '));
                    }

                    $keeper = $used->first() ?? $rows->first();
                    (clone $active)->whereIn('id', $rows->pluck('id'))->where('id', '!=', $keeper->id)
                        ->update(['is_active' => false, 'updated_at' => now()]);
                }
            }

        });

        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            Schema::table('poliklinik', function (Blueprint $table): void {
                $table->string('active_normalized_name')->virtualAs("CASE WHEN is_active AND deleted_at IS NULL AND jenis IN ('umum','gigi') THEN lower(trim(nama)) END");
                $table->unique(['jenis', 'active_normalized_name'], 'poliklinik_active_name_unique');
            });

            return;
        }

        DB::statement("CREATE UNIQUE INDEX poliklinik_active_name_unique ON poliklinik (jenis, lower(trim(nama))) WHERE is_active AND deleted_at IS NULL AND jenis IN ('umum','gigi')");
    }

    public function down(): void
    {
        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            Schema::table('poliklinik', function (Blueprint $table): void {
                $table->dropUnique('poliklinik_active_name_unique');
                $table->dropColumn('active_normalized_name');
            });

            return;
        }

        DB::statement('DROP INDEX IF EXISTS poliklinik_active_name_unique');
    }
};
