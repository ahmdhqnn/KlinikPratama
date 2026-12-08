<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Preserve event-time provenance without a mutable FK or guessed legacy backfill.
        Schema::table('clinical_audit_events', function (Blueprint $table): void {
            $table->unsignedBigInteger('actor_poliklinik_id')->nullable();
            $table->index(['actor_poliklinik_id', 'occurred_at'], 'audit_actor_clinic_occurred_index');
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Gunakan forward fix agar asal poli bukti audit tidak hilang.');
    }
};
