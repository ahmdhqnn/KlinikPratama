<?php

namespace Tests\Feature;

use App\ClinicalSessionSettings;
use App\Models\KlinikSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ClinicalSessionSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_idle_setting_uses_safe_defaults_and_only_super_admin_can_change_it(): void
    {
        $this->assertSame(15, ClinicalSessionSettings::minutes());
        config(['clinical_security.idle_minutes' => 30]);
        $this->assertSame(30, ClinicalSessionSettings::minutes());

        $other = User::factory()->create(['role' => 'pendaftaran', 'is_active' => true]);
        $this->actingAs($other)->put(route('setting.session-idle.update'), ['idle_minutes' => 45])->assertRedirect();
        $this->assertDatabaseCount('klinik_settings', 0);

        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $this->actingAs($admin)->put(route('setting.session-idle.update'), ['idle_minutes' => 4])->assertSessionHasErrors('idle_minutes');
        $this->put(route('setting.session-idle.update'), ['idle_minutes' => 121])->assertSessionHasErrors('idle_minutes');
        $this->put(route('setting.session-idle.update'), ['idle_minutes' => 45])->assertSessionHasNoErrors();
        $this->assertSame(45, ClinicalSessionSettings::minutes());
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'clinic_setting.session_idle_updated', 'actor_id' => $admin->id]);

        KlinikSetting::first()->update(['session_idle_minutes' => 500]);
        $this->assertSame(30, ClinicalSessionSettings::minutes());
        $this->put(route('setting.session-idle.update'), ['idle_minutes' => ''])->assertSessionHasNoErrors();
        $this->assertSame(30, ClinicalSessionSettings::minutes());
    }

    public function test_updated_limit_applies_to_active_session_and_other_mutations_do_not_extend_it(): void
    {
        $this->freezeTime();
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $this->actingAs($admin)->postJson(route('session.activity'))->assertOk()
            ->assertJsonPath('idleMinutes', 15);
        $this->put(route('setting.session-idle.update'), ['idle_minutes' => 30])->assertSessionHasNoErrors();
        $this->travel(14)->minutes();
        $this->put(route('setting.session-idle.update'), ['idle_minutes' => 30])->assertSessionHasNoErrors();
        $this->getJson(route('session.status'))->assertOk()
            ->assertJsonPath('idleMinutes', 30)
            ->assertJsonPath('expiresAt', now()->addMinutes(16)->timestamp * 1000);
        $this->travel(16)->minutes();
        $this->getJson(route('session.status'))->assertUnauthorized();
    }
}
