<?php

namespace Tests\Feature;

use App\Models\KlinikSetting;
use App\Models\Nakes;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class RmeAuthFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_user_is_redirected_to_login(): void
    {
        $response = $this->get('/');

        $response->assertRedirect('/login');
    }

    public function test_login_screen_can_be_rendered(): void
    {
        $this->get('/login')->assertInertia(fn (Assert $page) => $page
            ->component('auth/login')
        );
    }

    public function test_login_and_help_screens_share_official_clinic_contact(): void
    {
        KlinikSetting::create([
            'nama_klinik' => 'Klinik Pratama Kemenpar',
            'telepon' => '(021) 3838142',
            'email' => 'klinik@kemenpar.go.id',
            'alamat' => 'Jl. Medan Merdeka Barat No. 17',
            'website' => 'kemenpar.go.id',
        ]);

        foreach (['/login' => 'auth/login', '/bantuan-akses' => 'auth/bantuan-akses'] as $url => $component) {
            $this->get($url)->assertInertia(fn (Assert $page) => $page
                ->component($component)
                ->where('supportContact', [
                    'name' => 'Klinik Pratama Kemenpar',
                    'phone' => '(021) 3838142',
                    'email' => 'klinik@kemenpar.go.id',
                    'address' => 'Jl. Medan Merdeka Barat No. 17',
                    'website' => 'https://kemenpar.go.id',
                ])
            );
        }
    }

    public function test_login_contact_omits_channels_that_are_not_configured(): void
    {
        $this->get('/login')->assertInertia(fn (Assert $page) => $page
            ->where('supportContact.name', 'Klinik Pratama')
            ->where('supportContact.phone', null)
            ->where('supportContact.email', null)
            ->where('supportContact.website', null)
        );
    }

    public function test_admin_can_login_with_valid_credentials(): void
    {
        $user = User::create([
            'name' => 'Administrator',
            'email' => 'admin@klinik.com',
            'password' => bcrypt('password'),
            'role' => 'super_admin',
            'is_active' => true,
        ]);

        $response = $this->post('/login', [
            'email' => 'admin@klinik.com',
            'password' => 'password',
        ]);

        $response->assertRedirect('/');
        $this->assertAuthenticatedAs($user);
    }

    public function test_doctor_login_opens_dashboard_with_practice_calendar(): void
    {
        $user = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM-LOGIN', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        Nakes::create([
            'kode' => 'DOK-LOGIN', 'nama' => 'dr. Login Uji', 'kategori' => 'medis',
            'jabatan' => 'dokter', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true,
        ]);

        $this->post('/login', ['email' => $user->email, 'password' => 'password'])
            ->assertRedirect(route('dokter.dashboard'));

        $this->get(route('dokter.dashboard'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('dokter/dashboard')
                ->has('schedule')
            );
    }

    public function test_authenticated_admin_can_view_dashboard(): void
    {
        $user = User::create([
            'name' => 'Administrator',
            'email' => 'admin@klinik.com',
            'password' => bcrypt('password'),
            'role' => 'super_admin',
            'is_active' => true,
        ]);

        $this->actingAs($user)->get('/')->assertInertia(fn (Assert $page) => $page
            ->component('dashboard/index')
            ->where('stats.totalPatients', 0)
            ->where('stats.visitsToday', 0)
            ->where('stats.visitsThisMonth', 0)
            ->where('stats.prescriptionsToday', 0)
            ->has('visitStatuses')
            ->missing('recentVisits')
        );
    }

    public function test_retired_management_accounts_cannot_sign_in_or_use_reports_and_profile(): void
    {
        $user = User::factory()->create(['role' => 'manajemen', 'is_active' => true]);

        $this->post('/login', ['email' => $user->email, 'password' => 'password'])->assertSessionHasErrors('credentials');
        $this->assertGuest();

        $this->actingAs($user)->get(route('dashboard'))->assertForbidden();
        $this->get(route('laporan.kunjungan'))->assertForbidden();
        $this->get(route('profile.show'))->assertForbidden();
    }

    public function test_login_is_rate_limited_after_repeated_failed_attempts(): void
    {
        foreach (range(1, 5) as $attempt) {
            $this->post('/login', [
                'email' => 'unknown@example.com',
                'password' => 'wrong-password',
            ])->assertSessionHasErrors('credentials');
        }

        $this->post('/login', [
            'email' => 'unknown@example.com',
            'password' => 'wrong-password',
        ])->assertTooManyRequests();
    }
}
