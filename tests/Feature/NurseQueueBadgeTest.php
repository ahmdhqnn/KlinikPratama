<?php

namespace Tests\Feature;

use App\Models\JadwalDokter;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\ProcedureSignatureSession;
use App\Models\Screening;
use App\Models\TindakanKunjungan;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class NurseQueueBadgeTest extends TestCase
{
    use RefreshDatabase;

    #[TestWith(['umum', 'perawat'])]
    #[TestWith(['gigi', 'terapis_gigi'])]
    public function test_nurse_dashboard_schedule_and_shared_badges_follow_the_assigned_clinic(string $type, string $position): void
    {
        $this->travelTo('2026-10-26 09:00:00');
        $user = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'OWN', 'nama' => 'Poli '.ucfirst($type), 'jenis' => $type, 'is_active' => true]);
        $otherType = $type === 'umum' ? 'gigi' : 'umum';
        $otherClinic = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli '.ucfirst($otherType), 'jenis' => $otherType, 'is_active' => true]);
        Nakes::create(['kode' => 'NURSE', 'nama' => 'Perawat Uji', 'kategori' => 'medis', 'jabatan' => $position, 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DOCTOR', 'nama' => 'Dokter Poli', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        foreach ([$clinic, $otherClinic] as $scheduledClinic) {
            JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $scheduledClinic->id, 'hari' => 'senin', 'jam_mulai' => '08:00', 'jam_selesai' => '12:00', 'is_active' => true]);
        }
        $patient = Pasien::create(['no_rm' => 'RM-QUEUE', 'nama' => 'Pasien Uji']);
        $visit = function (string $number, Poliklinik $targetClinic, string $status, string $date) use ($patient): Kunjungan {
            return Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $targetClinic->id, 'tanggal' => $date, 'status' => $status]);
        };
        $waiting = $visit('OWN-WAIT', $clinic, 'menunggu', today()->toDateString());
        $visit('OLD-WAIT', $clinic, 'menunggu', today()->subDay()->toDateString());
        $progress = $visit('OWN-PROGRESS', $clinic, 'screening', today()->toDateString());
        Screening::create(['kunjungan_id' => $progress->id, 'started_at' => now()]);
        $submitted = $visit('OWN-SUBMITTED', $clinic, 'screening', today()->toDateString());
        Screening::create(['kunjungan_id' => $submitted->id, 'submitted_at' => now()]);
        $visit('OTHER-WAIT', $otherClinic, 'menunggu', today()->toDateString());
        $treatmentVisit = $visit('OWN-TREATMENT', $clinic, 'tindakan', today()->toDateString());
        Screening::create(['kunjungan_id' => $treatmentVisit->id, 'kesimpulan_triase' => 'merah', 'submitted_at' => now()]);
        Pemeriksaan::create(['kunjungan_id' => $treatmentVisit->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        $treatment = TindakanKunjungan::create(['kunjungan_id' => $treatmentVisit->id, 'nama_tindakan_manual' => 'Tindakan Uji', 'execution_role' => 'perawat', 'execution_status' => 'pending']);
        $foreignTreatment = $visit('OTHER-TREATMENT', $otherClinic, 'tindakan', today()->toDateString());
        Pemeriksaan::create(['kunjungan_id' => $foreignTreatment->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        TindakanKunjungan::create(['kunjungan_id' => $foreignTreatment->id, 'nama_tindakan_manual' => 'Tindakan Lain', 'execution_role' => 'perawat', 'execution_status' => 'pending']);

        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $this->actingAs($admin)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('adminQueues.assessment', 4)->where('adminQueues.treatments', 2)
            ->where('adminQueues.examinations', 0)->where('adminQueues.handovers', 0)
            ->where('nurseQueues', null));
        $this->actingAs($user)->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('adminQueues', null)
            ->where('nurseQueues.assessment', 3)->where('nurseQueues.treatments', 1)
            ->has('nurseQueues.notifications', 3)
            ->where('nurseQueues.notifications.0.url', route('pelayanan.screening.show', $progress))
            ->where('nurseQueues.notifications.1.key', 'assessment:'.$waiting->id)
            ->where('nurseQueues.notifications.1.url', route('pelayanan.screening.index', ['search' => $waiting->no_kunjungan]))
            ->where('stats.menunggu_ttv', 3)->where('stats.menunggu_tindakan', 1)
            ->where('stats.triase_darurat', 1)
            ->where('visits.total', 4)->has('visits.data', 3)->where('visits.lastPage', 2)
            ->where('visits.data.0.number', $waiting->no_kunjungan)
            ->where('visits.data.0.actionType', 'screening')
            ->where('visits.data.1.actionLabel', 'Lanjutkan pengkajian')
            ->where('visits.data.2.actionType', 'procedure')
            ->where('visits.data.2.actionUrl', route('pelayanan.tindakan.show', $treatmentVisit).'#pelaksanaan-tindakan')
            ->where('clinicName', $clinic->nama)->has('schedules', 1)->where('schedules.0.clinic', $clinic->nama)->where('schedules.0.doctor', 'Dokter Poli'));
        $this->get(route('pelayanan.screening.index'))->assertInertia(fn (Assert $page) => $page
            ->where('nurseQueues.assessment', 3)->where('nurseQueues.treatments', 1)
            ->where('todayVisits.total', 2)->where('visits.total', 5));
        $this->get(route('pelayanan.tindakan.index'))->assertInertia(fn (Assert $page) => $page
            ->where('nurseQueues.assessment', 3)->where('nurseQueues.treatments', 1)
            ->where('todayVisits.total', 1)->where('todayVisits.data.0.number', 'OWN-TREATMENT'));

        $waiting->update(['status' => 'pemeriksaan']);
        $treatment->update(['execution_status' => 'completed']);
        $treatmentVisit->update(['status' => 'selesai']);
        $this->actingAs($admin)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('adminQueues.assessment', 3)->where('adminQueues.treatments', 1));
        $this->actingAs($user);
        $this->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('nurseQueues.assessment', 2)->where('nurseQueues.treatments', 0)
            ->has('nurseQueues.notifications', 2)
            ->where('stats.menunggu_ttv', 2)->where('stats.menunggu_tindakan', 0)
            ->where('stats.triase_darurat', 0)
            ->where('visits.total', 4)
            ->where('visits.data.0.number', 'OWN-PROGRESS')
            ->where('visits.data.0.actionType', 'screening')
            ->where('visits.data.1.actionType', 'detail')
            ->where('visits.data.1.actionUrl', route('pelayanan.kunjungan.show', $treatmentVisit)));
        $this->get(route('pelayanan.screening.index'))->assertInertia(fn (Assert $page) => $page
            ->where('nurseQueues.assessment', 2)->where('todayVisits.total', 1)->where('visits.total', 5));
        $this->get(route('pelayanan.tindakan.index'))->assertInertia(fn (Assert $page) => $page
            ->where('todayVisits.total', 0)->where('stats.todayCompleted', 1)
            ->where('visits.data.0.completedCount', 1));

        DB::table('jadwal_khusus_dokter')->insert(['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today()->toDateString(), 'is_active' => false, 'alasan' => 'Dokter berhalangan']);
        $this->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page->has('schedules', 0));
    }

    public function test_admin_badges_count_waiting_examinations_and_pending_pharmacy_handovers(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'QUEUE', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-ADMIN', 'nama' => 'Pasien Uji']);
        $doctor = Nakes::create(['kode' => 'DOCTOR', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        $visit = fn (string $number, string $status, string $date) => Kunjungan::create([
            'no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id,
            'tanggal' => $date, 'status' => $status,
        ]);
        $waiting = $visit('WAIT', 'pemeriksaan', today()->toDateString());
        $visit('OLD-WAIT', 'pemeriksaan', today()->subDay()->toDateString());
        $started = $visit('STARTED', 'pemeriksaan', today()->toDateString());
        Pemeriksaan::create(['kunjungan_id' => $started->id, 'dokter_id' => $doctor->id]);
        $pharmacy = $visit('PHARMACY', 'farmasi', today()->subDay()->toDateString());
        $visit('FINISHED', 'selesai', today()->toDateString());

        $this->actingAs($admin)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('adminQueues.examinations', 2)->where('adminQueues.handovers', 1));
        Pemeriksaan::create(['kunjungan_id' => $waiting->id, 'dokter_id' => $doctor->id]);
        $pharmacy->update(['status' => 'selesai']);
        $this->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('adminQueues.examinations', 1)->where('adminQueues.handovers', 0));
    }

    public function test_nurse_and_admin_assessment_badges_include_overdue_visits_but_exclude_future_reservations(): void
    {
        $this->travelTo('2026-10-26 09:00:00');
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'ASSESSMENT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        Nakes::create(['kode' => 'ASSESSMENT-NURSE', 'nama' => 'Perawat Uji', 'kategori' => 'medis', 'jabatan' => 'perawat', 'user_id' => $nurse->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-ASSESSMENT', 'nama' => 'Pasien Uji']);

        foreach ([
            ['OVERDUE-1', today()->subDay()],
            ['OVERDUE-2', today()],
            ['FUTURE', today()->addDay()],
        ] as [$number, $date]) {
            Kunjungan::create([
                'no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id,
                'tanggal' => $date, 'status' => 'menunggu',
            ]);
        }

        $this->actingAs($admin)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('adminQueues.assessment', 2));
        $this->actingAs($nurse)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('nurseQueues.assessment', 2));
    }

    public function test_doctor_badge_includes_assigned_overdue_examinations_but_excludes_future_visits(): void
    {
        $this->travelTo('2026-10-26 09:00:00');
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'EXAM-DOCTOR', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $doctorUser->id, 'is_active' => true]);
        $otherDoctor = Nakes::create(['kode' => 'OTHER-DOCTOR', 'nama' => 'Dokter Lain', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'EXAM-CLINIC', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-EXAM-QUEUE', 'nama' => 'Pasien Uji']);

        foreach ([
            ['OVERDUE-EXAM', $doctor->id, today()->subDay()],
            ['TODAY-EXAM', $doctor->id, today()],
            ['FUTURE-EXAM', $doctor->id, today()->addDay()],
            ['OTHER-DOCTOR-EXAM', $otherDoctor->id, today()->subDay()],
        ] as [$number, $doctorId, $date]) {
            Kunjungan::create([
                'no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id,
                'dokter_id' => $doctorId, 'tanggal' => $date, 'status' => 'pemeriksaan',
            ]);
        }

        $this->actingAs($doctorUser)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('doctorQueues.examinations', 2));
    }

    public function test_unassigned_nurse_can_open_profile_without_leaking_another_clinics_badges(): void
    {
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);

        $this->actingAs($nurse)->get(route('profile.show'))->assertInertia(fn (Assert $page) => $page
            ->where('nurseQueues.assessment', 0)->where('nurseQueues.treatments', 0));
        $this->get(route('perawat.dashboard'))->assertForbidden();
    }

    #[TestWith(['umum', 'perawat'])]
    #[TestWith(['gigi', 'terapis_gigi'])]
    public function test_started_examination_is_visible_without_nursing_action_until_treatment_handoff(string $type, string $position): void
    {
        $this->travelTo('2026-10-29 09:00:00');
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'OWN', 'nama' => 'Poli '.ucfirst($type), 'jenis' => $type, 'is_active' => true]);
        $otherClinic = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli Lain', 'jenis' => $type === 'umum' ? 'gigi' : 'umum', 'is_active' => true]);
        Nakes::create(['kode' => 'NURSE', 'nama' => 'Perawat Uji', 'kategori' => 'medis', 'jabatan' => $position, 'user_id' => $nurse->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DOCTOR', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-TRANSITION', 'nama' => 'Pasien Transisi']);
        $visit = Kunjungan::create(['no_kunjungan' => 'OWN-EXAM', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'dokter_id' => $doctor->id, 'tanggal' => today(), 'status' => 'pemeriksaan']);
        Screening::create(['kunjungan_id' => $visit->id, 'submitted_at' => now()]);
        Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'status' => 'draft', 'started_at' => now()]);
        $foreignVisit = Kunjungan::create(['no_kunjungan' => 'OTHER-EXAM', 'pasien_id' => $patient->id, 'poliklinik_id' => $otherClinic->id, 'dokter_id' => $doctor->id, 'tanggal' => today(), 'status' => 'pemeriksaan']);
        Pemeriksaan::create(['kunjungan_id' => $foreignVisit->id, 'dokter_id' => $doctor->id, 'status' => 'draft', 'started_at' => now()]);

        $this->actingAs($nurse)->get(route('pelayanan.screening.index'))->assertInertia(fn (Assert $page) => $page
            ->where('todayVisits.total', 0)->where('visits.data.0.status', 'pemeriksaan')
            ->where('visits.data.0.examinationStarted', true));
        $this->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('visits.total', 1)->where('visits.data.0.examinationStarted', true)
            ->where('visits.data.0.actionType', 'detail')
            ->where('visits.data.0.actionUrl', route('pelayanan.kunjungan.show', $visit)));
        $this->get(route('pelayanan.tindakan.index'))->assertInertia(fn (Assert $page) => $page
            ->where('todayVisits.total', 0)->where('visits.data.0.status', 'pemeriksaan')
            ->where('visits.data.0.url', null)->where('visits.data.0.pendingCount', 0)
            ->where('stats.todayTotal', 1)->where('stats.todayPending', 0)->where('stats.todayCompleted', 0)
            ->where('nurseQueues.treatments', 0));

        $treatment = TindakanKunjungan::create(['kunjungan_id' => $visit->id, 'nama_tindakan_manual' => 'Tindakan Uji', 'execution_role' => 'perawat', 'execution_status' => 'pending']);
        $this->post(route('pelayanan.tindakan.complete', [$visit, $treatment]), ['execution_result' => 'Belum dilakukan'])->assertStatus(422);
        $this->get(route('pelayanan.tindakan.index'))->assertInertia(fn (Assert $page) => $page
            ->where('todayVisits.total', 0)->where('visits.data.0.url', null)->where('visits.data.0.pendingCount', 0)
            ->where('stats.todayPending', 0)->where('nurseQueues.treatments', 0));

        $visit->update(['status' => 'tindakan']);
        $visit->pemeriksaan()->update(['signed_at' => now(), 'status' => 'selesai']);
        $visit->update(['tindakan_started_at' => now()]);
        $this->get(route('pelayanan.tindakan.index'))->assertInertia(fn (Assert $page) => $page
            ->where('todayVisits.data.0.url', route('pelayanan.tindakan.show', $visit))
            ->where('todayVisits.data.0.pendingCount', 1)->where('stats.todayPending', 1)
            ->where('nurseQueues.treatments', 1));
        $this->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('visits.total', 1)->where('visits.data.0.actionType', 'procedure')
            ->where('visits.data.0.treatmentStarted', true)
            ->where('visits.data.0.actionLabel', 'Lanjutkan tindakan'));

        $treatment->update(['execution_status' => 'completed']);
        foreach (['farmasi', 'selesai'] as $status) {
            $visit->update(['status' => $status]);
            $this->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page
                ->where('visits.total', 1)->where('visits.data.0.status', $status)
                ->where('visits.data.0.actionType', 'detail')
                ->where('visits.data.0.actionUrl', route('pelayanan.kunjungan.show', $visit))
                ->where('nurseQueues.treatments', 0));
        }
    }

    public function test_nurse_shared_confirmations_include_signed_consent_witness_and_assigned_treatments(): void
    {
        $this->travelTo('2026-11-28 10:00:00');
        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter', 'is_active' => true, 'signing_pin_hash' => bcrypt('123456')]);
        $clinic = Poliklinik::create(['kode' => 'PU-NOTIF', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        Nakes::create(['kode' => 'NRS-NOTIF', 'nama' => 'Ns. Uji', 'kategori' => 'medis', 'jabatan' => 'perawat', 'user_id' => $nurse->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DOC-NOTIF', 'nama' => 'dr. Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $doctorUser->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-NOTIF', 'nama' => 'Pasien Konfirmasi']);

        $visit = Kunjungan::create(['no_kunjungan' => 'KNJ-NOTIF-1', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'dokter_id' => $doctor->id, 'tanggal' => today(), 'status' => 'pemeriksaan']);
        Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'status' => 'draft', 'started_at' => now()]);
        $procedure = TindakanKunjungan::create(['kunjungan_id' => $visit->id, 'nama_tindakan_manual' => 'Nebulisasi Bronkodilator', 'execution_role' => 'perawat', 'execution_status' => 'pending']);

        $session = new ProcedureSignatureSession;
        $session->forceFill([
            'procedure_id' => $procedure->id,
            'doctor_id' => $doctorUser->id,
            'token_hash' => hash('sha256', 'token-notif'),
            'credentials' => ['pair_code_hash' => bcrypt('123456')],
            'expires_at' => now()->addMinutes(5),
            'signed_at' => now()->subDay(),
            'snapshot' => [
                'patient' => 'Pasien Konfirmasi',
                'medical_record_number' => 'RM-NOTIF',
                'plan' => ['name' => 'Nebulisasi Bronkodilator', 'quantity' => 1, 'tooth' => null, 'code' => null],
                'decision' => 'accepted',
                'signer_name' => 'Pasien Konfirmasi',
                'explanation' => [],
                'reason' => null,
            ],
        ])->save();

        $this->actingAs($doctorUser)->get(route('pelayanan.pemeriksaan.show', $visit))
            ->assertInertia(fn (Assert $page) => $page->where('auth.user.hasSigningPin', true));

        $this->actingAs($nurse)->get(route('pelayanan.screening.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('nurseQueues.witnesses', 1)
                ->has('nurseQueues.confirmations', 1)
                ->where('nurseQueues.confirmations.0.key', 'witness:'.$session->id)
                ->where('nurseQueues.confirmations.0.actionLabel', 'Konfirmasi saksi'));
        $this->get(route('perawat.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->has('signatureWitnessQueue', 1)
            ->where('nurseQueues.witnesses', 1));

        $session->forceFill(['cancelled_at' => now()])->save();
        $visit->pemeriksaan()->update(['signed_at' => now(), 'status' => 'selesai']);
        $visit->update(['status' => 'tindakan']);

        $this->actingAs($nurse)->get(route('pelayanan.screening.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('nurseQueues.witnesses', 0)
                ->where('nurseQueues.treatments', 1)
                ->has('nurseQueues.confirmations', 1)
                ->where('nurseQueues.confirmations.0.key', 'treatment:'.$visit->id)
                ->where('nurseQueues.confirmations.0.actionLabel', 'Buka tindakan'));
    }
}
