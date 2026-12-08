<?php

namespace Tests\Feature;

use App\AuditLogQuery;
use App\ClinicalAuditRecorder;
use App\Exports\OperationalReportExport;
use App\KepesertaanRegistry;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Maatwebsite\Excel\Facades\Excel;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class AuditClinicProvenanceTest extends TestCase
{
    use RefreshDatabase;

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    #[TestWith(['dokter'])]
    #[TestWith(['perawat'])]
    #[TestWith(['farmasi'])]
    public function test_visitless_events_stay_with_event_time_clinic_after_transfer_and_actor_deletion(string $role): void
    {
        [$local, $other] = $this->clinics();
        $administrative = in_array($role, ['admin', 'pendaftaran'], true);
        $actor = User::factory()->create(['role' => $role, 'poliklinik_id' => $administrative ? $local->id : null]);
        $staff = $administrative ? null : Nakes::create(['kode' => 'ACTOR', 'nama' => 'Actor', 'jabatan' => $role, 'kategori' => 'medis', 'user_id' => $actor->id, 'poliklinik_id' => $local->id, 'is_active' => true]);
        $this->record($actor);
        $oldId = DB::table('clinical_audit_events')->max('id');
        $staff ? $staff->update(['poliklinik_id' => $other->id]) : $actor->update(['poliklinik_id' => $other->id]);
        $this->record($actor);
        $newId = DB::table('clinical_audit_events')->max('id');
        $this->assertSame([$oldId], $this->ids($local));
        $this->assertSame([$newId], $this->ids($other));
        $actor->delete();
        $this->assertSame([$oldId], $this->ids($local));
        $this->assertSame([$newId], $this->ids($other));
        $this->assertDatabaseHas('clinical_audit_events', ['id' => $oldId, 'actor_poliklinik_id' => $local->id]);
    }

    public function test_audit_pages_exports_and_assistance_use_immutable_scope_and_role_without_exposing_metadata(): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        $this->record($actor, 'admin_assistance.started');
        $actor->update(['role' => 'perawat', 'poliklinik_id' => null]);
        Nakes::create(['kode' => 'MOVED', 'nama' => 'Moved', 'jabatan' => 'perawat', 'kategori' => 'medis', 'user_id' => $actor->id, 'poliklinik_id' => $other->id, 'is_active' => true]);
        foreach ([[$local, 1], [$other, 0]] as [$clinic, $expected]) {
            $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
            $this->actingAs($admin);
            foreach (['admin.log-aktivitas', 'admin.audit-bantuan'] as $route) {
                $this->get(route($route, ['aksi' => 'admin_assistance.started']))->assertInertia(fn (Assert $page) => $page
                    ->where('events.total', $expected)->missing('events.data.0.metadata')->missing('events.data.0.patient_note'));
            }
            $this->get(route('admin.log-aktivitas.print', ['aksi' => 'admin_assistance.started']))->assertInertia(fn (Assert $page) => $page->has('events', $expected));
            Excel::fake();
            $this->get(route('admin.log-aktivitas.export', ['aksi' => 'admin_assistance.started']))->assertOk();
            Excel::assertDownloaded('log-aktivitas-'.today()->toDateString().'.xlsx', fn (OperationalReportExport $export) => $export->query()->count() === $expected);
        }
    }

    public function test_legacy_visitless_unknown_and_global_events_are_not_inferred_from_current_actor_assignment(): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]);
        DB::table('clinical_audit_events')->insert(['actor_id' => $actor->id, 'action' => 'scope.test', 'occurred_at' => now()]);
        $this->record(User::factory()->create(['role' => 'super_admin']));
        $unassigned = User::factory()->create(['role' => 'pendaftaran']);
        $this->record($unassigned);
        $unassigned->update(['poliklinik_id' => $local->id]);
        $this->record(null);
        $patient = Pasien::create(['no_rm' => 'SCOPE', 'nama' => 'Synthetic']);
        foreach ([$local, $other] as $clinic) {
            $visit = Kunjungan::create(['no_kunjungan' => 'SCOPE-'.$clinic->id, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'menunggu']);
            $this->record($actor, visitId: $visit->id);
            $visitEvents[$clinic->id] = DB::table('clinical_audit_events')->max('id');
        }
        $this->assertSame([$visitEvents[$local->id]], $this->ids($local));
        $this->assertSame([$visitEvents[$other->id]], $this->ids($other));
        $this->assertSame(6, app(AuditLogQuery::class)->query(['aksi' => 'scope.test'])->count());
    }

    public function test_membership_writer_snapshots_clinic_and_role(): void
    {
        [$local, $other] = $this->clinics();
        $actor = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $local->id]);
        app(KepesertaanRegistry::class)->save([
            'nama' => 'Synthetic Member', 'nip' => '198501152010121027', 'kategori' => 'asn', 'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'Unit Sintetis', 'tempat_lahir' => 'Jakarta', 'tanggal_lahir' => '1985-01-15', 'jenis_kelamin' => 'L',
            'agama' => 'Islam', 'alamat' => 'Alamat sintetis', 'hak_layanan' => true, 'referensi_bukti' => 'Bukti sintetis',
        ], $actor);
        $actor->update(['poliklinik_id' => $other->id]);
        $this->assertSame(1, app(AuditLogQuery::class)->query(['aksi' => 'membership.created'], $local->id)->count());
        $this->assertSame(0, app(AuditLogQuery::class)->query(['aksi' => 'membership.created'], $other->id)->count());
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'membership.created', 'actor_role' => 'pendaftaran', 'actor_poliklinik_id' => $local->id]);
    }

    public function test_audit_clinic_snapshot_remains_immutable_after_schema_upgrade(): void
    {
        [$local, $other] = $this->clinics();
        $this->record(User::factory()->create(['role' => 'admin', 'poliklinik_id' => $local->id]));
        $id = DB::table('clinical_audit_events')->max('id');
        $this->assertDatabaseRejects(fn () => DB::table('clinical_audit_events')->where('id', $id)->update(['actor_poliklinik_id' => $other->id]), 'Catatan klinis dilindungi');
        $this->assertDatabaseRejects(fn () => DB::table('clinical_audit_events')->where('id', $id)->delete(), 'Catatan klinis dilindungi');
        $this->assertDatabaseHas('clinical_audit_events', ['id' => $id, 'actor_poliklinik_id' => $local->id]);
    }

    private function record(?User $actor, string $action = 'scope.test', ?int $visitId = null): void
    {
        $request = Request::create('/');
        $request->setUserResolver(fn () => $actor);
        app(ClinicalAuditRecorder::class)->record($request, $action, kunjunganId: $visitId, metadata: ['patient_note' => 'PRIVATE SYNTHETIC NOTE']);
    }

    private function ids(Poliklinik $clinic): array
    {
        return app(AuditLogQuery::class)->query(['aksi' => 'scope.test'], $clinic->id)->pluck('events.id')->all();
    }

    private function clinics(): array
    {
        return [Poliklinik::forSeeding('umum', 'Poli Umum', 'PU'), Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG')];
    }
}
