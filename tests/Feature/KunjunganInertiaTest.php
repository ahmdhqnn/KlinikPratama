<?php

namespace Tests\Feature;

use App\Models\JadwalDokter;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class KunjunganInertiaTest extends TestCase
{
    use RefreshDatabase;

    public function test_visit_list_form_detail_and_queue_use_inertia(): void
    {
        $this->travelTo('2026-10-15 09:00:00');
        $admin = User::create([
            'name' => 'Administrator',
            'email' => 'admin-visit@klinik.test',
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $admin->update(['poliklinik_id' => $clinic->id]);
        LayananPoli::seedDefaults($clinic);
        $serviceId = $clinic->layananPoli()->where('kode', 'PU-UMUM')->value('id');
        $doctor = Nakes::create(['kode' => 'DR-UJI', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'hari' => 'kamis', 'berlaku_mulai' => '2026-10-15', 'jam_mulai' => '08:00', 'jam_selesai' => '16:00', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-000001', 'nama' => 'Pasien Uji']);
        $member = Kepesertaan::factory()->create(['nama' => $patient->nama]);
        $patient->update(['kepesertaan_id' => $member->id, 'nik' => $member->nik]);
        $visit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-20261007-0001',
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $serviceId,
            'tanggal' => today(),
            'status' => 'menunggu',
            'jenis_pasien' => 'lama',
        ]);

        $this->actingAs($admin)->get(route('pelayanan.kunjungan.index'))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/kunjungan/index')
            ->has('visits.data', 1)
            ->has('todayVisits.data', 1)
            ->where('stats.total', 1)
            ->where('visits.data.0.patient', 'Pasien Uji')
        );

        $otherTodayVisit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-20261016-0002', 'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $serviceId, 'tanggal' => today(), 'status' => 'selesai', 'jenis_pasien' => 'lama',
        ]);
        $this->get(route('pelayanan.kunjungan.index', ['status' => 'selesai']))->assertInertia(fn (Assert $page) => $page
            ->where('todayVisits.total', 2)
            ->where('visits.total', 1)
            ->where('visits.data.0.id', $otherTodayVisit->id)
        );

        $this->get(route('pelayanan.kunjungan.create', ['pasien_id' => $patient->id]))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/kunjungan/form')
            ->where('patient.name', 'Pasien Uji')
            ->where('returnUrl', route('pelayanan.antrian'))
        );

        $this->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/kunjungan/show')
            ->where('backUrl', route('pelayanan.antrian'))
            ->where('visit.number', 'KNJ-20261007-0001')
            ->where('visit.patient.name', 'Pasien Uji')
            ->has('visit.progress', 4)
        );

        $contextUrl = route('pendaftaran.kunjungan-per-poli', ['tanggal' => today()->toDateString(), 'status' => 'pemeriksaan', 'redirect_to' => 'https://outside.example']);
        $safeContextUrl = route('pendaftaran.kunjungan-per-poli', ['tanggal' => today()->toDateString(), 'status' => 'pemeriksaan']);
        $this->withHeader('Referer', $contextUrl)->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', $safeContextUrl));
        $serviceContextUrl = route('pelayanan.kunjungan.index', ['scope' => 'today', 'search' => 'Pasien', 'redirect_to' => 'https://outside.example']);
        $safeServiceContextUrl = route('pelayanan.kunjungan.index', ['scope' => 'today', 'search' => 'Pasien']);
        $this->withHeader('Referer', $serviceContextUrl)->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', $safeServiceContextUrl));
        $this->withHeader('Referer', 'https://outside.example/kunjungan')->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', route('pelayanan.antrian')));
        $this->withHeader('Referer', route('users.index'))->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', route('pelayanan.antrian')));
        $patientUrl = route('pelayanan.pasien.show', $patient);
        $this->withHeader('Referer', $patientUrl)->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', $patientUrl));

        $nurse = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        Nakes::create(['kode' => 'NURSE-BACK-001', 'nama' => $nurse->name, 'kategori' => 'medis', 'jabatan' => 'perawat', 'poliklinik_id' => $clinic->id, 'user_id' => $nurse->id, 'is_active' => true]);
        $this->actingAs($nurse)->withHeader('Referer', $contextUrl)->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', $safeContextUrl));
        $this->withHeader('Referer', $patientUrl)->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('backUrl', $patientUrl));

        $this->actingAs($admin);
        $this->get(route('pelayanan.kunjungan.edit', $visit))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/kunjungan/form')
            ->where('visit.patient.name', 'Pasien Uji')
        );

        $this->get(route('pelayanan.antrian'))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/kunjungan/antrian')
            ->has('visits.data', 2)
        );

        $this->put(route('pelayanan.kunjungan.update', $visit), [
            'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $serviceId,
            'tanggal' => today()->toDateString(),
            'jenis_pasien' => 'lama',
        ])->assertRedirect(route('pelayanan.kunjungan.show', $visit));

        $this->assertDatabaseHas('kunjungan', ['id' => $visit->id, 'jenis_pasien' => 'lama']);

        $visit->update(['status' => 'selesai']);

        $this->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page
            ->where('permissions.editVisit', false)
        );

        $this->put(route('pelayanan.kunjungan.update', $visit), [
            'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $serviceId,
            'tanggal' => today()->toDateString(),
            'jenis_pasien' => 'lama',
        ])->assertUnprocessable();
        $this->post(route('pelayanan.kunjungan.batal', $visit), ['reason' => 'Pembatalan oleh pasien'])->assertUnprocessable();
        $this->delete(route('pelayanan.kunjungan.destroy', $visit), ['reason' => 'Pembatalan oleh pasien'])->assertUnprocessable();

        $this->assertDatabaseHas('kunjungan', ['id' => $visit->id, 'status' => 'selesai']);
    }

    public function test_visit_form_limits_patient_choices_and_supports_server_side_search(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
        for ($index = 1; $index <= 12; $index++) {
            Pasien::create([
                'no_rm' => sprintf('RM-LOOKUP-%02d', $index),
                'nama' => $index === 1 ? 'Pasien Target Lama' : "Pasien Uji {$index}",
            ]);
        }

        $this->actingAs($admin)->get(route('pelayanan.kunjungan.create'))->assertInertia(fn (Assert $page) => $page
            ->component('pelayanan/kunjungan/form')
            ->has('patients', 10)
            ->where('patientSearchUrl', route('pelayanan.kunjungan.pasien.search')));

        $this->get(route('pelayanan.kunjungan.pasien.search', ['q' => 'Pasien']))
            ->assertOk()->assertJsonCount(10);
        $this->get(route('pelayanan.kunjungan.pasien.search', ['q' => 'Target Lama']))
            ->assertOk()->assertJsonPath('0.name', 'Pasien Target Lama');
        $this->get(route('pelayanan.kunjungan.pasien.search', ['q' => 'x']))
            ->assertSessionHasErrors('q');
    }

    public function test_visit_form_lists_only_clinic_doctors_scheduled_for_the_selected_date_and_server_rejects_others(): void
    {
        $this->travelTo('2026-10-08 09:00:00');
        $admin = User::factory()->create(['role' => 'admin', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $admin->update(['poliklinik_id' => $clinic->id]);
        LayananPoli::seedDefaults($clinic);
        $serviceId = $clinic->layananPoli()->where('kode', 'PU-UMUM')->value('id');
        $patient = Pasien::create(['no_rm' => 'RM-000002', 'nama' => 'Peserta Uji']);
        $member = Kepesertaan::factory()->create(['nama' => $patient->nama]);
        $patient->update(['kepesertaan_id' => $member->id, 'nik' => $member->nik]);
        $scheduledDoctor = Nakes::create(['kode' => 'DR-02', 'nama' => 'Dokter Terjadwal', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        $unscheduledDoctor = Nakes::create(['kode' => 'DR-03', 'nama' => 'Dokter Tidak Terjadwal', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true]);
        JadwalDokter::create([
            'dokter_id' => $scheduledDoctor->id,
            'poliklinik_id' => $clinic->id,
            'hari' => 'kamis',
            'berlaku_mulai' => '2026-10-08',
            'berlaku_sampai' => '2026-10-30',
            'jam_mulai' => '08:00',
            'jam_selesai' => '12:00',
            'is_active' => true,
        ]);

        $this->actingAs($admin)->get(route('pelayanan.dokter.by-poli', ['poliklinik_id' => $clinic->id, 'tanggal' => '2026-10-15']))
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonFragment(['id' => $scheduledDoctor->id, 'nama' => 'Dokter Terjadwal']);
        $this->get(route('pelayanan.dokter.by-poli', ['poliklinik_id' => $clinic->id, 'tanggal' => '2026-11-05']))
            ->assertOk()
            ->assertExactJson([]);

        $this->post(route('pelayanan.kunjungan.store'), [
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $serviceId,
            'dokter_id' => $unscheduledDoctor->id,
            'tanggal' => '2026-10-08',
            'jenis_pasien' => 'lama',
        ])->assertSessionHasErrors('dokter_id');

        $this->assertDatabaseCount('kunjungan', 0);

        $this->post(route('pelayanan.kunjungan.store'), [
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'layanan_poli_id' => $serviceId,
            'tanggal' => '2026-10-08',
            'jenis_pasien' => 'lama',
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('kunjungan', [
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'dokter_id' => $scheduledDoctor->id,
        ]);
    }
}
