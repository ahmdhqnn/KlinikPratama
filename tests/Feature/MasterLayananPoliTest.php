<?php

namespace Tests\Feature;

use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\User;
use Database\Seeders\KemenparPreReleaseSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class MasterLayananPoliTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_and_own_poli_admin_can_manage_services_but_other_poli_admin_cannot(): void
    {
        $umum = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $gigi = Poliklinik::create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $umum->id]);
        $super = User::factory()->create(['role' => 'super_admin']);
        $payload = ['kode' => 'BARU', 'nama' => 'Layanan Baru', 'deskripsi' => 'Contoh', 'urutan' => 10];

        $this->actingAs($admin)->post(route('master.poliklinik.layanan.store', $umum), $payload)->assertRedirect();
        $service = $umum->layananPoli()->where('kode', 'BARU')->sole();
        $this->assertDatabaseHas('clinical_audit_events', ['actor_id' => $admin->id, 'action' => 'master_layanan_poli.created']);
        $this->actingAs($admin)->put(route('master.poliklinik.layanan.update', $service), [...$payload, 'nama' => 'Layanan Revisi', 'is_active' => false])->assertRedirect();
        $this->assertDatabaseHas('layanan_poli', ['id' => $service->id, 'nama' => 'Layanan Revisi', 'is_active' => false]);
        $this->assertDatabaseHas('clinical_audit_events', ['actor_id' => $admin->id, 'action' => 'master_layanan_poli.updated']);
        $this->actingAs($admin)->post(route('master.poliklinik.layanan.store', $umum), [...$payload, 'kode' => ' BARU '])->assertSessionHasErrors('kode');
        $this->actingAs($admin)->post(route('master.poliklinik.layanan.store', $umum), [...$payload, 'nama' => '', 'urutan' => -1])->assertSessionHasErrors(['nama', 'urutan']);

        $this->actingAs($admin)->post(route('master.poliklinik.layanan.store', $gigi), $payload)->assertForbidden();
        $other = $gigi->layananPoli()->create(['kode' => 'GIGI-BARU', 'nama' => 'Gigi Baru', 'urutan' => 1]);
        $this->actingAs($admin)->put(route('master.poliklinik.layanan.update', $other), [...$payload, 'is_active' => true])->assertForbidden();
        $this->actingAs($super)->post(route('master.poliklinik.layanan.store', $gigi), $payload)->assertRedirect();
        $this->actingAs($super)->put(route('master.poliklinik.layanan.update', $other), [...$payload, 'kode' => 'GIGI-BARU', 'is_active' => false])->assertRedirect();
        $registration = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $umum->id]);
        $this->actingAs($registration)->post(route('master.poliklinik.layanan.store', $umum), [...$payload, 'kode' => 'DAFTAR'])->assertRedirect();
        $this->assertDatabaseMissing('layanan_poli', ['poliklinik_id' => $umum->id, 'kode' => 'DAFTAR']);
        $this->actingAs($admin)->get(route('master.poliklinik.show', $gigi))->assertForbidden();
        $this->actingAs($admin)->get(route('master.poliklinik.show', $umum))->assertInertia(fn (Assert $page) => $page->has('clinic.services'));
    }

    public function test_default_services_are_seeded_for_existing_active_clinics_without_overwriting_edits(): void
    {
        $umum = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        LayananPoli::seedDefaults($umum);
        $umum->layananPoli()->where('kode', 'PU-UMUM')->update(['nama' => 'Nama Khusus', 'is_active' => false]);
        LayananPoli::seedDefaults($umum);
        $this->assertSame(5, $umum->layananPoli()->count());
        $this->assertDatabaseHas('layanan_poli', ['poliklinik_id' => $umum->id, 'kode' => 'PU-OBAT', 'nama' => 'Layanan Obat Langsung']);
        $this->assertDatabaseHas('layanan_poli', ['poliklinik_id' => $umum->id, 'kode' => 'PU-UMUM', 'nama' => 'Nama Khusus', 'is_active' => false]);
    }

    public function test_demo_reseed_preserves_selected_service_and_fills_null_from_active_default(): void
    {
        $this->seed(KemenparPreReleaseSeeder::class);
        $clinic = Poliklinik::query()->where('jenis', 'umum')->firstOrFail();
        $visits = Kunjungan::query()->where('poliklinik_id', $clinic->id)->orderBy('id')->take(2)->get();
        $this->assertCount(2, $visits);
        $default = $clinic->layananPoli()->where('kode', 'PU-UMUM')->firstOrFail();
        $custom = $clinic->layananPoli()->create(['kode' => 'PU-KHUSUS', 'nama' => 'Layanan Khusus', 'urutan' => 20, 'is_active' => true]);
        $default->update(['is_active' => false]);
        $visits[0]->update(['layanan_poli_id' => $custom->id]);
        $visits[1]->update(['layanan_poli_id' => null]);

        $this->seed(KemenparPreReleaseSeeder::class);

        $this->assertSame($custom->id, $visits[0]->fresh()->layanan_poli_id);
        $this->assertSame($clinic->layananPoli()->active()->ordered()->value('id'), $visits[1]->fresh()->layanan_poli_id);
        $this->assertNotSame($default->id, $visits[1]->fresh()->layanan_poli_id);
        $this->assertFalse($default->fresh()->is_active);
    }

    public function test_kunjungan_sqlite_delete_trigger_survives_layanan_poli_migration(): void
    {
        $clinic = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-LAYANAN', 'nama' => 'Pasien Contoh']);
        $visit = Kunjungan::create(['no_kunjungan' => 'KNJ-LAYANAN', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'menunggu', 'jenis_pasien' => 'baru']);

        try {
            DB::table('kunjungan')->where('id', $visit->id)->delete();
            $this->fail('Penghapusan kunjungan harus ditolak oleh trigger SQLite.');
        } catch (QueryException $exception) {
            $this->assertStringContainsString('Catatan klinis dilindungi', $exception->getMessage());
        }
        $migration = require database_path('migrations/2026_12_08_110000_create_layanan_poli_and_link_kunjungan.php');
        $migration->down();
        try {
            DB::table('kunjungan')->where('id', $visit->id)->delete();
            $this->fail('Penghapusan kunjungan harus tetap ditolak setelah rollback.');
        } catch (QueryException $exception) {
            $this->assertStringContainsString('Catatan klinis dilindungi', $exception->getMessage());
        }
        $migration->up();
        $this->assertSame(5, $clinic->layananPoli()->count());
        $this->assertDatabaseHas('kunjungan', ['id' => $visit->id]);
    }
}
