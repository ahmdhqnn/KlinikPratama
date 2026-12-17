<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class BackupSettingsUiTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_sees_honest_backup_status_and_only_the_encrypted_archive_can_be_downloaded(): void
    {
        Storage::fake('clinical_backups');
        $name = 'clinical-20261217-010000-test.zip';
        Storage::disk('clinical_backups')->put($name, 'synthetic encrypted archive');
        Storage::disk('clinical_backups')->put('last-success.json', json_encode([
            'at' => '2026-12-17T01:00:00+07:00', 'archive' => $name,
            'driver' => 'pgsql', 'local_only' => true, 'archive_verified' => true, 'restore_verified' => false,
        ], JSON_THROW_ON_ERROR));

        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $this->actingAs($admin)->get(route('setting.index', ['tab' => 'cadangan-data']))
            ->assertInertia(fn (Assert $page) => $page->component('setting/index')
                ->where('initialTab', 'cadangan-data')
                ->where('backupStatus.archive', $name)
                ->where('backupStatus.localOnly', true)
                ->where('backupStatus.archiveVerified', true)
                ->where('backupStatus.restoreAt', null)
                ->where('backupStatus.downloadUrl', route('setting.backup.download')));

        $this->get(route('setting.backup.download'))->assertOk()->assertDownload($name);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'clinic_backup.downloaded', 'actor_id' => $admin->id]);

        $other = User::factory()->create(['role' => 'pendaftaran', 'is_active' => true]);
        $this->actingAs($other)->get(route('setting.backup.download'))->assertRedirect();
        $this->assertDatabaseCount('clinical_audit_events', 1);
    }
}
