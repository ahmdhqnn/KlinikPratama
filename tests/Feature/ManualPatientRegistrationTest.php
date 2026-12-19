<?php

namespace Tests\Feature;

use App\Exports\PasienExport;
use App\GeneralConsentService;
use App\HakLayananVerifier;
use App\Models\ClinicalTerminology;
use App\Models\JadwalDokter;
use App\Models\Kepesertaan;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\User;
use App\VisitNurseAssignments;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ManualPatientRegistrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_manual_patient_flows_through_nursing_doctor_and_pharmacy_with_persistent_allergy(): void
    {
        [$staff, $clinic] = $this->registrationContext();
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        Nakes::create(['kode' => 'NURSE-FLOW', 'nama' => 'Perawat Uji', 'jabatan' => 'perawat', 'kategori' => 'medis', 'user_id' => $nurse->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $doctor = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        Nakes::where('kode', 'DR-TEST')->firstOrFail()->update(['user_id' => $doctor->id]);
        $pharmacist = User::factory()->create(['role' => 'farmasi', 'is_active' => true]);
        Nakes::create(['kode' => 'PHARM-FLOW', 'nama' => 'Farmasi Uji', 'jabatan' => 'farmasi', 'kategori' => 'medis', 'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $medicine = Obat::create(['kode' => 'MED-FLOW', 'nama' => 'Obat uji', 'jenis' => 'obat', 'satuan_kecil' => 'tablet', 'stok' => 10, 'is_active' => true]);
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'stok' => 10]);

        $this->actingAs($staff)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'unit_kerja' => 'SETMEN', 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'), 'riwayat_alergi' => 'Penisilin',
        ])->assertSessionHasNoErrors();
        $visit = Kunjungan::sole();
        $this->actingAs($pharmacist)->post(route('pelayanan.farmasi.store', $visit), ['items' => []])->assertUnprocessable();

        $this->actingAs($nurse)->beginNursingAssessment($visit)->post(route('pelayanan.screening.store', $visit), ['revision_reason' => 'Koreksi setelah konfirmasi ulang', 'screening_revision' => $visit->fresh()->screening?->revisionToken() ?? 'new',
            'keluhan' => 'Keluhan pasien', 'lama_keluhan' => '2 hari', 'sumber_informasi' => 'pasien',
            'riwayat_alergi' => 'Penisilin', 'alergi_reaksi' => 'Belum diketahui', 'status_alergi' => 'ada', 'status_riwayat_penyakit' => 'belum_diketahui', 'konfirmasi_riwayat' => true,
            'triase_perawat' => 'hijau',
            'td_sistole' => 120, 'td_diastole' => 80, 'nadi' => 80, 'suhu' => 36.5, 'respirasi' => 18, 'berat_badan' => 60, 'tinggi_badan' => 160,
            'nyeri_dada' => 'tidak', 'kondisi_psikiatri' => 'normal', 'nadi_teraba' => 'teraba',
            'kejang' => 'tidak', 'pola_pernapasan' => 'normal', 'kesadaran' => 'sadar', 'risiko_jatuh_visual' => 'rendah',
        ])->assertSessionHasNoErrors();
        $this->assertSame('pemeriksaan', $visit->fresh()->status);
        $this->actingAs($doctor)->post(route('pelayanan.pemeriksaan.store', $visit), [
            'anamnesis' => 'Keluhan uji', 'pemeriksaan_fisik' => 'Temuan uji',
        ])->assertSessionHasNoErrors();
        ClinicalTerminology::create(['code_system' => 'icd10_who', 'release' => 'WHO 2016', 'code' => 'R50.9', 'display' => 'Diagnosis uji', 'code_type' => 'diagnosis', 'is_active' => true]);
        $this->post(route('pelayanan.pemeriksaan.diagnosa.store', $visit), ['kode_icd10' => 'R50.9', 'nama_diagnosa' => 'Diagnosis uji', 'jenis' => 'utama'])->assertSessionHasNoErrors();
        $this->post(route('pelayanan.pemeriksaan.resep.store', $visit), [
            'obat_id' => $medicine->id, 'nama_obat' => 'Nama tidak sesuai master', 'satuan' => 'Satuan salah', 'jumlah' => 2, 'jenis' => 'jadi', 'aturan_pakai' => 'Petunjuk uji',
        ])->assertSessionHasNoErrors();
        $prescriptionItem = $visit->fresh()->resep->resepObat->sole();
        $this->assertSame('Obat uji', $prescriptionItem->nama_obat);
        $this->assertSame('tablet', $prescriptionItem->satuan);
        $this->post(route('pelayanan.pemeriksaan.selesai', $visit), ['review_final_plan' => true, 'review_performed_procedures' => true, 'review_nursing_assessment' => true, 'screening_revision' => $visit->fresh()->screening?->revisionToken(), 'nurse_assignment_revision' => app(VisitNurseAssignments::class)->revision($visit), 'signature_password' => 'password'])->assertSessionHasNoErrors();
        $this->assertSame('farmasi', $visit->fresh()->status);
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien))->assertInertia(fn (Assert $page) => $page
            ->where('patient.birthPlace', 'Bandung')->where('patient.address', 'Jl. Merdeka')
            ->where('patient.religion', 'Islam')->where('patient.birthDate', '20 Mei 1990')->where('patient.unit', 'SETMEN'));
        $this->assertSame('Penisilin', $visit->fresh()->pemeriksaan->riwayat_alergi);
        $this->post(route('pelayanan.pemeriksaan.store', $visit), ['anamnesis' => 'Ubah setelah final'])->assertUnprocessable();

        $this->actingAs($pharmacist)->get(route('pelayanan.farmasi.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('visit.patient.examinationAllergies', 'Penisilin')
            ->where('visit.patient.weight', 60)
            ->where('visit.patient.weightSource', 'Pengkajian perawat pada kunjungan ini')
            ->missing('visit.examination.anamnesis'));
        $this->post(route('pelayanan.farmasi.store', $visit), ['items' => [[
            'resep_obat_id' => $prescriptionItem->id, 'obat_id' => $medicine->id, 'jumlah_diberikan' => 2,
        ]]])->assertSessionHasNoErrors();
        User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $this->reviewSyntheticPharmacyPlan($visit, $pharmacist);
        $this->post(route('pelayanan.farmasi.selesai', $visit), $this->syntheticPharmacyHandover())->assertSessionHasNoErrors();
        $this->assertSame('selesai', $visit->fresh()->status);
        $this->assertSame(8, (int) $medicine->fresh()->stok);
        $this->assertDatabaseCount('stok_mutasi', 1);
        $this->assertNull($visit->fresh()->verified_at);
        $this->assertNull($visit->fresh()->pasien->kepesertaan_id);
    }

    public function test_new_registration_creates_patient_and_visit_without_granting_membership(): void
    {
        [$user, $clinic] = $this->registrationContext();
        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasNoErrors()->assertRedirect();

        $patient = Pasien::sole();
        $visit = Kunjungan::sole();
        $this->assertSame('001990052020101001', $patient->nip);
        $this->assertNull($patient->kepesertaan_id);
        $this->assertSame($patient->id, $visit->pasien_id);
        $this->assertSame('2026-10-20', $visit->tanggal->toDateString());
        $this->assertSame('menunggu', $visit->status);
        $this->assertNull($visit->verified_at);
        $this->assertNull($visit->verified_by);
        $this->assertSame('pending_verification', $visit->hak_layanan_snapshot['status']);
        $this->assertDatabaseCount('kepesertaan', 0);
        $this->assertSame($patient->latestGeneralConsent->id, $visit->general_consent_id);
        $this->getJson(route('pendaftaran.pasien.search', ['q' => $patient->no_rm]))
            ->assertJsonPath('0.generalConsentSignedAt', '20-10-2026');
        $this->post(route('pendaftaran.store-pasien-lama'), [
            'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'), 'tanggal' => '2026-10-21',
        ])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('general_consents', 1);
        $this->assertSame($visit->general_consent_id, Kunjungan::latest('id')->firstOrFail()->general_consent_id);
    }

    public function test_direct_medicine_service_skips_nursing_and_reaches_doctor_queue(): void
    {
        [$staff, $clinic] = $this->registrationContext();
        $dental = Poliklinik::create(['kode' => 'PG-OBAT-TEST', 'nama' => 'Poli Gigi Uji', 'jenis' => 'gigi', 'is_active' => true]);
        LayananPoli::seedDefaults($dental);
        $this->assertSame('Layanan Obat Langsung', $dental->layananPoli()->where('kode', 'PG-OBAT')->value('nama'));

        $service = $clinic->layananPoli()->where('kode', 'PU-OBAT')->sole();
        $this->actingAs($staff)->get(route('pendaftaran.pendaftaran-baru'))
            ->assertInertia(fn (Assert $page) => $page->where('clinicServices.4.name', 'Layanan Obat Langsung'));
        $this->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(), ...$this->identity(),
            'registration_type' => 'manual', 'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $service->id, 'urgent_registration' => '1',
            'urgent_reason' => 'Perlu penilaian segera',
        ])->assertSessionHasErrors('urgent_registration');
        $this->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(), ...$this->identity(),
            'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $service->id,
        ])->assertSessionHasNoErrors();

        $visit = Kunjungan::sole();
        $this->assertSame($service->id, $visit->layanan_poli_id);
        $this->assertSame('pemeriksaan', $visit->status);
        $this->assertFalse($visit->perawatAssignments()->exists());
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        Nakes::create(['kode' => 'NURSE-OBAT', 'nama' => 'Perawat Obat', 'jabatan' => 'perawat', 'kategori' => 'medis', 'user_id' => $nurse->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $this->actingAs($nurse)->get(route('pelayanan.screening.show', $visit))->assertUnprocessable();
        $this->get(route('pelayanan.screening.index'))->assertInertia(fn (Assert $page) => $page->where('visits.total', 0));
        $visit->update(['status' => 'menunggu']);
        $this->get(route('pelayanan.screening.index'))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 0)->where('nurseQueues.assessment', 0));
        $this->post(route('pelayanan.screening.start', $visit))->assertUnprocessable();
        KlinikSetting::create(['nama_klinik' => 'Klinik Uji', 'pelaksana_ttv' => 'pendaftaran']);
        $this->actingAs($staff)->get(route('pendaftaran.kunjungan.show', $visit))
            ->assertInertia(fn (Assert $page) => $page->where('links.initialVitals', null));
        $this->post(route('pendaftaran.kunjungan.ttv-awal', $visit), ['nadi' => 80])
            ->assertUnprocessable();
        $this->assertNull($visit->fresh()->screening);
        $visit->update(['status' => 'pemeriksaan']);

        $doctor = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctorProfile = Nakes::where('kode', 'DR-TEST')->firstOrFail();
        $doctorProfile->update(['user_id' => $doctor->id, 'poliklinik_id' => $clinic->id]);
        $this->actingAs($doctor)->get(route('pelayanan.pemeriksaan.index'))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 0)->where('todayVisits.total', 0));
        $this->get(route('dokter.obat-langsung.index'))
            ->assertInertia(fn (Assert $page) => $page->where('directVisits.total', 1)
                ->where('directVisits.data.0.number', $visit->no_kunjungan));
        $this->get(route('pelayanan.pemeriksaan.show', $visit))
            ->assertRedirect(route('dokter.obat-langsung.create', ['kunjungan_id' => $visit->id]));
        $this->post(route('pelayanan.pemeriksaan.start', $visit))->assertUnprocessable();
        $this->assertNull($visit->fresh()->pemeriksaan);

        $this->get(route('dokter.obat-langsung.create', ['kunjungan_id' => $visit->id]))
            ->assertInertia(fn (Assert $page) => $page->where('visit.number', $visit->no_kunjungan)
                ->where('requestKey', fn ($key) => is_string($key) && Str::isUuid($key))
                ->where('depoReady', false)
                ->where('selectedPatientId', $visit->pasien_id));
        $this->post(route('dokter.obat-langsung.no-medicine', $visit), [
            'reason' => 'Setelah penilaian dokter, obat tidak diperlukan; pasien diberi arahan tindak lanjut.',
        ])->assertSessionHasNoErrors();
        $this->assertSame('selesai', $visit->fresh()->status);
        $this->assertSame('no_medicine', $visit->fresh()->direct_medicine_decision);
        $this->assertNull($visit->fresh()->screening);
        $this->assertNull($visit->fresh()->pemeriksaan);
        $this->get(route('pelayanan.pasien.rekam-medis', $visit->pasien))
            ->assertInertia(fn (Assert $page) => $page->where('visits.0.directMedicine.decision', 'no_medicine'));
        $this->assertDatabaseHas('clinical_audit_events', [
            'action' => 'doctor.direct_medicine_no_medicine', 'kunjungan_id' => $visit->id,
        ]);
    }

    public function test_new_registration_without_confirmation_creates_neither_patient_nor_visit(): void
    {
        [$user, $clinic] = $this->registrationContext();

        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasErrors('general_consent_confirmed');

        $this->assertDatabaseCount('pasien', 0);
        $this->assertDatabaseCount('kunjungan', 0);
    }

    public function test_full_poli_quota_blocks_regular_registration_but_audits_allowed_urgent_override(): void
    {
        [$staff, $clinic] = $this->registrationContext();
        $patient = Pasien::create(['no_rm' => 'RM-QUOTA-EXISTING', 'nama' => 'Pasien sebelumnya']);
        Kunjungan::create(['no_kunjungan' => 'KNJ-QUOTA-EXISTING', 'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai']);
        $clinic->update(['daily_quota' => 1, 'quota_mode' => 'lock', 'urgent_override_enabled' => false]);
        $payload = [...$this->consentConfirmation(), ...$this->identity(), 'registration_type' => 'manual',
            'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id')];

        $this->actingAs($staff)->post(route('pendaftaran.store-pasien-baru'), $payload)->assertSessionHasErrors('poliklinik_id');
        $this->assertDatabaseCount('pasien', 1);
        $clinic->update(['urgent_override_enabled' => true]);
        $this->post(route('pendaftaran.store-pasien-baru'), [...$payload,
            'urgent_registration' => '1', 'urgent_reason' => 'Perlu penilaian segera oleh petugas'])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('pasien', 2);
        $this->assertDatabaseHas('kunjungan', ['urgent_registration' => true, 'urgent_marked_by' => $staff->id]);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'clinic_quota.urgent_override', 'actor_id' => $staff->id]);
    }

    public function test_registration_saves_optional_patient_email_and_exposes_it_for_correction(): void
    {
        [$staff, $clinic] = $this->registrationContext();
        $this->actingAs($staff)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(), ...$this->identity(),
            'registration_type' => 'manual', 'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $clinic->layananPoli()->value('id'),
            'email' => 'pasien@example.test',
        ])->assertSessionHasNoErrors();

        $patient = Pasien::sole();
        $this->assertSame('pasien@example.test', $patient->email);
        $this->get(route('pendaftaran.database-pasien'))->assertInertia(fn (Assert $page) => $page
            ->where('patients.data.0.email', 'pasien@example.test'));
        $this->get(route('pelayanan.pasien.edit', $patient))->assertInertia(fn (Assert $page) => $page
            ->where('patient.email', 'pasien@example.test'));
        $this->assertSame('pasien@example.test', (new PasienExport)->map($patient)[array_search('Email', (new PasienExport)->headings(), true)]);

        $this->put(route('pelayanan.pasien.update', $patient), [
            ...$this->identity(), 'registration_type' => 'manual', 'email' => 'alamat tidak valid',
        ])->assertSessionHasErrors('email');
        $this->assertSame('pasien@example.test', $patient->fresh()->email);

        $this->put(route('pelayanan.pasien.update', $patient), [
            ...$this->identity(), 'registration_type' => 'manual', 'email' => 'baru@example.test',
        ])->assertSessionHasNoErrors();
        $this->assertSame('baru@example.test', $patient->fresh()->email);
    }

    public function test_directory_registration_keeps_email_on_patient_record(): void
    {
        [$staff, $clinic] = $this->registrationContext();
        $member = Kepesertaan::factory()->create();

        $this->actingAs($staff)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(), 'registration_type' => 'directory',
            'kepesertaan_id' => $member->id, 'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $clinic->layananPoli()->value('id'),
            'email' => 'anggota@example.test',
        ])->assertSessionHasNoErrors();

        $this->assertSame('anggota@example.test', Pasien::sole()->email);
    }

    public function test_new_dental_patient_can_register_for_today_when_a_dentist_is_scheduled(): void
    {
        [$user, $clinic] = $this->registrationContext('gigi');

        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasNoErrors()->assertRedirect();

        $this->assertDatabaseCount('pasien', 1);
        $visit = Kunjungan::sole();
        $this->assertSame('2026-10-20', $visit->tanggal->toDateString());
        $this->assertSame('menunggu', $visit->status);
        $this->get(route('pendaftaran.cetak-antrian', $visit))->assertInertia(fn (Assert $page) => $page->where('ticket.isReservation', false));
    }

    public function test_registration_and_returning_patient_need_only_an_address_without_separate_area_fields(): void
    {
        [$staff, $clinic] = $this->registrationContext();
        $identity = $this->identity();
        unset($identity['rt'], $identity['rw'], $identity['kelurahan'], $identity['kecamatan']);

        $this->actingAs($staff)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$identity, 'unit_kerja' => 'SETMEN', 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasNoErrors();

        $patient = Pasien::sole();
        $this->assertSame('Jl. Merdeka', $patient->alamat);
        $this->assertSame('SETMEN', $patient->unit_kerja);
        $this->assertSame('SETMEN', Kunjungan::sole()->unit_kerja);
        $export = new PasienExport;
        $this->assertNotContains('Pekerjaan', $export->headings());
        $this->assertSame('SETMEN', $export->map($patient)[array_search('Unit Kerja', $export->headings(), true)]);
        $this->assertNull($patient->rt);
        $this->assertNull($patient->kelurahan);
        $this->getJson(route('pendaftaran.pasien.search', ['q' => $patient->no_rm]))
            ->assertOk()->assertJsonPath('0.unit_kerja', 'SETMEN')->assertJsonPath('0.alamat', 'Jl. Merdeka');
        $this->get(route('pelayanan.pasien.show', $patient))->assertInertia(fn (Assert $page) => $page
            ->where('patient.birthPlace', 'Bandung')->where('patient.unit', 'SETMEN')->where('patient.address', 'Jl. Merdeka'));
    }

    public function test_membership_verification_accepts_address_only_and_keeps_existing_area_data_on_edit(): void
    {
        $admin = $this->admin();
        $identity = $this->identity();
        $patient = Pasien::create(['no_rm' => 'RM-000001', ...$identity]);
        unset($identity['rt'], $identity['rw'], $identity['kelurahan'], $identity['kecamatan']);

        $this->actingAs($admin)->post(route('pelayanan.pasien.verify-membership', $patient), [
            ...$identity, 'kategori' => 'asn', 'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'SETMEN', 'referensi_bukti' => 'Daftar TEST-001', 'hak_layanan' => true,
        ])->assertSessionHasNoErrors();

        $member = $patient->fresh()->kepesertaan;
        $this->assertNull($member->rt);
        $this->assertSame('SETMEN', $patient->fresh()->unit_kerja);
        $member->update(['rt' => '004', 'kelurahan' => 'Citarum']);

        $this->put(route('kepesertaan.update', $member), [
            ...$identity, 'kategori' => 'asn', 'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'SETMEN', 'referensi_bukti' => 'Daftar TEST-002', 'hak_layanan' => true,
        ])->assertSessionHasNoErrors();

        $this->assertSame('004', $member->fresh()->rt);
        $this->assertSame('Citarum', $member->fresh()->kelurahan);

        $this->put(route('pelayanan.pasien.update', $patient), [...$identity, 'registration_type' => 'manual', 'unit_kerja' => 'D1'])
            ->assertSessionHasNoErrors();
        $this->assertSame('D1', $patient->fresh()->unit_kerja);
        $this->assertSame('D1', $member->fresh()->unit_kerja);
        $this->assertSame('004', $member->fresh()->rt);
        $this->assertSame('Citarum', $member->fresh()->kelurahan);
    }

    public function test_registration_with_legacy_screening_setting_redirects_to_an_accessible_page(): void
    {
        [$user, $clinic] = $this->registrationContext();
        KlinikSetting::create(['nama_klinik' => 'Klinik Uji', 'pelaksana_ttv' => 'pendaftaran']);

        $response = $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ]);
        $response->assertSessionHasNoErrors()->assertRedirect(route('pendaftaran.kunjungan-per-poli', ['tanggal' => today()->toDateString()]));
        $this->get($response->headers->get('Location'))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('pendaftaran/kunjungan-per-poli')
            ->has('visits.data', 1)
        );
    }

    public function test_invalid_schedule_does_not_leave_a_patient_without_a_visit(): void
    {
        [$user, $clinic] = $this->registrationContext();
        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'), 'tanggal' => '2026-10-19',
        ])->assertSessionHasErrors('tanggal');
        $this->assertDatabaseCount('pasien', 0);
        $this->assertDatabaseCount('kunjungan', 0);
    }

    public function test_manual_dental_registration_supports_a_future_reservation(): void
    {
        [$user, $clinic] = $this->registrationContext('gigi');
        $data = [...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id')];
        $this->actingAs($user);
        $this->post(route('pendaftaran.store-pasien-baru'), [...$data, ...$this->consentConfirmation(), 'tanggal' => '2026-10-21'])->assertSessionHasNoErrors();
        $this->assertSame('2026-10-21', Kunjungan::sole()->tanggal->toDateString());
        $this->assertDatabaseCount('kepesertaan', 0);
    }

    public function test_manual_dental_registration_accepts_today_when_a_doctor_is_scheduled(): void
    {
        [$user, $clinic] = $this->registrationContext('gigi');
        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasNoErrors();
        $visit = Kunjungan::sole();
        $this->assertSame(today()->toDateString(), $visit->tanggal->toDateString());
        $this->get(route('pendaftaran.cetak-antrian', $visit))->assertInertia(fn (Assert $page) => $page->where('ticket.isReservation', false));
    }

    /** @return array<string, array{string}> */
    public static function identifiers(): array
    {
        return ['NIK' => ['nik'], 'NIP' => ['nip']];
    }

    #[DataProvider('identifiers')]
    public function test_duplicate_identity_is_rejected_without_a_partial_visit(string $field): void
    {
        [$user, $clinic] = $this->registrationContext();
        Pasien::create(['no_rm' => 'RM-000001', 'nama' => 'Pasien terdaftar', $field => $this->identity()[$field]]);
        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasErrors($field);
        $this->assertDatabaseCount('pasien', 1);
        $this->assertDatabaseCount('kunjungan', 0);
    }

    public function test_invalid_nik_and_nip_are_rejected(): void
    {
        [$user, $clinic] = $this->registrationContext();
        $this->actingAs($user)->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'nik' => '123', 'nip' => 'ABC123',
            'registration_type' => 'manual', 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasErrors(['nik', 'nip']);
        $this->assertDatabaseCount('pasien', 0);
    }

    public function test_pending_patient_is_searchable_by_nip_and_can_return_without_membership(): void
    {
        [$user, $clinic] = $this->registrationContext();
        $patient = Pasien::create(['no_rm' => 'RM-000001', ...$this->identity()]);
        $this->actingAs($user)->getJson(route('pendaftaran.pasien.search', ['q' => $patient->nip]))
            ->assertOk()->assertJsonPath('0.id', $patient->id)->assertJsonPath('0.eligibilityReason', null);
        $data = ['pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id')];
        $this->post(route('pendaftaran.store-pasien-lama'), $data)->assertSessionHasNoErrors();
        $this->post(route('pendaftaran.store-pasien-lama'), $data)->assertSessionHasErrors('tanggal');
        $this->assertDatabaseCount('kunjungan', 1);
        $this->assertNull($patient->fresh()->kepesertaan_id);
    }

    public function test_linked_ineligible_membership_cannot_be_bypassed(): void
    {
        [$user, $clinic] = $this->registrationContext();
        $member = Kepesertaan::factory()->create(['hak_layanan' => false, 'status_kepegawaian' => 'nonaktif']);
        $patient = Pasien::create(['no_rm' => 'RM-000001', 'nama' => $member->nama, 'nik' => $member->nik, 'kepesertaan_id' => $member->id]);
        $this->actingAs($user)->post(route('pendaftaran.store-pasien-lama'), [
            'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasErrors('pasien_id');
        $this->assertDatabaseCount('kunjungan', 0);
    }

    /** @return array<string, array{string}> */
    public static function categories(): array
    {
        return ['ASN' => ['asn'], 'Lainnya' => ['lainnya']];
    }

    #[DataProvider('categories')]
    public function test_admin_verifies_membership_separately_in_a_normal_category(string $category): void
    {
        $admin = $this->admin();
        $patient = Pasien::create(['no_rm' => 'RM-000001', ...$this->identity()]);
        $this->actingAs($admin)->post(route('pelayanan.pasien.verify-membership', $patient), [
            ...$this->identity(), 'kategori' => $category, 'jenis_lainnya' => 'staf', 'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'SETMEN', 'referensi_bukti' => 'Daftar instansi TEST-001', 'hak_layanan' => true,
        ])->assertSessionHasNoErrors();

        $membership = $patient->fresh()->kepesertaan;
        $this->assertSame($category, $membership->kategori);
        $this->assertSame($category === 'asn' ? null : 'staf', $membership->jenis_lainnya);
        $this->assertSame($admin->id, $membership->verified_by);
        $this->assertNull(app(HakLayananVerifier::class)->reason($membership));
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'patient.membership_verified', 'patient_id' => $patient->id]);
        $this->assertDatabaseCount('pasien', 1);
    }

    public function test_verification_links_a_matching_directory_entry_without_duplicates(): void
    {
        $admin = $this->admin();
        $patient = Pasien::create(['no_rm' => 'RM-000001', ...$this->identity()]);
        $member = Kepesertaan::factory()->create($this->identity());
        $this->actingAs($admin)->post(route('pelayanan.pasien.verify-membership', $patient), [
            ...$this->identity(), 'kategori' => 'asn', 'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'SETMEN', 'referensi_bukti' => 'Daftar TEST-001', 'hak_layanan' => true,
        ])->assertSessionHasNoErrors();
        $this->assertSame($member->id, $patient->fresh()->kepesertaan_id);
        $this->assertDatabaseCount('kepesertaan', 1);
    }

    public function test_admin_can_verify_patient_with_custom_internal_participant_type(): void
    {
        $admin = $this->admin();
        $patient = Pasien::create(['no_rm' => 'RM-CUSTOM-001', ...$this->identity()]);

        $this->actingAs($admin)->post(route('pelayanan.pasien.verify-membership', $patient), [
            ...$this->identity(), 'kategori' => 'lainnya', 'jenis_lainnya' => 'Tenaga pendukung',
            'status_kepegawaian' => 'aktif', 'unit_kerja' => 'PT',
            'referensi_bukti' => 'Daftar pegawai internal', 'hak_layanan' => true,
        ])->assertSessionHasNoErrors();

        $member = $patient->fresh()->kepesertaan;
        $this->assertSame('Tenaga pendukung', $member->jenis_lainnya);
        $this->assertNull(app(HakLayananVerifier::class)->reason($member));
    }

    public function test_staff_cannot_verify_membership_or_forge_verification_in_registration(): void
    {
        [$user, $clinic] = $this->registrationContext();
        $patient = Pasien::create(['no_rm' => 'RM-000001', 'nama' => 'Pasien terdaftar']);
        $this->actingAs($user)->post(route('pelayanan.pasien.verify-membership', $patient), [])->assertRedirect(route('pendaftaran.dashboard'));
        $this->post(route('pendaftaran.store-pasien-baru'), [
            ...$this->consentConfirmation(),
            ...$this->identity(), 'registration_type' => 'manual', 'grant_special_access' => true, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'),
        ])->assertSessionHasErrors('grant_special_access');
        $this->assertDatabaseCount('kepesertaan', 0);
        $this->assertDatabaseCount('kunjungan', 0);
    }

    public function test_admin_can_correct_pending_patient_without_creating_membership(): void
    {
        $admin = $this->admin();
        $patient = Pasien::create(['no_rm' => 'RM-000001', ...$this->identity()]);
        $this->actingAs($admin)->put(route('pelayanan.pasien.update', $patient), [...$this->identity(), 'telepon' => '081234567890'])
            ->assertSessionHasNoErrors();
        $this->assertSame('081234567890', $patient->fresh()->telepon);
        $this->assertNull($patient->fresh()->kepesertaan_id);
    }

    public function test_directory_exposes_pending_verification_and_normalizes_legacy_special_labels(): void
    {
        $admin = $this->admin();
        Pasien::create(['no_rm' => 'RM-000001', ...$this->identity(), 'unit_kerja' => 'SETMEN']);
        $this->actingAs($admin)->get(route('pelayanan.pasien.index'))->assertInertia(fn (Assert $page) => $page
            ->where('patients.data.0.canVerify', true)->where('patients.data.0.verificationData.nip', $this->identity()['nip'])
            ->where('patients.data.0.verificationData.unit', 'SETMEN')
            ->missing('otherTypes.khusus'));
        $member = Kepesertaan::factory()->make(['kategori' => 'lainnya', 'jenis_lainnya' => 'khusus']);
        $this->assertSame('Lainnya', $member->membershipLabel());
        $this->assertNotNull(app(HakLayananVerifier::class)->reason($member));
    }

    private function admin(): User
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');

        return User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
    }

    /** @return array{User, Poliklinik} */
    private function registrationContext(string $type = 'umum'): array
    {
        $this->travelTo('2026-10-20 09:00:00');
        $user = User::factory()->create(['role' => 'pendaftaran', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'POL-TEST', 'nama' => 'Poli Uji', 'jenis' => $type, 'is_active' => true]);
        $user->update(['poliklinik_id' => $clinic->id]);
        LayananPoli::seedDefaults($clinic);
        $doctor = Nakes::create(['kode' => 'DR-TEST', 'nama' => 'Dokter Uji', 'jabatan' => 'dokter', 'kategori' => 'medis', 'is_active' => true]);
        foreach (['selasa', 'rabu'] as $day) {
            JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'hari' => $day, 'jam_mulai' => '08:00', 'jam_selesai' => '16:00', 'is_active' => true]);
        }

        return [$user, $clinic];
    }

    private function consentConfirmation(): array
    {
        return [
            'general_consent_confirmed' => true,
            'general_consent_version' => GeneralConsentService::VERSION,
            'general_consent_relationship' => 'patient',
        ];
    }

    /** @return array<string, string> */
    private function identity(): array
    {
        return [
            'nama' => 'Siti Rahmawati', 'nik' => '3273015205900001', 'nip' => '001990052020101001',
            'tempat_lahir' => 'Bandung', 'tanggal_lahir' => '1990-05-20', 'jenis_kelamin' => 'P',
            'golongan_darah' => 'O', 'agama' => 'Islam', 'alamat' => 'Jl. Merdeka',
            'rt' => '004', 'rw' => '002', 'kelurahan' => 'Citarum', 'kecamatan' => 'Bandung Wetan',
        ];
    }
}
