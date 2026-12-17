<?php

namespace Tests\Feature;

use App\Models\JadwalDokter;
use App\Models\KlinikSetting;
use App\Models\Nakes;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class DentalScheduleAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_nurse_reads_assigned_schedule_and_admin_can_manage_it(): void
    {
        $this->freezeTime();
        [$nurse, $clinic, $doctor] = $this->dentalContext();
        $otherClinic = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        JadwalDokter::create($this->scheduleData($doctor, $otherClinic));

        $this->actingAs($nurse)->get(route('pendaftaran.jadwal-praktik', ['poliklinik_id' => $otherClinic->id]))
            ->assertInertia(fn (Assert $page) => $page
                ->where('canManage', false)->where('canManageHolidays', false)->where('canSelectClinic', false)
                ->where('filters.poliklinikId', $clinic->id)->has('clinics', 1)->has('schedules.data', 0)
                ->has('doctors', 0));
        $this->actingAs(User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id, 'is_active' => true]));
        $this->post(route('pendaftaran.store-jadwal-praktik'), $this->scheduleData($doctor, $clinic))
            ->assertRedirect()->assertSessionHasNoErrors();
        $schedule = JadwalDokter::where('poliklinik_id', $clinic->id)->firstOrFail();
        $this->assertDatabaseHas('jadwal_dokter', ['id' => $schedule->id, 'poliklinik_id' => $clinic->id, 'hari' => 'senin']);

        $this->put(route('pendaftaran.update-jadwal-praktik', $schedule), [...$this->scheduleData($doctor, $clinic), 'hari' => 'selasa'])
            ->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('jadwal_dokter', ['id' => $schedule->id, 'hari' => 'selasa']);
        $this->delete(route('pendaftaran.destroy-jadwal-praktik', $schedule))->assertRedirect();
        $this->assertDatabaseMissing('jadwal_dokter', ['id' => $schedule->id]);
        $this->assertDatabaseCount('jadwal_dokter', 1);
    }

    public function test_dental_nurse_cannot_create_move_update_or_delete_another_clinics_schedule(): void
    {
        $this->freezeTime();
        [$nurse, $clinic, $doctor] = $this->dentalContext();
        $otherClinic = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli Gigi Lain', 'jenis' => 'gigi', 'is_active' => true]);
        $foreignSchedule = JadwalDokter::create($this->scheduleData($doctor, $otherClinic));
        $ownSchedule = JadwalDokter::create($this->scheduleData($doctor, $clinic));

        $this->actingAs($nurse)->post(route('pendaftaran.store-jadwal-praktik'), $this->scheduleData($doctor, $otherClinic))->assertForbidden();
        $this->put(route('pendaftaran.update-jadwal-praktik', $foreignSchedule), $this->scheduleData($doctor, $clinic))->assertForbidden();
        $this->put(route('pendaftaran.update-jadwal-praktik', $ownSchedule), $this->scheduleData($doctor, $otherClinic))->assertForbidden();
        $this->delete(route('pendaftaran.destroy-jadwal-praktik', $foreignSchedule))->assertForbidden();
        $this->post(route('pendaftaran.jadwal-praktik.asn'), ['dokter_id' => $doctor->id, 'poliklinik_id' => $otherClinic->id])->assertForbidden();

        $this->assertDatabaseCount('jadwal_dokter', 2);
        $this->assertDatabaseHas('jadwal_dokter', ['id' => $ownSchedule->id, 'poliklinik_id' => $clinic->id]);
        $this->assertDatabaseHas('jadwal_dokter', ['id' => $foreignSchedule->id, 'poliklinik_id' => $otherClinic->id]);
    }

    public function test_admin_manages_asn_and_local_exceptions_and_nurse_cannot_change_holidays(): void
    {
        $this->freezeTime();
        [$nurse, $clinic, $doctor] = $this->dentalContext();
        $data = ['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id];
        $holidayDate = today()->addWeek();
        while (DB::table('hari_libur_praktik')->whereDate('tanggal', $holidayDate->toDateString())->exists()) {
            $holidayDate->addDay();
        }
        $date = $holidayDate->toDateString();
        $holidayId = DB::table('hari_libur_praktik')->insertGetId(['tanggal' => $date, 'nama' => 'Libur instansi', 'jenis' => 'instansi', 'created_at' => now(), 'updated_at' => now()]);

        $this->actingAs(User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id, 'is_active' => true]))->post(route('pendaftaran.jadwal-praktik.asn'), $data)->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseCount('jadwal_dokter', 4);
        $this->post(route('pendaftaran.jadwal-praktik.pengecualian.store'), [...$data, 'tanggal' => $date, 'is_active' => false, 'alasan' => 'Dokter berhalangan'])
            ->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('jadwal_khusus_dokter', [...$data, 'tanggal' => $date, 'is_active' => false, 'jam_mulai' => null, 'jam_selesai' => null]);
        $exceptionId = DB::table('jadwal_khusus_dokter')->value('id');
        $this->delete(route('pendaftaran.jadwal-praktik.pengecualian.destroy', $exceptionId))->assertRedirect();
        $this->assertDatabaseMissing('jadwal_khusus_dokter', ['id' => $exceptionId]);
        $this->actingAs($nurse)->post(route('pendaftaran.jadwal-praktik.libur.store'), ['tanggal' => $date, 'nama' => 'Diubah', 'jenis' => 'instansi'])->assertForbidden();
        $this->delete(route('pendaftaran.jadwal-praktik.libur.destroy', $holidayId))->assertForbidden();
        $this->assertDatabaseHas('hari_libur_praktik', ['id' => $holidayId, 'nama' => 'Libur instansi']);
    }

    public function test_dental_nurse_cannot_change_exceptions_outside_assigned_clinic(): void
    {
        $this->freezeTime();
        [$nurse, $clinic, $doctor] = $this->dentalContext();
        $otherClinic = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $data = ['dokter_id' => $doctor->id, 'poliklinik_id' => $otherClinic->id, 'tanggal' => today()->addWeek()->toDateString(), 'is_active' => false, 'alasan' => 'Tutup'];
        $exceptionId = DB::table('jadwal_khusus_dokter')->insertGetId([...$data, 'created_at' => now(), 'updated_at' => now()]);

        $this->actingAs($nurse)->post(route('pendaftaran.jadwal-praktik.pengecualian.store'), $data)->assertForbidden();
        $this->delete(route('pendaftaran.jadwal-praktik.pengecualian.destroy', $exceptionId))->assertForbidden();
        $this->assertDatabaseHas('jadwal_khusus_dokter', ['id' => $exceptionId, 'poliklinik_id' => $otherClinic->id]);
    }

    public function test_general_nurse_can_view_only_assigned_clinic_and_cannot_write(): void
    {
        $this->freezeTime();
        $user = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        Nakes::create(['kode' => 'STAFF', 'nama' => 'Petugas Umum', 'kategori' => 'medis', 'jabatan' => 'perawat', 'poliklinik_id' => $clinic->id, 'user_id' => $user->id, 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DOCTOR', 'nama' => 'Dokter Umum', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        $data = $this->scheduleData($doctor, $clinic);
        $schedule = JadwalDokter::create($data);
        $otherClinic = Poliklinik::create(['kode' => 'GIGI', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $foreignSchedule = JadwalDokter::create($this->scheduleData($doctor, $otherClinic));

        $this->actingAs($user)->get(route('pendaftaran.jadwal-praktik', ['poliklinik_id' => $otherClinic->id]))->assertInertia(fn (Assert $page) => $page
            ->where('canManage', false)->where('canManageHolidays', false)->where('canSelectClinic', false)
            ->where('filters.poliklinikId', $clinic->id)->has('schedules.data', 1));
        $this->post(route('pendaftaran.store-jadwal-praktik'), [...$data, 'hari' => 'selasa'])->assertForbidden();
        $this->put(route('pendaftaran.update-jadwal-praktik', $schedule), [...$data, 'hari' => 'rabu'])->assertForbidden();
        $this->delete(route('pendaftaran.destroy-jadwal-praktik', $schedule))->assertForbidden();
        $this->post(route('pendaftaran.store-jadwal-praktik'), $this->scheduleData($doctor, $otherClinic))->assertForbidden();
        $this->put(route('pendaftaran.update-jadwal-praktik', $foreignSchedule), $data)->assertForbidden();
        $this->delete(route('pendaftaran.destroy-jadwal-praktik', $foreignSchedule))->assertForbidden();
        $this->post(route('pendaftaran.jadwal-praktik.asn'), ['dokter_id' => $doctor->id, 'poliklinik_id' => $otherClinic->id])->assertForbidden();
        $this->post(route('pendaftaran.jadwal-praktik.pengecualian.store'), [
            'dokter_id' => $doctor->id, 'poliklinik_id' => $otherClinic->id, 'tanggal' => today()->addWeek()->toDateString(),
            'is_active' => false, 'alasan' => 'Tidak sah',
        ])->assertForbidden();
        $this->post(route('pendaftaran.jadwal-praktik.libur.store'), ['tanggal' => today()->addWeek()->toDateString(), 'nama' => 'Libur', 'jenis' => 'instansi'])->assertForbidden();
    }

    public function test_doctor_can_view_and_filter_practice_schedules_with_read_only_access(): void
    {
        $this->freezeTime();
        $user = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DR-1', 'nama' => 'Dokter Sendiri', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $other = Nakes::create(['kode' => 'DR-2', 'nama' => 'Dokter Lain', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        JadwalDokter::create($this->scheduleData($doctor, $clinic));
        JadwalDokter::create($this->scheduleData($other, $clinic));

        $this->actingAs($user)->get(route('pendaftaran.jadwal-praktik', ['dokter_id' => $other->id]))->assertInertia(fn (Assert $page) => $page
            ->where('filters.dokterId', $other->id)->has('doctors', 2)->has('schedules.data', 1)
            ->where('canManage', false)->where('canManageHolidays', false)
            ->where('schedules.data.0.doctorId', $other->id));
        $this->get(route('pendaftaran.jadwal-praktik'))->assertInertia(fn (Assert $page) => $page->has('schedules.data', 2));
        $this->post(route('pendaftaran.store-jadwal-praktik'), $this->scheduleData($other, $clinic))->assertForbidden();
        $this->post(route('pendaftaran.jadwal-praktik.libur.store'), ['tanggal' => today()->addWeek()->toDateString(), 'nama' => 'Libur', 'jenis' => 'instansi'])->assertForbidden();
        $this->get(route('pendaftaran.dashboard'))->assertForbidden();
    }

    public function test_super_admin_clinic_filter_applies_to_practice_exceptions(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        [, $dental, $doctor] = $this->dentalContext();
        $general = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        foreach ([$dental, $general] as $clinic) {
            DB::table('jadwal_khusus_dokter')->insert([
                'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id,
                'tanggal' => today()->addDay()->toDateString(), 'is_active' => false,
                'alasan' => 'Penyesuaian jadwal', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $this->actingAs($admin)->get(route('pendaftaran.jadwal-praktik', ['poliklinik_id' => $general->id]))
            ->assertInertia(fn (Assert $page) => $page->has('exceptions.data', 1)
                ->where('exceptions.data.0.poliklinik_id', $general->id));
    }

    public function test_holiday_calendar_shows_four_items_per_page_without_hiding_remaining_dates(): void
    {
        $this->freezeTime();
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        DB::table('hari_libur_praktik')->delete();
        foreach (range(1, 5) as $day) {
            DB::table('hari_libur_praktik')->insert([
                'tanggal' => today()->addDays($day)->toDateString(), 'nama' => 'Libur '.$day,
                'jenis' => 'instansi', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $this->actingAs($admin)->get(route('pendaftaran.jadwal-praktik'))
            ->assertInertia(fn (Assert $page) => $page->has('holidays.data', 4)->where('holidays.total', 5));
        $this->get(route('pendaftaran.jadwal-praktik', ['holidays_page' => 2]))
            ->assertInertia(fn (Assert $page) => $page->has('holidays.data', 1)->where('holidays.currentPage', 2));
    }

    public function test_enabled_nurse_manages_only_own_clinic_schedule(): void
    {
        [$nurse, $clinic, $doctor] = $this->dentalContext();
        KlinikSetting::create(['nama_klinik' => 'Klinik Sintetis', 'clinical_workflow' => ['practice_schedule_manage' => 'perawat']]);
        $this->actingAs($nurse)->post(route('pendaftaran.store-jadwal-praktik'), $this->scheduleData($doctor, $clinic))->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('jadwal_dokter', ['poliklinik_id' => $clinic->id, 'dokter_id' => $doctor->id]);
        $otherClinic = Poliklinik::create(['kode' => 'AUDIT-OTHER', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $this->post(route('pendaftaran.store-jadwal-praktik'), $this->scheduleData($doctor, $otherClinic))->assertForbidden();
        $this->assertDatabaseCount('jadwal_dokter', 1);
    }

    /** @return array{0: User, 1: Poliklinik, 2: Nakes} */
    private function dentalContext(): array
    {
        $user = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'GIGI', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        Nakes::create(['kode' => 'NURSE', 'nama' => 'Terapis Gigi', 'kategori' => 'medis', 'jabatan' => 'terapis_gigi', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DOCTOR', 'nama' => 'Dokter Gigi', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'is_active' => true]);

        return [$user, $clinic, $doctor];
    }

    /** @return array<string, int|string> */
    private function scheduleData(Nakes $doctor, Poliklinik $clinic): array
    {
        return ['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'hari' => 'senin', 'jam_mulai' => '08:00', 'jam_selesai' => '12:00', 'berlaku_mulai' => today()->addWeek()->toDateString()];
    }
}
