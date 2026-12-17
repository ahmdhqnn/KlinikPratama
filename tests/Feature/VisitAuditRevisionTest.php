<?php

namespace Tests\Feature;

use App\ClinicalAuditRecorder;
use App\Models\Diagnosa;
use App\Models\JadwalDokter;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class VisitAuditRevisionTest extends TestCase
{
    use RefreshDatabase;

    private function context(string $type = 'gigi'): array
    {
        $this->travelTo('2026-10-15 09:00:00');
        $clinic = Poliklinik::create(['kode' => 'R-'.$type, 'nama' => 'Poli revisi', 'jenis' => $type, 'is_active' => true]);
        LayananPoli::seedDefaults($clinic);
        $doctor = Nakes::create(['kode' => 'DR-'.$type, 'nama' => 'Dokter', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'hari' => 'kamis', 'berlaku_mulai' => '2026-10-15', 'jam_mulai' => '08:00', 'jam_selesai' => '16:00', 'is_active' => true]);
        $member = Kepesertaan::factory()->create();
        $patient = Pasien::create(['no_rm' => 'RM-'.$type, 'nama' => $member->nama, 'nik' => $member->nik, 'kepesertaan_id' => $member->id]);
        $this->actingAs(User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id, 'is_active' => true]));

        return [$clinic, $patient, ['pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $clinic->layananPoli()->value('id'), 'dokter_id' => $doctor->id, 'tanggal' => today()->toDateString(), 'jenis_pasien' => 'lama']];
    }

    #[TestWith(['pelayanan.kunjungan.store'])]
    #[TestWith(['pendaftaran.store-pasien-lama'])]
    public function test_dental_estimate_is_optional_and_registration_is_audited(string $route): void
    {
        [$clinic, $patient, $data] = $this->context();
        $date = today()->addWeek()->toDateString();
        $data['tanggal'] = $date;
        $this->post(route($route), [...$data, 'estimated_arrival_time' => '10:30'])->assertSessionHasNoErrors()->assertRedirect();
        $visit = Kunjungan::sole();
        $this->assertStringStartsWith('10:30', $visit->estimated_arrival_time);
        $this->assertNull($visit->arrived_at);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'visit.registered', 'kunjungan_id' => $visit->id, 'outcome' => 'success']);
        $this->get(route('pendaftaran.cetak-antrian', $visit))->assertInertia(fn (Assert $page) => $page->where('ticket.estimatedArrivalTime', '10:30'));
    }

    public function test_today_visit_rejects_reservation_estimate(): void
    {
        [, , $data] = $this->context();
        $this->post(route('pelayanan.kunjungan.store'), [...$data, 'estimated_arrival_time' => '10:30'])
            ->assertSessionHasErrors('estimated_arrival_time');
        $this->assertDatabaseCount('kunjungan', 0);
    }

    #[TestWith(['menunggu', false])]
    #[TestWith(['pemeriksaan', false])]
    #[TestWith(['selesai', true])]
    #[TestWith(['batal', true])]
    public function test_same_day_cross_clinic_depends_on_previous_completion(string $status, bool $allowed): void
    {
        [$clinic, $patient, $data] = $this->context();
        $other = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli umum', 'jenis' => 'umum', 'is_active' => true]);
        Kunjungan::create(['no_kunjungan' => 'PREVIOUS', 'pasien_id' => $patient->id, 'poliklinik_id' => $other->id, 'tanggal' => today(), 'status' => $status, 'jenis_pasien' => 'lama']);
        $response = $this->post(route('pelayanan.kunjungan.store'), $data);
        if ($allowed) {
            $response->assertSessionHasNoErrors();
            $this->assertDatabaseCount('kunjungan', 2);
        } else {
            $response->assertSessionHasErrors('tanggal');
            $this->assertDatabaseCount('kunjungan', 1);
            $this->assertDatabaseMissing('clinical_audit_events', ['action' => 'visit.registered']);
        }
    }

    public function test_future_confirmation_does_not_fabricate_arrival_and_rescheduling_clears_arrival(): void
    {
        [$clinic, $patient, $data] = $this->context();
        $visit = Kunjungan::create([...$data, 'no_kunjungan' => 'FUTURE', 'tanggal' => today()->addWeek(), 'status' => 'menunggu', 'kontrol_pending' => true]);
        $visit->update(['kontrol_pending' => false]);
        $this->assertNull($visit->fresh()->arrived_at);
        $visit->update(['tanggal' => today()]);
        $this->assertTrue($visit->fresh()->arrived_at->equalTo(now()));
        $visit->update(['tanggal' => today()->addWeek()]);
        $this->assertNull($visit->fresh()->arrived_at);
    }

    #[TestWith(['umum', '10:30'])]
    #[TestWith(['gigi', '25:61'])]
    public function test_invalid_estimates_are_rejected(string $type, string $time): void
    {
        [, , $data] = $this->context($type);
        $this->post(route('pelayanan.kunjungan.store'), [...$data, 'estimated_arrival_time' => $time])->assertSessionHasErrors('estimated_arrival_time');
        $this->assertDatabaseCount('kunjungan', 0);
    }

    public function test_reservation_arrival_is_explicit_idempotent_and_scoped(): void
    {
        [$clinic, $patient, $data] = $this->context();
        $visit = Kunjungan::create([...$data, 'no_kunjungan' => 'ARRIVAL', 'tanggal' => today()->addWeek(), 'status' => 'menunggu']);
        $this->post(route('pendaftaran.kunjungan.arrive', $visit))->assertUnprocessable();
        $this->travelTo('2026-10-22 09:30:00');
        $this->withSession(['clinical_last_activity' => now()->timestamp]);
        $this->get(route('pendaftaran.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page->where('links.arrival', route('pendaftaran.kunjungan.arrive', $visit)));
        $this->post(route('pendaftaran.kunjungan.arrive', $visit))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Kedatangan berhasil dicatat.');
        $arrival = $visit->fresh()->arrived_at;
        $this->travel(10)->minutes();
        $this->post(route('pendaftaran.kunjungan.arrive', $visit))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Waktu kedatangan sudah tercatat.');
        $this->assertTrue($visit->fresh()->arrived_at->equalTo($arrival));
        $this->assertSame(1, DB::table('clinical_audit_events')->where('action', 'visit.arrived')->count());
        $other = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Lain', 'jenis' => 'umum', 'is_active' => true]);
        $this->actingAs(User::factory()->create(['role' => 'admin', 'poliklinik_id' => $other->id, 'is_active' => true]));
        $this->post(route('pendaftaran.kunjungan.arrive', $visit))->assertForbidden();
    }

    public function test_arrival_correction_requires_reason_preserves_doctor_timestamps_and_records_previous_value(): void
    {
        [, , $data] = $this->context();
        $visit = Kunjungan::create([...$data, 'no_kunjungan' => 'CORRECTION', 'status' => 'menunggu']);
        $exam = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'status' => 'draft', 'started_at' => now()]);
        $url = route('pendaftaran.kunjungan.arrive', $visit);
        $this->post($url, ['arrival_time' => '08:30'])->assertSessionHasErrors('reason');
        $this->assertSame('09:00', $visit->fresh()->arrived_at->format('H:i'));
        $this->post($url, ['arrival_time' => '08:30', 'reason' => 'Input susulan'])
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Waktu kedatangan berhasil disesuaikan.');
        $this->assertSame('08:30', $visit->fresh()->arrived_at->format('H:i'));
        $this->assertTrue($exam->fresh()->started_at->equalTo(now()));
        $this->assertNull($exam->fresh()->signed_at);
        $event = DB::table('clinical_audit_events')->where('action', 'visit.arrival_corrected')->sole();
        $metadata = json_decode($event->metadata, true);
        $this->assertStringContainsString('09:00:00+07:00', $metadata['previous']);
        $this->assertStringContainsString('08:30:00+07:00', $metadata['current']);
        $this->assertSame('Input susulan', $metadata['reason']);
        $this->post($url, ['arrival_time' => '08:30', 'reason' => 'Input yang sama'])
            ->assertSessionHas('success', 'Waktu kedatangan tidak berubah.');
        $this->assertSame(1, DB::table('clinical_audit_events')->where('action', 'visit.arrival_corrected')->count());
        $this->post($url, ['arrival_time' => '10:00', 'reason' => 'Tidak valid'])->assertSessionHasErrors('arrival_time');
        $this->assertSame('08:30', $visit->fresh()->arrived_at->format('H:i'));
    }

    public function test_denied_admin_clinical_write_has_one_correlated_assistance_event(): void
    {
        [, , $data] = $this->context();
        $visit = Kunjungan::create([...$data, 'no_kunjungan' => 'DENIED', 'status' => 'menunggu']);
        $this->post(route('pelayanan.screening.store', $visit), [])->assertForbidden();
        $events = DB::table('clinical_audit_events')->whereIn('action', ['access.denied', 'admin_assistance.attempt_rejected'])->get();
        $this->assertCount(2, $events);
        $this->assertCount(1, $events->pluck('request_id')->unique());
        $this->assertSame([$visit->id], $events->pluck('kunjungan_id')->unique()->all());
        $this->assertSame(['denied'], $events->pluck('outcome')->unique()->all());
    }

    #[TestWith(['pelayanan.kunjungan.update'])]
    #[TestWith(['pendaftaran.update-kunjungan'])]
    public function test_estimated_time_can_be_changed_and_cleared_without_overwriting_arrival(string $route): void
    {
        [$clinic, , $data] = $this->context();
        $date = today()->addWeek()->toDateString();
        $data['tanggal'] = $date;
        $visit = Kunjungan::create([...$data, 'no_kunjungan' => 'EDIT', 'status' => 'menunggu', 'estimated_arrival_time' => '10:30']);
        $arrival = $visit->arrived_at;
        $this->travel(10)->minutes();
        $this->put(route($route, $visit), [...$data, 'estimated_arrival_time' => '11:00'])->assertSessionHasNoErrors();
        $this->assertStringStartsWith('11:00', $visit->fresh()->estimated_arrival_time);
        $this->put(route($route, $visit), [...$data, 'estimated_arrival_time' => ''])->assertSessionHasNoErrors();
        $this->assertNull($visit->fresh()->estimated_arrival_time);
        $this->assertSame($arrival, $visit->fresh()->arrived_at);
        $this->assertSame(2, DB::table('clinical_audit_events')->where('action', 'visit.updated')->count());
    }

    public function test_audit_redacts_nested_credentials_and_correlates_request_events(): void
    {
        $request = Request::create('/audit');
        $audit = app(ClinicalAuditRecorder::class);
        $audit->record($request, 'test.first', metadata: ['password' => 'secret-value', 'nested' => ['access_token' => 'secret-token'], 'signature' => 'raw-image', 'signature_sha256' => hash('sha256', 'synthetic-signature'), 'count' => 2]);
        $audit->record($request, 'test.second');
        $events = DB::table('clinical_audit_events')->orderBy('id')->get();
        $this->assertSame($events[0]->request_id, $events[1]->request_id);
        $metadata = json_decode($events[0]->metadata, true);
        $this->assertSame('[REDACTED]', $metadata['password']);
        $this->assertSame('[REDACTED]', $metadata['nested']['access_token']);
        $this->assertSame(2, $metadata['count']);
        $this->assertSame('[REDACTED]', $metadata['signature']);
        $this->assertSame(hash('sha256', 'synthetic-signature'), $metadata['signature_sha256']);
    }

    public function test_schedule_calendar_changes_are_audited_and_failed_audit_rolls_back_mutation(): void
    {
        [$clinic, , $data] = $this->context();
        $this->actingAs(User::factory()->create(['role' => 'super_admin', 'is_active' => true]));
        $scheduleData = ['dokter_id' => $data['dokter_id'], 'poliklinik_id' => $clinic->id, 'hari' => 'senin', 'berlaku_mulai' => today()->toDateString()];
        $this->post(route('pendaftaran.store-jadwal-praktik'), $scheduleData)->assertSessionHasNoErrors();
        $schedule = JadwalDokter::where('hari', 'senin')->sole();
        $this->put(route('pendaftaran.update-jadwal-praktik', $schedule), [...$scheduleData, 'hari' => 'selasa'])->assertSessionHasNoErrors();
        $this->delete(route('pendaftaran.destroy-jadwal-praktik', $schedule))->assertSessionHasNoErrors();
        $this->post(route('pendaftaran.jadwal-praktik.asn'), $scheduleData)->assertSessionHasNoErrors();
        $holiday = ['tanggal' => today()->addDay()->toDateString(), 'nama' => 'Libur uji', 'jenis' => 'instansi'];
        $this->post(route('pendaftaran.jadwal-praktik.libur.store'), $holiday)->assertSessionHasNoErrors();
        $this->delete(route('pendaftaran.jadwal-praktik.libur.destroy', DB::table('hari_libur_praktik')->where('tanggal', $holiday['tanggal'])->value('id')))->assertSessionHasNoErrors();
        $this->post(route('pendaftaran.jadwal-praktik.pengecualian.store'), [...$scheduleData, 'tanggal' => today()->toDateString(), 'is_active' => false, 'alasan' => 'Penugasan'])->assertSessionHasNoErrors();
        $this->delete(route('pendaftaran.jadwal-praktik.pengecualian.destroy', DB::table('jadwal_khusus_dokter')->sole()->id))->assertSessionHasNoErrors();
        foreach (['practice_schedule.created', 'practice_schedule.updated', 'practice_schedule.deleted', 'practice_schedule.template_applied', 'practice_holiday.saved', 'practice_holiday.deleted', 'practice_exception.saved', 'practice_exception.deleted'] as $action) {
            $this->assertDatabaseHas('clinical_audit_events', ['action' => $action, 'outcome' => 'success']);
        }
        $this->mock(ClinicalAuditRecorder::class)->shouldReceive('record')->once()->andThrow(new \RuntimeException('Audit unavailable'));
        $this->post(route('pendaftaran.jadwal-praktik.libur.store'), $holiday)->assertStatus(500);
        $this->assertDatabaseMissing('hari_libur_praktik', ['tanggal' => $holiday['tanggal']]);
    }

    public function test_diagnosis_report_excludes_unfinished_and_cancelled_records(): void
    {
        [$clinic, , $data] = $this->context();
        foreach (['final', 'draft', 'cancelled'] as $kind) {
            for ($index = 0; $index < 5; $index++) {
                $patient = Pasien::create(['no_rm' => $kind.$index, 'nama' => 'Pasien sintetis']);
                $visit = Kunjungan::create([...$data, 'pasien_id' => $patient->id, 'no_kunjungan' => $kind.$index, 'status' => $kind === 'cancelled' ? 'batal' : ($kind === 'draft' ? 'pemeriksaan' : 'selesai')]);
                $exam = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'status' => $kind === 'draft' ? 'draft' : 'selesai']);
                Diagnosa::create(['pemeriksaan_id' => $exam->id, 'kode_icd10' => $kind, 'nama_diagnosa' => $kind, 'jenis' => 'utama']);
            }
        }
        $this->get(route('pendaftaran.laporan-top-diagnosa'))->assertInertia(fn (Assert $page) => $page->has('diagnoses.data', 1)->where('diagnoses.data.0.code', 'final')->where('diagnoses.data.0.count', 5));
    }

    public function test_aggregate_keeps_same_named_clinics_separate_and_invalid_export_is_not_success(): void
    {
        [$clinic, $patient, $data] = $this->context();
        $other = Poliklinik::create(['kode' => 'OTHER', 'nama' => $clinic->nama, 'jenis' => 'umum', 'is_active' => true]);
        foreach ([$clinic, $other] as $index => $target) {
            Kunjungan::create([...$data, 'no_kunjungan' => 'REPORT-'.$index, 'poliklinik_id' => $target->id, 'status' => 'selesai']);
        }
        $this->actingAs(User::factory()->create(['role' => 'super_admin', 'is_active' => true]));
        $this->get(route('laporan.kunjungan'))->assertInertia(fn (Assert $page) => $page->has('rows', 2)->where('rows.0.total', 1)->where('rows.1.total', 1));
        $this->get(route('laporan.kunjungan.export', ['dari' => 'invalid']))->assertSessionHasErrors();
        $this->assertDatabaseMissing('clinical_audit_events', ['action' => 'aggregate_report.export']);
    }
}
