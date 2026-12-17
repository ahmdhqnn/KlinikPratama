<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kunjungan_perawat', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('kunjungan_id')->constrained('kunjungan')->cascadeOnDelete();
            $table->foreignId('nakes_id')->constrained('nakes')->restrictOnDelete();
            $table->unsignedTinyInteger('slot');
            $table->foreignId('assigned_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('assigned_at');
            $table->timestamps();
            $table->unique(['kunjungan_id', 'slot']);
            $table->unique(['kunjungan_id', 'nakes_id']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE kunjungan_perawat ADD CONSTRAINT kunjungan_perawat_slot_check CHECK (slot IN (1, 2))');
        } elseif (DB::getDriverName() === 'sqlite') {
            DB::statement('CREATE TRIGGER kunjungan_perawat_slot_insert BEFORE INSERT ON kunjungan_perawat WHEN NEW.slot NOT IN (1, 2) BEGIN SELECT RAISE(ABORT, "Slot perawat tidak valid"); END');
            DB::statement('CREATE TRIGGER kunjungan_perawat_slot_update BEFORE UPDATE OF slot ON kunjungan_perawat WHEN NEW.slot NOT IN (1, 2) BEGIN SELECT RAISE(ABORT, "Slot perawat tidak valid"); END');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('kunjungan_perawat');
    }
};
