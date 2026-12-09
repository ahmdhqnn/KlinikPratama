<?php

namespace Tests\Feature;

use App\Models\Nakes;
use App\Models\Poliklinik;
use App\Models\User;
use App\StaffAccountAccess;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class StaffAccountAccessTest extends TestCase
{
    use RefreshDatabase;

    #[TestWith(['super_admin'])]
    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_occupied_role_slot_cannot_gain_an_additional_active_account(string $role): void
    {
        $clinicId = $role === 'super_admin' ? null : Poliklinik::forSeeding('umum', 'Poli Umum', 'PU')->id;
        User::factory()->create(['role' => $role, 'poliklinik_id' => $clinicId]);
        $replacement = User::factory()->create(['role' => $role, 'poliklinik_id' => $clinicId, 'is_active' => false]);
        try {
            app(StaffAccountAccess::class)->save($role, true, $replacement->id, fn () => $replacement->update(['is_active' => true]), 'is_active', $clinicId);
            $this->fail('The occupied role slot must reject activation.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('is_active', $exception->errors());
        }
        $this->assertFalse($replacement->refresh()->is_active);

        $this->expectException(UniqueConstraintViolationException::class);
        $replacement->update(['is_active' => true]);
    }

    public function test_slot_owner_can_be_updated_and_inactive_account_does_not_reserve_slot(): void
    {
        $clinicId = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU')->id;
        $user = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinicId]);
        $access = app(StaffAccountAccess::class);
        $access->save('admin', true, $user->id, fn () => $user->update(['name' => 'Admin Poli']), poliklinikId: $clinicId);
        $this->assertSame('Admin Poli', $user->refresh()->name);
        $this->assertSame([], User::occupiedRoleSlots($user->id)['admin']);
        $access->save('admin', false, $user->id, fn () => $user->revokeAccess(), poliklinikId: $clinicId);
        $access->save('admin', true, null, fn () => User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinicId]), poliklinikId: $clinicId);
        $this->assertSame(1, User::where('role', 'admin')->where('is_active', true)->count());
    }

    public function test_staff_creation_stores_laboratory_profile_and_refuses_login_escalation(): void
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
        $profile = ['kode' => 'LAB-1', 'nama' => 'Petugas Laboratorium', 'kategori' => 'non_medis', 'jabatan' => 'lab', 'is_active' => true];

        $this->actingAs($admin)->post(route('master.nakes.store'), [
            ...$profile, 'buat_akun' => true, 'email' => 'lab@example.test', 'password' => 'password',
        ])->assertSessionHasErrors('buat_akun');
        $this->assertDatabaseMissing('nakes', ['kode' => 'LAB-1']);
        $this->assertDatabaseMissing('users', ['email' => 'lab@example.test']);

        $this->post(route('master.nakes.store'), $profile)->assertSessionHasNoErrors();
        $staff = Nakes::query()->where('nama', 'Petugas Laboratorium')->firstOrFail();
        $this->assertSame(sprintf('SDM-NON-LAB-%06d', $staff->id), $staff->kode);
        $this->assertNull($staff->user_id);
    }

    public function test_registration_from_staff_directory_respects_existing_account(): void
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
        User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id]);

        $this->actingAs($admin)->post(route('master.nakes.store'), [
            'kode' => 'REG-2', 'nama' => 'Petugas Baru', 'jabatan' => 'pendaftaran', 'kategori' => 'non_medis',
            'is_active' => true, 'buat_akun' => true, 'email' => 'reg-2@example.test', 'password' => 'password',
        ])->assertSessionHasErrors('buat_akun');
        $this->assertDatabaseMissing('nakes', ['kode' => 'REG-2']);
    }

    public function test_duplicate_str_is_rejected_even_when_the_original_profile_is_archived(): void
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
        Nakes::create(['kode' => 'STAFF-01', 'nama' => 'Profil Lama', 'jabatan' => 'apotek', 'kategori' => 'medis', 'no_str' => 'STR-01'])->delete();

        $this->actingAs($admin)->post(route('master.nakes.store'), [
            'kode' => 'STAFF-02', 'nama' => 'Profil Baru', 'jabatan' => 'apotek', 'kategori' => 'medis', 'no_str' => ' str-01 ',
        ])->assertSessionHasErrors('no_str');
        $this->assertDatabaseMissing('nakes', ['kode' => 'STAFF-02']);
    }

    public function test_incompatible_legacy_account_cannot_login_or_keep_an_existing_session(): void
    {
        $user = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'LAB-LEGACY', 'nama' => 'Petugas Laboratorium', 'jabatan' => 'lab', 'kategori' => 'non_medis', 'user_id' => $user->id]);

        $this->post('/login', ['email' => $user->email, 'password' => 'password'])->assertSessionHasErrors('credentials');
        $this->assertGuest();
        $this->actingAs($user)->get(route('profile.show'))->assertRedirect(route('login'));
        $this->assertGuest();
    }

    public function test_login_and_email_uniqueness_handle_legacy_letter_case(): void
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
        $registrar = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id, 'email' => 'reg@example.test']);
        DB::table('users')->where('id', $registrar->id)->update(['email' => 'Reg@Example.Test']);

        $this->actingAs($admin)->post(route('users.store'), [
            'name' => 'Duplikat', 'email' => 'REG@example.test', 'password' => 'password',
            'role' => 'pendaftaran', 'is_active' => true,
        ])->assertSessionHasErrors('email');

        $this->post(route('logout'));
        $this->post('/login', ['email' => 'reg@example.test', 'password' => 'password'])
            ->assertRedirect(route('pendaftaran.dashboard'));
        $this->assertAuthenticatedAs($registrar);
    }

    public function test_database_rejects_two_staff_profiles_linked_to_the_same_account(): void
    {
        $user = User::factory()->create(['role' => 'farmasi']);
        $profile = ['nama' => 'Petugas Farmasi', 'jabatan' => 'farmasi', 'kategori' => 'medis', 'user_id' => $user->id];
        Nakes::create(['kode' => 'FAR-01', ...$profile]);

        $this->expectException(UniqueConstraintViolationException::class);
        Nakes::create(['kode' => 'FAR-02', ...$profile]);
    }
}
