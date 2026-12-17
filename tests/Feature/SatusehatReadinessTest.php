<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\GeneralConsentService;
use App\Models\Diagnosa;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\SatusehatReadiness;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Tests\TestCase;

class SatusehatReadinessTest extends TestCase
{
    use RefreshDatabase;

    public function test_unverified_diagnosis_stays_unmapped_even_after_final_examination(): void
    {
        KlinikSetting::create(['nama_klinik' => 'Klinik Uji', 'satusehat_org_id' => 'ORG-UJI']);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-READY', 'nama' => 'Pasien Uji']);
        $visit = Kunjungan::create(['no_kunjungan' => 'KNJ-READY', 'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai']);
        $exam = $visit->pemeriksaan()->create(['status' => 'selesai', 'signed_at' => now()]);
        Diagnosa::create(['pemeriksaan_id' => $exam->id, 'kode_icd10' => 'R50.9', 'nama_diagnosa' => 'Diagnosis uji',
            'code_system' => 'icd10_who', 'coding_status' => 'unresolved']);
        app()->instance(GeneralConsentService::class, Mockery::mock(GeneralConsentService::class)
            ->shouldReceive('summary')->andReturn(['active' => true, 'satusehatSharing' => 'opt_in'])->getMock());
        app()->instance(ClinicalNoteRecorder::class, Mockery::mock(ClinicalNoteRecorder::class)
            ->shouldReceive('verify')->andReturn(true)->getMock());

        $status = app(SatusehatReadiness::class)->recent()[0];
        $this->assertSame('Perlu verifikasi kode diagnosis ICD-10 WHO', $status['condition']);
        $this->assertStringContainsString('Perlu pemetaan', $status['encounter']);
    }
}
