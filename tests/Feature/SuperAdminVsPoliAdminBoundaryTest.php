<?php

namespace Tests\Feature;

use App\ClinicalWorkflowSettings;
use App\GeneralConsentService;
use App\Models\DepoObat;
use App\Models\GeneralConsent;
use App\Models\Kepesertaan;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PatientDocument;
use App\Models\Poliklinik;
use App\Models\RujukanInternal;
use App\Models\User;
use App\Policies\KunjunganPolicy;
use App\Policies\PatientDocumentPolicy;
use App\PracticeScheduleAccess;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class SuperAdminVsPoliAdminBoundaryTest extends TestCase
{
    use RefreshDatabase;

    public function test_poli_admin_is_blocked_from_global_routes_and_medicine_writes(): void
    {
        $clinic = $this->clinic('umum');
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['nama' => 'Pasien sintetis', 'no_rm' => 'BOUNDARY']);
        $member = Kepesertaan::create(['nama' => 'Anggota sintetis', 'kategori' => 'lainnya', 'status_kepegawaian' => 'aktif', 'unit_kerja' => 'Sintetis', 'referensi_bukti' => 'Fixture sintetis']);
        $this->actingAs($admin);

        foreach (['setting.index', 'master.terminologi.index', 'master.consent-templates.index', 'pelayanan.pasien.export'] as $name) {
            $this->get(route($name))->assertForbidden();
        }
        foreach (['persuratan.template.store', 'pendaftaran.jadwal-praktik.libur.store', 'master.obat.store', 'master.obat.import', 'pelayanan.pasien.gabung'] as $name) {
            $this->post(route($name), [])->assertForbidden();
        }
        $this->delete(route('kepesertaan.destroy', $member))->assertForbidden();
        $this->delete(route('pelayanan.pasien.destroy', $patient))->assertForbidden();
        $medicine = Obat::create(['kode' => 'BOUNDARY', 'nama' => 'Obat sintetis', 'jenis' => 'obat', 'satuan_kecil' => 'Tablet']);
        $this->put(route('master.obat.update', $medicine), [])->assertForbidden();
        $this->delete(route('master.obat.destroy', $medicine))->assertForbidden();
        $this->post(route('master.obat.tambah-stok', $medicine), [])->assertForbidden();
        $this->put(route('setting.update'), [])->assertForbidden();
        $this->put(route('setting.clinical-workflow.update'), [])->assertForbidden();
        $this->assertModelExists($member);
        $this->assertModelExists($patient);
        $this->assertModelExists($medicine);
        $this->get(route('master.obat.index'))->assertOk();
        $this->get(route('master.obat.stok', $medicine))->assertOk();
        $this->get(route('master.obat.export'))->assertDownload();
        $this->assertFalse(ClinicalWorkflowSettings::canManageMedicines($admin));
    }

    public function test_super_admin_can_access_global_settings_and_medicine_validation(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($admin);
        foreach (['setting.index', 'master.terminologi.index', 'master.consent-templates.index', 'master.obat.index', 'pendaftaran.pendaftaran-baru'] as $name) {
            $this->get(route($name))->assertOk();
        }
        $this->post(route('master.obat.store'), [])->assertSessionHasErrors('nama');
        $this->post(route('persuratan.template.store'), [])->assertSessionHasErrors();
        $this->post(route('pendaftaran.jadwal-praktik.libur.store'), [])->assertSessionHasErrors();
        $this->post(route('pelayanan.pasien.gabung'), [])->assertSessionHasErrors('pasien_utama_id');
        $visit = $this->visit($this->clinic('umum'), 'menunggu');
        $this->delete(route('pelayanan.pasien.destroy', $visit->pasien))->assertStatus(409);
        $this->assertTrue(ClinicalWorkflowSettings::canManageMedicines($admin));
        $this->assertTrue(ClinicalWorkflowSettings::canManageMembership($admin));
        $this->assertTrue(ClinicalWorkflowSettings::canRecordGeneralConsent($admin));
    }

    public function test_shared_queues_and_auth_are_scoped_to_each_poli(): void
    {
        $this->freezeTime();
        $umum = $this->clinic('umum');
        $gigi = $this->clinic('gigi');
        foreach ([$umum, $gigi] as $clinic) {
            $this->visit($clinic, 'menunggu');
            $this->visit($clinic, 'pemeriksaan');
            $this->visit($clinic, 'farmasi');
        }
        foreach ([$umum, $gigi] as $clinic) {
            $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
            $this->actingAs($admin)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
                ->where('auth.user.isSuperAdmin', false)->where('auth.user.clinicId', $clinic->id)
                ->where('auth.user.clinicName', $clinic->nama)->where('auth.user.clinicType', $clinic->jenis)
                ->where('adminQueues.assessment', 1)->where('adminQueues.examinations', 1)->where('adminQueues.handovers', 1));
        }
        $this->actingAs(User::factory()->create(['role' => 'super_admin']))->get(route('profile.show'))
            ->assertInertia(fn (Assert $page) => $page->where('auth.user.isSuperAdmin', true)->where('auth.user.clinicId', null)
                ->where('adminQueues.assessment', 2)->where('adminQueues.examinations', 2)->where('adminQueues.handovers', 2));
    }

    public function test_registration_badge_counts_only_incoming_open_referrals(): void
    {
        $umum = $this->clinic('umum');
        $gigi = $this->clinic('gigi');
        foreach ([[$umum, $gigi], [$gigi, $umum], [$gigi, $umum]] as [$from, $to]) {
            RujukanInternal::create(['kunjungan_id' => $this->visit($from, 'selesai')->id, 'dari_poli_id' => $from->id, 'ke_poli_id' => $to->id, 'status' => 'menunggu']);
        }
        foreach ([[$umum, 2], [$gigi, 1]] as [$clinic, $count]) {
            $user = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id]);
            $this->actingAs($user)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
                ->where('auth.user.clinicId', $clinic->id)->where('registrationReferralCount', $count));
        }
    }

    public function test_missing_and_inactive_assignments_never_expose_global_queue_counts(): void
    {
        $clinic = $this->clinic('umum');
        $this->visit($clinic, 'farmasi');
        foreach (['admin', 'pendaftaran'] as $role) {
            $user = User::factory()->create(['role' => $role]);
            $this->actingAs($user)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
                ->where($role === 'admin' ? 'adminQueues.handovers' : 'registrationReferralCount', 0));
            $this->get(route('pendaftaran.pendaftaran-baru'))->assertForbidden();
            $user->update(['poliklinik_id' => $clinic->id]);
            $clinic->update(['is_active' => false]);
            $this->actingAs($user->fresh())->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
                ->where($role === 'admin' ? 'adminQueues.handovers' : 'registrationReferralCount', 0));
            $clinic->update(['is_active' => true]);
        }
        $this->actingAs(User::factory()->create(['role' => 'farmasi']))->get(route('profile.show'))
            ->assertInertia(fn (Assert $page) => $page->where('pharmacyQueues.handovers', 0));
    }

    public function test_both_admin_roles_remain_non_clinical_in_routes_and_policies(): void
    {
        $clinic = $this->clinic('umum');
        $visit = $this->visit($clinic, 'menunggu');
        $patient = $visit->pasien;
        $policy = app(KunjunganPolicy::class);
        $documents = app(PatientDocumentPolicy::class);
        foreach (['admin', 'super_admin'] as $role) {
            $admin = User::factory()->create(['role' => $role, 'poliklinik_id' => $role === 'admin' ? $clinic->id : null]);
            $this->actingAs($admin);
            foreach (['pelayanan.screening.index', 'pelayanan.pemeriksaan.index', 'pelayanan.tindakan.index', 'pelayanan.farmasi.index', 'farmasi.pemberian-obat.index'] as $name) {
                $this->get(route($name))->assertForbidden();
            }
            $this->get(route('pelayanan.pasien.rekam-medis', $patient))->assertForbidden();
            $this->get(route('farmasi.resep-luar.cetak', $visit))->assertForbidden();
            $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat-langsung']))->assertForbidden();
            foreach (['screening', 'nursing', 'examination', 'pharmacy', 'history', 'attachment', 'correspondence'] as $service) {
                $this->assertFalse($policy->accessService($admin, $service), $role.' '.$service);
            }
            $this->assertTrue($policy->accessService($admin, 'patient_document'));
            $this->assertTrue($policy->accessService($admin, 'consent_read'));
            foreach ([PatientDocument::SENSITIVITY_ADMINISTRATIVE, 'clinical'] as $sensitivity) {
                $document = new PatientDocument(['sensitivity' => $sensitivity]);
                $document->setRelation('pasien', $patient);
                $this->assertSame($sensitivity === PatientDocument::SENSITIVITY_ADMINISTRATIVE, $documents->preview($admin, $document)->allowed());
                $this->assertSame($sensitivity === PatientDocument::SENSITIVITY_ADMINISTRATIVE, $documents->download($admin, $document)->allowed());
            }
            $this->assertTrue($documents->upload($admin, $patient, PatientDocument::CATEGORY_DOKUMEN_IDENTITAS)->allowed());
            $this->assertFalse($documents->upload($admin, $patient, PatientDocument::CATEGORY_HASIL_LAB)->allowed());
        }
    }

    public function test_schedule_management_cannot_cross_poli_or_use_missing_assignment(): void
    {
        $umum = $this->clinic('umum');
        $gigi = $this->clinic('gigi');
        KlinikSetting::create(['nama_klinik' => 'Klinik sintetis', 'clinical_workflow' => ['practice_schedule_manage' => 'keduanya']]);
        $access = app(PracticeScheduleAccess::class);
        $access->authorizeClinic(User::factory()->create(['role' => 'super_admin']), $gigi->id);
        foreach (['admin', 'pendaftaran', 'perawat'] as $role) {
            $user = User::factory()->create(['role' => $role]);
            $this->assertScheduleDenied($access, $user, $umum);
            if ($role === 'perawat') {
                Nakes::create(['kode' => 'N-BOUNDARY', 'nama' => 'Perawat sintetis', 'jabatan' => 'perawat', 'kategori' => 'medis', 'poliklinik_id' => $umum->id, 'user_id' => $user->id, 'is_active' => true]);
            } else {
                $user->update(['poliklinik_id' => $umum->id]);
            }
            $user->refresh();
            $access->authorizeClinic($user, $umum->id);
            $this->assertScheduleDenied($access, $user, $gigi);
        }
    }

    public function test_pharmacy_catalog_access_still_requires_the_configured_permission(): void
    {
        $user = User::factory()->create(['role' => 'farmasi']);
        $setting = KlinikSetting::create(['nama_klinik' => 'Klinik sintetis']);
        $this->actingAs($user)->get(route('master.obat.index'))->assertForbidden();
        $this->post(route('master.obat.store'), [])->assertForbidden();
        $clinic = $this->clinic('umum');
        Nakes::create(['kode' => 'PHARM-CATALOG', 'nama' => 'Farmasi sintetis', 'jabatan' => 'farmasi', 'kategori' => 'medis', 'poliklinik_id' => $clinic->id, 'user_id' => $user->id, 'is_active' => true]);
        $setting->update(['clinical_workflow' => ['medicine_catalog_access' => 'semua_farmasi']]);
        $this->get(route('master.obat.index'))->assertOk();
        $this->post(route('master.obat.store'), [])->assertSessionHasErrors('nama');
        $user->update(['is_active' => false]);
        $this->actingAs($user)->get(route('master.obat.index'))->assertForbidden();
    }

    public function test_super_admin_can_read_verify_and_withdraw_general_consent_but_not_clinical_procedure_consent(): void
    {
        Storage::fake('local');
        $admin = User::factory()->create(['role' => 'super_admin']);
        $visit = $this->visit($this->clinic('umum'), 'menunggu');
        $payload = ['request_id' => (string) Str::uuid(), 'current_id' => null, 'decision' => 'accepted',
            'text_version' => GeneralConsentService::VERSION, 'in_person' => true,
            'signer_relationship' => 'patient', 'explained' => true];
        $this->actingAs($admin)->get(route('general-consent.show', $visit))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('canWrite', true)->where('summary.status', 'undocumented'));
        $this->post(route('general-consent.store', $visit), $payload)->assertRedirect()->assertSessionHasNoErrors();
        $accepted = GeneralConsent::sole();
        $this->get(route('general-consent.verify', $accepted->signature_token))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('valid', true)->where('current', true)->where('consent.decision', 'accepted'));

        $this->post(route('general-consent.store', $visit), [...$payload,
            'request_id' => (string) Str::uuid(), 'current_id' => $accepted->id, 'decision' => 'withdrawn',
            'in_person' => false, 'signer_name' => $visit->pasien->nama,
            'reason' => 'Pasien mencabut persetujuan setelah penjelasan.',
            'evidence' => UploadedFile::fake()->createWithContent('pencabutan.pdf', "%PDF-1.4\nBukti sintetis\n%%EOF"),
        ])->assertRedirect()->assertSessionHasNoErrors();
        $withdrawn = GeneralConsent::latest('id')->firstOrFail();
        $this->assertDatabaseCount('general_consents', 2);
        $this->assertSame('accepted', $accepted->fresh()->decision);
        $this->assertSame($accepted->id, $withdrawn->supersedes_id);
        $this->assertSame($admin->id, $withdrawn->recorded_by);
        $this->get(route('general-consent.show', $visit))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('summary.status', 'withdrawn')->has('history', 2));
        $this->get(route('general-consent.verify', $accepted->signature_token))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('valid', true)->where('current', false));
        $this->get(route('general-consent.evidence', [$visit, $withdrawn]))->assertDownload('pencabutan.pdf');
        $this->get(route('general-consent.evidence', [$visit, $withdrawn, 'preview' => 1]))->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')->assertHeader('X-Frame-Options', 'SAMEORIGIN');

        $procedure = $visit->tindakanKunjungan()->create(['nama_tindakan_manual' => 'Tindakan sintetis',
            'nama_tindakan' => 'Tindakan sintetis', 'jumlah' => 1, 'execution_role' => 'dokter', 'execution_status' => 'pending']);
        $this->get(route('procedure-consent.show', [$visit, $procedure]))->assertForbidden();
        $this->post(route('procedure-consent.store', [$visit, $procedure]), [])->assertForbidden();
        $this->assertDatabaseCount('informed_consent', 0);
    }

    private function assertScheduleDenied(PracticeScheduleAccess $access, User $user, Poliklinik $clinic): void
    {
        try {
            $access->authorizeClinic($user, $clinic->id);
            $this->fail('Penugasan tidak valid tidak boleh mengelola jadwal poli.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
    }

    private function clinic(string $type): Poliklinik
    {
        return Poliklinik::create(['kode' => strtoupper($type), 'nama' => 'Poli '.ucfirst($type), 'jenis' => $type, 'is_active' => true, 'depo_obat_id' => DepoObat::create(['kode' => 'DEP-'.$type, 'nama' => 'Depo '.$type, 'is_active' => true])->id]);
    }

    private function visit(Poliklinik $clinic, string $status): Kunjungan
    {
        $number = Kunjungan::count() + 1;
        $patient = Pasien::create(['nama' => 'Pasien sintetis '.$number, 'no_rm' => 'RM-BOUNDARY-'.$number]);

        return Kunjungan::create(['pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'no_kunjungan' => 'K-BOUNDARY-'.$number, 'tanggal' => today(), 'status' => $status]);
    }
}
