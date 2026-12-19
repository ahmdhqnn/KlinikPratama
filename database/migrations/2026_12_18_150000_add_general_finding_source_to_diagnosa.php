<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('diagnosa', function (Blueprint $table) {
            $table->string('source_body_finding_id', 64)->nullable();
            $table->string('source_body_finding_hash', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('diagnosa', function (Blueprint $table) {
            $table->dropColumn(['source_body_finding_id', 'source_body_finding_hash']);
        });
    }
};
