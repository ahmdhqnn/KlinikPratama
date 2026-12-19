<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class LoginRoleDestinationTest extends TestCase
{
    use RefreshDatabase;

    #[TestWith(['super_admin', 'dashboard'])]
    #[TestWith(['admin', 'dashboard'])]
    #[TestWith(['pendaftaran', 'pendaftaran.dashboard'])]
    #[TestWith(['perawat', 'perawat.dashboard'])]
    #[TestWith(['dokter', 'dokter.dashboard'])]
    #[TestWith(['farmasi', 'farmasi.dashboard'])]
    public function test_login_starts_at_the_current_roles_dashboard(string $role, string $destination): void
    {
        $user = User::factory()->create(['role' => $role, 'is_active' => true, 'password' => 'TestLogin123!', 'must_change_password' => false]);
        $this->withSession(['url.intended' => route('pelayanan.pemeriksaan.index')])
            ->post('/login', ['email' => $user->email, 'password' => 'TestLogin123!'])
            ->assertSessionHasNoErrors()->assertRedirect(route($destination))->assertSessionMissing('url.intended');
        $this->assertAuthenticatedAs($user);
    }
}
