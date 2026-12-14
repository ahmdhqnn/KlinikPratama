<?php

namespace Tests\Feature;

use App\DentalCatalog;
use App\Models\ClinicalTerminology;
use App\Models\Diagnosa;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Tindakan;
use App\Models\TindakanKunjungan;
use Database\Seeders\DentalCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DentalCatalogAndSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_catalog_code_correction_preserves_customized_and_unrelated_services(): void
    {
        $dental = Poliklinik::create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $general = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $preset = Tindakan::create(['kode' => 'PG-TDK-02', 'nama' => 'Medikasi', 'kode_icd9' => '99.29', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        $custom = Tindakan::create(['kode' => 'PG-TDK-09', 'nama' => 'Layanan khusus klinik', 'kode_icd9' => '23.72', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        $unrelated = Tindakan::create(['kode' => 'PG-TDK-13', 'nama' => 'Pemasangan Gigi Palsu / Cementing GTC', 'kode_icd9' => '23.42', 'poliklinik_id' => $general->id, 'is_active' => true]);

        $migration = require database_path('migrations/2026_12_12_153041_correct_ambiguous_dental_catalog_defaults.php');
        $migration->up();
        $migration->up();

        $this->assertNull($preset->fresh()->kode_icd9);
        $this->assertSame('23.72', $custom->fresh()->kode_icd9);
        $this->assertSame('23.42', $unrelated->fresh()->kode_icd9);
    }

    public function test_clinical_review_alignment_updates_only_unchanged_dental_service_presets(): void
    {
        $dental = Poliklinik::create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $general = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);

        Tindakan::create(['kode' => 'PG-TDK-01', 'nama' => 'Konsultasi', 'kode_icd9' => '89.03', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        Tindakan::create(['kode' => 'PG-TDK-12', 'nama' => 'Pencetakan Gigi', 'kode_icd9' => '24.99', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        Tindakan::create(['kode' => 'PG-TDK-08', 'nama' => 'Trepanasi (Open Bor), Irigasi', 'kode_icd9' => '23.71', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        Tindakan::create(['kode' => 'PG-TDK-13', 'nama' => 'Pemasangan Gigi Palsu / Cementing GTC', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        Tindakan::create(['kode' => 'PG-TDK-15', 'nama' => 'Polishing, Splinting', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        Tindakan::create(['kode' => 'PG-TDK-16', 'nama' => 'Curretage', 'kode_icd9' => '24.31', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        $custom = Tindakan::create(['kode' => 'PG-CUSTOM', 'nama' => 'Kuretase khusus klinik', 'kode_icd9' => '24.31', 'poliklinik_id' => $dental->id, 'is_active' => true]);
        $unrelated = Tindakan::create(['kode' => 'PU-CUSTOM', 'nama' => 'Konsultasi', 'kode_icd9' => '89.03', 'poliklinik_id' => $general->id, 'is_active' => true]);

        $migration = require database_path('migrations/2026_12_13_180400_align_dental_catalog_with_clinical_review.php');
        $migration->up();
        $migration->up();

        $this->assertSame('89.09', Tindakan::query()->where('kode', 'PG-TDK-01')->value('kode_icd9'));
        $this->assertNull(Tindakan::query()->where('kode', 'PG-TDK-12')->value('kode_icd9'));
        $this->assertNull(Tindakan::query()->where('kode', 'PG-TDK-08')->value('kode_icd9'));
        $this->assertSame('Pemasangan gigi tiruan lepasan', Tindakan::query()->where('kode', 'PG-TDK-13')->value('nama'));
        $this->assertSame('Poles gigi (polishing)', Tindakan::query()->where('kode', 'PG-TDK-15')->value('nama'));
        $this->assertSame('96.54', Tindakan::query()->where('kode', 'PG-TDK-15')->value('kode_icd9'));
        $this->assertSame('Kuretase periodontal', Tindakan::query()->where('kode', 'PG-TDK-16')->value('nama'));
        $this->assertNull(Tindakan::query()->where('kode', 'PG-TDK-16')->value('kode_icd9'));
        $this->assertTrue(Tindakan::query()->where('poliklinik_id', $dental->id)->where('kode', 'PG-TDK-17')->where('kode_icd9', '23.42')->exists());
        $this->assertTrue(Tindakan::query()->where('poliklinik_id', $dental->id)->where('kode', 'PG-TDK-18')->whereNull('kode_icd9')->exists());
        $this->assertSame('24.31', $custom->fresh()->kode_icd9);
        $this->assertSame('89.03', $unrelated->fresh()->kode_icd9);
    }

    public function test_dental_catalog_exposes_22_diagnoses_19_procedures_and_location_formatting(): void
    {
        $diagnoses = DentalCatalog::diagnoses();
        $procedures = DentalCatalog::procedures();

        $this->assertCount(22, $diagnoses);
        $this->assertCount(19, $procedures);

        $diagnosisLabels = array_column($diagnoses, 'label');
        $this->assertContains('IP — Pulpitis Ireversibel (Irreversible Pulpitis)', $diagnosisLabels);
        $this->assertContains('HP — Hiperemia Pulpa (Hyperemic Pulp)', $diagnosisLabels);
        $this->assertContains('Pulpitis Akut', $diagnosisLabels);
        $this->assertContains('Pulpitis Kronis', $diagnosisLabels);
        $this->assertContains('Kalkulus (karang gigi)', $diagnosisLabels);
        $this->assertContains('TMJ (Kelainan Sendi Rahang)', $diagnosisLabels);
        $secondaryCaries = collect($diagnoses)->firstWhere('key', 'caries_sekunder');
        $this->assertSame('K02.8', $secondaryCaries['default_icd10']);
        $this->assertNull(collect($diagnoses)->firstWhere('key', 'pericoronitis_operculitis')['default_icd10']);
        $this->assertNull(collect($diagnoses)->firstWhere('key', 'abses_mandibula_maxilla')['default_icd10']);

        $scalingRa = collect($procedures)->firstWhere('label', 'Pembersihan Karang Gigi RA');
        $scalingRb = collect($procedures)->firstWhere('label', 'Pembersihan Karang Gigi RB');
        $scalingAnyArch = collect($procedures)->firstWhere('code', 'PG-TDK-19');
        $extraction = collect($procedures)->firstWhere('label', 'Pencabutan Gigi Tetap (Anesthesi Topical / Injeksi)');

        $this->assertNotNull($scalingRa);
        $this->assertSame('RA', $scalingRa['default_dental_region']);
        $this->assertSame('oral', $scalingRa['consent_mode']);
        $this->assertTrue($scalingRa['can_delegate_to_nurse']);

        $this->assertNotNull($scalingRb);
        $this->assertSame('RB', $scalingRb['default_dental_region']);
        $this->assertSame('Pembersihan Karang Gigi', $scalingAnyArch['label']);
        $this->assertSame('general', $scalingAnyArch['default_dental_region']);

        $this->assertNotNull($extraction);
        $this->assertSame('written', $extraction['consent_mode']);
        $this->assertFalse($extraction['can_delegate_to_nurse']);

        $consultation = collect($procedures)->firstWhere('code', 'PG-TDK-01');
        $this->assertSame('89.09', $consultation['default_icd9cm']);
        $polishing = collect($procedures)->firstWhere('code', 'PG-TDK-15');
        $this->assertSame('96.54', $polishing['default_icd9cm']);
        $rootFilling = collect($procedures)->firstWhere('code', 'PG-TDK-09');
        $this->assertNull($rootFilling['default_icd9cm']);
        $trepanation = collect($procedures)->firstWhere('code', 'PG-TDK-08');
        $this->assertNull($trepanation['default_icd9cm']);
        $curettage = collect($procedures)->firstWhere('code', 'PG-TDK-16');
        $this->assertNull($curettage['default_icd9cm']);
        $fixedBridge = collect($procedures)->firstWhere('code', 'PG-TDK-17');
        $this->assertSame('23.42', $fixedBridge['default_icd9cm']);
        $splinting = collect($procedures)->firstWhere('code', 'PG-TDK-18');
        $this->assertNull($splinting['default_icd9cm']);
        $this->assertFalse($splinting['can_delegate_to_nurse']);

        $this->assertSame('Rahang Atas (RA)', DentalCatalog::formatLocation('RA', null, null, null));
        $this->assertSame('Rahang Bawah (RB)', DentalCatalog::formatLocation('RB', null, null, null));
        $this->assertSame('Gigi 16 (O, M)', DentalCatalog::formatLocation(null, '16', ['16'], ['O', 'M']));
        $this->assertSame('Gigi 16, 17', DentalCatalog::formatLocation(null, null, ['16', '17'], null));
    }

    public function test_dental_catalog_seeder_is_idempotent_and_preserves_admin_customizations(): void
    {
        $poliGigi = Poliklinik::query()->create([
            'kode' => 'PG',
            'nama' => 'Poli Gigi',
            'jenis' => 'gigi',
            'is_active' => true,
        ]);

        $this->seed(DentalCatalogSeeder::class);

        $this->assertSame(19, Tindakan::query()->where('poliklinik_id', $poliGigi->id)->count());
        $this->assertTrue(
            ClinicalTerminology::query()
                ->where('code_system', 'icd10_who')
                ->where('code', 'K02.8')
                ->where('is_active', true)
                ->exists()
        );
        $this->assertTrue(
            ClinicalTerminology::query()
                ->where('code_system', 'icd10_who')
                ->where('code', 'K03.6')
                ->where('is_active', true)
                ->exists()
        );
        $this->assertTrue(
            ClinicalTerminology::query()
                ->where('code_system', 'icd9cm_procedure')
                ->where('code', '96.54')
                ->where('is_active', true)
                ->exists()
        );

        $scalingRa = Tindakan::query()
            ->where('poliklinik_id', $poliGigi->id)
            ->where('nama', 'Pembersihan Karang Gigi RA')
            ->firstOrFail();
        $scalingRa->update(['consent_mode' => 'written', 'can_delegate_to_nurse' => false]);

        $this->seed(DentalCatalogSeeder::class);

        $scalingRa->refresh();
        $this->assertSame(19, Tindakan::query()->where('poliklinik_id', $poliGigi->id)->count());
        $this->assertSame('written', $scalingRa->consent_mode);
        $this->assertFalse($scalingRa->can_delegate_to_nurse);

        $this->assertTrue(Tindakan::query()->where('poliklinik_id', $poliGigi->id)->where('kode', 'PG-TDK-17')->where('kode_icd9', '23.42')->exists());
        $this->assertTrue(Tindakan::query()->where('poliklinik_id', $poliGigi->id)->where('kode', 'PG-TDK-18')->whereNull('kode_icd9')->exists());
    }

    public function test_new_dental_revamp_schema_columns_persist_and_cast_properly(): void
    {
        $poliGigi = Poliklinik::query()->create([
            'kode' => 'PG',
            'nama' => 'Poli Gigi',
            'jenis' => 'gigi',
            'is_active' => true,
        ]);

        $dokter = Nakes::query()->create([
            'kode' => 'DRG-01',
            'nama' => 'Drg. Tan Jane Veronica',
            'kategori' => 'dokter',
            'jabatan' => 'dokter_gigi',
            'poliklinik_id' => $poliGigi->id,
            'is_active' => true,
        ]);

        $pasien = Pasien::query()->create([
            'no_rm' => 'RM-GIGI-001',
            'nama' => 'Budi Santoso',
            'jenis_kelamin' => 'L',
            'tanggal_lahir' => '1990-01-10',
        ]);

        $kunjungan = Kunjungan::query()->create([
            'no_kunjungan' => 'KJ-GIGI-001',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poliGigi->id,
            'dokter_id' => $dokter->id,
            'tanggal' => now()->toDateString(),
            'status' => 'diperiksa',
        ]);

        $pemeriksaan = Pemeriksaan::query()->create([
            'kunjungan_id' => $kunjungan->id,
            'dokter_id' => $dokter->id,
            'anamnesis' => 'Karang gigi rahang atas',
            'dental_follow_up' => 'rujuk_foto',
            'dental_follow_up_notes' => 'Foto panoramik',
            'status' => 'draft',
        ]);

        $diagnosa = Diagnosa::query()->create([
            'pemeriksaan_id' => $pemeriksaan->id,
            'kode_icd10' => 'K03.6',
            'nama_diagnosa' => 'Calculus',
            'coding_display' => 'Deposits [accretions] on teeth',
            'dental_region' => 'RA',
            'jenis' => 'primer',
        ]);

        $masterTindakan = Tindakan::query()->create([
            'kode' => 'PG-TDK-03',
            'kode_icd9' => '96.54',
            'nama' => 'Pembersihan Karang Gigi RA',
            'kategori' => 'medis',
            'poliklinik_id' => $poliGigi->id,
            'default_dental_region' => 'RA',
            'consent_mode' => 'oral',
            'can_delegate_to_nurse' => true,
            'is_active' => true,
        ]);

        $tindakanKunjungan = TindakanKunjungan::query()->create([
            'kunjungan_id' => $kunjungan->id,
            'tindakan_id' => $masterTindakan->id,
            'dokter_id' => $dokter->id,
            'nama_tindakan' => 'Pembersihan Karang Gigi RA',
            'kode_icd9cm' => '96.54',
            'jumlah' => 1,
            'dental_region' => 'RA',
            'tooth_fdis' => ['16', '17'],
            'execution_role' => 'dokter',
        ]);

        $this->assertSame('rujuk_foto', $pemeriksaan->fresh()->dental_follow_up);
        $this->assertSame('Foto panoramik', $pemeriksaan->fresh()->dental_follow_up_notes);
        $this->assertSame('RA', $diagnosa->fresh()->dental_region);
        $this->assertSame('Deposits [accretions] on teeth', $diagnosa->fresh()->coding_display);
        $this->assertSame('RA', $masterTindakan->fresh()->default_dental_region);
        $this->assertSame('RA', $tindakanKunjungan->fresh()->dental_region);
        $this->assertSame(['16', '17'], $tindakanKunjungan->fresh()->tooth_fdis);
    }
}
