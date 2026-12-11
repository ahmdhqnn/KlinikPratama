<?php

namespace Tests\Feature;

use App\DateRangeFilter;
use App\Exports\KunjunganExport;
use App\Exports\OperationalReportExport;
use App\Exports\PemeriksaanExport;
use App\Exports\ScreeningExport;
use App\Models\JadwalDokter;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\Screening;
use App\Models\User;
use App\VisitQueryService;
use App\VisitSchedulingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia as Assert;
use Maatwebsite\Excel\Facades\Excel;
use Tests\TestCase;

class LayananPoliFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-07 09:00:00');
    }

    public function test_visit_write_requires_an_active_service_in_the_selected_clinic(): void
    {
        [$umum, $gigi] = $this->clinics();
        $actor = User::factory()->create(['role' => 'super_admin']);
        $patient = Pasien::create(['no_rm' => 'LP-1', 'nama' => 'Pasien Layanan']);
        $payload = ['pasien_id' => $patient->id, 'poliklinik_id' => $umum->id, 'tanggal' => today()->toDateString(), 'jenis_pasien' => 'lama'];

        $this->actingAs($actor)->post(route('pelayanan.kunjungan.store'), $payload)->assertSessionHasErrors('layanan_poli_id');
        $this->post(route('pelayanan.kunjungan.store'), [...$payload, 'layanan_poli_id' => $gigi->layananPoli()->value('id')])->assertSessionHasErrors('layanan_poli_id');
        $this->assertDatabaseCount('kunjungan', 0);
        $service = $umum->layananPoli()->where('kode', 'PU-UMUM')->firstOrFail();
        $this->post(route('pelayanan.kunjungan.store'), [...$payload, 'layanan_poli_id' => $service->id])->assertSessionHasNoErrors()->assertRedirect();
        $this->assertDatabaseHas('kunjungan', ['pasien_id' => $patient->id, 'poliklinik_id' => $umum->id, 'layanan_poli_id' => $service->id]);
    }

    public function test_edit_preserves_the_same_inactive_service_but_rejects_another_inactive_service(): void
    {
        [$clinic] = $this->clinics();
        $actor = User::factory()->create(['role' => 'super_admin']);
        $patient = Pasien::create(['no_rm' => 'LP-2', 'nama' => 'Pasien Lama']);
        $service = $clinic->layananPoli()->firstOrFail();
        $other = $clinic->layananPoli()->whereKeyNot($service->id)->firstOrFail();
        $visit = Kunjungan::create(['no_kunjungan' => 'LP-VISIT', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $service->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'menunggu']);
        $service->update(['is_active' => false]);
        $other->update(['is_active' => false]);
        $payload = ['poliklinik_id' => $clinic->id, 'layanan_poli_id' => $service->id, 'tanggal' => today()->toDateString()];

        $this->actingAs($actor)->get(route('pendaftaran.edit-kunjungan', $visit))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('visit.serviceId', (string) $service->id)
            ->where('clinicServices', fn ($services) => $services->contains(fn ($option) => $option['id'] === $service->id && $option['name'] === $service->nama.' (nonaktif)')));

        $this->actingAs($actor)->put(route('pendaftaran.update-kunjungan', $visit), $payload)->assertSessionHasNoErrors()->assertRedirect();
        $this->assertSame($service->id, $visit->fresh()->layanan_poli_id);
        $this->put(route('pendaftaran.update-kunjungan', $visit), [...$payload, 'layanan_poli_id' => $other->id])->assertSessionHasErrors('layanan_poli_id');
        $this->assertSame($service->id, $visit->fresh()->layanan_poli_id);
    }

    public function test_ticket_and_aggregate_report_include_the_assigned_service(): void
    {
        [$clinic] = $this->clinics();
        $actor = User::factory()->create(['role' => 'super_admin']);
        $patient = Pasien::create(['no_rm' => 'LP-3', 'nama' => 'Pasien Tiket']);
        $service = $clinic->layananPoli()->firstOrFail();
        $visit = Kunjungan::create(['no_kunjungan' => 'LP-TICKET', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $service->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'menunggu']);

        $this->actingAs($actor)->get(route('pendaftaran.cetak-antrian', $visit))->assertOk()->assertInertia(fn (Assert $page) => $page->where('ticket.serviceName', $service->nama));
        $this->get(route('laporan.kunjungan', ['kelompok' => 'layanan']))->assertOk()->assertInertia(fn (Assert $page) => $page->where('rows.0.status', $service->nama)->where('rows.0.total', 1));
    }

    public function test_aggregate_report_keeps_same_named_services_separate(): void
    {
        [$clinic] = $this->clinics();
        $actor = User::factory()->create(['role' => 'super_admin']);
        $service = $clinic->layananPoli()->firstOrFail();
        $other = $clinic->layananPoli()->create(['kode' => 'PU-DUPLICATE', 'nama' => $service->nama, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'LP-DUP', 'nama' => 'Pasien Layanan Kembar']);

        foreach ([$service, $other] as $index => $item) {
            Kunjungan::create(['no_kunjungan' => 'LP-DUP-'.$index, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $item->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'menunggu']);
        }

        foreach ([0, 1] as $index) {
            Kunjungan::create(['no_kunjungan' => 'LP-HIST-'.$index, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'menunggu']);
        }

        $this->actingAs($actor)->get(route('laporan.kunjungan', ['kelompok' => 'layanan']))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->has('rows', 3)
            ->where('rows.0.status', 'Belum tercatat')->where('rows.0.serviceId', null)->where('rows.0.serviceCode', null)->where('rows.0.total', 2)
            ->where('rows.1.status', $service->nama)->where('rows.1.serviceId', $service->id)->where('rows.1.serviceCode', $service->kode)->where('rows.1.total', 1)
            ->where('rows.2.status', $other->nama)->where('rows.2.serviceId', $other->id)->where('rows.2.serviceCode', $other->kode)->where('rows.2.total', 1));

        Excel::fake();
        $this->get(route('laporan.kunjungan.export', ['kelompok' => 'layanan']))->assertOk();
        Excel::assertDownloaded('ringkasan-kunjungan-'.today()->toDateString().'.xlsx', function (OperationalReportExport $export) use ($service, $other): bool {
            $labels = $export->query()->get()->map(fn ($row) => $export->map($row)[1])->all();

            return $labels === ['Belum tercatat', $service->nama.' ('.$service->kode.')', $other->nama.' ('.$other->kode.')'];
        });
    }

    public function test_follow_up_assigns_active_control_service_and_export_and_filter_keep_its_name(): void
    {
        [$clinic] = $this->clinics();
        $patient = Pasien::create(['no_rm' => 'LP-4', 'nama' => 'Pasien Kontrol']);
        $ordinary = $clinic->layananPoli()->where('kode', 'PU-UMUM')->firstOrFail();
        $control = $clinic->layananPoli()->where('kode', 'PU-KONTROL')->firstOrFail();
        $visit = Kunjungan::create(['no_kunjungan' => 'LP-SOURCE', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $ordinary->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'pemeriksaan']);

        app(VisitSchedulingService::class)->syncFollowUp($visit, today()->addDays(2)->toDateString(), 'Kontrol ulang', null);
        $reservation = Kunjungan::where('kontrol_asal_id', $visit->id)->firstOrFail();
        $this->assertSame($control->id, $reservation->layanan_poli_id);

        $actor = User::factory()->create(['role' => 'super_admin']);
        $request = Request::create('/laporan/kunjungan', 'GET', ['layanan_poli_id' => $control->id]);
        $request->setUserResolver(fn () => $actor);
        $this->assertSame([$reservation->id], (new VisitQueryService)->filtered((new VisitQueryService)->filters($request))->pluck('id')->all());
        $export = new KunjunganExport(serviceId: $control->id);
        $this->assertSame('Jenis Layanan', $export->headings()[5]);
        $this->assertSame($control->nama, $export->map($reservation->load(['pasien', 'poliklinik', 'layananPoli']))[5]);
        $screening = Screening::create(['kunjungan_id' => $visit->id, 'keluhan' => 'Keluhan sintetis']);
        $screeningExport = new ScreeningExport([], null);
        $this->assertSame('Jenis Layanan', $screeningExport->headings()[5]);
        $this->assertSame($ordinary->nama, $screeningExport->map($screening->load(['kunjungan.pasien', 'kunjungan.poliklinik', 'kunjungan.layananPoli']))[5]);
        Pemeriksaan::create(['kunjungan_id' => $visit->id, 'anamnesis' => 'Keluhan sintetis']);
        $examinationExport = new PemeriksaanExport(null, new DateRangeFilter);
        $this->assertSame('Jenis Layanan', $examinationExport->headings()[5]);
        $this->assertSame($ordinary->nama, $examinationExport->map($visit->load(['pasien', 'poliklinik', 'layananPoli', 'pemeriksaan.diagnosa']))[5]);
    }

    public function test_registration_confirmation_requires_service_and_clinical_pages_expose_its_name(): void
    {
        [$clinic] = $this->clinics();
        $patient = Pasien::create(['no_rm' => 'LP-5', 'nama' => 'Pasien Klinis']);
        $service = $clinic->layananPoli()->where('kode', 'PU-UMUM')->firstOrFail();
        $visit = Kunjungan::create(['no_kunjungan' => 'LP-CLINICAL', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'layanan_poli_id' => $service->id, 'tanggal' => today(), 'jenis_pasien' => 'lama', 'status' => 'menunggu', 'kontrol_pending' => true]);
        $admin = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($admin)->put(route('pendaftaran.update-kunjungan', $visit), ['poliklinik_id' => $clinic->id, 'tanggal' => today()->toDateString()])->assertSessionHasErrors('layanan_poli_id');
        $this->assertTrue($visit->fresh()->kontrol_pending);
        $this->put(route('pendaftaran.update-kunjungan', $visit), ['poliklinik_id' => $clinic->id, 'layanan_poli_id' => $service->id, 'tanggal' => today()->toDateString()])->assertSessionHasNoErrors();
        $this->assertFalse($visit->fresh()->kontrol_pending);
        $this->get(route('pelayanan.kunjungan.show', $visit))->assertInertia(fn (Assert $page) => $page->where('visit.serviceName', $service->nama));
        $this->get(route('pelayanan.pasien.show', [$patient, 'bagian' => 'kunjungan']))->assertInertia(fn (Assert $page) => $page->where('patient.visits.0.serviceName', $service->nama));

        Screening::create(['kunjungan_id' => $visit->id, 'keluhan' => 'Keluhan sintetis']);
        $nurse = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'LP-NU', 'nama' => 'Perawat Layanan', 'kategori' => 'medis', 'jabatan' => 'perawat', 'is_active' => true, 'poliklinik_id' => $clinic->id, 'user_id' => $nurse->id]);
        $this->actingAs($nurse)->get(route('pelayanan.screening.show', $visit))->assertOk()->assertInertia(fn (Assert $page) => $page->component('pelayanan/screening/show')->where('visit.serviceName', $service->nama));
        $this->get(route('pelayanan.screening.print', $visit))->assertInertia(fn (Assert $page) => $page->where('document.serviceName', $service->nama));

        $doctor = User::factory()->create(['role' => 'dokter']);
        Nakes::where('kode', 'LP-DR')->firstOrFail()->update(['user_id' => $doctor->id]);
        $visit->update(['status' => 'pemeriksaan']);
        $this->actingAs($doctor)->get(route('pelayanan.pemeriksaan.show', $visit))->assertInertia(fn (Assert $page) => $page->where('visit.serviceName', $service->nama));

        $pharmacist = User::factory()->create(['role' => 'farmasi']);
        Nakes::create(['kode' => 'LP-PH', 'nama' => 'Farmasi Layanan', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'is_active' => true, 'poliklinik_id' => $clinic->id, 'user_id' => $pharmacist->id]);
        $visit->update(['status' => 'farmasi']);
        Resep::create(['no_resep' => 'LP-RX', 'kunjungan_id' => $visit->id, 'status' => 'menunggu']);
        $this->actingAs($pharmacist)->get(route('pelayanan.farmasi.show', $visit))->assertInertia(fn (Assert $page) => $page->where('visit.serviceName', $service->nama));
    }

    private function clinics(): array
    {
        $umum = Poliklinik::forSeeding('umum', 'Poli Umum', 'PU');
        $gigi = Poliklinik::forSeeding('gigi', 'Poli Gigi', 'PG');
        LayananPoli::seedDefaults($umum);
        LayananPoli::seedDefaults($gigi);
        $doctor = Nakes::create(['kode' => 'LP-DR', 'nama' => 'Dokter Layanan', 'kategori' => 'medis', 'jabatan' => 'dokter', 'is_active' => true, 'poliklinik_id' => $umum->id]);
        JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $umum->id, 'hari' => strtolower(today()->locale('id')->dayName), 'berlaku_mulai' => today()->subDay()->toDateString(), 'berlaku_sampai' => today()->addMonth()->toDateString(), 'jam_mulai' => '08:00', 'jam_selesai' => '17:00', 'is_active' => true]);

        return [$umum, $gigi];
    }
}
