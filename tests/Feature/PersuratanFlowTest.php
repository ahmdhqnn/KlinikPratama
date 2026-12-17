<?php

namespace Tests\Feature;

use App\ClinicDocumentProfile;
use App\ClinicalNoteRecorder;
use App\Models\CorrespondenceTemplate;
use App\Models\JadwalDokter;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\ResepObat;
use App\Models\RujukanInternal;
use App\Models\Screening;
use App\Models\SuratMedis;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PersuratanFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_doctor_can_issue_a_letter_from_correspondence_after_the_examination_is_final(): void
    {
        [$doctorUser, $doctor, $visit] = $this->visitFixture();
        $otherUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $this->createDoctor($otherUser, 'DOK-OTHER-FINAL');
        $examination = Pemeriksaan::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id,
            'status' => 'selesai', 'signed_at' => now(), 'signed_by_user_id' => $doctorUser->id,
        ]);
        app(ClinicalNoteRecorder::class)->recordFinal($examination, ['anamnesis' => 'Pemeriksaan selesai'], $doctorUser->id);
        $visit->update(['status' => 'selesai']);

        $this->actingAs($doctorUser)->get(route('persuratan.index'))
            ->assertInertia(fn (Assert $page) => $page->where('eligibleVisits.total', 1)
                ->where('eligibleVisits.data.0.letterUrl', route('persuratan.surat.create', $visit)));
        $this->get(route('persuratan.surat.create', $visit))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/terbitkan')->where('visit.id', $visit->id));
        $this->post(route('persuratan.surat.store', $visit), [
            'details' => ['rest_start' => today()->toDateString(), 'rest_end' => today()->toDateString()],
            'jenis' => 'sakit', 'tanggal' => today()->toDateString(), 'konten' => 'Surat pemeriksaan final.',
        ])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('surat_medis', ['kunjungan_id' => $visit->id, 'konten' => 'Surat pemeriksaan final.']);

        $this->get(route('persuratan.index', ['search' => $visit->no_kunjungan, 'poli' => $visit->poliklinik->jenis]))
            ->assertInertia(fn (Assert $page) => $page->where('eligibleVisits.total', 1)->where('letters.total', 1));
        $this->get(route('persuratan.index', ['search' => 'Tidak ada hasil']))
            ->assertInertia(fn (Assert $page) => $page->where('eligibleVisits.total', 0)->where('letters.total', 0));
        $this->actingAs($otherUser)->get(route('persuratan.index', ['search' => $visit->no_kunjungan]))
            ->assertInertia(fn (Assert $page) => $page->where('eligibleVisits.total', 0));
        $this->get(route('persuratan.surat.create', $visit))->assertNotFound();
        $this->post(route('persuratan.surat.store', $visit), [
            'details' => ['rest_start' => today()->toDateString(), 'rest_end' => today()->toDateString()],
            'jenis' => 'sakit', 'tanggal' => today()->toDateString(), 'konten' => 'Tidak berwenang.',
        ])->assertNotFound();
    }

    public function test_admin_manages_templates_while_doctors_only_see_active_templates(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM-TEMPLATE', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $this->createDoctor($doctorUser, 'DOK-TEMPLATE')->update(['poliklinik_id' => $clinic->id]);
        $active = CorrespondenceTemplate::factory()->create(['is_active' => true]);
        CorrespondenceTemplate::factory()->create(['is_active' => false]);

        $this->actingAs($admin)->get(route('persuratan.index'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/index')->where('isAdmin', true)->has('templates.data', 2));
        $this->get(route('persuratan.index', ['status' => 'aktif']))
            ->assertInertia(fn (Assert $page) => $page->where('templates.total', 1)->where('templates.data.0.id', $active->id));
        $this->actingAs($doctorUser)->get(route('persuratan.index'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/index')->where('isAdmin', false)->has('templates.data', 1));
        $this->post(route('persuratan.template.store'), $this->templatePayload())->assertForbidden();
        $this->actingAs($admin)->post(route('persuratan.template.store'), $this->templatePayload())
            ->assertSessionHasNoErrors();
        $this->assertDatabaseHas('correspondence_templates', ['kode' => 'SKS-TEST', 'is_active' => true]);
        $this->put(route('persuratan.template.update', $active), $this->templatePayload(['kode' => 'SKS-UPDATED']))
            ->assertSessionHasNoErrors();
        $this->assertDatabaseHas('correspondence_templates', ['id' => $active->id, 'kode' => 'SKS-UPDATED']);
    }

    public function test_admin_can_review_the_document_issuance_tab_but_only_the_attending_doctor_can_issue(): void
    {
        [, $doctor, $visit] = $this->visitFixture();
        Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'status' => 'selesai', 'signed_at' => now()]);
        $visit->update(['status' => 'selesai']);
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);

        $this->actingAs($admin)->get(route('persuratan.index'))->assertInertia(fn (Assert $page) => $page
            ->where('isAdmin', true)
            ->where('eligibleVisits', null)->where('letters.total', 0)->where('referrals.total', 0));
        $this->get(route('persuratan.surat.create', $visit))->assertForbidden();
    }

    public function test_doctor_can_issue_numbered_letter_and_internal_referral_then_print_them(): void
    {
        [$doctorUser, $doctor, $visit, $origin, $target, $patient] = $this->visitFixture();
        Storage::fake('local');
        $this->actingAs($doctorUser)->post(route('profile.signature.upload'), [
            'signature' => UploadedFile::fake()->image('signature.png'),
        ])->assertSessionHasNoErrors();
        $signature = 'data:image/png;base64,'.base64_encode(Storage::disk('local')->get($doctorUser->fresh()->signature_path));
        $letterTemplate = CorrespondenceTemplate::factory()->create([
            'jenis' => 'sakit', 'prefix' => 'SKS', 'nomor_berikutnya' => 7,
            'isi' => 'Pasien [pasien] diperiksa oleh [dokter] pada [tanggal].',
        ]);
        $referralTemplate = CorrespondenceTemplate::factory()->create([
            'jenis' => 'rujukan_internal', 'prefix' => 'RI', 'nomor_berikutnya' => 2,
            'isi' => 'Mohon konsultasi [pasien] ke [poli_tujuan].',
        ]);

        $this->actingAs($doctorUser)->post(route('pelayanan.pemeriksaan.surat.store', $visit), [
            'details' => ['rest_start' => today()->toDateString(), 'rest_end' => today()->toDateString()],
            'jenis' => 'sakit', 'tanggal' => today()->toDateString(), 'surat_template_id' => $letterTemplate->id, 'konten' => '',
        ])->assertSessionHasNoErrors();
        $letter = SuratMedis::sole();
        $this->assertSame('SKS/0007/'.today()->format('m').'/'.today()->format('Y'), $letter->nomor_surat);
        $this->assertSame('Pasien '.$patient->nama.' diperiksa oleh '.$doctor->nama.' pada '.today()->locale('id')->isoFormat('D MMMM Y').'.', $letter->konten);

        $this->post(route('pelayanan.pemeriksaan.rujukan.store', $visit), [
            'ke_poli_id' => $target->id, 'surat_template_id' => $referralTemplate->id, 'catatan' => 'Evaluasi lanjutan', 'konten_surat' => '',
        ])->assertSessionHasNoErrors();
        $referral = RujukanInternal::sole();
        $this->assertSame('RI/0002/'.today()->format('m').'/'.today()->format('Y'), $referral->nomor_surat);
        $this->assertSame('Mohon konsultasi '.$patient->nama.' ke '.$target->nama.'.', $referral->konten_surat);

        $this->get(route('persuratan.surat.cetak', $letter))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/cetak')->where('document.kind', 'surat')->where('document.doctor.signatureDataUrl', $signature)->where('document.number', $letter->nomor_surat)->where('document.backUrl', route('persuratan.index')));
        $this->get(route('persuratan.surat.cetak', $letter).'?asal=pemeriksaan')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/cetak')->where('document.backUrl', route('pelayanan.pemeriksaan.show', $visit).'?tab=surat')->where('document.backLabel', 'Kembali ke surat medis'));
        $this->get(route('persuratan.rujukan.cetak', $referral))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/cetak')->where('document.kind', 'rujukan_internal')->where('document.doctor.signatureDataUrl', $signature)->where('document.toClinic', $target->nama)->where('document.backUrl', route('persuratan.index')));
        $this->get(route('persuratan.rujukan.cetak', $referral).'?asal=pemeriksaan')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/cetak')->where('document.backUrl', route('pelayanan.pemeriksaan.show', $visit).'?tab=rujukan'));
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'medical_letter.print', 'kunjungan_id' => $visit->id]);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'internal_referral.print', 'kunjungan_id' => $visit->id]);
    }

    public function test_internal_referral_creates_a_scoped_destination_visit_and_follows_its_status(): void
    {
        $this->travelTo('2026-10-26 09:00:00');
        [$sourceDoctor, , $origin, $originClinic, $destination, $patient] = $this->visitFixture();
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $recipient = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $recipientDoctor = $this->createDoctor($recipient, 'DOK-RUJUKAN');
        $recipientDoctor->update(['poliklinik_id' => $destination->id]);
        LayananPoli::seedDefaults($destination);
        JadwalDokter::create([
            'dokter_id' => $recipientDoctor->id, 'poliklinik_id' => $destination->id, 'hari' => 'senin',
            'jam_mulai' => '08:00', 'jam_selesai' => '16:00', 'is_active' => true,
        ]);

        $issue = route('pelayanan.pemeriksaan.rujukan.store', $origin);
        $this->actingAs($sourceDoctor)->post($issue, ['ke_poli_id' => $originClinic->id])->assertSessionHasErrors('ke_poli_id');
        $this->post($issue, ['ke_poli_id' => $destination->id, 'catatan' => 'Evaluasi lanjutan', 'konten_surat' => 'Mohon konsultasi.'])
            ->assertSessionHasNoErrors();
        $this->post($issue, ['ke_poli_id' => $destination->id])->assertSessionHasErrors('ke_poli_id');
        $referral = RujukanInternal::sole();
        $registration = route('pendaftaran.pendaftaran-baru', ['rujukan_internal_id' => $referral->id]);
        $this->actingAs($admin)->get(route('pendaftaran.rujukan-internal'))->assertInertia(fn (Assert $page) => $page
            ->where('referrals.data.0.status', 'menunggu')->where('referrals.data.0.registrationUrl', $registration));
        $this->get($registration)->assertInertia(fn (Assert $page) => $page->where('initialTab', 'registered')
            ->where('initialPatient.id', $patient->id)->where('internalReferral.clinicId', $destination->id));

        $payload = ['rujukan_internal_id' => $referral->id, 'pasien_id' => $patient->id, 'poliklinik_id' => $destination->id, 'layanan_poli_id' => $destination->layananPoli()->firstOrFail()->id, 'dokter_id' => $recipientDoctor->id, 'tanggal' => today()->toDateString()];
        $register = route('pendaftaran.store-pasien-lama');
        $registrar = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $destination->id, 'is_active' => true]);
        $directory = route('pendaftaran.rujukan-internal');
        $this->actingAs($recipient)->get($directory)->assertForbidden();
        $this->get($registration)->assertForbidden();
        $this->post($register, $payload)->assertForbidden();

        $this->actingAs($registrar)->get($directory)->assertInertia(fn (Assert $page) => $page
            ->component('pendaftaran/rujukan-internal')
            ->where('referrals.data.0.registrationUrl', $registration)
            ->where('referrals.data.0.printUrl', null)
            ->missing('referrals.data.0.note'));
        $this->get($registration)->assertInertia(fn (Assert $page) => $page
            ->where('initialPatient.id', $patient->id)
            ->where('internalReferral.clinicId', $destination->id)
            ->where('referralBackUrl', $directory));
        $this->post($register, [...$payload, 'pasien_id' => Pasien::create(['no_rm' => 'RM-BUKAN-RUJUKAN', 'nama' => 'Pasien lain', 'jenis_kelamin' => 'P'])->id])->assertNotFound();
        $this->post($register, [...$payload, 'poliklinik_id' => $originClinic->id])->assertForbidden();
        $this->post($register, $payload)->assertSessionHasErrors('tanggal');
        $this->assertFalse($referral->kunjunganTujuan()->exists());
        $origin->update(['status' => 'selesai']);
        $this->post($register, $payload)->assertSessionHasNoErrors();
        $visit = $referral->kunjunganTujuan()->sole();
        $this->assertSame($patient->id, $visit->pasien_id);
        $this->assertSame($destination->id, $visit->poliklinik_id);
        $this->assertSame($recipientDoctor->id, $visit->dokter_id);
        $this->post($register, $payload)->assertSessionHasErrors('rujukan_internal_id');
        $this->get(route('pendaftaran.rujukan-internal', ['search' => $visit->no_kunjungan]))->assertInertia(fn (Assert $page) => $page
            ->where('referrals.total', 1)->where('referrals.data.0.status', 'terdaftar')
            ->where('referrals.data.0.registrationUrl', null)
            ->where('referrals.data.0.destinationUrl', route('pendaftaran.kunjungan.show', $visit)));
        $this->get(route('pendaftaran.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page->where('backUrl', $directory));
        $this->actingAs($admin)->get(route('pendaftaran.rujukan-internal', ['search' => $visit->no_kunjungan]))->assertInertia(fn (Assert $page) => $page
            ->where('referrals.total', 1)->where('referrals.data.0.status', 'terdaftar')
            ->where('referrals.data.0.registrationUrl', null)->where('referrals.data.0.destinationVisit', $visit->no_kunjungan));
        $this->post(route('pendaftaran.batal-kunjungan', $visit), ['reason' => 'Pasien membatalkan kunjungan'])->assertRedirect();
        $this->get(route('pendaftaran.rujukan-internal'))->assertInertia(fn (Assert $page) => $page
            ->where('referrals.data.0.status', 'batal')->where('referrals.data.0.registrationUrl', $registration));

        $this->post($register, $payload)->assertSessionHasNoErrors();
        $destinationVisit = $referral->kunjunganTujuan()->where('status', 'menunggu')->sole();
        $destinationVisit->update(['status' => 'pemeriksaan']);
        Screening::create(['kunjungan_id' => $destinationVisit->id, 'submitted_at' => now()]);
        $this->actingAs($recipient)->get(route('pelayanan.pemeriksaan.show', $destinationVisit))->assertInertia(fn (Assert $page) => $page
            ->where('visit.incomingReferral.note', 'Evaluasi lanjutan')->where('visit.incomingReferral.originVisit', $origin->no_kunjungan));
        $this->get(route('persuratan.rujukan.cetak', $referral))->assertOk();
        $this->actingAs($sourceDoctor)->get(route('pelayanan.pemeriksaan.show', $destinationVisit))->assertForbidden();
        $this->get(route('persuratan.index'))->assertInertia(fn (Assert $page) => $page->where('referrals.data.0.status', 'dilayani')
            ->where('referrals.data.0.destinationUrl', null));
        $destinationVisit->update(['status' => 'selesai']);
        $this->get(route('persuratan.index'))->assertInertia(fn (Assert $page) => $page->where('referrals.data.0.status', 'selesai'));
    }

    public function test_dental_doctor_can_print_all_prescribed_items_without_expanding_external_prescription_scope(): void
    {
        [$doctorUser, , $visit] = $this->visitFixture();
        $visit->poliklinik->update(['jenis' => 'gigi']);
        $prescription = Resep::create(['kunjungan_id' => $visit->id, 'dokter_id' => $visit->dokter_id, 'no_resep' => 'RX-DENTAL-ALL', 'status' => 'menunggu']);
        foreach ([false, true] as $external) {
            ResepObat::create(['resep_id' => $prescription->id, 'nama_obat' => $external ? 'Obat luar' : 'Obat klinik', 'jumlah' => 3, 'satuan' => 'tablet', 'aturan_pakai' => 'Sesuai resep uji', 'jenis' => 'jadi', 'is_resep_luar' => $external, 'stok_dikurangi' => false]);
        }
        $url = route('persuratan.resep.cetak', $visit);
        $this->actingAs($doctorUser)->get($url.'?asal=pemeriksaan&cakupan=semua')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('document.prescriptionScope', 'semua')->has('document.items', 2));
        $this->get($url)->assertOk()->assertInertia(fn (Assert $page) => $page->where('document.prescriptionScope', 'luar')->has('document.items', 1)->where('document.items.0.name', 'Obat luar'));
        $otherDoctor = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $this->createDoctor($otherDoctor, 'DOK-DENTAL-OTHER');
        $this->actingAs($otherDoctor)->get($url.'?cakupan=semua')->assertNotFound();
    }

    public function test_doctor_can_print_external_prescription_but_cannot_read_another_doctors_documents(): void
    {
        [$doctorUser, , $visit] = $this->visitFixture();
        $otherUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $otherDoctor = $this->createDoctor($otherUser, 'DOK-OTHER');
        [, , $otherVisit] = $this->visitFixture($otherUser, $otherDoctor);
        $prescription = Resep::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $visit->dokter_id,
            'no_resep' => 'RSP-TEST-1', 'status' => 'menunggu',
        ]);
        ResepObat::create([
            'resep_id' => $prescription->id, 'nama_obat' => 'Paracetamol', 'jumlah' => 10,
            'satuan' => 'tablet', 'aturan_pakai' => '3 x 1 sesudah makan', 'jenis' => 'jadi',
            'is_resep_luar' => true, 'stok_dikurangi' => false,
        ]);

        $this->actingAs($doctorUser)->get(route('persuratan.resep.cetak', $visit))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/cetak')->where('document.kind', 'resep_luar')->where('document.items.0.name', 'Paracetamol')->where('document.backUrl', route('persuratan.index')));
        $this->get(route('persuratan.resep.cetak', $visit).'?asal=pemeriksaan')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('persuratan/cetak')->where('document.backUrl', route('pelayanan.pemeriksaan.show', $visit).'?tab=resep-luar'));
        $this->get(route('persuratan.resep.cetak', $otherVisit))->assertNotFound();
    }

    public function test_issued_prescription_uses_saved_clinic_identity_after_profile_changes(): void
    {
        [$doctorUser, , $visit] = $this->visitFixture();
        $setting = KlinikSetting::create(['nama_klinik' => 'Klinik Saat Terbit']);
        $prescription = Resep::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $visit->dokter_id,
            'no_resep' => 'RSP-HISTORIS-1', 'status' => 'menunggu',
            'clinic_snapshot' => app(ClinicDocumentProfile::class)->data(),
        ]);
        ResepObat::create(['resep_id' => $prescription->id, 'nama_obat' => 'Obat sintetis', 'jumlah' => 1,
            'satuan' => 'tablet', 'aturan_pakai' => 'Sesuai instruksi', 'jenis' => 'jadi', 'is_resep_luar' => true]);
        $setting->update(['nama_klinik' => 'Klinik Profil Baru']);

        $this->actingAs($doctorUser)->get(route('persuratan.resep.cetak', $visit))
            ->assertInertia(fn (Assert $page) => $page->where('document.clinic.name', 'Klinik Saat Terbit')
                ->where('document.clinicSnapshotStored', true));

        $prescription->update(['clinic_snapshot' => null]);
        $this->get(route('persuratan.resep.cetak', $visit))
            ->assertInertia(fn (Assert $page) => $page->where('document.clinic.name', 'Klinik Profil Baru')
                ->where('document.clinicSnapshotStored', false));
    }

    public function test_print_uses_the_recorded_issuer_signature_instead_of_the_current_doctor_or_viewer(): void
    {
        Storage::fake('local');
        [$issuer, $doctor, $visit] = $this->visitFixture();
        $signaturePath = UploadedFile::fake()->image('issuer.png', 80, 30)->store('signatures', 'local');
        $issuer->update(['signature_path' => $signaturePath]);
        Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'signed_at' => now(), 'signed_by_user_id' => $issuer->id, 'signature_path_snapshot' => $signaturePath]);
        $signature = 'data:image/png;base64,'.base64_encode(Storage::disk('local')->get($signaturePath));
        $viewer = User::factory()->create([
            'role' => 'super_admin', 'is_active' => true,
            'signature_path' => UploadedFile::fake()->image('viewer.png', 30, 30)->store('signatures', 'local'),
        ]);
        $replacementUser = User::factory()->create([
            'role' => 'dokter', 'is_active' => true, 'signature_path' => $viewer->signature_path,
        ]);
        $replacementDoctor = $this->createDoctor($replacementUser, 'DOK-REPLACEMENT');
        $replacementDoctor->update(['nama' => 'dr. Pengganti']);
        $letter = SuratMedis::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'jenis' => 'sakit',
            'tanggal' => today(), 'konten' => 'Surat diterbitkan dokter awal.',
        ]);
        $prescription = Resep::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id,
            'no_resep' => 'RSP-SIGNATURE', 'status' => 'menunggu',
        ]);
        ResepObat::create([
            'resep_id' => $prescription->id, 'nama_obat' => 'Paracetamol', 'jumlah' => 5,
            'satuan' => 'tablet', 'jenis' => 'jadi', 'is_resep_luar' => true, 'stok_dikurangi' => false,
        ]);
        $visit->refresh();
        $notes = app(ClinicalNoteRecorder::class);
        $notes->recordFinal($visit->pemeriksaan, $notes->snapshot($visit, $visit->pemeriksaan), $issuer->id);
        $visit->update(['dokter_id' => $replacementDoctor->id]);

        $this->actingAs($replacementUser);
        foreach ([route('persuratan.surat.cetak', $letter), route('persuratan.resep.cetak', $visit)] as $url) {
            $this->get($url)->assertOk()->assertInertia(fn (Assert $page) => $page
                ->where('document.doctor.name', $doctor->nama)
                ->where('document.doctor.signatureDataUrl', $signature));
        }

        $issuer->update(['signature_path' => $viewer->signature_path]);
        $this->get(route('persuratan.resep.cetak', $visit))->assertOk()->assertInertia(fn (Assert $page) => $page->where('document.doctor.signatureDataUrl', $signature));
        $issuer->update(['signature_path' => $signaturePath]);
        Storage::disk('local')->delete($signaturePath);
        $this->get(route('persuratan.surat.cetak', $letter))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('document.doctor.signatureDataUrl', null));
        $issuer->update(['signature_path' => null]);
        $this->get(route('persuratan.resep.cetak', $visit))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('document.doctor.signatureDataUrl', null));
    }

    public function test_standard_letters_have_automatic_numbers_and_keep_the_clinical_data_at_issuance(): void
    {
        $this->travelTo('2026-11-01 09:00:00');
        [$user, $doctor, $visit, , , $patient] = $this->visitFixture();
        Storage::fake('local');
        $signaturePath = UploadedFile::fake()->image('arsip.png', 80, 30)->store('signatures', 'local');
        $user->update(['signature_path' => $signaturePath]);
        $signature = 'data:image/png;base64,'.base64_encode(Storage::disk('local')->get($signaturePath));
        $patient->update(['tanggal_lahir' => '1990-11-02', 'alamat' => 'Alamat awal']);
        $examination = Pemeriksaan::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id,
            'anamnesis' => 'Nyeri geraham kanan bawah.', 'non_farmakologis' => 'Kompres dingin',
            'status' => 'selesai', 'signed_at' => now(), 'signed_by_user_id' => $user->id,
        ]);
        $examination->diagnosa()->create(['nama_diagnosa' => 'Pulpitis', 'kode_icd10' => 'K04.0', 'jenis' => 'utama']);
        app(ClinicalNoteRecorder::class)->recordFinal($examination, app(ClinicalNoteRecorder::class)->snapshot($visit, $examination), $user->id);
        $visit->update(['status' => 'selesai']);
        $cases = [
            'sakit' => ['rest_start' => '2026-11-01', 'rest_end' => '2026-11-03'],
            'sehat' => ['purpose' => 'Administrasi', 'conclusion' => 'Kesimpulan dokter sesuai pemeriksaan.'],
            'rujukan' => ['recipient' => 'drg. Spesialis', 'recipient_address' => 'Rumah sakit tujuan'],
            'laboratorium' => ['requested_tests' => "Hematologi rutin\nGlukosa puasa", 'result_delivery' => 'dokter'],
            'rontgen_gigi' => ['xray_types' => ['Dental', 'Panoramic'], 'teeth' => [46], 'result_delivery' => 'pasien'],
            'ringkasan' => [],
            'lainnya' => [],
        ];
        $this->actingAs($user);
        foreach ($cases as $type => $details) {
            $this->post(route('persuratan.surat.store', $visit), [
                'jenis' => $type, 'tanggal' => '2026-11-01', 'details' => array_replace([
                    'rest_start' => '', 'rest_end' => '', 'purpose' => '', 'conclusion' => '',
                    'recipient' => '', 'recipient_address' => '', 'requested_tests' => '',
                    'xray_types' => [], 'teeth' => [], 'result_delivery' => 'pasien',
                ], $details),
                'konten' => $type === 'lainnya' ? 'Keterangan dokter.' : null,
            ])->assertSessionHasNoErrors()->assertRedirect(route('persuratan.index'));
            $letter = SuratMedis::query()->where('jenis', $type)->sole();
            $this->assertNotEmpty($letter->nomor_surat);
            $this->assertSame('Nyeri geraham kanan bawah.', $letter->document_data['clinical']['anamnesis']);
            $this->assertSame(['Pulpitis (K04.0)'], $letter->document_data['clinical']['diagnoses']);
            $this->assertSame($details, $letter->document_data['details']);
        }
        $this->assertDatabaseCount('correspondence_numbers', 7);
        $letter = SuratMedis::query()->where('jenis', 'rontgen_gigi')->sole();
        $this->assertSame('XRG/0001/KP/11/2026', $letter->nomor_surat);
        $patient->update(['nama' => 'Nama yang diperbarui', 'alamat' => 'Alamat baru']);
        $examination->update(['anamnesis' => 'Catatan berikutnya.']);
        $doctor->update(['nama' => 'Nama dokter baru']);
        Storage::disk('local')->delete($signaturePath);
        $this->get(route('persuratan.surat.cetak', $letter))->assertInertia(fn (Assert $page) => $page
            ->where('document.clinic.name', 'Klinik Pratama Kementerian Pariwisata')
            ->where('document.patient.name', 'Pasien Surat')->where('document.patient.age', 35)
            ->where('document.patient.address', 'Alamat awal')
            ->where('document.doctor.name', 'dr. Uji Persuratan')
            ->where('document.doctor.signatureDataUrl', $signature)
            ->where('document.clinical.anamnesis', 'Nyeri geraham kanan bawah.')
            ->where('document.clinical.diagnoses.0', 'Pulpitis (K04.0)')
            ->where('document.details.teeth.0', 46));
    }

    public function test_rest_letter_from_examination_accepts_full_form_and_uses_saved_clinical_data(): void
    {
        [$user, $doctor, $visit] = $this->visitFixture();
        $exam = Pemeriksaan::create([
            'kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id,
            'status' => 'draft', 'anamnesis' => 'Nyeri gusi', 'pemeriksaan_fisik' => 'Gingiva bengkak',
        ]);
        $exam->diagnosa()->create(['nama_diagnosa' => 'Gingivitis', 'kode_icd10' => 'K05.0', 'jenis' => 'utama']);
        $this->actingAs($user)->post(route('pelayanan.pemeriksaan.surat.store', $visit), [
            'jenis' => 'sakit', 'tanggal' => today()->toDateString(),
            'details' => [
                'rest_start' => today()->toDateString(), 'rest_end' => today()->toDateString(),
                'purpose' => '', 'conclusion' => '', 'recipient' => '', 'recipient_address' => '',
                'requested_tests' => '', 'xray_types' => [], 'teeth' => [], 'result_delivery' => 'pasien',
            ],
        ])->assertSessionHasNoErrors();
        $letter = SuratMedis::query()->sole();
        $this->assertSame('Nyeri gusi', $letter->document_data['clinical']['anamnesis']);
        $this->assertSame('Gingiva bengkak', $letter->document_data['clinical']['physicalExamination']);
        $this->assertSame(['Gingivitis (K05.0)'], $letter->document_data['clinical']['diagnoses']);
        $this->assertArrayNotHasKey('xray_types', $letter->document_data['details']);
    }

    public function test_invalid_letter_details_do_not_consume_numbers_or_create_documents(): void
    {
        [$user, , $visit] = $this->visitFixture();
        $this->actingAs($user);
        foreach ([
            ['sakit', ['rest_start' => '2026-11-03', 'rest_end' => '2026-11-01'], 'details.rest_end'],
            ['sehat', ['purpose' => 'Administrasi'], 'details.conclusion'],
            ['rujukan', [], 'details.recipient'],
            ['laboratorium', ['result_delivery' => 'dokter'], 'details.requested_tests'],
            ['rontgen_gigi', ['xray_types' => ['Dental'], 'teeth' => [99], 'result_delivery' => 'pasien'], 'details.teeth.0'],
            ['rontgen_gigi', ['xray_types' => [], 'result_delivery' => 'pasien'], 'details.xray_types'],
            ['rontgen_gigi', ['xray_types' => ['Tidak valid'], 'result_delivery' => 'pasien'], 'details.xray_types.0'],
            ['lainnya', [], 'konten'],
        ] as [$type, $details, $error]) {
            $this->post(route('pelayanan.pemeriksaan.surat.store', $visit), [
                'jenis' => $type, 'tanggal' => '2026-11-01', 'details' => array_replace([
                    'rest_start' => '', 'rest_end' => '', 'purpose' => '', 'conclusion' => '',
                    'recipient' => '', 'recipient_address' => '', 'requested_tests' => '',
                    'xray_types' => [], 'teeth' => [], 'result_delivery' => 'pasien',
                ], $details),
            ])->assertSessionHasErrors($error);
        }
        $this->assertDatabaseCount('surat_medis', 0);
        $this->assertDatabaseCount('correspondence_numbers', 0);
    }

    public function test_number_allocation_skips_existing_letters_and_shared_template_collisions(): void
    {
        $this->travelTo('2026-11-01');
        [$user, , $visit] = $this->visitFixture();
        SuratMedis::create(['kunjungan_id' => $visit->id, 'jenis' => 'ringkasan', 'tanggal' => today(), 'nomor_surat' => 'SHARED/0001/11/2026']);
        $first = CorrespondenceTemplate::factory()->create(['jenis' => 'ringkasan', 'prefix' => 'SHARED']);
        $second = CorrespondenceTemplate::factory()->create(['jenis' => 'ringkasan', 'prefix' => 'SHARED']);
        $this->actingAs($user);
        foreach ([$first, $second] as $template) {
            $this->post(route('pelayanan.pemeriksaan.surat.store', $visit), [
                'jenis' => 'ringkasan', 'tanggal' => '2026-11-01', 'surat_template_id' => $template->id,
            ])->assertSessionHasNoErrors();
        }
        $this->assertDatabaseHas('surat_medis', ['surat_template_id' => $first->id, 'nomor_surat' => 'SHARED/0002/11/2026']);
        $this->assertDatabaseHas('surat_medis', ['surat_template_id' => $second->id, 'nomor_surat' => 'SHARED/0003/11/2026']);
        $this->assertDatabaseCount('correspondence_numbers', 2);
    }

    public function test_mismatched_template_returns_validation_error_and_rolls_back_numbering(): void
    {
        [$user, , $visit] = $this->visitFixture();
        $template = CorrespondenceTemplate::factory()->create(['jenis' => 'sehat']);
        $this->actingAs($user)->post(route('pelayanan.pemeriksaan.surat.store', $visit), [
            'jenis' => 'ringkasan', 'tanggal' => today()->toDateString(), 'surat_template_id' => $template->id,
        ])->assertSessionHasErrors('surat_template_id');
        $this->assertDatabaseCount('surat_medis', 0);
        $this->assertDatabaseCount('correspondence_numbers', 0);
        $this->assertSame(1, $template->fresh()->nomor_berikutnya);
    }

    public function test_internal_referral_without_a_template_is_numbered_and_keeps_its_destination(): void
    {
        $this->travelTo('2026-11-01');
        [$user, $doctor, $visit, , $target] = $this->visitFixture();
        $examination = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'anamnesis' => 'Nyeri gigi', 'status' => 'proses']);
        $examination->diagnosa()->create(['nama_diagnosa' => 'Pulpitis', 'kode_icd10' => 'K04.0', 'jenis' => 'utama']);
        $this->actingAs($user)->post(route('pelayanan.pemeriksaan.rujukan.store', $visit), [
            'ke_poli_id' => $target->id, 'catatan' => 'Evaluasi lanjutan',
        ])->assertSessionHasNoErrors();
        $referral = RujukanInternal::sole();
        $this->assertSame('RI/0001/KP/11/2026', $referral->nomor_surat);
        $target->update(['nama' => 'Nama tujuan yang baru']);
        $this->get(route('persuratan.rujukan.cetak', $referral))->assertInertia(fn (Assert $page) => $page
            ->where('document.toClinic', 'Poli Gigi')
            ->where('document.clinical.anamnesis', 'Nyeri gigi')
            ->where('document.clinical.diagnoses.0', 'Pulpitis (K04.0)'));
    }

    public function test_admin_cannot_rewind_number_counter_or_remove_sequence_token(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $template = CorrespondenceTemplate::factory()->create(['nomor_berikutnya' => 8]);
        $this->actingAs($admin)->put(route('persuratan.template.update', $template), $this->templatePayload([
            'kode' => $template->kode, 'nomor_berikutnya' => 7,
        ]))->assertSessionHasErrors('nomor_berikutnya');
        $this->post(route('persuratan.template.store'), $this->templatePayload([
            'format_nomor' => '[prefix]/[tahun]',
        ]))->assertSessionHasErrors('format_nomor');
        $this->assertSame(8, $template->fresh()->nomor_berikutnya);
    }

    /** @return array{User, Nakes, Kunjungan, Poliklinik, Poliklinik, Pasien} */
    private function visitFixture(?User $user = null, ?Nakes $doctor = null): array
    {
        $user ??= User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctor ??= $this->createDoctor($user, 'DOK-LETTER');
        $origin = Poliklinik::firstOrCreate(['kode' => 'UMUM-L'], ['nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $doctor->update(['poliklinik_id' => $origin->id]);
        $target = Poliklinik::firstOrCreate(['kode' => 'GIGI-L'], ['nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-LETTER-'.$doctor->id, 'nama' => 'Pasien Surat', 'jenis_kelamin' => 'P']);
        $visit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-LETTER-'.$doctor->id,
            'pasien_id' => $patient->id,
            'poliklinik_id' => $origin->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today(),
            'status' => 'pemeriksaan',
            'jenis_pasien' => 'lama',
        ]);

        Screening::create(['kunjungan_id' => $visit->id, 'submitted_at' => now()]);

        return [$user, $doctor, $visit, $origin, $target, $patient];
    }

    private function createDoctor(User $user, string $code): Nakes
    {
        return Nakes::create([
            'kode' => $code, 'nama' => 'dr. Uji Persuratan', 'kategori' => 'medis',
            'jabatan' => 'dokter', 'user_id' => $user->id, 'is_active' => true,
        ]);
    }

    /** @return array<string, mixed> */
    private function templatePayload(array $overrides = []): array
    {
        return array_merge([
            'kode' => 'SKS-TEST', 'nama' => 'Surat keterangan sakit', 'jenis' => 'sakit',
            'prefix' => 'SKS', 'format_nomor' => '[prefix]/[urut]/[bulan]/[tahun]',
            'nomor_berikutnya' => 1, 'isi' => 'Untuk [pasien] pada [tanggal].', 'is_active' => true,
        ], $overrides);
    }
}
