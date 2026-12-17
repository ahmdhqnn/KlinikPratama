<?php

use App\Models\Poliklinik;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        Poliklinik::registrable()->get()->each(function (Poliklinik $clinic): void {
            $clinic->layananPoli()->firstOrCreate(
                ['kode' => $clinic->jenis === 'gigi' ? 'PG-OBAT' : 'PU-OBAT'],
                ['nama' => 'Layanan Obat Langsung', 'urutan' => $clinic->jenis === 'gigi' ? 6 : 5, 'is_active' => true],
            );
        });
    }

    public function down(): void
    {
        // Keep master rows because visits may reference them and a matching code may have predated this migration.
    }
};
