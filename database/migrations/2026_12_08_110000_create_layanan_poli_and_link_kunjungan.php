<?php

use App\Models\LayananPoli;
use App\Models\Poliklinik;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('layanan_poli', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('poliklinik_id')->constrained('poliklinik')->restrictOnDelete();
            $table->string('kode', 32);
            $table->string('nama', 120);
            $table->string('deskripsi', 255)->nullable();
            $table->unsignedSmallInteger('urutan')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['poliklinik_id', 'kode']);
            $table->index(['poliklinik_id', 'is_active', 'urutan']);
        });

        Schema::table('kunjungan', function (Blueprint $table): void {
            $table->foreignId('layanan_poli_id')->nullable()->after('poliklinik_id')->constrained('layanan_poli')->nullOnDelete();
            $table->index(['poliklinik_id', 'layanan_poli_id']);
        });

        $this->restoreSqliteRetentionTrigger();
        Poliklinik::registrable()->get()->each(fn (Poliklinik $clinic) => LayananPoli::seedDefaults($clinic));
    }

    public function down(): void
    {
        Schema::table('kunjungan', function (Blueprint $table): void {
            $table->dropForeign(['layanan_poli_id']);
            $table->dropIndex(['poliklinik_id', 'layanan_poli_id']);
            $table->dropColumn('layanan_poli_id');
        });
        $this->restoreSqliteRetentionTrigger();
        Schema::dropIfExists('layanan_poli');
    }

    private function restoreSqliteRetentionTrigger(): void
    {
        if (Schema::getConnection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_kunjungan_delete BEFORE DELETE ON kunjungan BEGIN SELECT RAISE(ABORT, 'Catatan klinis dilindungi'); END");
        }
    }
};
