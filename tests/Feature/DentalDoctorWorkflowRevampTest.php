<?php

namespace Tests\Feature;

use App\Models\ClinicalTerminology;
use App\Models\InformedConsent;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\OdontogramFinding;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\Tindakan;
use App\Models\TindakanKunjungan;
use App\Models\User;
use Database\Seeders\DentalCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DentalDoctorWorkflowRevampTest extends TestCase
{
    use RefreshDatabase;

    private function seedDentalDoctorVisit(): array
    {
        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $this->seed(DentalCatalogSeeder::class);

        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true, 'poliklinik_id' => $poliGigi->id]);
        $dokter = Nakes::query()->create([
            'kode' => 'DRG-01',
            'nama' => 'Drg. Tan Jane Veronica',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'user_id' => $doctorUser->id,
            'poliklinik_id' => $poliGigi->id,
            'is_active' => true,
        ]);

        $nurse = Nakes::query()->create([
            'kode' => 'TGM-01',
            'nama' => 'Perawat Gigi A',
            'kategori' => 'perawat',
            'jabatan' => 'terapis_gigi',
            'poliklinik_id' => $poliGigi->id,
            'is_active' => true,
        ]);

        $pasien = Pasien::query()->create([
            'no_rm' => 'RM-DRG-01',
            'nama' => 'Dewi Lestari',
            'jenis_kelamin' => 'P',
            'tanggal_lahir' => '1992-03-15',
            'nip' => '199203152018012001',
            'telepon' => '081299998888',
            'unit_kerja' => 'D2',
        ]);

        $visit = Kunjungan::query()->create([
            'no_kunjungan' => 'KJ-DRG-01',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poliGigi->id,
            'dokter_id' => $dokter->id,
            'tanggal' => now()->toDateString(),
            'status' => 'pemeriksaan',
            'unit_kerja' => 'D2',
            'general_consent_required' => false,
        ]);

        Screening::query()->create([
            'kunjungan_id' => $visit->id,
            'petugas_id' => $nurse->id,
            'keluhan' => 'Karang gigi dan nyeri gigi geraham',
            'td_sistole' => 118,
            'td_diastole' => 76,
            'suhu' => 36.5,
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'risiko_medis_gigi' => ['tidak_ada'],
            'started_at' => now()->subMinutes(10),
            'submitted_at' => now()->subMinutes(5),
        ]);

        $pemeriksaan = Pemeriksaan::query()->create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $dokter->id,
            'anamnesis' => 'Karang gigi rahang atas dan ngilu gigi 16',
            'pemeriksaan_fisik' => 'Kalkulus supragingiva RA',
            'pemeriksaan_ekstraoral' => 'Simetris, tidak ada pembengkakan',
            'status' => 'draft',
        ]);

        return [$doctorUser, $visit, $pemeriksaan, $poliGigi];
    }

    public function test_rme_diagnoses_with_shared_icd10_preserve_indonesian_labels_and_allow_tooth_or_region_without_odontogram(): void
    {
        [$doctorUser, $visit, $pemeriksaan] = $this->seedDentalDoctorVisit();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => 'K04.0',
                'code_system' => 'icd10_who',
                'nama_diagnosa' => 'Pulpitis Akut',
                'jenis' => 'utama',
                'tooth_fdi' => '16',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => 'K04.0',
                'code_system' => 'icd10_who',
                'nama_diagnosa' => 'Pulpitis Kronis',
                'jenis' => 'tambahan',
                'tooth_fdi' => '26',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'kode_icd10' => 'K03.6',
                'code_system' => 'icd10_who',
                'nama_diagnosa' => 'Calculus',
                'jenis' => 'tambahan',
                'dental_region' => 'RA',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $diagnoses = $pemeriksaan->fresh()->diagnosa()->orderBy('id')->get();
        $this->assertCount(3, $diagnoses);
        $this->assertSame('Pulpitis Akut', $diagnoses[0]->nama_diagnosa);
        $this->assertSame('Pulpitis', $diagnoses[0]->coding_display);
        $this->assertSame('16', $diagnoses[0]->tooth_fdi);
        $this->assertSame('Pulpitis Kronis', $diagnoses[1]->nama_diagnosa);
        $this->assertSame('Pulpitis', $diagnoses[1]->coding_display);
        $this->assertSame('Calculus', $diagnoses[2]->nama_diagnosa);
        $this->assertSame('RA', $diagnoses[2]->dental_region);
    }

    public function test_scaling_ra_and_multi_tooth_procedures_create_single_row_and_support_inline_consent_but_reject_written(): void
    {
        [$doctorUser, $visit, , $poliGigi] = $this->seedDentalDoctorVisit();

        $scalingRa = Tindakan::query()
            ->where('poliklinik_id', $poliGigi->id)
            ->where('kode', 'PG-TDK-03')
            ->firstOrFail();

        $extraction = Tindakan::query()
            ->where('poliklinik_id', $poliGigi->id)
            ->where('kode', 'PG-TDK-11')
            ->firstOrFail();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
                'tindakan_id' => $scalingRa->id,
                'jumlah' => 1,
                'dental_region' => 'RA',
                'tooth_fdis' => ['16', '17'],
                'execution_role' => 'perawat',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSame(1, $visit->tindakanKunjungan()->count());
        $procedure = $visit->tindakanKunjungan()->firstOrFail();
        $this->assertSame('RA', $procedure->dental_region);
        $this->assertSame(['16', '17'], $procedure->tooth_fdis);
        $this->assertSame('perawat', $procedure->execution_role);

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $procedure), [
                'confirmed' => true,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSame(1, InformedConsent::query()->where('tindakan_kunjungan_id', $procedure->id)->count());

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
                'tindakan_id' => $extraction->id,
                'jumlah' => 1,
                'tooth_fdi' => '38',
                'execution_role' => 'dokter',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $writtenProc = $visit->tindakanKunjungan()->where('tindakan_id', $extraction->id)->firstOrFail();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $writtenProc), [
                'confirmed' => true,
            ])
            ->assertStatus(422);
    }

    public function test_dental_visit_finalizes_with_manual_diagnosis_manual_procedure_rujuk_foto_and_no_odontogram_or_caries_details(): void
    {
        [$doctorUser, $visit, $pemeriksaan] = $this->seedDentalDoctorVisit();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), [
                'is_manual' => true,
                'nama_diagnosa' => 'Suspek kelainan periapikal kronis',
                'jenis' => 'utama',
                'dental_region' => 'RB',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.store', $visit), [
                'nama_tindakan_manual' => 'Pembersihan lokal & irigasi saku gusi',
                'jumlah' => 1,
                'dental_region' => 'RB',
                'execution_role' => 'dokter',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $manualProc = $visit->tindakanKunjungan()->firstOrFail();
        $this->assertSame('manual', $manualProc->coding_status);

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.tindakan.consent-inline', $manualProc), ['confirmed' => true])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        OdontogramFinding::query()->create([
            'kunjungan_id' => $visit->id,
            'tooth_fdi' => '36',
            'surface' => 'O',
            'finding_code' => 'caries',
            'notes' => 'Karies oklusal',
            'recorded_by_user_id' => $doctorUser->id,
        ]);

        $this->actingAs($doctorUser)
            ->post(route('pelayanan.pemeriksaan.selesai', $visit), [
                'review_dental_assessment' => true,
                'review_performed_procedures' => true,
                'review_final_plan' => true,
                'signature_password' => 'password',
                'dental_follow_up' => 'rujuk_foto',
                'dental_follow_up_notes' => 'Foto panoramik rahang bawah',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $pemeriksaan->refresh();
        $this->assertSame('selesai', $pemeriksaan->status);
        $this->assertSame('rujuk_foto', $pemeriksaan->dental_follow_up);
        $this->assertSame('Foto panoramik rahang bawah', $pemeriksaan->dental_follow_up_notes);
        $this->assertSame('rujukan', $pemeriksaan->disposisi);
    }
}
