<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\DateRangeFilter;
use App\Exports\DoctorActivityExport;
use App\Exports\PemeriksaanExport;
use App\Models\Diagnosa;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\TindakanKunjungan;
use App\Models\User;
use App\PatientClinicalDetail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DentalRmeAndExportTest extends TestCase
{
    use RefreshDatabase;

    private function seedCompletedDentalVisit(): array
    {
        $poliGigi = Poliklinik::query()->create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true, 'poliklinik_id' => $poliGigi->id]);
        $dokter = Nakes::query()->create([
            'kode' => 'DRG-EXP-1',
            'nama' => 'Drg. Monique Wiryawan',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'user_id' => $doctorUser->id,
            'poliklinik_id' => $poliGigi->id,
            'is_active' => true,
        ]);

        $pasien = Pasien::query()->create([
            'no_rm' => 'RM-EXP-01',
            'nama' => 'Rina Kartika',
            'jenis_kelamin' => 'P',
            'tanggal_lahir' => '1991-07-20',
        ]);

        $visit = Kunjungan::query()->create([
            'no_kunjungan' => 'KJ-EXP-01',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poliGigi->id,
            'dokter_id' => $dokter->id,
            'tanggal' => today()->toDateString(),
            'status' => 'selesai',
        ]);

        $exam = Pemeriksaan::query()->create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $dokter->id,
            'anamnesis' => 'Karang gigi RA dan ngilu gigi 16',
            'disposisi' => 'rujukan',
            'dental_follow_up' => 'rujuk_foto',
            'dental_follow_up_notes' => 'Foto panoramik',
            'status' => 'selesai',
            'signed_by_user_id' => $doctorUser->id,
            'signed_at' => now(),
        ]);

        Diagnosa::query()->create([
            'pemeriksaan_id' => $exam->id,
            'kode_icd10' => 'K03.6',
            'nama_diagnosa' => 'Calculus',
            'coding_display' => 'Deposits [accretions] on teeth',
            'dental_region' => 'RA',
            'jenis' => 'utama',
        ]);

        $scaling = TindakanKunjungan::query()->create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $dokter->id,
            'nama_tindakan' => 'Pembersihan Karang Gigi RA',
            'kode_icd9cm' => '96.54',
            'jumlah' => 1,
            'dental_region' => 'RA',
            'execution_role' => 'dokter',
            'execution_status' => 'completed',
            'performed_at' => now(),
        ]);

        $filling = TindakanKunjungan::query()->create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $dokter->id,
            'nama_tindakan' => 'Penambalan Tetap (Composite, GIC)',
            'kode_icd9cm' => '23.2',
            'jumlah' => 1,
            'tooth_fdi' => '16',
            'tooth_fdis' => ['16'],
            'surfaces' => 'O',
            'execution_role' => 'dokter',
            'execution_status' => 'completed',
            'performed_at' => now(),
        ]);

        return [$visit, $exam, $scaling, $filling, $dokter, $doctorUser];
    }

    public function test_clinical_note_snapshot_and_patient_clinical_detail_preserve_dental_region_and_follow_up(): void
    {
        [$visit, $exam, , , , $doctorUser] = $this->seedCompletedDentalVisit();

        $recorder = app(ClinicalNoteRecorder::class);
        $snapshot = $recorder->snapshot($visit, $exam);
        $recorder->recordFinal($exam, $snapshot, $doctorUser->id);

        $this->assertSame('rujuk_foto', $snapshot['dental_follow_up']);
        $this->assertSame('Foto panoramik', $snapshot['dental_follow_up_notes']);
        $this->assertSame('RA', $snapshot['diagnoses'][0]['dental_region']);
        $this->assertSame('Deposits [accretions] on teeth', $snapshot['diagnoses'][0]['coding_display']);
        $this->assertSame('RA', $snapshot['treatments'][0]['dental_region']);
        $this->assertSame(['16'], $snapshot['treatments'][1]['tooth_fdis']);

        $detail = app(PatientClinicalDetail::class)->data($visit->fresh('pemeriksaan.clinicalNoteVersions'), [
            'id' => $visit->id,
            'number' => $visit->no_kunjungan,
            'clinic' => 'Poli Gigi',
            'serviceName' => 'Scaling',
            'clinicType' => 'gigi',
            'doctor' => 'Drg. Monique Wiryawan',
            'doctorSip' => null,
            'doctorStr' => null,
            'date' => today()->format('d/m/Y'),
            'status' => 'selesai',
            'examinationStarted' => true,
            'isReservation' => false,
            'examination' => ['signedAt' => now()->format('d/m/Y H:i'), 'signedBy' => 'Drg. Monique Wiryawan', 'signatureDataUrl' => null, 'integrityValid' => true],
            'treatments' => [],
            'procedureExecutions' => [],
            'supplyUsage' => [],
        ], 'tindakan');

        $historyEntries = $detail['sectionHistory'][0]['entries'] ?? [];
        $this->assertStringContainsString('Rahang Atas (RA)', $historyEntries[0]['text'] ?? '');
        $this->assertStringContainsString('Gigi 16 (O)', $historyEntries[1]['text'] ?? '');
    }

    public function test_pemeriksaan_and_doctor_activity_exports_include_dental_location_procedures_and_follow_up(): void
    {
        [$visit, , $scaling, $filling, $dokter] = $this->seedCompletedDentalVisit();
        $period = new DateRangeFilter(today()->toDateString(), today()->toDateString(), today()->toDateString());

        $examExport = new PemeriksaanExport($dokter->id, $period);
        $headings = $examExport->headings();
        $this->assertContains('Lokasi Gigi / Rahang', $headings);
        $this->assertContains('Tindakan', $headings);
        $this->assertContains('Tindak Lanjut', $headings);

        $visit->load(['pasien', 'poliklinik', 'layananPoli', 'pemeriksaan.diagnosa', 'tindakanKunjungan']);
        $mappedExam = $examExport->map($visit);
        $this->assertStringContainsString('Rahang Atas (RA)', implode(' | ', array_map('strval', $mappedExam)));
        $this->assertStringContainsString('Pembersihan Karang Gigi RA', implode(' | ', array_map('strval', $mappedExam)));
        $this->assertStringContainsString('Rujuk Foto', implode(' | ', array_map('strval', $mappedExam)));

        $activityExport = new DoctorActivityExport('tindakan', $dokter->id, $period);
        $this->assertContains('Lokasi Gigi / Rahang', $activityExport->headings());

        $scaling->load(['kunjungan.pasien', 'kunjungan.poliklinik', 'tindakan']);
        $filling->load(['kunjungan.pasien', 'kunjungan.poliklinik', 'tindakan']);

        $this->assertContains('Rahang Atas (RA)', $activityExport->map($scaling));
        $this->assertContains('Gigi 16 (O)', $activityExport->map($filling));
    }
}
