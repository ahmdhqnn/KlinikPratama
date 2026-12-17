<?php

namespace Tests\Feature;

use App\Models\KlinikSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ClinicLogoHistoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_new_logo_preserves_old_asset_for_issued_letters(): void
    {
        Storage::fake('public');
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $this->actingAs($admin)->post(route('setting.logo'), ['logo' => UploadedFile::fake()->image('first.png')])->assertSessionHasNoErrors();
        $oldPath = KlinikSetting::firstOrFail()->logo;
        Storage::disk('public')->assertExists($oldPath);

        $this->post(route('setting.logo'), ['logo' => UploadedFile::fake()->image('second.png')])->assertSessionHasNoErrors();
        Storage::disk('public')->assertExists($oldPath);
        Storage::disk('public')->assertExists(KlinikSetting::firstOrFail()->logo);
        $this->assertNotSame($oldPath, KlinikSetting::firstOrFail()->logo);
    }
}
