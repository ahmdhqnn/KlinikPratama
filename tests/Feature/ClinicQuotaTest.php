<?php

namespace Tests\Feature;

use App\ClinicQuota;
use App\Models\Kunjungan;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\User;
use App\SatusehatReadiness;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class ClinicQuotaTest extends TestCase
{
    use RefreshDatabase;

    public function test_count_includes_finished_and_confirmed_control_but_excludes_cancelled_and_pending_control(): void
    {
        $clinic = $this->clinic();
        $other = $this->clinic('GIGI');
        $this->visit($clinic, 'selesai');
        $this->visit($clinic, 'menunggu');
        $this->visit($clinic, 'batal');
        $pending = $this->visit($clinic, 'menunggu', true);
        $this->visit($other, 'menunggu');
        $quota = app(ClinicQuota::class);

        $this->assertSame(2, $quota->activeCount($clinic->id, today()->toDateString()));
        $pending->update(['kontrol_pending' => false]);
        $this->assertSame(3, $quota->activeCount($clinic->id, today()->toDateString()));
        $pending->update(['poliklinik_id' => $other->id]);
        $this->assertSame(2, $quota->activeCount($clinic->id, today()->toDateString()));
    }

    public function test_default_unlimited_warning_and_lock_modes_keep_existing_visits_safe(): void
    {
        $clinic = $this->clinic();
        $existing = $this->visit($clinic, 'selesai');
        $user = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $request = $this->request($user);
        $quota = app(ClinicQuota::class);

        $this->assertNull(DB::transaction(fn () => $quota->check($request, $clinic->id, today()->toDateString())));
        $clinic->update(['daily_quota' => 1]);
        $this->assertNotNull(DB::transaction(fn () => $quota->check($request, $clinic->id, today()->toDateString())));
        $clinic->update(['quota_mode' => 'lock']);
        $this->assertNull(DB::transaction(fn () => $quota->check($request, $clinic->id, today()->toDateString(), $existing)));
        $this->expectException(ValidationException::class);
        DB::transaction(fn () => $quota->check($request, $clinic->id, today()->toDateString()));
    }

    public function test_urgent_override_requires_setting_authorized_role_and_reason_and_is_audited(): void
    {
        $clinic = $this->clinic();
        $this->visit($clinic, 'menunggu');
        $clinic->update(['daily_quota' => 1, 'quota_mode' => 'lock', 'urgent_override_enabled' => true]);
        $user = User::factory()->create(['role' => 'pendaftaran', 'is_active' => true]);
        $quota = app(ClinicQuota::class);

        try {
            DB::transaction(fn () => $quota->check($this->request($user, ['urgent_registration' => '1']), $clinic->id, today()->toDateString()));
            $this->fail('Alasan urgent wajib diisi sesuai pengaturan.');
        } catch (ValidationException $error) {
            $this->assertArrayHasKey('urgent_reason', $error->errors());
        }
        $request = $this->request($user, ['urgent_registration' => '1', 'urgent_reason' => 'Pasien perlu penilaian segera']);
        $message = DB::transaction(fn () => $quota->check($request, $clinic->id, today()->toDateString()));
        $this->assertStringContainsString('melewati kuota', $message);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'clinic_quota.urgent_override', 'actor_id' => $user->id]);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'visit.urgent_marked', 'actor_id' => $user->id]);
    }

    public function test_super_admin_can_set_or_disable_poli_limit_without_changing_visits(): void
    {
        $clinic = $this->clinic();
        $visit = $this->visit($clinic, 'selesai');
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $url = route('setting.quota.update', $clinic);
        $this->actingAs($admin)->put($url, ['daily_quota' => 2, 'quota_mode' => 'lock', 'urgent_override_enabled' => true, 'urgent_reason_required' => true])->assertSessionHasNoErrors();
        $this->assertSame(2, $clinic->fresh()->daily_quota);
        $this->assertSame('selesai', $visit->fresh()->status);
        $this->put($url, ['daily_quota' => '', 'quota_mode' => 'warning', 'urgent_override_enabled' => false, 'urgent_reason_required' => true])->assertSessionHasNoErrors();
        $this->assertNull($clinic->fresh()->daily_quota);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'clinic_setting.quota_updated', 'actor_id' => $admin->id]);
    }

    public function test_quota_status_is_read_only_and_satusehat_readiness_does_not_claim_delivery(): void
    {
        $clinic = $this->clinic();
        $this->visit($clinic, 'selesai');
        $clinic->update(['daily_quota' => 1, 'quota_mode' => 'lock']);
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);

        $this->actingAs($admin)->getJson(route('pendaftaran.kuota.status', ['poliklinik_id' => $clinic->id, 'tanggal' => today()->toDateString()]))
            ->assertOk()->assertJsonPath('active', 1)->assertJsonPath('limit', 1)->assertJsonPath('mode', 'lock');
        $row = app(SatusehatReadiness::class)->recent()[0];
        $this->assertStringContainsString('Tertahan', $row['encounter']);
        $this->assertStringContainsString('Tertahan', $row['condition']);
        $this->assertStringContainsString('Tertahan', $row['observation']);
    }

    private function clinic(string $code = 'UMUM'): Poliklinik
    {
        return Poliklinik::create(['kode' => $code, 'nama' => 'Poli '.$code, 'jenis' => $code === 'GIGI' ? 'gigi' : 'umum', 'is_active' => true]);
    }

    private function visit(Poliklinik $clinic, string $status, bool $pending = false): Kunjungan
    {
        $patient = Pasien::create(['no_rm' => 'RM-QUOTA-'.uniqid(), 'nama' => 'Pasien sintetis']);

        return Kunjungan::create(['no_kunjungan' => 'KNJ-QUOTA-'.uniqid(), 'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => $status, 'kontrol_pending' => $pending]);
    }

    private function request(User $user, array $data = []): Request
    {
        $request = Request::create('/quota-test', 'POST', $data);
        $request->setUserResolver(fn () => $user);

        return $request;
    }
}
