<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            // Native ALTER preserves the existing expression index and filtered role index.
            DB::statement('ALTER TABLE users ADD COLUMN poliklinik_id INTEGER REFERENCES poliklinik(id) ON DELETE SET NULL');
        } else {
            Schema::table('users', function (Blueprint $table): void {
                $table->foreignId('poliklinik_id')->nullable()->after('role')->constrained('poliklinik')->nullOnDelete();
            });
        }
        Schema::table('users', fn (Blueprint $table) => $table->index(['role', 'poliklinik_id', 'is_active']));

        $this->dropSlot('users_active_single_role_unique', 'active_single_role');

        DB::table('users')->where('role', 'admin')->whereNull('poliklinik_id')->update(['role' => 'super_admin']);
        $umumId = DB::table('poliklinik')->where('jenis', 'umum')->where('is_active', true)->whereNull('deleted_at')->orderBy('id')->value('id');
        if ($umumId !== null) {
            DB::table('users')->where('role', 'pendaftaran')->whereNull('poliklinik_id')->update(['poliklinik_id' => $umumId]);
        }

        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('active_super_admin_slot', 20)->virtualAs("CASE WHEN is_active = 1 AND role = 'super_admin' THEN role ELSE NULL END");
                $table->string('active_poli_role_slot', 20)->virtualAs("CASE WHEN is_active = 1 AND role IN ('admin', 'pendaftaran') THEN role ELSE NULL END");
                $table->unique('active_super_admin_slot', 'users_active_super_admin_unique');
                $table->unique(['active_poli_role_slot', 'poliklinik_id'], 'users_active_poli_slot_unique');
            });
        } else {
            $active = DB::getDriverName() === 'pgsql' ? 'is_active' : 'is_active = 1';
            DB::statement("CREATE UNIQUE INDEX users_active_super_admin_unique ON users (role) WHERE {$active} AND role = 'super_admin'");
            DB::statement("CREATE UNIQUE INDEX users_active_poli_slot_unique ON users (role, poliklinik_id) WHERE {$active} AND role IN ('admin', 'pendaftaran') AND poliklinik_id IS NOT NULL");
        }
    }

    public function down(): void
    {
        // Restoring global slots must never silently deactivate existing poli accounts.
        if (DB::table('users')->whereIn('role', ['super_admin', 'admin'])->where('is_active', true)->count() > 1
            || DB::table('users')->where('role', 'pendaftaran')->where('is_active', true)->count() > 1) {
            throw new RuntimeException('Tentukan satu akun admin dan satu akun pendaftaran aktif sebelum rollback cakupan poli.');
        }

        $this->dropSlot('users_active_super_admin_unique', 'active_super_admin_slot');
        $this->dropSlot('users_active_poli_slot_unique', 'active_poli_role_slot');
        DB::table('users')->where('role', 'super_admin')->update(['role' => 'admin']);

        Schema::table('users', fn (Blueprint $table) => $table->dropIndex(['role', 'poliklinik_id', 'is_active']));
        if (DB::getDriverName() === 'sqlite') {
            DB::statement('ALTER TABLE users DROP COLUMN poliklinik_id');
        } else {
            Schema::table('users', fn (Blueprint $table) => $table->dropConstrainedForeignId('poliklinik_id'));
        }

        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('active_single_role', 20)->virtualAs("CASE WHEN is_active = 1 AND role IN ('admin', 'pendaftaran') THEN role ELSE NULL END");
                $table->unique('active_single_role', 'users_active_single_role_unique');
            });
        } else {
            $active = DB::getDriverName() === 'pgsql' ? 'is_active' : 'is_active = 1';
            DB::statement("CREATE UNIQUE INDEX users_active_single_role_unique ON users (role) WHERE {$active} AND role IN ('admin', 'pendaftaran')");
        }
    }

    private function dropSlot(string $index, string $column): void
    {
        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            Schema::table('users', function (Blueprint $table) use ($index, $column): void {
                $table->dropUnique($index);
                $table->dropColumn($column);
            });
        } else {
            DB::statement("DROP INDEX {$index}".(DB::getDriverName() === 'sqlsrv' ? ' ON users' : ''));
        }
    }
};
