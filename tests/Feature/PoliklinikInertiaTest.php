<?php

namespace Tests\Feature;

use App\Models\Poliklinik;
use App\Models\RuangPoli;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PoliklinikInertiaTest extends TestCase
{
    use RefreshDatabase;

    public function test_registration_preserves_the_linked_clinic_when_seed_codes_differ(): void
    {
        $migration = require database_path('migrations/2026_11_29_090000_prevent_duplicate_active_clinic_names.php');
        $migration->down();
        $unused = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum']);
        $used = Poliklinik::create(['kode' => 'POLI-UMM', 'nama' => 'Poli Umum', 'jenis' => 'umum']);
        RuangPoli::create(['kode' => 'R1', 'nama' => 'Ruang 1', 'poliklinik_id' => $used->id]);
        $migration->up();

        $this->assertFalse($unused->refresh()->is_active);
        $this->assertSame([$used->id], Poliklinik::registrable()->pluck('id')->all());
        $this->assertTrue(Poliklinik::forSeeding('umum', 'Poli Umum', 'PU')->is($used));
    }

    public function test_migration_keeps_both_assigned_clinics_active_for_review(): void
    {
        $migration = require database_path('migrations/2026_11_29_090000_prevent_duplicate_active_clinic_names.php');
        $migration->down();
        foreach (['PG', 'POLI-GGI'] as $code) {
            $clinic = Poliklinik::create(['kode' => $code, 'nama' => 'Poli Gigi', 'jenis' => 'gigi']);
            RuangPoli::create(['kode' => 'R-'.$code, 'nama' => 'Ruang', 'poliklinik_id' => $clinic->id]);
        }

        try {
            $migration->up();
            $this->fail('Duplikasi dengan relasi perlu ditinjau.');
        } catch (\RuntimeException $error) {
            $this->assertStringContainsString('POLI-GGI', $error->getMessage());
            $this->assertSame(2, Poliklinik::registrable()->count());
        }
    }

    public function test_admin_can_manage_rooms_of_an_existing_clinic(): void
    {
        $admin = User::create([
            'name' => 'Administrator',
            'email' => 'admin-poli@klinik.test',
            'password' => bcrypt('password'),
            'role' => 'super_admin',
            'is_active' => true,
        ]);
        $clinic = Poliklinik::create([
            'kode' => 'UMUM',
            'nama' => 'Poli Umum',
            'jenis' => 'umum',
            'is_active' => true,
        ]);

        $this->actingAs($admin)->get(route('master.poliklinik.index', ['search' => 'Umum']))
            ->assertInertia(fn (Assert $page) => $page
                ->component('master/poliklinik/index')
                ->has('clinics.data', 1)
                ->where('clinics.data.0.name', 'Poli Umum')
            );

        $this->post(route('master.poliklinik.ruang.store', $clinic), ['nama' => 'Ruang 1'])
            ->assertSessionHasNoErrors();
        $room = RuangPoli::query()->where('poliklinik_id', $clinic->id)->firstOrFail();

        $this->get(route('master.poliklinik.show', $clinic))
            ->assertInertia(fn (Assert $page) => $page
                ->component('master/poliklinik/show')
                ->where('clinic.name', 'Poli Umum')
                ->where('clinic.rooms.0.name', 'Ruang 1')
            );

        $this->post('/master/poliklinik', ['kode' => 'LAIN'])->assertMethodNotAllowed();

        $this->put(route('master.poliklinik.ruang.update', $room), ['nama' => 'Ruang Pemeriksaan 1', 'is_active' => false])
            ->assertSessionHasNoErrors();
        $this->assertDatabaseHas('ruang_poli', ['id' => $room->id, 'nama' => 'Ruang Pemeriksaan 1', 'is_active' => false]);
    }
}
