<?php

namespace Tests\Feature;

use App\ClinicScopeResolver;
use App\Models\DepoObat;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Poliklinik;
use App\Models\User;
use App\PersediaanRecorder;
use App\StaffAccountAccess;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\KemenparPreReleaseSeeder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class ClinicScopeAndRoleSlotsTest extends TestCase
{
    use RefreshDatabase;

    public function test_demo_timeline_stays_in_visit_day_when_seeded_after_midnight(): void
    {
        $this->travelTo('2026-12-14 00:10:00');
        $this->seed(KemenparPreReleaseSeeder::class);
        foreach (Kunjungan::with(['screening', 'pemeriksaan', 'generalConsent'])->where('no_kunjungan', 'like', 'KNJ-KP-%')->get() as $visit) {
            $this->assertSame($visit->tanggal->toDateString(), $visit->arrived_at->toDateString());
            $this->assertTrue($visit->arrived_at->lte(now()));
            foreach ([$visit->screening?->started_at, $visit->pemeriksaan?->started_at, $visit->finished_at] as $eventTime) {
                if ($eventTime) {
                    $this->assertTrue($eventTime->gte($visit->arrived_at));
                    $this->assertSame($visit->tanggal->toDateString(), $eventTime->toDateString());
                }
            }
            if ($visit->screening?->started_at && $visit->generalConsent) {
                $this->assertTrue($visit->generalConsent->recorded_at->lte($visit->screening->started_at));
            }
        }
    }

    public function test_allows_one_super_admin_and_one_admin_and_registration_per_clinic(): void
    {
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $gigi = Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG');
        User::factory()->create(['role' => 'super_admin']);
        foreach (['admin', 'pendaftaran'] as $role) {
            foreach ([$umum, $gigi] as $clinic) {
                app(StaffAccountAccess::class)->save($role, true, null, fn () => User::factory()->create([
                    'role' => $role, 'poliklinik_id' => $clinic->id,
                ]), poliklinikId: $clinic->id);
            }
        }

        $this->assertSame(['super_admin' => true, 'admin' => [$umum->id, $gigi->id], 'pendaftaran' => [$umum->id, $gigi->id]], User::occupiedRoleSlots());
    }

    public function test_super_admin_can_create_admin_and_registration_accounts_for_both_clinics(): void
    {
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $gigi = Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG');
        $super = User::factory()->create(['role' => 'super_admin']);

        $this->actingAs($super)->get(route('users.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('occupiedRoleSlots.super_admin', true)
            ->where('occupiedRoleSlots.admin', [])
            ->where('occupiedRoleSlots.pendaftaran', [])
            ->has('clinics', 2));

        foreach (['admin', 'pendaftaran'] as $role) {
            foreach ([$umum, $gigi] as $clinic) {
                $email = "{$role}-{$clinic->jenis}@example.test";
                $this->post(route('users.store'), [
                    'name' => "{$role} {$clinic->nama}", 'email' => $email, 'password' => 'password123',
                    'role' => $role, 'poliklinik_id' => $clinic->id, 'is_active' => true,
                ])->assertSessionHasNoErrors();
                $this->assertDatabaseHas('users', ['email' => $email, 'role' => $role, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
            }
        }

        $this->post(route('users.store'), [
            'name' => 'Duplikat', 'email' => 'duplicate@example.test', 'password' => 'password123',
            'role' => 'admin', 'poliklinik_id' => $umum->id, 'is_active' => true,
        ])->assertSessionHasErrors('role');
    }

    public function test_registration_staff_creation_requires_a_clinic_and_links_the_new_account(): void
    {
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $super = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($super)->get(route('master.nakes.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('clinicLocked', false)
            ->has('clinics', 1)
            ->where('loginPositions', fn ($positions) => collect($positions)->contains('pendaftaran')));

        $payload = [
            'nama' => 'Petugas Pendaftaran Umum', 'kategori' => 'non_medis', 'jabatan' => 'pendaftaran',
            'is_active' => true, 'buat_akun' => true, 'email' => 'staff-reg@example.test', 'password' => 'password123',
        ];
        $this->post(route('master.nakes.store'), $payload)->assertSessionHasErrors('poliklinik_id');
        $this->post(route('master.nakes.store'), [...$payload, 'poliklinik_id' => $umum->id])->assertSessionHasNoErrors();

        $account = User::where('email', $payload['email'])->firstOrFail();
        $this->assertSame($umum->id, $account->poliklinik_id);
        $this->assertDatabaseHas('nakes', ['user_id' => $account->id, 'jabatan' => 'pendaftaran', 'poliklinik_id' => $umum->id]);
    }

    public function test_moving_a_registration_account_updates_its_linked_profile_clinic(): void
    {
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $gigi = Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG');
        $super = User::factory()->create(['role' => 'super_admin']);
        $registrar = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $umum->id]);
        $profile = Nakes::create([
            'kode' => 'REG-UMUM', 'nama' => 'Petugas Pendaftaran', 'kategori' => 'non_medis',
            'jabatan' => 'pendaftaran', 'poliklinik_id' => $umum->id, 'user_id' => $registrar->id, 'is_active' => true,
        ]);

        $this->actingAs($super)->put(route('users.update', $registrar), [
            'name' => $registrar->name, 'email' => $registrar->email, 'role' => 'pendaftaran',
            'poliklinik_id' => $gigi->id, 'nakes_id' => $profile->id, 'is_active' => true,
        ])->assertSessionHasNoErrors();

        $this->assertSame($gigi->id, $registrar->fresh()->poliklinik_id);
        $this->assertSame($gigi->id, $profile->fresh()->poliklinik_id);
    }

    #[TestWith(['super_admin'])]
    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_database_rejects_duplicate_active_slot(string $role): void
    {
        $clinicId = $role === 'super_admin' ? null : Poliklinik::forSeeding('umum', 'Poli Umum', 'PU')->id;
        User::factory()->create(['role' => $role, 'poliklinik_id' => $clinicId]);
        User::factory()->create(['role' => $role, 'poliklinik_id' => $clinicId, 'is_active' => false]);

        $this->expectException(UniqueConstraintViolationException::class);
        User::factory()->create(['role' => $role, 'poliklinik_id' => $clinicId]);
    }

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    public function test_slot_service_requires_an_active_registrable_clinic(string $role): void
    {
        $clinic = Poliklinik::create(['kode' => 'KIA', 'nama' => 'Poli KIA', 'jenis' => 'kia', 'is_active' => true]);
        $this->expectException(ValidationException::class);
        app(StaffAccountAccess::class)->save($role, true, null, fn () => $this->fail('Invalid clinic must not be saved.'), poliklinikId: $clinic->id);
    }

    #[TestWith(['admin'])]
    #[TestWith(['pendaftaran'])]
    #[TestWith(['dokter'])]
    #[TestWith(['perawat'])]
    #[TestWith(['farmasi'])]
    public function test_resolver_resolves_each_scoped_role_and_refuses_other_clinics(string $role): void
    {
        $depo = DepoObat::create(['kode' => 'DEP-PU', 'nama' => 'Depo Umum', 'is_active' => true]);
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $umum->update(['depo_obat_id' => $depo->id]);
        $gigi = Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG');
        $user = User::factory()->create(['role' => $role, 'poliklinik_id' => in_array($role, ['admin', 'pendaftaran']) ? $umum->id : null]);
        if (in_array($role, ['dokter', 'perawat', 'farmasi'])) {
            Nakes::create(['kode' => 'NK-1', 'nama' => 'Petugas', 'kategori' => 'medis', 'jabatan' => $role, 'user_id' => $user->id, 'poliklinik_id' => $umum->id, 'is_active' => true]);
        }
        $resolver = app(ClinicScopeResolver::class);
        $this->assertSame($umum->id, $resolver->clinicId($user));
        $this->assertSame($umum->id, $resolver->requireClinicId($user));
        $this->assertTrue($resolver->clinic($user)->is($umum));
        $this->assertSame($depo->id, $resolver->depoId($user));
        $resolver->authorizeClinic($user, $umum->id);

        try {
            $resolver->authorizeClinic($user, $gigi->id);
            $this->fail('Cross-clinic access must be rejected.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
    }

    public function test_super_admin_is_global_and_supports_signing_pin(): void
    {
        $user = User::factory()->create(['role' => 'super_admin']);
        $resolver = app(ClinicScopeResolver::class);
        $this->assertNull($resolver->clinicId($user));
        $this->assertNull($resolver->clinic($user));
        $this->assertNull($resolver->depoId($user));
        $resolver->authorizeClinic($user, null);
        $resolver->authorizeClinic($user, 100);
        $this->assertTrue($user->isSuperAdmin());
        $this->assertTrue($user->isAdmin());
        $this->assertFalse($user->isPoliAdmin());
        $this->assertTrue($user->supportsSigningPin());
        $this->assertSame('Super Administrator', $user->role_label);
    }

    #[TestWith(['dokter'])]
    #[TestWith(['perawat'])]
    #[TestWith(['farmasi'])]
    #[TestWith(['unknown'])]
    public function test_unassigned_clinical_and_unknown_roles_cannot_authorize_a_null_clinic(string $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        try {
            app(ClinicScopeResolver::class)->authorizeClinic($user, null);
            $this->fail('An absent clinic must never grant global access.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
    }

    #[TestWith(['dokter'])]
    #[TestWith(['perawat'])]
    #[TestWith(['farmasi'])]
    public function test_inactive_clinical_staff_cannot_use_their_previous_clinic(string $role): void
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $user = User::factory()->create(['role' => $role]);
        Nakes::create(['kode' => 'NK-INACTIVE', 'nama' => 'Petugas', 'kategori' => 'medis', 'jabatan' => $role, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => false]);

        try {
            app(ClinicScopeResolver::class)->authorizeClinic($user, $clinic->id);
            $this->fail('Inactive staff assignment must not authorize access.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
    }

    #[TestWith(['missing'])]
    #[TestWith(['inactive'])]
    #[TestWith(['deleted'])]
    #[TestWith(['non_registrable'])]
    public function test_resolver_fails_closed_without_a_valid_clinic(string $state): void
    {
        $clinic = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        if ($state === 'inactive') {
            $clinic->update(['is_active' => false]);
        } elseif ($state === 'deleted') {
            $clinic->delete();
        } elseif ($state === 'non_registrable') {
            $clinic->update(['jenis' => 'kia']);
        }
        $user = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $state === 'missing' ? null : $clinic->id]);
        try {
            app(ClinicScopeResolver::class)->authorizeClinic($user, $user->poliklinik_id);
            $this->fail('Invalid clinic assignment must be rejected.');
        } catch (HttpException $exception) {
            $this->assertSame(403, $exception->getStatusCode());
        }
    }

    public function test_kemenpar_seeder_creates_scoped_accounts_idempotently(): void
    {
        Storage::fake('local');
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $legacyRegistrar = User::factory()->create(['role' => 'pendaftaran', 'email' => 'pendaftaran@kemenpar.go.id', 'poliklinik_id' => $umum->id]);
        $this->seed(KemenparPreReleaseSeeder::class);
        $ids = User::query()->pluck('id', 'email')->all();
        $this->seed(KemenparPreReleaseSeeder::class);
        $this->assertSame($ids, User::query()->pluck('id', 'email')->all());
        $this->assertSame('pendaftaran.umum@kemenpar.go.id', $legacyRegistrar->refresh()->email);
        $this->assertDatabaseHas('users', ['email' => 'admin@kemenpar.go.id', 'role' => 'super_admin', 'poliklinik_id' => null]);
        foreach (['umum', 'gigi'] as $type) {
            $clinic = Poliklinik::registrable()->where('jenis', $type)->firstOrFail();
            foreach (['admin', 'pendaftaran'] as $role) {
                $user = User::where('email', "{$role}.{$type}@kemenpar.go.id")->firstOrFail();
                $this->assertSame($role, $user->role);
                $this->assertSame($clinic->id, $user->poliklinik_id);
                $this->assertSame(($role === 'admin' ? 'Admin' : 'Pendaftaran').' '.$clinic->nama, $user->role_label);
                if ($role === 'admin') {
                    $this->assertTrue($user->hasSigningPin());
                    $this->assertTrue($user->isPoliAdmin());
                }
            }
        }
        Storage::disk('local')->assertExists('signatures/demo-admin_umum.png');
    }

    public function test_kemenpar_seeder_populates_clinic_depo_when_legacy_depo_already_has_same_batch_number(): void
    {
        Storage::fake('local');
        $legacyDepo = DepoObat::create(['kode' => 'DEPO-KP-01', 'nama' => 'Depo Lama', 'is_active' => true]);
        $legacyAdmin = User::factory()->create(['email' => 'admin@kemenpar.go.id', 'role' => 'super_admin']);
        $paracetamol = Obat::create([
            'kode' => 'KP-OBT-01',
            'nama' => 'Paracetamol 500 mg',
            'satuan_besar' => 'Box',
            'satuan_kecil' => 'Tablet',
            'konversi_satuan' => 100,
            'stok' => 0,
            'stok_minimum' => 30,
            'jenis' => 'obat',
            'is_active' => true,
        ]);
        app(PersediaanRecorder::class)->receive($paracetamol->id, [
            'depo_id' => $legacyDepo->id,
            'nomor_batch' => 'PCM-26A',
            'expired_at' => today()->addYear()->toDateString(),
            'jumlah' => 240,
            'sumber' => 'distribusi',
            'referensi' => 'BAST Lama',
        ], $legacyAdmin);

        $this->seed(KemenparPreReleaseSeeder::class);
        $this->seed(KemenparPreReleaseSeeder::class);

        $depoUmum = DepoObat::where('kode', 'DEPO-PU')->sole();
        $this->assertDatabaseHas('obat_batch', [
            'obat_id' => $paracetamol->id,
            'depo_id' => $depoUmum->id,
            'nomor_batch' => 'PCM-26A',
        ]);
    }

    public function test_default_seeder_creates_the_canonical_scoped_accounts(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertDatabaseHas('users', ['email' => 'admin@klinik.com', 'role' => 'super_admin', 'poliklinik_id' => null]);
        foreach (['umum', 'gigi'] as $type) {
            $clinicId = Poliklinik::registrable()->where('jenis', $type)->value('id');
            $this->assertDatabaseHas('users', ['email' => "pendaftaran.{$type}@klinik.com", 'role' => 'pendaftaran', 'poliklinik_id' => $clinicId]);
            $admin = User::where('email', "admin.{$type}@klinik.com")->firstOrFail();
            $this->assertSame($clinicId, $admin->poliklinik_id);
            $this->assertTrue($admin->hasSigningPin());
        }
    }

    public function test_migration_upgrades_existing_accounts_and_can_restore_the_previous_schema(): void
    {
        $migration = require database_path('migrations/2026_12_08_100000_add_poli_scoping_to_users_and_super_admin_role.php');
        $migration->down();
        $this->assertFalse(Schema::hasColumn('users', 'poliklinik_id'));
        $this->assertTrue(Schema::hasIndex('users', 'users_active_single_role_unique', 'unique'));
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $admin = User::factory()->create(['role' => 'admin', 'email' => 'legacy-admin@example.test']);
        $registrar = User::factory()->create(['role' => 'pendaftaran']);

        $migration->up();
        $this->assertSame('super_admin', $admin->refresh()->role);
        $this->assertSame('legacy-admin@example.test', $admin->email);
        $this->assertSame($umum->id, $registrar->refresh()->poliklinik_id);
        $this->assertTrue(Schema::hasIndex('users', 'users_login_email_unique', 'unique'));

        $migration->down();
        $this->assertSame('admin', $admin->refresh()->role);
        $this->assertTrue(Schema::hasIndex('users', 'users_active_single_role_unique', 'unique'));
        $this->assertTrue(Schema::hasIndex('users', 'users_login_email_unique', 'unique'));
        $migration->up();
    }

    public function test_rollback_refuses_conflicting_global_slots_without_changing_accounts(): void
    {
        User::factory()->create(['role' => 'super_admin']);
        User::factory()->create(['role' => 'admin', 'poliklinik_id' => Poliklinik::forSeeding('umum', 'Poli Umum', 'PU')->id]);
        $migration = require database_path('migrations/2026_12_08_100000_add_poli_scoping_to_users_and_super_admin_role.php');

        try {
            $migration->down();
            $this->fail('Rollback must not discard active poli accounts.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('sebelum rollback', $exception->getMessage());
        }
        $this->assertSame(2, DB::table('users')->where('is_active', true)->count());
        $this->assertTrue(Schema::hasIndex('users', 'users_active_super_admin_unique', 'unique'));
        $this->assertTrue(Schema::hasColumn('users', 'poliklinik_id'));
    }
}
