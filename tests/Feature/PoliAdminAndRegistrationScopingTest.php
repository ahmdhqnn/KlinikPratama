<?php

namespace Tests\Feature;

use App\Exports\ObatExport;
use App\Exports\OperationalReportExport;
use App\Models\DepoObat;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\PatientDocument;
use App\Models\Poliklinik;
use App\Models\RujukanInternal;
use App\Models\StokMutasi;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Maatwebsite\Excel\Facades\Excel;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class PoliAdminAndRegistrationScopingTest extends TestCase
{
    use RefreshDatabase;

    public function test_poli_admin_user_directory_and_mutations_are_limited_to_own_staff(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $own = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $local->id]);
        $foreign = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $other->id]);
        $this->actingAs($admin)->get('/users')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('users.total', 1)->where('users.data.0.id', $own->id)
            ->where('clinicLocked', true)->where('scopedClinicId', $local->id)
            ->where('allowedRoles', ['dokter', 'perawat', 'farmasi', 'pendaftaran']));
        $this->delete(route('users.destroy', $foreign))->assertForbidden();
        $this->assertTrue($foreign->fresh()->is_active);
        $this->post('/users', ['name' => 'Forbidden', 'email' => 'forbidden@example.test', 'password' => 'password123', 'role' => 'super_admin', 'is_active' => true])
            ->assertSessionHasErrors('role');
        $this->assertDatabaseMissing('users', ['email' => 'forbidden@example.test']);
    }

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_visit_directory_is_scoped_but_patient_identity_search_remains_global(string $role): void
    {
        [$local, $other] = $this->clinics();
        $user = User::factory()->create(['role' => $role, 'poliklinik_id' => $local->id]);
        $patient = Pasien::create(['no_rm' => 'GLOBAL-RM', 'nama' => 'Global Identity']);
        $own = $this->visit($patient, $local, 'LOCAL');
        $foreign = $this->visit($patient, $other, 'FOREIGN');
        $this->actingAs($user)->get('/pendaftaran/kunjungan-per-poli')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 1)->where('visits.data.0.id', $own->id));
        $this->get(route('pendaftaran.cetak-antrian', $foreign))->assertForbidden();
        $this->get(route('pendaftaran.edit-kunjungan', $foreign))->assertForbidden();
        $this->post(route('pendaftaran.batal-kunjungan', $foreign), ['reason' => 'Tidak boleh diubah'])->assertForbidden();
        $this->assertSame('menunggu', $foreign->fresh()->status);
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'kunjungan']))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->has('patient.visits', 1)->where('patient.visits.0.id', $own->id));
    }

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_outgoing_referral_has_no_cross_clinic_registration_action(string $role): void
    {
        [$local, $other] = $this->clinics();
        $user = User::factory()->create(['role' => $role, 'poliklinik_id' => $local->id]);
        $patient = Pasien::create(['no_rm' => 'REF-RM', 'nama' => 'Referral Identity']);
        $visit = $this->visit($patient, $local, 'REF-VISIT');
        $referral = RujukanInternal::create(['kunjungan_id' => $visit->id, 'dari_poli_id' => $local->id, 'ke_poli_id' => $other->id, 'nomor_surat' => 'REF-1', 'status' => 'menunggu']);
        $this->actingAs($user)->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'rujukan']))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('patient.visits.0.actions.0.url', null));
        $this->get(route('pendaftaran.pendaftaran-baru', ['rujukan_internal_id' => $referral->id]))->assertForbidden();
        $incoming = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $other->id]);
        $this->actingAs($incoming)->get(route('pendaftaran.rujukan-internal'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('referrals.data.0.registrationUrl', route('pendaftaran.pendaftaran-baru', ['rujukan_internal_id' => $referral->id])));
    }

    public function test_super_admin_profile_stays_administrative_and_poli_admin_cannot_export_global_settings(): void
    {
        [$local] = $this->clinics();
        $patient = Pasien::create(['no_rm' => 'SA-RM', 'nama' => 'Administrative Profile']);
        $super = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($super)->get(route('pelayanan.pasien.show', $patient))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('recordUrl', null));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'obat-langsung']))->assertForbidden();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        foreach (['referensi-medis', 'template-surat'] as $catalog) {
            $this->actingAs($admin)->get(route('master.data.export', $catalog))->assertForbidden();
        }
    }

    public function test_admin_dashboards_and_aggregate_reports_only_count_own_clinic(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $patient = Pasien::create(['no_rm' => 'REPORT-RM', 'nama' => 'Report Identity']);
        $this->visit($patient, $local, 'REPORT-LOCAL');
        $this->visit($patient, $other, 'REPORT-OTHER');
        $this->actingAs($admin)->get('/')->assertOk()->assertInertia(fn (Assert $page) => $page->where('stats.visitsToday', 1));
        $this->get(route('pelayanan.antrian'))->assertInertia(fn (Assert $page) => $page->where('serviceQueues.assessment.total', 1)->where('todayVisits.total', 1)->where('visits.total', 1)->has('clinics', 1));
        $this->get(route('laporan.kunjungan'))->assertOk()->assertInertia(fn (Assert $page) => $page->has('rows', 1)->where('rows.0.clinic', $local->nama));
        $super = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($super)->get(route('laporan.kunjungan'))->assertOk()->assertInertia(fn (Assert $page) => $page->has('rows', 2));
        foreach ([$admin, $super] as $actor) {
            $this->actingAs($actor);
            foreach (['admin.laporan.pengkajian', 'admin.laporan.pemeriksaan', 'admin.laporan.tindakan-perawat', 'admin.laporan.dokter'] as $report) {
                $params = ['kelompok' => 'status', ...($report === 'admin.laporan.dokter' ? ['jenis' => 'tindakan'] : [])];
                $this->get(route($report, $params))->assertInertia(fn (Assert $page) => $page->has('rows', $actor->isSuperAdmin() ? 2 : 1)->missing('rows.0.patient'));
                Excel::fake();
                $this->get(route($report.'.export', $params))->assertOk();
                Excel::assertDownloaded('ringkasan-kunjungan-'.today()->toDateString().'.xlsx', fn (OperationalReportExport $export) => $export->query()->get()->count() === ($actor->isSuperAdmin() ? 2 : 1));
            }
        }
    }

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_visit_writes_cannot_change_clinic_and_global_patient_search_works(string $role): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => $role, 'poliklinik_id' => $local->id]);
        $patient = Pasien::create(['no_rm' => 'SEARCH-RM', 'nama' => 'Global Search Patient']);
        $visit = $this->visit($patient, $local, 'OWN-WRITE');
        $this->visit($patient, $other, 'OTHER-WRITE');
        $this->actingAs($actor);
        foreach (['pendaftaran.store-pasien-baru', 'pendaftaran.store-pasien-lama'] as $route) {
            $this->post(route($route), ['poliklinik_id' => $other->id])->assertForbidden();
        }
        $this->put(route('pendaftaran.update-kunjungan', $visit), ['poliklinik_id' => $other->id])->assertForbidden();
        if ($role === 'admin') {
            $this->post(route('pelayanan.kunjungan.store'), ['poliklinik_id' => $other->id])->assertForbidden();
            $this->put(route('pelayanan.kunjungan.update', $visit), ['poliklinik_id' => $other->id])->assertForbidden();
        }
        $this->assertSame($local->id, $visit->fresh()->poliklinik_id);
        $this->assertDatabaseCount('pasien', 1);
        $this->get(route('pendaftaran.pasien.search', ['q' => 'Global']))->assertOk()->assertJsonFragment(['no_rm' => 'SEARCH-RM']);
        $this->get(route('pendaftaran.pendaftaran-baru'))->assertInertia(fn (Assert $page) => $page
            ->where('clinicLocked', true)->where('scopedClinicId', $local->id)->has('clinics', 1));
    }

    #[TestWith(['dokter'])]
    #[TestWith(['perawat'])]
    #[TestWith(['farmasi'])]
    #[TestWith(['pendaftaran'])]
    public function test_poli_admin_creates_own_staff_accounts_and_rejects_foreign_assignment(string $role): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $staff = $this->staff($local, $role, 'OWN');
        $foreign = $this->staff($other, $role, 'OTHER');
        $payload = ['name' => 'New Staff', 'email' => 'new@example.test', 'password' => 'password123', 'role' => $role, 'is_active' => true, 'poliklinik_id' => $local->id, 'nakes_id' => $staff->id];
        $this->actingAs($actor)->post(route('users.store'), [...$payload, 'poliklinik_id' => $other->id, 'nakes_id' => $foreign->id])->assertForbidden();
        $this->post(route('users.store'), [...$payload, 'nakes_id' => $foreign->id])->assertForbidden();
        $this->post(route('users.store'), $payload)->assertSessionHasNoErrors()->assertRedirect();
        $created = User::where('email', 'new@example.test')->firstOrFail();
        $this->assertSame($role === 'pendaftaran' ? $local->id : null, $created->poliklinik_id);
        $this->assertSame($created->id, $staff->fresh()->user_id);
        $this->assertNull($foreign->fresh()->user_id);
        $this->put(route('users.update', $created), [...$payload, 'name' => 'Updated Staff'])->assertSessionHasNoErrors();
        $this->assertSame('Updated Staff', $created->fresh()->name);
    }

    public function test_poli_admin_cannot_reset_or_deactivate_admins_or_foreign_staff(): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $super = User::factory()->create(['role' => 'super_admin']);
        $otherAdmin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $other->id]);
        $staff = User::factory()->create(['role' => 'perawat']);
        $this->staff($other, 'perawat', 'FOREIGN')->update(['user_id' => $staff->id]);
        $this->actingAs($actor);
        foreach ([$super, $otherAdmin, $staff] as $target) {
            foreach (['toggle-active', 'reset-password', 'reset-signing-pin'] as $action) {
                $this->post(route('users.'.$action, $target), ['password' => 'newpassword'])->assertForbidden();
            }
            $this->put(route('users.update', $target), [])->assertForbidden();
            $this->delete(route('users.destroy', $target))->assertForbidden();
            $this->assertTrue($target->fresh()->is_active);
        }
    }

    public function test_poli_admin_manages_local_nakes_rooms_and_credentials_only(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id, 'signing_pin_hash' => Hash::make('654321')]);
        $own = $this->staff($local, 'farmasi', 'OWN');
        $foreign = $this->staff($other, 'farmasi', 'OTHER');
        foreach ([$own, $foreign] as $staff) {
            $staff->update(['user_id' => User::factory()->create(['role' => 'farmasi'])->id, 'no_sip' => 'SIP-'.$staff->id, 'no_str' => 'STR-'.$staff->id]);
        }
        $this->actingAs($admin)->get(route('master.nakes.index'))->assertInertia(fn (Assert $page) => $page->where('staff.total', 1)->where('stats.total', 1));
        $this->get(route('master.poliklinik.index'))->assertRedirect(route('master.poliklinik.show', $local));
        $this->get(route('master.poliklinik.show', $other))->assertForbidden();
        $this->put(route('master.nakes.update', $foreign), [])->assertForbidden();
        $this->delete(route('master.nakes.destroy', $foreign))->assertForbidden();
        $this->post(route('master.nakes.store'), ['poliklinik_id' => $other->id])->assertForbidden();
        $this->get(route('master.nakes.pharmacy-credential.show', $foreign))->assertForbidden();
        $data = ['qualification' => 'apoteker', 'reference' => 'Bukti SIP STR sintetis', 'valid_until' => today()->addYear()->toDateString(), 'documents_verified' => true, 'signature_password' => '654321'];
        $this->post(route('master.nakes.pharmacy-credential.store', $foreign), $data)->assertForbidden();
        $this->post(route('master.nakes.pharmacy-credential.store', $own), $data)->assertSessionHasNoErrors()->assertRedirect();
        $this->assertDatabaseHas('pharmacy_staff_credentials', ['nakes_id' => $own->id, 'actor_id' => $admin->id]);
        $this->assertDatabaseMissing('pharmacy_staff_credentials', ['nakes_id' => $foreign->id]);
    }

    public function test_poli_stock_is_scoped_readonly_catalog_and_foreign_batches_are_immutable(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $medicine = Obat::create(['kode' => 'SHARED', 'nama' => 'Shared medicine', 'jenis' => 'obat', 'satuan_kecil' => 'Tablet', 'stok' => 110, 'is_active' => true]);
        Obat::create(['kode' => 'DENTAL', 'nama' => 'Dental medicine (gigi)', 'jenis' => 'obat', 'satuan_kecil' => 'Tablet', 'is_active' => true]);
        $own = ObatBatch::create(['obat_id' => $medicine->id, 'depo_id' => $local->depo_obat_id, 'nomor_batch' => 'LOCAL', 'stok' => 10, 'status' => 'tersedia', 'sumber' => 'hibah', 'referensi' => 'Synthetic receipt', 'expired_at' => today()->addYear()]);
        $foreign = ObatBatch::create(['obat_id' => $medicine->id, 'depo_id' => $other->depo_obat_id, 'nomor_batch' => 'FOREIGN', 'stok' => 100, 'status' => 'tersedia', 'sumber' => 'hibah', 'referensi' => 'Synthetic receipt', 'expired_at' => today()->addYear()]);
        $this->actingAs($admin)->get(route('master.obat.index'))->assertInertia(fn (Assert $page) => $page->where('canManageMedicines', false)->where('medicines.total', 1)->where('medicines.data.0.stock', 10));
        $this->get(route('stok.persediaan.show', $medicine))->assertInertia(fn (Assert $page) => $page->has('batches', 1)->where('batches.0.number', 'LOCAL')->where('medicine.stock', 10));
        $this->post(route('stok.batch.adjust', $foreign), ['jenis' => 'opname', 'jumlah' => 0, 'alasan' => 'Dilarang berubah'])->assertForbidden();
        $this->post(route('stok.batch.reconcile', $foreign), [])->assertForbidden();
        $this->post(route('stok.batch.adjust', $own), ['jenis' => 'opname', 'jumlah' => 5, 'alasan' => 'Hitung fisik lokal'])->assertSessionHasNoErrors();
        $this->assertSame('5.00', $own->fresh()->stok);
        $this->assertSame('100.00', $foreign->fresh()->stok);
        $this->get(route('stok.persediaan.index', ['poliklinik_id' => $other->id]))->assertForbidden();
        $this->get(route('laporan.stok'))->assertInertia(fn (Assert $page) => $page->where('medicines.total', 1)->where('medicines.data.0.stock', 5));
        Excel::fake();
        $this->get(route('master.obat.export'))->assertOk();
        Excel::assertDownloaded('data-obat-'.date('Y-m-d').'.xlsx', fn (ObatExport $export) => $export->query()->count() === 1 && (float) $export->query()->first()->depo_stock === 5.0);
    }

    public function test_audit_scope_uses_visit_clinic_before_actor_clinic_and_scopes_exports(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $foreign = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $other->id]);
        $patient = Pasien::create(['no_rm' => 'AUDIT-RM', 'nama' => 'Audit Patient']);
        $ownVisit = $this->visit($patient, $local, 'AUDIT-LOCAL');
        $foreignVisit = $this->visit($patient, $other, 'AUDIT-FOREIGN');
        foreach ([[$admin, $ownVisit], [$admin, $foreignVisit], [$foreign, $foreignVisit], [$admin, null], [$foreign, null]] as [$actor, $visit]) {
            DB::table('clinical_audit_events')->insert(['actor_id' => $actor->id, 'actor_role' => $actor->role, 'actor_poliklinik_id' => $actor->poliklinik_id, 'action' => 'admin_assistance.started', 'kunjungan_id' => $visit?->id, 'occurred_at' => now(), 'outcome' => 'success']);
        }
        $this->actingAs($admin)->get(route('admin.log-aktivitas'))->assertInertia(fn (Assert $page) => $page->where('events.total', 2));
        $this->get(route('admin.audit-bantuan'))->assertInertia(fn (Assert $page) => $page->where('events.total', 2));
        $this->get(route('admin.log-aktivitas.print', ['aksi' => 'admin_assistance.started']))->assertInertia(fn (Assert $page) => $page->has('events', 2));
        Excel::fake();
        $this->get(route('admin.log-aktivitas.export', ['aksi' => 'admin_assistance.started']))->assertOk();
        Excel::assertDownloaded('log-aktivitas-'.today()->toDateString().'.xlsx', fn (OperationalReportExport $export) => $export->query()->count() === 2);
        $super = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($super)->get(route('admin.audit-bantuan'))->assertInertia(fn (Assert $page) => $page->where('events.total', 5));
    }

    public function test_master_exports_filter_staff_and_poli_data(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $this->staff($local, 'dokter', 'OWN');
        $this->staff($other, 'dokter', 'FOREIGN');
        User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $local->id]);
        User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $other->id]);
        Excel::fake();
        foreach (['pengguna', 'tenaga-kerja', 'poliklinik'] as $catalog) {
            $this->actingAs($admin)->get(route('master.data.export', $catalog))->assertOk();
            Excel::assertDownloaded($catalog.'-'.today()->toDateString().'.xlsx', fn (OperationalReportExport $export) => $export->query()->count() === 1);
        }
        $this->get(route('master.data.export', ['catalog' => 'ruang-poli', 'poliklinik_id' => $other->id]))->assertForbidden();
    }

    public function test_missing_admin_assignment_never_means_global_access(): void
    {
        $this->clinics();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin);
        foreach (['/', '/users', '/master/nakes', '/master/obat', '/stok/persediaan', '/laporan/stok', '/laporan/kunjungan', '/admin/log-aktivitas', '/admin/audit-bantuan', '/pelayanan/antrian', '/pendaftaran/kunjungan-per-poli'] as $url) {
            $this->get($url)->assertForbidden();
        }
    }

    public function test_admin_returns_only_own_depo_dispensing_and_stock_descriptions_stay_redacted(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $medicine = Obat::create(['kode' => 'RETURN', 'nama' => 'Return medicine', 'jenis' => 'obat', 'satuan_kecil' => 'Tablet', 'stok' => 10, 'is_active' => true]);
        $movements = [];
        foreach ([$local, $other] as $clinic) {
            $batch = ObatBatch::create(['obat_id' => $medicine->id, 'depo_id' => $clinic->depo_obat_id, 'nomor_batch' => 'B-'.$clinic->id, 'stok' => 5, 'status' => 'tersedia', 'sumber' => 'hibah', 'referensi' => 'Synthetic receipt', 'expired_at' => today()->addYear()]);
            $movements[] = StokMutasi::create(['obat_id' => $medicine->id, 'batch_id' => $batch->id, 'depo_id' => $clinic->depo_obat_id, 'jenis' => 'keluar', 'jumlah' => 2, 'stok_sebelum' => 107, 'stok_sesudah' => 105, 'batch_stok_sebelum' => 7, 'batch_stok_sesudah' => 5, 'referensi_type' => 'FarmasiMandiri', 'referensi_id' => 1, 'keterangan' => 'SECRET PATIENT IDENTITY', 'actor_id' => $admin->id]);
        }
        $this->actingAs($admin)->get(route('stok.persediaan.show', $medicine))->assertInertia(fn (Assert $page) => $page
            ->where('movements.total', 1)->where('movements.data.0.before', 7)->where('movements.data.0.after', 5)->where('movements.data.0.reason', 'Mutasi pelayanan tercatat')->where('movements.data.0.canReturn', true));
        $this->post(route('stok.mutasi.return', $movements[1]), ['jumlah' => 1, 'alasan' => 'Retur lintas poli'])->assertNotFound();
        $this->post(route('stok.mutasi.return', $movements[0]), ['jumlah' => 1, 'alasan' => 'SECRET PATIENT pada retur lokal'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('obat_batch', ['obat_id' => $medicine->id, 'depo_id' => $local->depo_obat_id, 'sumber' => 'retur', 'status' => 'karantina', 'stok' => 1]);
        $this->assertDatabaseMissing('obat_batch', ['depo_id' => $other->depo_obat_id, 'sumber' => 'retur']);
        $this->get(route('stok.persediaan.show', $medicine))->assertInertia(fn (Assert $page) => $page
            ->where('movements.data', fn ($rows) => collect($rows)->every(fn ($row) => ! str_contains($row['reason'] ?? '', 'SECRET PATIENT')))
            ->where('batches', fn ($rows) => collect($rows)->every(fn ($row) => ! str_contains($row['reference'] ?? '', 'SECRET PATIENT'))));
        $super = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($super)->get(route('master.obat.stok', $medicine))->assertInertia(fn (Assert $page) => $page
            ->where('movements.data', fn ($rows) => collect($rows)->every(fn ($row) => ! str_contains($row['description'] ?? '', 'SECRET PATIENT'))));
        $this->get(route('stok.persediaan.show', [$medicine, 'search' => 'SECRET PATIENT']))->assertInertia(fn (Assert $page) => $page->where('movements.total', 0)->has('batches', 0));
        $this->post(route('stok.mutasi.return', $movements[1]), ['jumlah' => 1, 'alasan' => 'Retur super admin'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('obat_batch', ['depo_id' => $other->depo_obat_id, 'sumber' => 'retur', 'stok' => 1]);
    }

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_visit_documents_follow_clinic_scope_but_patient_identity_files_remain_global(string $role): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => $role, 'poliklinik_id' => $local->id]);
        $patient = Pasien::create(['no_rm' => 'DOC-RM', 'nama' => 'Document Patient']);
        $own = $this->visit($patient, $local, 'DOC-LOCAL');
        $foreign = $this->visit($patient, $other, 'DOC-FOREIGN');
        $this->actingAs($actor);
        Storage::fake('local');
        foreach ([$own, null] as $visit) {
            $this->post(route('pelayanan.pasien.documents.store', $patient), [
                'title' => 'Identity document', 'category' => PatientDocument::CATEGORY_DOKUMEN_IDENTITAS,
                'document_date' => today()->toDateString(), 'kunjungan_id' => $visit?->id,
                'file' => UploadedFile::fake()->createWithContent('identity.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"),
            ])->assertSessionHasNoErrors()->assertRedirect();
        }
        $documents = PatientDocument::get();
        foreach ($documents as $document) {
            $this->get(route('pelayanan.pasien.documents.download', [$patient, $document]))->assertOk();
        }
        $foreignDocument = $documents->first()->replicate(['uuid']);
        $foreignDocument->kunjungan_id = $foreign->id;
        $foreignDocument->poliklinik_id = $other->id;
        $foreignDocument->save();
        $this->get(route('pelayanan.pasien.documents.download', [$patient, $foreignDocument]))->assertNotFound();
        $this->get(route('pelayanan.pasien.documents.preview', [$patient, $foreignDocument]))->assertNotFound();
        $this->assertFalse(Gate::forUser($actor)->allows('archive', $foreignDocument));
        $this->post(route('pelayanan.pasien.documents.store', $patient), [
            'title' => 'Foreign visit', 'category' => PatientDocument::CATEGORY_DOKUMEN_IDENTITAS,
            'document_date' => today()->toDateString(), 'kunjungan_id' => $foreign->id,
            'file' => UploadedFile::fake()->createWithContent('identity.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"),
        ])->assertSessionHasErrors('kunjungan_id');
        $this->assertDatabaseCount('patient_documents', 3);
    }

    public function test_nakes_registration_login_slot_uses_the_selected_clinic(): void
    {
        [$local, $other] = $this->clinics();
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $other->id]);
        $this->actingAs($admin)->get(route('master.nakes.index'))->assertInertia(fn (Assert $page) => $page
            ->where('loginPositions', fn ($positions) => collect($positions)->contains('pendaftaran'))
            ->where('occupiedRoleSlots.pendaftaran', [$other->id]));
        User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $local->id]);
        $this->get(route('master.nakes.index'))->assertInertia(fn (Assert $page) => $page
            ->where('loginPositions', fn ($positions) => ! collect($positions)->contains('pendaftaran')));
        $super = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($super)->get(route('master.nakes.index'))->assertInertia(fn (Assert $page) => $page
            ->where('loginPositions', fn ($positions) => collect($positions)->contains('pendaftaran'))
            ->has('occupiedRoleSlots.pendaftaran', 2));
    }

    private function staff(Poliklinik $clinic, string $role, string $code): Nakes
    {
        return Nakes::create(['kode' => $code, 'nama' => $code.' Staff', 'jabatan' => $role, 'kategori' => 'medis', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
    }

    private function clinics(): array
    {
        $clinics = [Poliklinik::forSeeding('umum', 'Poli Umum', 'PU'), Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG')];
        foreach ($clinics as $clinic) {
            $clinic->update(['depo_obat_id' => DepoObat::create(['kode' => 'DEP-'.$clinic->kode, 'nama' => 'Depo '.$clinic->nama, 'is_active' => true])->id]);
        }

        return $clinics;
    }

    private function visit(Pasien $patient, Poliklinik $clinic, string $number): Kunjungan
    {
        return Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'menunggu']);
    }
}
