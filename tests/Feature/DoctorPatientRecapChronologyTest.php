<?php

namespace Tests\Feature;

use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class DoctorPatientRecapChronologyTest extends TestCase
{
    use RefreshDatabase;

    public function test_unique_patient_recap_uses_latest_visit_date_with_id_as_tie_breaker_within_filters(): void
    {
        $clinic = Poliklinik::create(['kode' => 'CHRON', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $user = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create(['kode' => 'CHRON-DR', 'nama' => 'Dokter Sintetis', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'CHRON-RM', 'nama' => 'Pasien Sintetis']);
        foreach ([['LATEST-FIRST', '2026-12-18', 'D1'], ['LATEST-TIE', '2026-12-18', 'D2'], ['OLDER-HIGH-ID', '2026-12-02', 'D1'], ['OUTSIDE-PERIOD', '2027-01-02', 'D1']] as [$number, $date, $unit]) {
            $visit = Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => $date, 'status' => 'selesai', 'unit_kerja' => $unit]);
            Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        }
        $filters = ['dari' => '2026-12-01', 'sampai' => '2026-12-31', 'granularitas' => 'pasien'];
        $this->actingAs($user)->get(route('dokter.rekap-pasien', $filters))
            ->assertOk()->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('stats.patients', 1)->where('rows.data.0.no_kunjungan', 'LATEST-TIE'));
        $this->get(route('dokter.rekap-pasien', [...$filters, 'unit_kerja' => 'D1']))
            ->assertOk()->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.no_kunjungan', 'LATEST-FIRST'));
        $response = $this->get(route('dokter.rekap-pasien.export', [...$filters, 'kolom' => ['no_kunjungan', 'tanggal']]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(2, $sheet->getHighestDataRow());
        $this->assertSame('LATEST-TIE', $sheet->getCell('A2')->getValue());
        $this->assertSame('18/12/2026', $sheet->getCell('B2')->getValue());
    }
}
