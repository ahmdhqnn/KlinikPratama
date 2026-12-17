<?php

namespace Tests\Feature;

use App\Models\Nakes;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class NakesInertiaTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_manage_staff_and_create_a_role_matched_login_account(): void
    {
        $admin = User::create([
            'name' => 'Administrator',
            'email' => 'admin-staff@klinik.test',
            'password' => bcrypt('password'),
            'role' => 'super_admin',
            'is_active' => true,
        ]);
        Nakes::create([
            'kode' => 'SDM-002',
            'nama' => 'Staf Non Medis',
            'kategori' => 'non_medis',
            'jabatan' => 'kasir',
            'is_active' => true,
        ]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);

        $this->actingAs($admin)->get(route('master.nakes.index', ['search' => 'SDM-002', 'kategori' => 'non_medis']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('master/nakes/index')
                ->has('staff.data', 1)
                ->where('staff.data.0.name', 'Staf Non Medis')
                ->where('staff.data.0.position', 'kasir')
            );

        $this->from(route('master.nakes.index'))
            ->post(route('master.nakes.store'), [
                'kode' => 'SDM-001',
                'nama' => 'dr. Dokter Uji',
                'jenis_kelamin' => 'P',
                'kategori' => 'medis',
                'jabatan' => 'dokter',
                'poliklinik_id' => $clinic->id,
                'no_sip' => 'SIP-001',
                'no_str' => 'STR-001',
                'telepon' => '08123456789',
                'buat_akun' => true,
            ])
            ->assertSessionHasErrors(['email', 'password']);

        $this->post(route('master.nakes.store'), [
            'kode' => 'SDM-001',
            'nama' => 'dr. Dokter Uji',
            'jenis_kelamin' => 'P',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $clinic->id,
            'no_sip' => 'SIP-001',
            'no_str' => 'STR-001',
            'nip' => '198001012010011001',
            'telepon' => '08123456789',
            'buat_akun' => true,
            'email' => 'dokter-uji@klinik.test',
            'password' => 'secret-password',
            'is_active' => true,
        ])->assertSessionHasNoErrors();

        $staff = Nakes::query()->where('nama', 'dr. Dokter Uji')->firstOrFail();
        $this->assertMatchesRegularExpression('/^SDM-MED-DOK-\d{6}$/', $staff->kode);
        $this->assertSame('198001012010011001', $staff->nip);
        $this->get(route('master.nakes.index', ['search' => 'dr. Dokter Uji']))
            ->assertInertia(fn (Assert $page) => $page->where('staff.data.0.nip', '198001012010011001'));
        $account = User::query()->where('email', 'dokter-uji@klinik.test')->firstOrFail();
        $this->assertSame($account->id, $staff->user_id);
        $this->assertSame('dokter', $account->role);
        $this->assertDatabaseCount('jadwal_dokter', 4);
        $this->assertTrue(Hash::check('secret-password', $account->password));

        $this->put(route('master.nakes.update', $staff), [
            'kode' => 'SDM-001',
            'nama' => 'dr. Dokter Uji, Sp.PD',
            'jenis_kelamin' => 'P',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $clinic->id,
            'no_sip' => 'SIP-001',
            'no_str' => 'STR-001',
            'nip' => '198001012010011002',
            'telepon' => '08123456789',
            'is_active' => false,
        ])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('nakes', ['id' => $staff->id, 'nama' => 'dr. Dokter Uji, Sp.PD', 'nip' => '198001012010011002', 'is_active' => false]);
        $this->assertSame($staff->kode, $staff->fresh()->kode);
        $this->assertFalse($account->fresh()->is_active);

        $this->delete(route('master.nakes.destroy', $staff))->assertSessionHasNoErrors();
        $this->assertSoftDeleted('nakes', ['id' => $staff->id]);
    }

    public function test_linked_staff_cannot_change_to_a_position_with_a_different_account_role(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $staff = Nakes::create([
            'kode' => 'DR-GUARD',
            'nama' => 'Dokter Tetap',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'user_id' => $doctorUser->id,
            'is_active' => true,
        ]);

        $this->actingAs($admin)->put(route('master.nakes.update', $staff), [
            'kode' => 'DR-GUARD',
            'nama' => 'Dokter Tetap',
            'kategori' => 'non_medis',
            'jabatan' => 'kasir',
            'is_active' => true,
        ])->assertSessionHasErrors('jabatan');

        $this->assertSame('dokter', $staff->fresh()->jabatan);
        $this->assertSame('dokter', $doctorUser->fresh()->role);
    }

    public function test_position_change_regenerates_staff_code_and_clears_legacy_str_expiry(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $staff = Nakes::create([
            'kode' => 'LEGACY-SDM', 'nama' => 'Petugas Uji', 'kategori' => 'medis',
            'jabatan' => 'perawat', 'no_str' => 'STR-LAMA',
            'str_berlaku_sampai' => today()->addYear(), 'is_active' => true,
        ]);

        $this->actingAs($admin)->put(route('master.nakes.update', $staff), [
            'kode' => 'KODE-DARI-KLIEN', 'nama' => 'Petugas Uji', 'kategori' => 'non_medis',
            'jabatan' => 'lab', 'no_str' => 'STR-LAMA', 'is_active' => true,
        ])->assertSessionHasNoErrors();

        $this->assertSame(sprintf('SDM-NON-LAB-%06d', $staff->id), $staff->fresh()->kode);
        $this->assertNull($staff->fresh()->str_berlaku_sampai);
    }
}
