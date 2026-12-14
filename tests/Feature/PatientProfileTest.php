<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PatientDocument;
use App\Models\Poliklinik;
use App\Models\RujukanInternal;
use App\Models\TindakanKunjungan;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PatientProfileTest extends TestCase
{
    use RefreshDatabase;

    public function test_supporting_profile_keeps_archived_attachments_reachable_and_excludes_empty_results(): void
    {
        $clinic = $this->clinic('umum');
        $user = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-ARCHIVE', 'nama' => 'Perawat Arsip', 'kategori' => 'paramedis',
            'jabatan' => 'perawat', 'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-ARCHIVE', 'nama' => 'Pasien Arsip Sintetis']);
        $archived = $this->visit($patient, $clinic, 'KNJ-ARCHIVE');
        $archived->forceFill(['lampiran' => [[
            'id' => 'archive-test', 'name' => 'Hasil lama.pdf', 'note' => 'Lampiran sintetis', 'size' => 100, 'mime' => 'application/pdf',
            'voided_at' => now()->toISOString(), 'void_reason' => 'Berkas diganti dengan hasil terbaru',
        ]]])->save();
        $empty = $this->visit($patient, $clinic, 'KNJ-EMPTY-RESULT');
        $empty->pemeriksaan()->create(['supporting_exams' => ['laboratory' => '', 'rapid' => null, 'radiology' => '', 'results' => null]]);

        $detail = route('pelayanan.pasien.catatan.show', [$patient, 'penunjang', $archived->id]);
        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'penunjang']))
            ->assertInertia(fn (Assert $page) => $page->where('pagination.total', 1)
                ->has('patient.visits', 1)->has('patient.visits.0.records', 1)
                ->where('patient.visits.0.records.0.title', 'Hasil lama.pdf')
                ->where('patient.visits.0.records.0.category', 'Lampiran diarsipkan')
                ->where('patient.visits.0.records.0.actions.0.url', $detail));
        $this->get($detail)->assertInertia(fn (Assert $page) => $page->has('visit.attachments', 0)
            ->where('visit.attachmentArchive.0.name', 'Hasil lama.pdf'));
    }

    public function test_focused_record_uses_verified_prescription_and_shows_actual_dispensing_and_cancellations(): void
    {
        $clinic = $this->clinic('umum');
        $doctor = User::factory()->create(['role' => 'dokter']);
        $nakes = Nakes::create(['kode' => 'DR-DETAIL', 'nama' => 'Dokter Detail', 'kategori' => 'medis', 'jabatan' => 'dokter',
            'user_id' => $doctor->id, 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-DETAIL', 'nama' => 'Pasien Detail']);
        $visit = $this->visit($patient, $clinic, 'KNJ-DETAIL', ['dokter_id' => $nakes->id]);
        $exam = $visit->pemeriksaan()->create(['dokter_id' => $nakes->id, 'anamnesis' => 'Keluhan khusus dokter', 'supporting_exams' => ['laboratory' => 'Hasil laboratorium sintetis']]);
        $medicine = Obat::create(['kode' => 'OBT-DETAIL', 'nama' => 'Obat Detail', 'satuan_kecil' => 'tablet', 'stok' => 0, 'is_active' => true]);
        $prescription = $visit->resep()->create(['no_resep' => 'RX-DETAIL', 'dokter_id' => $nakes->id]);
        $item = $prescription->resepObat()->create(['obat_id' => $medicine->id, 'nama_obat' => 'Obat dalam resep final', 'jumlah' => 3, 'satuan' => 'tablet', 'aturan_pakai' => 'Aturan final sintetis']);
        $cancelled = $prescription->resepObat()->create(['nama_obat' => 'Obat dibatalkan', 'jumlah' => 1, 'satuan' => 'tablet']);
        $cancelled->voidClinicalEntry($doctor, 'Dibatalkan sebelum finalisasi sintetis');
        $recorder = app(ClinicalNoteRecorder::class);
        $recorder->recordFinal($exam, $recorder->snapshot($visit->fresh(), $exam), $doctor->id);
        $exam->update(['signed_at' => now(), 'signed_by_user_id' => $doctor->id, 'status' => 'selesai']);
        $pharmacist = User::factory()->create(['role' => 'farmasi']);
        $pharmacy = $visit->farmasi()->create(['resep_id' => $prescription->id, 'status' => 'selesai', 'dispensed_at' => now(),
            'dispensed_by' => $pharmacist->id, 'recipient_name' => 'Penerima Sintetis', 'recipient_verified' => true,
            'counseling_completed' => true, 'counseling_notes' => 'Konseling sintetis']);
        $pharmacy->items()->create(['resep_obat_id' => $item->id, 'obat_id' => $medicine->id, 'jumlah_diberikan' => 2, 'aturan_pakai' => 'Aturan penyerahan sintetis']);
        $item->update(['nama_obat' => 'Proyeksi berbeda dari versi final']);

        $url = route('pelayanan.pasien.catatan.show', [$patient, 'obat', $visit->id]);
        $this->actingAs($doctor)->get($url)->assertInertia(fn (Assert $page) => $page->component('pelayanan/pasien/catatan-detail')
            ->where('visit.prescriptions.0.name', 'Obat dalam resep final')
            ->where('visit.prescriptions.0.quantity', fn ($quantity) => is_numeric($quantity) && (float) $quantity === 3.0)
            ->where('visit.pharmacy.items.0.quantity', fn ($quantity) => is_numeric($quantity) && (float) $quantity === 2.0)
            ->where('visit.pharmacy.recipient', 'Penerima Sintetis')
            ->where('visit.pharmacy.counselingNotes', 'Konseling sintetis')->where('visit.pharmacy.pharmacist', $pharmacist->name)
            ->where('cancelledEntries.0.name', 'Obat dibatalkan')->where('sectionHistory.0.entries.0.title', 'Obat dalam resep final')
            ->missing('visit.examination.anamnesis')->where('visit.examination.integrityValid', true)->has('visit.treatments', 0));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat']))
            ->assertInertia(fn (Assert $page) => $page->where('patient.visits.0.records.0.title', 'Obat dalam resep final'));
        $this->get(route('pelayanan.pasien.catatan.show', [$patient, 'penunjang', $visit->id]))
            ->assertInertia(fn (Assert $page) => $page->where('visit.examination.generalClinicalSummary.Penunjang - Laboratorium', 'Hasil laboratorium sintetis')
                ->missing('visit.pharmacy')->has('visit.prescriptions', 0));
        $exam->forceFill(['latest_note_hash' => str_repeat('0', 64)])->save();
        $this->get($url)->assertInertia(fn (Assert $page) => $page->where('visit.examination.integrityValid', false)
            ->has('visit.prescriptions', 0)->has('sectionHistory', 0));
    }

    public function test_focused_record_rejects_other_patient_other_clinic_roles_and_invalid_section(): void
    {
        $clinic = $this->clinic('umum');
        $otherClinic = $this->clinic('gigi');
        $patient = Pasien::create(['no_rm' => 'RM-BOUND', 'nama' => 'Pasien Batas']);
        $otherPatient = Pasien::create(['no_rm' => 'RM-OTHER-BOUND', 'nama' => 'Pasien Lain']);
        $local = $this->visit($patient, $clinic, 'KNJ-BOUND');
        $foreign = $this->visit($patient, $otherClinic, 'KNJ-FOREIGN');
        $otherVisit = $this->visit($otherPatient, $clinic, 'KNJ-OTHER-PATIENT');
        $url = route('pelayanan.pasien.catatan.show', [$patient, 'tindakan', $local->id]);
        $this->get($url)->assertRedirect(route('login'));
        foreach (['pendaftaran', 'admin', 'farmasi'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role, 'poliklinik_id' => $clinic->id]))->get($url)->assertForbidden();
        }
        $nurse = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-BOUND', 'nama' => 'Perawat Batas', 'kategori' => 'paramedis', 'jabatan' => 'perawat',
            'user_id' => $nurse->id, 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        $this->actingAs($nurse)->get(route('pelayanan.pasien.catatan.show', [$patient, 'tindakan', $foreign->id]))->assertNotFound();
        $this->get(route('pelayanan.pasien.catatan.show', [$patient, 'tindakan', $otherVisit->id]))->assertNotFound();
        $this->get(route('pelayanan.pasien.catatan.show', [$patient, 'tidak-ada', $local->id]))->assertNotFound();
    }

    public function test_cancelled_only_records_remain_accessible_from_the_specific_profile_menu(): void
    {
        $clinic = $this->clinic('umum');
        $nurse = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-ARCHIVE', 'nama' => 'Perawat Arsip', 'kategori' => 'paramedis', 'jabatan' => 'perawat',
            'user_id' => $nurse->id, 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-ARCHIVE', 'nama' => 'Pasien Arsip']);
        $visit = $this->visit($patient, $clinic, 'KNJ-ARCHIVE');
        $procedure = $visit->tindakanKunjungan()->create(['nama_tindakan_manual' => 'Tindakan dibatalkan']);
        $procedure->voidClinicalEntry($nurse, 'Alasan pembatalan sintetis');

        $this->actingAs($nurse)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'tindakan']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)->where('patient.visits.0.records.0.category', 'Entri dibatalkan'));
        $this->get(route('pelayanan.pasien.catatan.show', [$patient, 'tindakan', $visit->id]))
            ->assertInertia(fn (Assert $page) => $page->has('visit.treatments', 0)->where('cancelledEntries.0.reason', 'Alasan pembatalan sintetis'));
    }

    public function test_uploaded_supporting_document_is_available_from_profile_and_focused_visit_detail(): void
    {
        Storage::fake('local');
        $clinic = $this->clinic('umum');
        $nurse = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-UPLOAD', 'nama' => 'Perawat Unggah', 'kategori' => 'paramedis', 'jabatan' => 'perawat',
            'user_id' => $nurse->id, 'is_active' => true, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-UPLOAD', 'nama' => 'Pasien Unggah']);
        $visit = $this->visit($patient, $clinic, 'KNJ-UPLOAD');
        $detail = route('pelayanan.pasien.catatan.show', [$patient, 'penunjang', $visit->id]);
        $this->actingAs($nurse)->from($detail)->post(route('pelayanan.pasien.documents.store', $patient), [
            'title' => 'Hasil laboratorium terlampir', 'category' => 'hasil_lab', 'document_date' => today()->toDateString(),
            'kunjungan_id' => $visit->id, 'file' => UploadedFile::fake()->createWithContent('hasil.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"),
        ])->assertRedirect($detail)->assertSessionHasNoErrors();
        $document = PatientDocument::sole();
        $identity = $document->replicate(['uuid']);
        $identity->fill(['category' => PatientDocument::CATEGORY_DOKUMEN_IDENTITAS,
            'sensitivity' => PatientDocument::SENSITIVITY_ADMINISTRATIVE, 'title' => 'Identitas administratif sintetis'])->save();
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'penunjang']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits.0.records', 1)->where('patient.visits.0.records.0.title', 'Hasil laboratorium terlampir'));
        $this->get($detail)->assertInertia(fn (Assert $page) => $page->has('externalDocuments', 1)->where('externalDocuments.0.id', $document->id)
            ->where('externalDocuments.0.canPreview', true)->where('externalDocuments.0.canDownload', true));
        $this->get(route('pelayanan.pasien.documents.preview', [$patient, $document]))->assertOk();
        $this->get(route('pelayanan.pasien.documents.download', [$patient, $document]))->assertOk();
    }

    public function test_doctor_can_open_the_specific_assessment_document_and_cannot_open_unrelated_assessments(): void
    {
        $clinic = $this->clinic('umum');
        $user = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create(['kode' => 'DR-SPECIFIC', 'nama' => 'Dokter Spesifik', 'kategori' => 'medis',
            'jabatan' => 'dokter', 'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-SPECIFIC', 'nama' => 'Pasien Sintetis']);
        $visit = $this->visit($patient, $clinic, 'KNJ-SPECIFIC', ['dokter_id' => $doctor->id]);
        $other = $this->visit($patient, $clinic, 'KNJ-UNRELATED');
        foreach ([$visit, $other] as $item) {
            $item->screening()->create(['keluhan' => 'Keluhan pengkajian sintetis', 'submitted_at' => now()]);
        }
        $visit->pemeriksaan()->create(['dokter_id' => $doctor->id, 'anamnesis' => 'Anamnesis sintetis', 'supporting_exams' => ['laboratory' => 'Hasil sintetis']]);
        $url = route('pelayanan.screening.print', [$visit, 'asal' => 'profil']);
        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'pengkajian']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)
                ->where('patient.visits.0.records.0.category', 'Terkirim')
                ->where('patient.visits.0.records.0.summary', 'Keluhan pengkajian sintetis')
                ->where('patient.visits.0.records.0.actions.0.url', $url)
                ->where('patient.visits.0.records.0.actions.1.label', 'Rekam medis lengkap'));
        $this->get($url)->assertOk()->assertInertia(fn (Assert $page) => $page->component('pelayanan/screening/print')
            ->where('document.backUrl', route('pelayanan.pasien.show', [$patient, 'bagian' => 'pengkajian'])));
        $this->get(route('pelayanan.screening.print', $other))->assertNotFound();
        foreach (['catatan-medis' => ['Catatan pemeriksaan dokter', 'Anamnesis sintetis'], 'penunjang' => ['Laboratorium', 'Hasil sintetis']] as $section => [$title, $summary]) {
            $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => $section]))
                ->assertInertia(fn (Assert $page) => $page->has('patient.visits.0.records', 1)
                    ->where('patient.visits.0.records.0.title', $title)->where('patient.visits.0.records.0.summary', $summary));
        }
        $this->get(route('pelayanan.screening.show', $visit))->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id]))
            ->get($url)->assertForbidden();
    }

    public function test_specific_profile_lists_actual_procedures_medicines_and_dental_findings(): void
    {
        $clinic = $this->clinic('gigi');
        $user = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-SPECIFIC', 'nama' => 'Perawat Spesifik', 'kategori' => 'paramedis',
            'jabatan' => 'perawat', 'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-ITEMS', 'nama' => 'Pasien Catatan']);
        $visit = $this->visit($patient, $clinic, 'KNJ-ITEMS');
        $visit->tindakanKunjungan()->create(['nama_tindakan_manual' => 'Tindakan sintetis', 'execution_status' => 'completed', 'execution_result' => 'Hasil sintetis']);
        $visit->odontogramFindings()->create(['tooth_fdi' => '26', 'surface' => 'O', 'finding_code' => 'caries', 'recorded_by_user_id' => $user->id]);
        $visit->resep()->create(['no_resep' => 'RX-ITEMS'])->resepObat()->create(['nama_obat' => 'Obat sintetis', 'jumlah' => 2, 'satuan' => 'tablet', 'aturan_pakai' => 'Aturan sintetis']);
        foreach (['tindakan' => ['Tindakan sintetis', 'Selesai'], 'odontogram' => ['Gigi 26', 'Oklusal'], 'obat' => ['Obat sintetis', 'Resep klinik']] as $section => [$title, $category]) {
            $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => $section]))
                ->assertInertia(fn (Assert $page) => $page->has('patient.visits.0.records', 1)
                    ->where('patient.visits.0.records.0.title', $title)->where('patient.visits.0.records.0.category', $category)
                    ->where('patient.visits.0.records.0.actions.0.url', route('pelayanan.pasien.catatan.show', [$patient, $section, $visit->id])));
            $this->get(route('pelayanan.pasien.catatan.show', [$patient, $section, $visit->id]))
                ->assertInertia(fn (Assert $page) => $page->component('pelayanan/pasien/catatan-detail')->where('section', $section)
                    ->where('visit.id', $visit->id)->where('backUrl', route('pelayanan.pasien.show', [$patient, 'bagian' => $section])));
        }
    }

    public function test_odontogram_profile_keeps_multiple_surfaces_in_their_visit_with_tooth_specific_labels(): void
    {
        $clinic = $this->clinic('gigi');
        $user = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-FDI', 'nama' => 'Perawat Uji', 'kategori' => 'paramedis',
            'jabatan' => 'perawat', 'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-FDI', 'nama' => 'Pasien Uji']);
        $visit = $this->visit($patient, $clinic, 'KNJ-FDI');
        foreach ([['21', 'O'], ['21', 'V'], ['65', 'L'], ['46', 'L'], ['46', 'V']] as [$tooth, $surface]) {
            $visit->odontogramFindings()->create(['tooth_fdi' => $tooth, 'surface' => $surface, 'finding_code' => 'sound', 'recorded_by_user_id' => $user->id]);
        }

        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'odontogram']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)->has('patient.visits.0.records', 5)
                ->where('patient.visits.0.records', fn ($rows) => $rows->map(fn ($row) => $row['toothFdi'].' '.$row['category'])->sort()->values()->all()
                    === ['21 Insisal', '21 Labial', '46 Bukal', '46 Lingual', '65 Palatal']));
    }

    public function test_dental_profile_groups_coverage_calculus_but_keeps_individual_findings(): void
    {
        $clinic = $this->clinic('gigi');
        $user = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'PR-KAL', 'nama' => 'Perawat Gigi Uji', 'kategori' => 'paramedis',
            'jabatan' => 'perawat', 'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-KAL', 'nama' => 'Pasien Kalkulus']);
        $visit = $this->visit($patient, $clinic, 'KNJ-KAL');
        foreach (['11', '12', '13'] as $tooth) {
            $visit->odontogramFindings()->create(['tooth_fdi' => $tooth, 'surface' => 'W', 'finding_code' => 'calculus',
                'details' => ['coverage_group_id' => 'group-test'], 'recorded_by_user_id' => $user->id]);
        }
        $visit->odontogramFindings()->create(['tooth_fdi' => '21', 'surface' => 'O', 'finding_code' => 'caries', 'recorded_by_user_id' => $user->id]);

        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'odontogram']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits.0.records', 2)
                ->where('patient.visits.0.records.0.title', 'Kalkulus / karang gigi · 11–13')
                ->where('patient.visits.0.records.0.toothRange', '11–13')
                ->where('patient.visits.0.records.0.summary', '3 gigi · Lihat rincian per gigi di RME')
                ->where('patient.visits.0.records.1.toothFdi', '21'));
    }

    public function test_medical_letters_profile_lists_only_issued_letters_and_keeps_referrals_separate(): void
    {
        $clinic = $this->clinic('umum');
        $user = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create(['kode' => 'DR-SURAT-PROFIL', 'nama' => 'Dokter Penerbit', 'kategori' => 'medis',
            'jabatan' => 'dokter', 'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-SURAT-PROFIL', 'nama' => 'Pasien Surat']);
        $this->visit($patient, $clinic, 'KNJ-TANPA-SURAT', ['dokter_id' => $doctor->id]);
        $issuedVisit = $this->visit($patient, $clinic, 'KNJ-ADA-SURAT', ['dokter_id' => $doctor->id]);

        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'surat']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 0));

        $letter = $issuedVisit->suratMedis()->create(['dokter_id' => $doctor->id, 'jenis' => 'sakit',
            'nomor_surat' => 'SK-SINTETIS', 'konten' => 'Keterangan medis sintetis.', 'tanggal' => today()]);
        $issuedVisit->suratMedis()->create(['dokter_id' => $doctor->id, 'jenis' => 'rujukan',
            'nomor_surat' => 'RJ-SINTETIS', 'tanggal' => today()]);

        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'surat']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)
                ->where('patient.visits.0.id', $issuedVisit->id)
                ->where('patient.visits.0.recordSummary', '1 surat medis')
                ->has('patient.visits.0.records', 1)
                ->where('patient.visits.0.records.0.title', 'SK-SINTETIS')
                ->where('patient.visits.0.records.0.summary', 'Keterangan medis sintetis.')
                ->where('patient.visits.0.records.0.author', 'Dokter Penerbit')
                ->where('patient.visits.0.records.0.actions.0.url', route('persuratan.surat.cetak', [$letter, 'asal' => 'profil']))
                ->has('patient.visits.0.records.0.actions', 1)
                ->has('patient.visits.0.actions', 1));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'rujukan']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)
                ->where('patient.visits.0.recordSummary', '1 rujukan tercatat')
                ->where('patient.visits.0.records.0.title', 'RJ-SINTETIS'));
    }

    public function test_registration_can_navigate_paginated_history_consent_and_internal_referrals(): void
    {
        $clinic = $this->clinic('umum');
        $destination = $this->clinic('gigi');
        $user = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-PROFILE', 'nama' => 'Pasien Profil', 'riwayat_alergi' => 'Rahasia']);
        for ($number = 1; $number <= 11; $number++) {
            $visit = $this->visit($patient, $clinic, 'KNJ-PROFILE-'.$number);
        }
        $referral = RujukanInternal::create([
            'kunjungan_id' => $visit->id, 'dari_poli_id' => $clinic->id, 'ke_poli_id' => $destination->id,
            'nomor_surat' => 'RJ-PROFILE', 'status' => 'menunggu',
        ]);

        $this->actingAs($user)->get(route('pelayanan.pasien.show', $patient))
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertInertia(fn (Assert $page) => $page->where('section', 'informasi')->has('patient.visits', 5)
                ->where('patient.allergies', null)->where('recordUrl', null)
                ->where('menu.2.id', 'kontrol')->where('menu.3.id', 'persetujuan')->where('menu.4.id', 'rujukan')->where('menu.5.id', 'pelepasan'));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'kunjungan', 'page' => 2]))
            ->assertInertia(fn (Assert $page) => $page->where('pagination.total', 11)->has('patient.visits', 1)
                ->where('patient.visits.0.number', 'KNJ-PROFILE-1'));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'persetujuan']))
            ->assertInertia(fn (Assert $page) => $page->where('generalConsent.status', 'undocumented')
                ->missing('patient.nik')->missing('patient.address')->has('patient.visits', 1)
                ->where('patient.visits.0.recordSummary', 'Persetujuan umum')->has('patient.visits.0.actions', 1)
                ->where('patient.visits.0.actions.0.url', route('general-consent.show', [$visit, 'asal' => 'profil'])));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'rujukan']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)
                ->where('patient.visits.0.recordSummary', '1 rujukan tercatat')
                ->where('patient.visits.0.actions.0.url', null));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'catatan-medis']))->assertForbidden();
        $otherClinicVisit = $this->visit($patient, $destination, 'KNJ-OTHER-RELEASE');
        $this->get(route('information-release.show', $otherClinicVisit))->assertNotFound();
        $this->post(route('information-release.store', $otherClinicVisit), [])->assertNotFound();
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'tidak-ada']))->assertNotFound();
    }

    public function test_doctor_can_open_procedure_consent_only_for_an_assigned_visit(): void
    {
        $user = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create([
            'kode' => 'DR-PROFILE', 'nama' => 'Dokter Profil', 'kategori' => 'medis', 'jabatan' => 'dokter',
            'is_active' => true, 'user_id' => $user->id,
        ]);
        $clinic = $this->clinic('umum');
        $patient = Pasien::create(['no_rm' => 'RM-DR', 'nama' => 'Pasien Dokter']);
        $assigned = $this->visit($patient, $clinic, 'KNJ-ASSIGNED', ['dokter_id' => $doctor->id]);
        $unassigned = $this->visit($patient, $clinic, 'KNJ-UNASSIGNED');
        $procedure = TindakanKunjungan::create([
            'kunjungan_id' => $assigned->id, 'nama_tindakan_manual' => 'Tindakan Uji', 'consent_review_required' => true,
        ]);

        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'persetujuan']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)
                ->where('patient.visits.0.number', 'KNJ-ASSIGNED')
                ->where('patient.visits.0.actions.1.url', route('procedure-consent.show', [$assigned, $procedure, 'asal' => 'profil'])));
        $this->get(route('pelayanan.pasien.rekam-medis', [$patient, 'kunjungan_id' => $assigned->id]))
            ->assertInertia(fn (Assert $page) => $page->where('focusedVisitId', $assigned->id)->has('visits', 1));
        $this->get(route('pelayanan.pasien.rekam-medis', [$patient, 'kunjungan_id' => $unassigned->id]))
            ->assertInertia(fn (Assert $page) => $page->has('visits', 0));
    }

    public function test_nurse_profile_sections_are_limited_to_the_assigned_clinic(): void
    {
        $user = User::factory()->create(['role' => 'perawat']);
        $clinic = $this->clinic('umum');
        $otherClinic = $this->clinic('gigi');
        Nakes::create([
            'kode' => 'PR-PROFILE', 'nama' => 'Perawat Profil', 'kategori' => 'paramedis', 'jabatan' => 'perawat',
            'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id,
        ]);
        $patient = Pasien::create(['no_rm' => 'RM-PR', 'nama' => 'Pasien Perawat']);
        $local = $this->visit($patient, $clinic, 'KNJ-LOCAL');
        $other = $this->visit($patient, $otherClinic, 'KNJ-OTHER');

        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'penunjang']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 0));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'kunjungan']))
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)->where('patient.visits.0.id', $local->id));
        $this->get(route('pelayanan.pasien.rekam-medis', [$patient, 'kunjungan_id' => $other->id]))
            ->assertInertia(fn (Assert $page) => $page->has('visits', 0));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'pelepasan']))->assertForbidden();
    }

    public function test_pharmacy_receives_only_relevant_visit_and_minimum_profile_fields(): void
    {
        $user = User::factory()->create(['role' => 'farmasi']);
        $patient = Pasien::create([
            'no_rm' => 'RM-FARM', 'nama' => 'Pasien Farmasi', 'riwayat_alergi' => 'Alergi uji',
            'nik' => '3210000000000001', 'alamat' => 'Alamat uji', 'telepon' => '08123456789',
        ]);
        $clinic = $this->clinic('umum');
        Nakes::create([
            'kode' => 'APT-PROFILE', 'nama' => 'Apoteker Profil', 'kategori' => 'medis', 'jabatan' => 'farmasi',
            'is_active' => true, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id,
        ]);
        $this->visit($patient, $clinic, 'KNJ-ADMIN');

        $this->actingAs($user)->get(route('pelayanan.pasien.show', $patient))->assertNotFound();
        $pharmacyVisit = $this->visit($patient, $clinic, 'KNJ-PHARMACY', ['status' => 'farmasi']);
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat']))
            ->assertInertia(fn (Assert $page) => $page->has('menu', 3)->has('patient.visits', 0)
                ->where('patient.allergies', 'Alergi uji')
                ->missing('patient.nik')->missing('patient.address')->missing('patient.phone'));
        $pharmacyVisit->resep()->create(['no_resep' => 'RX-FARM-PROFIL'])->resepObat()->create([
            'nama_obat' => 'Obat farmasi sintetis', 'jumlah' => 1, 'satuan' => 'tablet', 'aturan_pakai' => '1 x 1',
        ]);
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat']))
            ->assertInertia(fn (Assert $page) => $page->has('menu', 3)->has('patient.visits', 1)
                ->where('patient.visits.0.id', $pharmacyVisit->id)->where('patient.allergies', 'Alergi uji')
                ->where('patient.visits.0.records.0.title', 'Obat farmasi sintetis')
                ->missing('patient.nik')->missing('patient.address')->missing('patient.phone'));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'persetujuan']))->assertForbidden();
        $this->get(route('pelayanan.pasien.index'))->assertRedirect(route('farmasi.pasien'));
    }

    public function test_admin_legacy_profile_update_cannot_change_allergies(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $patient = Pasien::create(['no_rm' => 'RM-ADMIN', 'nama' => 'Pasien Lama', 'riwayat_alergi' => 'Alergi awal']);

        $this->actingAs($admin)->put(route('pelayanan.pasien.update', $patient), [
            'nama' => 'Pasien Diperbarui', 'riwayat_alergi' => 'Alergi diganti',
        ])->assertRedirect(route('pelayanan.pasien.show', $patient))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('pasien', ['id' => $patient->id, 'nama' => 'Pasien Diperbarui', 'riwayat_alergi' => 'Alergi awal']);
        $this->assertDatabaseHas('clinical_audit_events', ['actor_id' => $admin->id, 'patient_id' => $patient->id, 'action' => 'patient.identity_updated']);
    }

    public function test_admin_can_archive_an_empty_duplicate_but_cannot_move_recorded_visits(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $main = Pasien::create(['no_rm' => 'RM-MAIN', 'nama' => 'Pasien Utama', 'nik' => '3210000000000002']);
        $duplicate = Pasien::create(['no_rm' => 'RM-DUP', 'nama' => 'Pasien Duplikat', 'nik' => $main->nik]);
        $empty = Pasien::create(['no_rm' => 'RM-EMPTY', 'nama' => 'Pasien Kosong', 'nik' => $main->nik]);
        $visit = $this->visit($duplicate, $this->clinic('umum'), 'KNJ-DUP');

        $this->actingAs($admin)->post(route('pelayanan.pasien.gabung'), [
            'pasien_utama_id' => $main->id, 'pasien_hapus_id' => $duplicate->id,
        ])->assertSessionHasErrors('pasien_hapus_id');
        $this->assertNotSoftDeleted($duplicate);
        $this->assertDatabaseHas('kunjungan', ['id' => $visit->id, 'pasien_id' => $duplicate->id]);

        $this->post(route('pelayanan.pasien.gabung'), [
            'pasien_utama_id' => $main->id, 'pasien_hapus_id' => $empty->id,
        ])->assertRedirect(route('pelayanan.pasien.show', $main))->assertSessionHasNoErrors();
        $this->assertSoftDeleted($empty);

        $this->put(route('pelayanan.pasien.update', $main), [
            'registration_type' => 'manual', 'nama' => $main->nama, 'nik' => $main->nik, 'telepon' => '08123456789',
        ])->assertRedirect(route('pelayanan.pasien.show', $main))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('pasien', ['id' => $main->id, 'telepon' => '08123456789']);
    }

    public function test_admin_can_verify_the_existing_identity_after_archiving_an_empty_duplicate(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $identity = ['nama' => 'Pasien Kepesertaan', 'nik' => '3210000000000003', 'nip' => '199503072025011001'];
        $patient = Pasien::create(['no_rm' => 'RM-VERIFY', ...$identity]);
        $duplicate = Pasien::create(['no_rm' => 'RM-VERIFY-DUP', 'nama' => $identity['nama'], 'nik' => $identity['nik']]);

        $this->actingAs($admin)->post(route('pelayanan.pasien.gabung'), [
            'pasien_utama_id' => $patient->id, 'pasien_hapus_id' => $duplicate->id,
        ])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pasien.verify-membership', $patient), [
            ...$identity, 'kategori' => 'asn', 'status_kepegawaian' => 'aktif', 'tempat_lahir' => 'Bandung',
            'tanggal_lahir' => '1995-03-07', 'jenis_kelamin' => 'P', 'agama' => 'Islam', 'alamat' => 'Jl. Contoh',
            'unit_kerja' => 'SETMEN', 'referensi_bukti' => 'Daftar Uji 001', 'hak_layanan' => true,
        ])->assertSessionHasNoErrors();

        $this->assertNotNull($patient->refresh()->kepesertaan_id);
        $this->assertSoftDeleted($duplicate);
    }

    private function clinic(string $type): Poliklinik
    {
        return Poliklinik::create(['kode' => strtoupper($type), 'nama' => 'Poli '.$type, 'jenis' => $type, 'is_active' => true]);
    }

    private function visit(Pasien $patient, Poliklinik $clinic, string $number, array $attributes = []): Kunjungan
    {
        return $patient->kunjungan()->create([
            'no_kunjungan' => $number, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai',
            ...$attributes,
        ]);
    }
}
