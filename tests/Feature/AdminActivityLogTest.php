<?php

namespace Tests\Feature;

use App\ClinicalAuditRecorder;
use App\Exports\OperationalReportExport;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Maatwebsite\Excel\Facades\Excel;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class AdminActivityLogTest extends TestCase
{
    use RefreshDatabase;

    public function test_log_retains_events_after_actor_deletion_without_exposing_metadata(): void
    {
        $this->travelTo('2026-11-18 09:00:00');
        $admin = User::factory()->create(['role' => 'super_admin']);
        $actor = User::factory()->create(['role' => 'farmasi']);
        $request = Request::create('/');
        $request->setUserResolver(fn () => $actor);
        app(ClinicalAuditRecorder::class)->record($request, 'user.password_reset', metadata: ['user_id' => 42, 'password' => 'must-never-appear']);
        $actor->delete();

        $this->actingAs($admin)->get(route('admin.log-aktivitas'))->assertInertia(fn (Assert $page) => $page
            ->component('admin/audit-bantuan')->where('activityLog', true)->where('events.total', 1)
            ->where('events.data.0.actor', 'Akun tidak tersedia')
            ->where('events.data.0.label', 'Kata sandi akun diatur ulang')
            ->where('events.data.0.subject', 'Akun #42')
            ->missing('events.data.0.metadata')->missing('events.data.0.password'));
    }

    public function test_direct_medicine_handover_has_specific_activity_label_and_transaction_subject(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $clinic = Poliklinik::create(['kode' => 'AUD-UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $actor = User::factory()->create(['role' => 'farmasi', 'poliklinik_id' => $clinic->id]);
        Nakes::create(['kode' => 'AUD-FARM', 'nama' => 'Farmasi Audit', 'kategori' => 'medis', 'jabatan' => 'farmasi',
            'user_id' => $actor->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $request = Request::create('/');
        $request->setUserResolver(fn () => $actor);
        app(ClinicalAuditRecorder::class)->record($request, 'pharmacy.direct_dispensed', 27, metadata: ['record_id' => 42, 'clinic_id' => 1]);

        $this->actingAs($admin)->get(route('admin.log-aktivitas'))->assertInertia(fn (Assert $page) => $page
            ->where('events.total', 1)
            ->where('events.data.0.label', 'Obat langsung diserahkan')
            ->where('events.data.0.clinic', 'Poli Umum')
            ->where('events.data.0.subject', 'Transaksi obat langsung #42'));
    }

    public function test_log_filters_by_period_action_and_operator_with_pagination(): void
    {
        $this->travelTo('2026-11-18 09:00:00');
        $admin = User::factory()->create(['name' => 'Operator Audit', 'role' => 'super_admin']);
        foreach (range(1, 17) as $index) {
            DB::table('clinical_audit_events')->insert(['actor_id' => $admin->id, 'action' => 'user.updated', 'occurred_at' => now()]);
        }
        DB::table('clinical_audit_events')->insert(['actor_id' => $admin->id, 'action' => 'user.created', 'occurred_at' => now()]);
        DB::table('clinical_audit_events')->insert(['actor_id' => $admin->id, 'action' => 'user.updated', 'occurred_at' => '2026-10-01 09:00:00']);

        $this->actingAs($admin)->get(route('admin.log-aktivitas', ['dari' => '2026-11-18', 'sampai' => '2026-11-18', 'aksi' => 'user.updated', 'q' => 'Operator', 'page' => 2]))
            ->assertInertia(fn (Assert $page) => $page->where('events.total', 17)->where('events.currentPage', 2)->has('events.data', 2));
        $this->get(route('admin.log-aktivitas', ['q' => "' OR 1=1 --"]))->assertInertia(fn (Assert $page) => $page->where('events.total', 0));
        $this->get(route('admin.log-aktivitas', ['dari' => '2026-11-19', 'sampai' => '2026-11-18']))->assertSessionHasErrors(['dari', 'sampai']);
    }

    public function test_log_search_matches_visit_number_and_uuid_request_id_without_database_type_errors(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'AUD-SEARCH', 'nama' => 'Poli Audit', 'jenis' => 'gigi', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-AUD-SEARCH', 'nama' => 'Pasien Uji Audit']);
        $visit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-AUDIT-SEARCH-001',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'tanggal' => today(),
            'status' => 'menunggu',
        ]);
        $requestId = (string) Str::uuid();
        DB::table('clinical_audit_events')->insert([
            'actor_id' => $admin->id,
            'actor_role' => $admin->role,
            'kunjungan_id' => $visit->id,
            'action' => 'visit.registered',
            'request_id' => $requestId,
            'occurred_at' => now(),
        ]);

        $this->actingAs($admin)->get(route('admin.log-aktivitas', ['q' => 'KNJ-AUDIT-SEARCH-001']))
            ->assertInertia(fn (Assert $page) => $page->where('events.total', 1)->where('events.data.0.visitNumber', 'KNJ-AUDIT-SEARCH-001'));
        $this->get(route('admin.log-aktivitas', ['q' => $requestId]))
            ->assertInertia(fn (Assert $page) => $page->where('events.total', 1)->where('events.data.0.requestId', $requestId));
        $this->get(route('admin.log-aktivitas.print', ['q' => 'KNJ-AUDIT-SEARCH-001']))
            ->assertInertia(fn (Assert $page) => $page->has('events', 1)->where('events.0.visitNumber', 'KNJ-AUDIT-SEARCH-001'));
        Excel::fake();
        $this->get(route('admin.log-aktivitas.export', ['q' => $requestId]))->assertOk();
        Excel::assertDownloaded('log-aktivitas-'.today()->toDateString().'.xlsx', fn (OperationalReportExport $export): bool => $export->query()->count() === 1);
    }

    #[TestWith(['dokter'])]
    #[TestWith(['perawat'])]
    #[TestWith(['farmasi'])]
    #[TestWith(['pendaftaran'])]
    #[TestWith(['manajemen'])]
    public function test_activity_log_rejects_non_admin_roles(string $role): void
    {
        $this->actingAs(User::factory()->create(['role' => $role]))->get(route('admin.log-aktivitas'))->assertForbidden();
    }

    public function test_activity_log_requires_an_active_authenticated_admin(): void
    {
        $this->get(route('admin.log-aktivitas'))->assertRedirect(route('login'));
        $this->actingAs(User::factory()->create(['role' => 'super_admin', 'is_active' => false]))->get(route('admin.log-aktivitas'))->assertForbidden();
    }
}
