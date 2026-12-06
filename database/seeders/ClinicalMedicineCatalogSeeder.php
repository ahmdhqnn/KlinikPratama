<?php

namespace Database\Seeders;

use App\ClinicalAuditRecorder;
use App\Models\Obat;
use App\Rules\UniqueMedicineName;
use Illuminate\Database\Seeder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ClinicalMedicineCatalogSeeder extends Seeder
{
    public function run(): void
    {
        $catalog = json_decode(file_get_contents(database_path('data/katalog-klinis-190.json')), true, flags: JSON_THROW_ON_ERROR);
        DB::transaction(function () use ($catalog): void {
            $existing = Obat::withTrashed()->get();
            $created = 0;
            foreach ($catalog['items'] as $item) {
                if ($existing->contains(fn (Obat $medicine) => UniqueMedicineName::normalize($medicine->nama) === UniqueMedicineName::normalize($item['nama']))) {
                    continue;
                }
                if ($existing->contains('kode', $item['kode'])) {
                    throw new \RuntimeException('Kode '.$item['kode'].' sudah digunakan item lain. Tinjau sebelum impor katalog klinis.');
                }
                // Source only contains names: pharmacy must verify units and clinical metadata before activation.
                $medicine = Obat::create([...$item, 'stok' => 0, 'stok_minimum' => 0, 'konversi_satuan' => 1, 'is_active' => false]);
                $existing->push($medicine);
                $created++;
            }
            if ($created > 0) {
                app(ClinicalAuditRecorder::class)->record(Request::create('/console/clinical-medicine-catalog', 'POST'), 'medicine.catalog_seeded', metadata: ['source_sha256' => $catalog['sha256'], 'created' => $created]);
            }
        });
    }
}
