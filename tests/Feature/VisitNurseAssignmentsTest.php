<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\Models\JadwalDokter;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\User;
use App\PerawatClinicResolver;
use App\VisitNurseAssignments;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class VisitNurseAssignmentsTest extends TestCase
{
    use RefreshDatabase;

    private function context(string $type): array
    {
        $clinic = Poliklinik::create(['kode' => 'NUR-'.$type, 'nama' => 'Poli '.$type, 'jenis' => $type, 'is_active' => true]);
        LayananPoli::seedDefaults($clinic);
        $patient = Pasien::create(['no_rm' => 'RM-NUR-'.$type, 'nama' => 'Pasien Perawat', 'tanggal_lahir' => '1990-01-01']);
        $visit = Kunjungan::create(['no_kunjungan' => 'KNJ-NUR-'.$type, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $clinic->layananPoli()->first()->id, 'tanggal' => today(), 'status' => 'menunggu', 'jenis_pasien' => 'lama']);
        $user = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $staff = Nakes::create(['kode' => 'NUR-1-'.$type, 'nama' => 'Perawat Utama', 'kategori' => 'medis',
            'jabatan' => $type === 'gigi' ? 'terapis_gigi' : 'perawat', 'poliklinik_id' => $clinic->id, 'user_id' => $user->id, 'is_active' => true]);
        $second = Nakes::create(['kode' => 'NUR-2-'.$type, 'nama' => 'Perawat Pendamping', 'kategori' => 'medis',
            'jabatan' => 'perawat', 'poliklinik_id' => $clinic->id, 'is_active' => true]);

        return [$visit, $user, $staff, $second];
    }

    public function test_assigns_two_distinct_staff_for_both_clinics_and_keeps_screening_attribution(): void
    {
        foreach (['umum', 'gigi'] as $type) {
            [$visit, $user, $first, $second] = $this->context($type);
            $service = app(VisitNurseAssignments::class);
            $service->sync($visit, $first->id, $second->id, $user->id);
            $this->assertSame([$first->id, $second->id], $visit->perawatAssignments()->orderBy('slot')->pluck('nakes_id')->all());
            $this->assertSame($type === 'gigi' ? 'terapis_gigi' : 'perawat', $service->summary($visit)[0]['position']);
            $this->assertNull($visit->screening);
        }
    }

    public function test_auto_assigns_sender_at_handoff_without_replacing_an_existing_primary(): void
    {
        [$visit, $user, $sender, $second] = $this->context('gigi');
        $service = app(VisitNurseAssignments::class);
        $service->ensurePrimary($visit, $sender->id, $user->id);
        $this->assertDatabaseHas('kunjungan_perawat', ['kunjungan_id' => $visit->id, 'slot' => 1, 'nakes_id' => $sender->id]);
        $service->sync($visit, $sender->id, $second->id, $user->id);
        $service->ensurePrimary($visit, $second->id, $user->id);
        $this->assertSame($sender->id, $visit->perawatAssignments()->where('slot', 1)->value('nakes_id'));
    }

    public function test_rejects_duplicate_staff_wrong_clinic_and_stale_revision(): void
    {
        [$visit, $user, $first, $second] = $this->context('umum');
        $service = app(VisitNurseAssignments::class);
        try {
            $service->validateIds($visit->poliklinik_id, $visit->layanan_poli_id, $first->id, $first->id);
            $this->fail('Duplikasi harus ditolak.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('perawat_2_id', $exception->errors());
        }
        [$otherVisit, , $otherStaff] = $this->context('gigi');
        $this->assertNotSame($visit->poliklinik_id, $otherVisit->poliklinik_id);
        try {
            $service->validateIds($visit->poliklinik_id, $visit->layanan_poli_id, $otherStaff->id, null);
            $this->fail('Lintas poli harus ditolak.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('perawat_1_id', $exception->errors());
        }
        $revision = $service->revision($visit);
        $service->sync($visit, $first->id, null, $user->id, $revision);
        try {
            $service->sync($visit, $second->id, null, $user->id, $revision);
            $this->fail('Versi lama harus ditolak.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('nurse_assignment_revision', $exception->errors());
        }
    }

    public function test_database_enforces_two_slots_and_distinct_staff(): void
    {
        [$visit, $user, $first, $second] = $this->context('umum');
        app(VisitNurseAssignments::class)->sync($visit, $first->id, $second->id, $user->id);

        foreach ([
            ['nakes_id' => $first->id, 'slot' => 3],
            ['nakes_id' => $first->id, 'slot' => 2],
            ['nakes_id' => $second->id, 'slot' => 1],
        ] as $invalid) {
            try {
                DB::table('kunjungan_perawat')->insert([
                    'kunjungan_id' => $visit->id, 'assigned_by_user_id' => $user->id,
                    'assigned_at' => now(), 'created_at' => now(), 'updated_at' => now(), ...$invalid,
                ]);
                $this->fail('Constraint penugasan perawat harus menolak data tidak valid.');
            } catch (QueryException) {
                $this->assertSame(2, $visit->perawatAssignments()->count());
            }
        }
    }

    public function test_replacing_an_assignment_with_the_same_person_still_invalidates_old_revision(): void
    {
        [$visit, $user, $first] = $this->context('umum');
        $assignments = app(VisitNurseAssignments::class);
        Carbon::setTestNow('2026-12-17 09:00:00');
        try {
            $assignments->sync($visit, $first->id, null, $user->id);
            $staleRevision = $assignments->revision($visit);
            $assignments->sync($visit, null, null, $user->id, $staleRevision);
            $assignments->sync($visit, $first->id, null, $user->id);

            $this->assertNotSame($staleRevision, $assignments->revision($visit));
            try {
                $assignments->sync($visit, null, null, $user->id, $staleRevision);
                $this->fail('Versi lama harus ditolak walaupun petugas dan waktu penugasan sama.');
            } catch (ValidationException $exception) {
                $this->assertArrayHasKey('nurse_assignment_revision', $exception->errors());
            }
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_signed_visit_is_locked_and_snapshot_keeps_the_assigned_names(): void
    {
        [$visit, $user, $first, $second] = $this->context('gigi');
        $service = app(VisitNurseAssignments::class);
        $service->sync($visit, $first->id, $second->id, $user->id);
        $examination = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $first->id, 'anamnesis' => 'Keluhan pasien']);
        $snapshot = app(ClinicalNoteRecorder::class)->snapshot($visit, $examination);
        $this->assertSame('Perawat Utama', $snapshot['visit_nurses'][0]['name']);
        $this->assertSame('Perawat Pendamping', $snapshot['visit_nurses'][1]['name']);
        $examination->forceFill(['signed_at' => now()])->save();
        $this->expectException(HttpException::class);
        $service->sync($visit, $first->id, null, $user->id);
    }

    public function test_legacy_visit_uses_read_only_screening_fallback(): void
    {
        [$visit, , $first] = $this->context('umum');
        Screening::create(['kunjungan_id' => $visit->id, 'petugas_id' => $first->id, 'submitted_petugas_id' => $first->id]);
        $summary = app(VisitNurseAssignments::class)->summary($visit->fresh()->load('screening'));
        $this->assertSame($first->id, $summary[0]['id']);
        $this->assertTrue($summary[0]['historical']);
        $this->assertSame(0, $visit->perawatAssignments()->count());
    }

    public function test_archived_assignee_name_remains_readable_in_visit_history(): void
    {
        [$visit, $user, $first] = $this->context('gigi');
        $service = app(VisitNurseAssignments::class);
        $service->sync($visit, $first->id, null, $user->id);
        $first->delete();

        $this->assertSame('Perawat Utama', $service->summary($visit)[0]['name']);
        $this->assertSame($first->id, $service->summary($visit)[0]['id']);
    }

    public function test_registration_persists_selected_tgm_and_companion_for_dental_service(): void
    {
        [$source, , $tgm, $companion] = $this->context('gigi');
        $actor = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'NUR-DOCTOR', 'nama' => 'Dokter Gigi', 'kategori' => 'medis', 'jabatan' => 'dokter',
            'poliklinik_id' => $source->poliklinik_id, 'user_id' => $doctorUser->id, 'is_active' => true]);
        $serviceDate = today()->next('monday')->toDateString();
        JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $source->poliklinik_id,
            'hari' => 'senin', 'berlaku_mulai' => today()->subDay()->toDateString(),
            'berlaku_sampai' => today()->addMonth()->toDateString(), 'jam_mulai' => '08:00', 'jam_selesai' => '17:00', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-NUR-REGISTER', 'nama' => 'Pasien Baru Registrasi']);
        $this->actingAs($actor)->post(route('pelayanan.kunjungan.store'), [
            'pasien_id' => $patient->id, 'poliklinik_id' => $source->poliklinik_id,
            'layanan_poli_id' => $source->layanan_poli_id, 'tanggal' => $serviceDate,
            'jenis_pasien' => 'lama', 'perawat_1_id' => $tgm->id, 'perawat_2_id' => $companion->id,
        ])->assertSessionHasNoErrors();
        $registered = Kunjungan::where('pasien_id', $patient->id)->sole();
        $this->assertSame([$tgm->id, $companion->id], $registered->perawatAssignments()->orderBy('slot')->pluck('nakes_id')->all());
    }

    public function test_nurse_endpoint_enforces_revision_role_and_finalization_lock(): void
    {
        [$visit, $user, $first, $second] = $this->context('umum');
        $revision = app(VisitNurseAssignments::class)->revision($visit);
        $url = route('pelayanan.kunjungan.perawat.update', $visit);
        $this->actingAs($user)->put($url, ['perawat_1_id' => $first->id, 'nurse_assignment_revision' => $revision])
            ->assertSessionHasNoErrors();
        $this->assertDatabaseHas('kunjungan_perawat', ['kunjungan_id' => $visit->id, 'slot' => 1, 'nakes_id' => $first->id]);
        $this->put($url, ['perawat_1_id' => $second->id, 'nurse_assignment_revision' => $revision])
            ->assertSessionHasErrors('nurse_assignment_revision');

        $outsider = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $this->actingAs($outsider)->put($url, ['perawat_1_id' => $first->id,
            'nurse_assignment_revision' => app(VisitNurseAssignments::class)->revision($visit)])->assertForbidden();

        $exam = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $first->id, 'anamnesis' => 'Keluhan']);
        $exam->forceFill(['signed_at' => now()])->save();
        $this->actingAs($user)->put($url, ['perawat_1_id' => $first->id,
            'nurse_assignment_revision' => app(VisitNurseAssignments::class)->revision($visit)])->assertStatus(422);
    }

    public function test_dental_service_accepts_tgm_but_rejects_other_clinic_and_wrong_position(): void
    {
        [$visit, $user, $tgm] = $this->context('gigi');
        $service = app(VisitNurseAssignments::class);
        $service->validateIds($visit->poliklinik_id, $visit->layanan_poli_id, $tgm->id, null);
        $bidanUser = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $bidan = Nakes::create(['kode' => 'NUR-BIDAN', 'nama' => 'Bidan Uji', 'kategori' => 'medis',
            'jabatan' => 'bidan', 'poliklinik_id' => $visit->poliklinik_id,
            'user_id' => $bidanUser->id, 'is_active' => true]);
        $candidateIds = array_column($service->candidates($visit->poliklinik_id), 'id');
        $this->assertContains($tgm->id, $candidateIds);
        $this->assertNotContains($bidan->id, $candidateIds);
        $this->assertNull(app(PerawatClinicResolver::class)->assignedNakes($bidanUser));
        $this->actingAs($user)->put(route('pelayanan.kunjungan.perawat.update', $visit), [
            'perawat_1_id' => $bidan->id, 'nurse_assignment_revision' => $service->revision($visit),
        ])->assertSessionHasErrors('perawat_1_id');
    }

    public function test_assigned_doctor_can_adjust_second_nurse_before_signing(): void
    {
        [$visit, , $first, $second] = $this->context('umum');
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'NUR-DOC-2', 'nama' => 'Dokter Umum', 'kategori' => 'medis',
            'jabatan' => 'dokter', 'poliklinik_id' => $visit->poliklinik_id, 'user_id' => $doctorUser->id, 'is_active' => true]);
        $visit->update(['dokter_id' => $doctor->id, 'status' => 'pemeriksaan']);
        $this->actingAs($doctorUser)->put(route('pelayanan.kunjungan.perawat.update', $visit), [
            'perawat_1_id' => $first->id, 'perawat_2_id' => $second->id,
            'nurse_assignment_revision' => app(VisitNurseAssignments::class)->revision($visit),
        ])->assertSessionHasNoErrors();
        $this->assertSame($second->id, $visit->perawatAssignments()->where('slot', 2)->value('nakes_id'));
    }

    public function test_patient_rme_receives_both_nurse_names(): void
    {
        [$visit, $user, $first, $second] = $this->context('gigi');
        app(VisitNurseAssignments::class)->sync($visit, $first->id, $second->id, $user->id);
        $this->actingAs($user)->get(route('pelayanan.pasien.rekam-medis', $visit->pasien))
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/pasien/rekam-medis')
            ->where('visits.0.nurseAssignments.0.name', 'Perawat Utama')
            ->where('visits.0.nurseAssignments.1.name', 'Perawat Pendamping'));
    }

    public function test_signed_rme_reads_nurses_from_verified_clinical_snapshot(): void
    {
        [$visit, $nurseUser, $first, $second] = $this->context('gigi');
        app(VisitNurseAssignments::class)->sync($visit, $first->id, $second->id, $nurseUser->id);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'NUR-DOCTOR-SNAPSHOT', 'nama' => 'Dokter Penanggung Jawab',
            'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $visit->poliklinik_id,
            'user_id' => $doctorUser->id, 'is_active' => true]);
        $visit->update(['dokter_id' => $doctor->id, 'status' => 'selesai']);
        $examination = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id,
            'anamnesis' => 'Keluhan pasien']);
        $recorder = app(ClinicalNoteRecorder::class);
        $recorder->recordFinal($examination, $recorder->snapshot($visit, $examination), $doctorUser->id);
        $examination->forceFill(['signed_at' => now(), 'signed_by_user_id' => $doctorUser->id])->save();
        $this->assertTrue($recorder->verify($examination->fresh()));

        $this->actingAs($nurseUser)->get(route('pelayanan.pasien.rekam-medis', $visit->pasien))
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('visits.0.nurseAssignments.0.name', 'Perawat Utama')
            ->where('visits.0.nurseAssignments.1.name', 'Perawat Pendamping'));
        $this->get(route('pelayanan.pasien.show', $visit->pasien))
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('clinicalNotes.0.nurses.0', 'Perawat Utama')
            ->where('clinicalNotes.0.nurses.1', 'Perawat Pendamping'));
        $this->get(route('pelayanan.kunjungan.show', $visit))
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('visit.nurseAssignments.0.name', 'Perawat Utama')
            ->where('visit.nurseAssignments.1.name', 'Perawat Pendamping'));
    }
}
