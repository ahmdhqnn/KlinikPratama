<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\Models\DepoObat;
use App\Models\Diagnosa;
use App\Models\Farmasi;
use App\Models\FarmasiItem;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\StokMutasi;
use App\Models\TindakanKunjungan;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class FlexibleReportExportTest extends TestCase
{
    use RefreshDatabase;

    public function test_stock_export_can_contain_only_medicine_name_and_usable_quantity(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        Obat::create(['kode' => 'ST-001', 'nama' => '=Obat Uji', 'jenis' => 'obat', 'stok' => 12, 'stok_minimum' => 3, 'is_active' => true]);

        $response = $this->actingAs($admin)->get(route('laporan.stok.export', ['jenis' => 'obat', 'kolom' => ['nama', 'stok_layak']]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Nama item', 'Stok layak pakai'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('=Obat Uji', $sheet->getCell('A2')->getValue());
        $this->assertSame(0.0, $sheet->getCell('B2')->getValue());
        $this->assertSame('s', $sheet->getCell('A2')->getDataType());
        $this->get(route('laporan.stok.export', ['kolom' => ['nama', 'nik']]))->assertSessionHasErrors('kolom.1');
    }

    public function test_inventory_history_filters_movement_and_batch_across_items_without_crossing_depo_scope(): void
    {
        $depo = DepoObat::create(['kode' => 'DEP-RPT', 'nama' => 'Depo Umum', 'is_active' => true]);
        $otherDepo = DepoObat::create(['kode' => 'DEP-OTHER', 'nama' => 'Depo Gigi', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'CL-RPT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depo->id, 'is_active' => true]);
        Poliklinik::create(['kode' => 'CL-OTHER', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'depo_obat_id' => $otherDepo->id, 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi']);
        Nakes::create(['kode' => 'PH-RPT', 'nama' => 'Apoteker Riwayat', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        foreach ([[$depo, 'OB-RPT', 'Obat Umum', 4], [$otherDepo, 'OB-OTHER', 'Obat Gigi', 9]] as [$stockroom, $code, $name, $amount]) {
            $medicine = Obat::create(['kode' => $code, 'nama' => $name, 'jenis' => 'obat', 'satuan_kecil' => 'tablet', 'stok' => $amount, 'is_active' => true]);
            $batch = ObatBatch::create(['obat_id' => $medicine->id, 'depo_id' => $stockroom->id, 'nomor_batch' => 'B-'.$code, 'expired_at' => today()->addDays(40), 'stok' => $amount, 'status' => 'tersedia', 'sumber' => 'distribusi', 'referensi' => 'Uji laporan']);
            StokMutasi::create(['obat_id' => $medicine->id, 'batch_id' => $batch->id, 'depo_id' => $stockroom->id, 'jenis' => 'masuk', 'jumlah' => $amount, 'stok_sebelum' => 0, 'stok_sesudah' => $amount, 'batch_stok_sebelum' => 0, 'batch_stok_sesudah' => $amount]);
        }

        $this->actingAs($pharmacist)->get(route('stok.persediaan.history', ['jenis_data' => 'mutasi']))
            ->assertInertia(fn (Assert $page) => $page->component('stok/persediaan/history')->where('rows.total', 1)->where('rows.data.0.nama', 'Obat Umum'));
        $movement = $this->get(route('stok.persediaan.history.export', ['jenis_data' => 'mutasi', 'kolom' => ['nama', 'jumlah']]));
        $movement->assertDownload();
        $sheet = IOFactory::load($movement->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Nama item', 'Jumlah'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('Obat Umum', $sheet->getCell('A2')->getValue());
        $this->assertSame(2, $sheet->getHighestDataRow());
        $this->get(route('stok.persediaan.history', ['jenis_data' => 'batch', 'search' => 'B-OB-RPT']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.batch', 'B-OB-RPT'));
        $this->get(route('stok.persediaan.history', ['jenis_data' => 'mutasi', 'search' => 'B-OB-OTHER']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 0));
        $this->get(route('stok.persediaan.history.export', ['jenis_data' => 'batch', 'kolom' => ['keterangan']]))->assertSessionHasErrors('kolom.0');
        $this->actingAs(User::factory()->create(['role' => 'dokter']))->get(route('stok.persediaan.history.export'))->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'super_admin']))->get(route('stok.persediaan.history', ['jenis_data' => 'batch']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 2));
    }

    public function test_patient_directory_export_uses_requested_filters_and_columns_only_for_super_admin(): void
    {
        Pasien::create(['no_rm' => '00017', 'nama' => 'Pasien Target', 'jenis_kelamin' => 'P']);
        Pasien::create(['no_rm' => '00018', 'nama' => 'Pasien Lain', 'jenis_kelamin' => 'L']);
        $admin = User::factory()->create(['role' => 'super_admin']);

        $response = $this->actingAs($admin)->get(route('pelayanan.pasien.export', ['search' => 'Target', 'jenis_kelamin' => 'P', 'kolom' => ['no_rm', 'nama']]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['No. RM', 'Nama'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('00017', $sheet->getCell('A2')->getValue());
        $this->assertSame(2, $sheet->getHighestDataRow());
        $this->get(route('pelayanan.pasien.export', ['kolom' => ['password']]))->assertSessionHasErrors('kolom.0');
        $this->actingAs(User::factory()->create(['role' => 'perawat']))->get(route('pelayanan.pasien.export'))->assertForbidden();
    }

    public function test_registration_visit_export_matches_month_filter_and_selected_columns(): void
    {
        $clinic = Poliklinik::create(['kode' => 'REG-RPT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $registrar = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id]);
        $other = User::factory()->create(['role' => 'pendaftaran']);
        $patient = Pasien::create(['no_rm' => 'RM-REG', 'nama' => 'Pasien Kunjungan']);
        foreach ([['K-DEC', '2026-12-10', $registrar], ['K-NOV', '2026-11-30', $registrar], ['K-OTHER-REG', '2026-12-12', $other]] as [$number, $date, $actor]) {
            Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => $date, 'status' => 'selesai', 'registered_by' => $actor->id]);
        }
        $filters = ['dari' => '2026-12-01', 'sampai' => '2026-12-31'];
        $this->actingAs($registrar)->get(route('pendaftaran.laporan-kunjungan', $filters))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 1)->where('visits.data.0.number', 'K-DEC')->where('filters.dari', '2026-12-01'));
        $response = $this->get(route('pendaftaran.laporan-kunjungan.export', [...$filters, 'kolom' => [0, 2, 3]]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['No. Kunjungan', 'No. RM', 'Nama Pasien'], $sheet->rangeToArray('A1:C1')[0]);
        $this->assertSame('K-DEC', $sheet->getCell('A2')->getValue());
        $this->assertSame(2, $sheet->getHighestDataRow());
        $this->get(route('pendaftaran.laporan-kunjungan.export', [...$filters, 'kolom' => [99]]))->assertSessionHasErrors('kolom.0');
    }

    public function test_admin_visit_detail_report_is_reachable_and_keeps_clinic_scope_in_selected_export(): void
    {
        $clinic = Poliklinik::create(['kode' => 'ADM-VISIT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $otherClinic = Poliklinik::create(['kode' => 'ADM-OTHER', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $admin = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $clinic->id]);
        $patient = Pasien::create(['no_rm' => 'RM-ADM-RPT', 'nama' => 'Pasien Admin']);
        foreach ([[$clinic, 'ADMIN-VISIT'], [$otherClinic, 'OTHER-VISIT']] as [$unit, $number]) {
            Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $unit->id, 'tanggal' => '2026-12-10', 'status' => 'selesai']);
        }
        $period = ['dari' => '2026-12-01', 'sampai' => '2026-12-31'];
        $this->actingAs($admin)->get(route('laporan.daftar-kunjungan', $period))
            ->assertInertia(fn (Assert $page) => $page->component('laporan/kunjungan')->where('visits.total', 1)->where('visits.data.0.number', 'ADMIN-VISIT'));
        $response = $this->get(route('laporan.daftar-kunjungan.export', [...$period, 'kolom' => [0, 3]]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['No. Kunjungan', 'Nama Pasien'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('ADMIN-VISIT', $sheet->getCell('A2')->getValue());
        $this->assertSame(2, $sheet->getHighestDataRow());
        $summary = $this->get(route('laporan.kunjungan.export', [...$period, 'kolom' => [0, 2]]));
        $summary->assertDownload();
        $summarySheet = IOFactory::load($summary->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Poliklinik', 'Jumlah kunjungan'], $summarySheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('Poli Umum', $summarySheet->getCell('A2')->getValue());
    }

    public function test_nurse_assessment_export_applies_period_and_status_from_the_visible_report(): void
    {
        $clinic = Poliklinik::create(['kode' => 'N-RPT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $user = User::factory()->create(['role' => 'perawat']);
        $nurse = Nakes::create(['kode' => 'N-RPT', 'nama' => 'Perawat Rekap', 'kategori' => 'medis', 'jabatan' => 'perawat', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-N-RPT', 'nama' => 'Pasien Perawat']);
        foreach ([['N-DEC-F', '2026-12-10', true], ['N-DEC-D', '2026-12-11', false], ['N-NOV-F', '2026-11-30', true]] as [$number, $date, $final]) {
            $visit = Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => $date, 'status' => 'screening']);
            Screening::create(['kunjungan_id' => $visit->id, 'petugas_id' => $nurse->id, 'keluhan' => $number, 'started_at' => now(), 'submitted_at' => $final ? now() : null]);
        }
        $filters = ['dari' => '2026-12-01', 'sampai' => '2026-12-31', 'status' => 'submitted'];
        $this->actingAs($user)->get(route('perawat.laporan-pengkajian', $filters))
            ->assertInertia(fn (Assert $page) => $page->where('screenings.total', 1)->where('screenings.data.0.visitNumber', 'N-DEC-F'));
        $response = $this->get(route('perawat.laporan-pengkajian.export', [...$filters, 'kolom' => [1, 9]]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['No. Kunjungan', 'Keluhan'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('N-DEC-F', $sheet->getCell('A2')->getValue());
        $this->assertSame(2, $sheet->getHighestDataRow());
    }

    public function test_nurse_procedure_export_can_select_only_procedure_and_quantity(): void
    {
        $clinic = Poliklinik::create(['kode' => 'NP-RPT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $user = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'NP-RPT', 'nama' => 'Perawat Tindakan', 'kategori' => 'medis', 'jabatan' => 'perawat', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-NP-RPT', 'nama' => 'Pasien Tindakan']);
        $visit = Kunjungan::create(['no_kunjungan' => 'NP-DEC', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai']);
        TindakanKunjungan::create(['kunjungan_id' => $visit->id, 'nama_tindakan' => 'Perawatan Luka', 'jumlah' => 2, 'execution_role' => 'perawat', 'execution_status' => 'completed', 'performed_by' => $user->id, 'performed_at' => now()]);

        $response = $this->actingAs($user)->get(route('perawat.laporan-tindakan.export', ['kolom' => [6, 8]]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Tindakan perawat', 'Jumlah'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('Perawatan Luka', $sheet->getCell('A2')->getValue());
        $this->assertEquals(2, $sheet->getCell('B2')->getValue());
    }

    public function test_doctor_patient_recap_supports_visit_and_unique_patient_rows_with_scope_and_selected_columns(): void
    {
        $clinic = Poliklinik::create(['kode' => 'REKAP-UM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $doctorUser = User::factory()->create(['role' => 'dokter']);
        $doctor = Nakes::create(['kode' => 'DR-REKAP', 'nama' => 'Dokter Rekap', 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $doctorUser->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $other = Nakes::create(['kode' => 'DR-LAIN', 'nama' => 'Dokter Lain', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => '00042', 'nama' => '=Nama Pasien', 'jenis_kelamin' => 'P', 'tanggal_lahir' => '1990-12-20']);
        foreach ([1, 2] as $number) {
            $visit = Kunjungan::create(['no_kunjungan' => 'K-REKAP-'.$number, 'pasien_id' => $patient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => '2026-12-18', 'status' => 'selesai', 'kategori_peserta' => 'lainnya', 'unit_kerja' => 'Satker A', 'hak_layanan_snapshot' => ['jenis_lainnya' => 'magang', 'status_kepegawaian' => 'aktif']]);
            Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        }
        $otherVisit = Kunjungan::create(['no_kunjungan' => 'K-OTHER', 'pasien_id' => $patient->id, 'dokter_id' => $other->id, 'poliklinik_id' => $clinic->id, 'tanggal' => '2026-12-18', 'status' => 'selesai']);
        Pemeriksaan::create(['kunjungan_id' => $otherVisit->id, 'dokter_id' => $other->id, 'signed_at' => now()]);

        $period = ['dari' => '2026-12-01', 'sampai' => '2026-12-31'];
        $this->actingAs($doctorUser)->get(route('dokter.rekap-pasien', $period))
            ->assertInertia(fn (Assert $page) => $page->component('dokter/patient-recap')->where('rows.total', 2)->where('stats.patients', 1)->where('rows.data.0.status', 'Lainnya / Magang')->where('rows.data.0.usia', 35));
        $this->get(route('dokter.rekap-pasien', [...$period, 'granularitas' => 'pasien']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.no_kunjungan', 'K-REKAP-2'));
        $response = $this->get(route('dokter.rekap-pasien.export', [...$period, 'granularitas' => 'pasien', 'kolom' => ['nomor', 'nama', 'no_rm', 'status', 'satker']]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(2, $sheet->getHighestDataRow());
        $this->assertSame('00042', $sheet->getCell('C2')->getValue());
        $this->assertSame('Lainnya / Magang', $sheet->getCell('D2')->getValue());
        $this->assertSame('Satker A', $sheet->getCell('E2')->getValue());
        $this->assertSame('s', $sheet->getCell('B2')->getDataType());
        $this->get(route('dokter.rekap-pasien.export', [...$period, 'kolom' => ['password']]))->assertSessionHasErrors('kolom.0');
        $snapshotPatient = Pasien::create(['no_rm' => '00043', 'nama' => 'Pasien PPPK', 'jenis_kelamin' => 'L']);
        $snapshotVisit = Kunjungan::create(['no_kunjungan' => 'K-SNAPSHOT', 'pasien_id' => $snapshotPatient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => '2026-12-18', 'status' => 'selesai', 'hak_layanan_snapshot' => ['kategori' => 'pppk']]);
        Pemeriksaan::create(['kunjungan_id' => $snapshotVisit->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        $this->get(route('dokter.rekap-pasien', [...$period, 'kategori' => 'pppk']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.status', 'PPPK'));
        $this->get(route('dokter.rekap-pasien', [...$period, 'unit_kerja' => 'LAINNYA']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 2));
        $this->get(route('dokter.rekap-pasien', [...$period, 'unit_kerja' => 'PT']))->assertSessionHasErrors('unit_kerja');
        $satkerVisit = Kunjungan::create(['no_kunjungan' => 'K-SATKER', 'pasien_id' => $patient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => '2026-12-18', 'status' => 'selesai', 'unit_kerja' => 'STAFSUS']);
        Pemeriksaan::create(['kunjungan_id' => $satkerVisit->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        $this->get(route('dokter.rekap-pasien', [...$period, 'unit_kerja' => 'SETMEN/STAFSUS/SAM']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.satker', 'STAFSUS'));
        $legacySatker = Kunjungan::create(['no_kunjungan' => 'K-SATKER-LEGACY', 'pasien_id' => $patient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => '2026-12-18', 'status' => 'selesai', 'unit_kerja' => 'Sekretariat Kementerian']);
        Pemeriksaan::create(['kunjungan_id' => $legacySatker->id, 'dokter_id' => $doctor->id, 'signed_at' => now()]);
        $this->get(route('dokter.rekap-pasien', [...$period, 'unit_kerja' => 'SETMEN/STAFSUS/SAM']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.total', 2));
        $this->actingAs(User::factory()->create(['role' => 'super_admin']))->get(route('laporan.kunjungan', [...$period, 'unit_kerja' => 'SETMEN/STAFSUS/SAM']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.0.total', 2));
        $this->actingAs($doctorUser)->get(route('dokter.rekap-pasien', ['dari' => '2027-01-01']))->assertSessionHasErrors('sampai');
        $this->actingAs(User::factory()->create(['role' => 'perawat']))->get(route('dokter.rekap-pasien.export', $period))->assertForbidden();
    }

    public function test_legacy_work_unit_names_follow_the_confirmed_satker_mapping(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $patient = Pasien::create(['no_rm' => 'RM-SATKER-LEGACY', 'nama' => 'Pasien Satker']);
        $clinic = Poliklinik::create(['kode' => 'SATKER-UMUM', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $units = [
            'D1' => ['Deputi Bidang Sumber Daya dan Kelembagaan'],
            'D2' => ['Deputi Bidang Pengembangan Destinasi dan Infrastruktur'],
            'D3' => ['Deputi Bidang Industri dan Investasi'],
            'D4' => ['Deputi Bidang Pemasaran'],
            'D5' => ['Deputi Produk Wisata dan Penyelenggara Kegiatan ( Event )', 'Deputi Bidang Produk Wisata dan Penyelenggara Kegiatan', 'Deputi Bidang Pengembangan Penyelenggara Kegiatan (Events)'],
            'SETMEN/STAFSUS/SAM' => ['Sekretariat Kementerian'],
            'LAINNYA' => ['Bagian Umum', 'Bagian Umum dan Kepegawaian', 'Inspektorat Utama', 'PT'],
        ];
        $number = 0;
        foreach ($units as $names) {
            foreach ($names as $unit) {
                Kunjungan::create(['no_kunjungan' => 'SATKER-'.++$number, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai', 'unit_kerja' => $unit]);
            }
        }
        foreach ($units as $group => $names) {
            $this->actingAs($admin)->get(route('laporan.kunjungan', ['unit_kerja' => $group]))
                ->assertInertia(fn (Assert $page) => $page->where('rows.0.total', count($names)));
        }
    }

    public function test_examination_report_filters_effective_general_category_and_dental_tooth_and_exports_structured_columns(): void
    {
        $patient = Pasien::create(['no_rm' => 'RM-CLINICAL-REPORT', 'nama' => 'Pasien Laporan Klinis']);
        $notes = app(ClinicalNoteRecorder::class);
        $actors = [];
        foreach ([['umum', 'UMUM', 'respiratologi', null], ['gigi', 'GIGI', null, '16']] as [$type, $code, $category, $tooth]) {
            $clinic = Poliklinik::create(['kode' => $code, 'nama' => 'Poli '.$code, 'jenis' => $type, 'is_active' => true]);
            $user = User::factory()->create(['role' => 'dokter']);
            $doctor = Nakes::create(['kode' => 'DR-'.$code, 'nama' => 'Dokter '.$code, 'kategori' => 'medis', 'jabatan' => 'dokter', 'user_id' => $user->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
            $actors[$type] = $user;
            $visit = Kunjungan::create(['no_kunjungan' => 'CLINICAL-'.$code, 'pasien_id' => $patient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai']);
            $exam = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id]);
            Diagnosa::create(['pemeriksaan_id' => $exam->id, 'nama_diagnosa' => $type === 'umum' ? 'Asma' : 'Karies', 'kode_icd10' => $type === 'umum' ? 'J45' : 'K02', 'jenis' => 'utama', 'disease_category' => $category, 'tooth_fdi' => $tooth, 'surfaces' => $tooth ? ['O'] : []]);
            $notes->recordFinal($exam, $notes->snapshot($visit, $exam), $user->id);
            $exam->update(['signed_by_user_id' => $user->id, 'signed_at' => now()]);
        }

        $this->actingAs($actors['umum'])->get(route('dokter.laporan-pemeriksaan', ['kategori_penyakit' => 'respiratologi']))
            ->assertOk()->assertInertia(fn (Assert $page) => $page->where('visits.total', 1)->where('visits.data.0.number', 'CLINICAL-UMUM')
            ->where('clinicType', 'umum')->where('exportColumns.9.label', 'Kategori penyakit (Poli Umum)')->where('exportColumns.10.label', 'Tindakan'));
        $this->actingAs($actors['gigi'])->get(route('dokter.laporan-pemeriksaan', ['gigi_fdi' => '16']))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 1)->where('visits.data.0.number', 'CLINICAL-GIGI')
                ->where('clinicType', 'gigi')->where('exportColumns.9.label', 'Lokasi Gigi / Rahang')->where('exportColumns.10.label', 'Tindakan'));
        $this->get(route('dokter.laporan-pemeriksaan', ['gigi_fdi' => '99']))->assertSessionHasErrors('gigi_fdi');
        $this->actingAs($actors['umum'])->get(route('dokter.laporan-pemeriksaan', ['gigi_fdi' => '16']))->assertSessionHasErrors('gigi_fdi');
        $this->get(route('dokter.laporan-pemeriksaan.export', ['gigi_fdi' => '16']))->assertSessionHasErrors('gigi_fdi');
        $this->actingAs($actors['gigi'])->get(route('dokter.laporan-pemeriksaan', ['kategori_penyakit' => 'respiratologi']))->assertSessionHasErrors('kategori_penyakit');
        $this->get(route('dokter.laporan-pemeriksaan.export', ['kategori_penyakit' => 'respiratologi']))->assertSessionHasErrors('kategori_penyakit');

        $general = $this->actingAs($actors['umum'])->get(route('dokter.laporan-pemeriksaan.export', ['kategori_penyakit' => 'respiratologi', 'kolom' => [1, 9]]));
        $general->assertDownload();
        $sheet = IOFactory::load($general->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['No. Kunjungan', 'Kategori penyakit (Poli Umum)'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('CLINICAL-UMUM', $sheet->getCell('A2')->getValue());
        $this->assertSame('Respiratologi', $sheet->getCell('B2')->getValue());
        $dental = $this->actingAs($actors['gigi'])->get(route('dokter.laporan-pemeriksaan.export', ['gigi_fdi' => '16', 'kolom' => [1, 9]]));
        $dental->assertDownload();
        $sheet = IOFactory::load($dental->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame('CLINICAL-GIGI', $sheet->getCell('A2')->getValue());
        $this->assertStringContainsString('Gigi 16 (O)', $sheet->getCell('B2')->getValue());
        $this->assertSame(2, $sheet->getHighestDataRow());

        $generalExam = Pemeriksaan::whereHas('kunjungan', fn ($query) => $query->where('no_kunjungan', 'CLINICAL-UMUM'))->firstOrFail();
        $corrected = $generalExam->clinicalNoteVersions()->latest('version')->firstOrFail()->payload;
        $corrected['diagnoses'][0]['disease_category'] = 'kardiovaskular';
        $notes->recordAddendum($generalExam, $corrected, $actors['umum']->id, 'Koreksi kategori sintetis');
        $this->actingAs($actors['umum'])->get(route('dokter.laporan-pemeriksaan', ['kategori_penyakit' => 'respiratologi']))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 0));
        $correctedExport = $this->get(route('dokter.laporan-pemeriksaan.export', ['kategori_penyakit' => 'kardiovaskular', 'kolom' => [9]]));
        $correctedExport->assertDownload();
        $sheet = IOFactory::load($correctedExport->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame('Kardiovaskular', $sheet->getCell('A2')->getValue());
        $this->assertDatabaseHas('diagnosa', ['pemeriksaan_id' => $generalExam->id, 'disease_category' => 'respiratologi']);

        $dentalExam = Pemeriksaan::whereHas('kunjungan', fn ($query) => $query->where('no_kunjungan', 'CLINICAL-GIGI'))->firstOrFail();
        $corrected = $dentalExam->clinicalNoteVersions()->latest('version')->firstOrFail()->payload;
        $corrected['diagnoses'][0]['tooth_fdi'] = '17';
        $notes->recordAddendum($dentalExam, $corrected, $actors['gigi']->id, 'Koreksi lokasi sintetis');
        $this->actingAs($actors['gigi'])->get(route('dokter.laporan-pemeriksaan', ['gigi_fdi' => '16']))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 0));
        $this->get(route('dokter.laporan-pemeriksaan', ['gigi_fdi' => '17']))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 1));
        $correctedExport = $this->get(route('dokter.laporan-pemeriksaan.export', ['gigi_fdi' => '17', 'kolom' => [9]]));
        $correctedExport->assertDownload();
        $sheet = IOFactory::load($correctedExport->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertStringContainsString('Gigi 17 (O)', $sheet->getCell('A2')->getValue());
        $this->assertDatabaseHas('diagnosa', ['pemeriksaan_id' => $dentalExam->id, 'tooth_fdi' => '16']);

        $admin = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs($admin)->get(route('laporan.kunjungan', ['kelompok' => 'kategori_penyakit']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.0.status', 'Kardiovaskular')->where('rows.0.total', 1));
        $this->get(route('laporan.kunjungan', ['kelompok' => 'gigi_fdi']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.0.status', '17')->where('rows.0.total', 1));
        $aggregate = $this->get(route('laporan.kunjungan.export', ['kelompok' => 'kategori_penyakit', 'kolom' => [1, 2]]));
        $aggregate->assertDownload();
        $sheet = IOFactory::load($aggregate->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Kategori penyakit', 'Jumlah diagnosis'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('Kardiovaskular', $sheet->getCell('A2')->getValue());
        $generalClinic = Poliklinik::where('jenis', 'umum')->firstOrFail();
        $generalDoctor = Nakes::where('user_id', $actors['umum']->id)->firstOrFail();
        $otherVisit = Kunjungan::create(['no_kunjungan' => 'CLINICAL-OTHER', 'pasien_id' => $patient->id, 'dokter_id' => $generalDoctor->id, 'poliklinik_id' => $generalClinic->id, 'tanggal' => today(), 'status' => 'selesai']);
        $otherExam = Pemeriksaan::create(['kunjungan_id' => $otherVisit->id, 'dokter_id' => $generalDoctor->id]);
        Diagnosa::create(['pemeriksaan_id' => $otherExam->id, 'nama_diagnosa' => 'Diagnosis lain', 'jenis' => 'utama', 'disease_category' => 'lainnya', 'disease_category_other' => 'Infeksi lokal']);
        $notes->recordFinal($otherExam, $notes->snapshot($otherVisit, $otherExam), $actors['umum']->id);
        $otherExam->update(['signed_by_user_id' => $actors['umum']->id, 'signed_at' => now()]);
        $this->get(route('laporan.kunjungan', ['kelompok' => 'kategori_penyakit']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.1.status', 'Lainnya: Infeksi lokal')->where('rows.1.total', 1));
        $gigiClinic = Poliklinik::where('jenis', 'gigi')->firstOrFail();
        $this->actingAs(User::factory()->create(['role' => 'admin', 'poliklinik_id' => $gigiClinic->id]))
            ->get(route('laporan.kunjungan', ['kelompok' => 'kategori_penyakit']))
            ->assertSessionHasErrors('kelompok');
        foreach ([['umum', $generalClinic, 'CLINICAL-UNCATEGORIZED'], ['gigi', $gigiClinic, 'CLINICAL-UNLOCATED']] as [$type, $clinic, $number]) {
            $actor = $actors[$type];
            $doctor = Nakes::where('user_id', $actor->id)->firstOrFail();
            $visit = Kunjungan::create(['no_kunjungan' => $number, 'pasien_id' => $patient->id, 'dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai']);
            $exam = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $doctor->id]);
            Diagnosa::create(['pemeriksaan_id' => $exam->id, 'nama_diagnosa' => 'Diagnosis tanpa klasifikasi', 'jenis' => 'utama']);
            $notes->recordFinal($exam, $notes->snapshot($visit, $exam), $actor->id);
            $exam->update(['signed_by_user_id' => $actor->id, 'signed_at' => now()]);
        }
        $this->actingAs($actors['umum'])->get(route('dokter.laporan-pemeriksaan', ['kategori_penyakit' => 'belum_tercatat']))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 1)->where('visits.data.0.number', 'CLINICAL-UNCATEGORIZED'));
        $this->actingAs($actors['gigi'])->get(route('dokter.laporan-pemeriksaan', ['gigi_fdi' => 'belum_tercatat']))
            ->assertInertia(fn (Assert $page) => $page->where('visits.total', 1)->where('visits.data.0.number', 'CLINICAL-UNLOCATED'));
    }

    public function test_pharmacy_usage_adds_prescription_and_direct_quantities_without_crossing_account_scope(): void
    {
        $clinic = Poliklinik::create(['kode' => 'F-RPT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $owner = User::factory()->create(['role' => 'farmasi']);
        $other = User::factory()->create(['role' => 'farmasi']);
        Nakes::create(['kode' => 'F-OWN', 'nama' => 'Apoteker', 'kategori' => 'medis', 'jabatan' => 'farmasi', 'user_id' => $owner->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $medicine = Obat::create(['kode' => 'OB-001', 'nama' => 'Obat Rekap', 'jenis' => 'obat', 'satuan_kecil' => 'tablet', 'stok' => 100, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'RM-F-RPT', 'nama' => 'Pasien Farmasi']);
        $visit = Kunjungan::create(['no_kunjungan' => 'K-F-RPT', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'tanggal' => today(), 'status' => 'selesai']);
        $handover = Farmasi::create(['kunjungan_id' => $visit->id, 'status' => 'selesai', 'dispensed_by' => $owner->id, 'dispensed_at' => now()]);
        FarmasiItem::create(['farmasi_id' => $handover->id, 'obat_id' => $medicine->id, 'jumlah_diberikan' => 3]);
        foreach ([[$owner, 2, 'OWN'], [$other, 7, 'OTHER']] as [$actor, $quantity, $code]) {
            $direct = FarmasiMandiri::create(['nomor' => 'DIR-'.$code, 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'obat_id' => $medicine->id, 'petugas_id' => $actor->id, 'jumlah' => $quantity, 'aturan_pakai' => 'Sesuai arahan', 'dasar_pemberian' => 'Uji', 'diserahkan_pada' => now(), 'status' => 'diserahkan']);
            if ($actor->id === $owner->id) {
                StokMutasi::create(['obat_id' => $medicine->id, 'jenis' => 'retur', 'referensi_type' => 'FarmasiMandiriRetur', 'referensi_id' => $direct->id, 'jumlah' => 1]);
            }
        }
        StokMutasi::create(['obat_id' => $medicine->id, 'jenis' => 'retur', 'referensi_type' => 'FarmasiRetur', 'referensi_id' => $handover->id, 'jumlah' => 1]);

        $this->actingAs($owner)->get(route('farmasi.laporan.rekap-obat'))
            ->assertInertia(fn (Assert $page) => $page->component('farmasi/rekap-obat')->where('rows.total', 1)->where('rows.data.0.jumlah', 3)->where('rows.data.0.bruto', 5)->where('rows.data.0.retur', 2)->where('rows.data.0.resep', 2)->where('rows.data.0.langsung', 1));
        $this->get(route('farmasi.laporan.rekap-obat', ['sumber' => 'langsung']))
            ->assertInertia(fn (Assert $page) => $page->where('rows.data.0.jumlah', 1));
        $response = $this->get(route('farmasi.laporan.rekap-obat.export', ['kolom' => ['nama', 'jumlah']]));
        $response->assertDownload();
        $sheet = IOFactory::load($response->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Nama obat', 'Jumlah bersih diserahkan'], $sheet->rangeToArray('A1:B1')[0]);
        $this->assertEquals(3, $sheet->getCell('B2')->getValue());
        $handoverExport = $this->get(route('farmasi.laporan.export', ['kolom' => [5, 6]]));
        $handoverExport->assertDownload();
        $handoverSheet = IOFactory::load($handoverExport->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Obat diserahkan', 'Jumlah item obat'], $handoverSheet->rangeToArray('A1:B1')[0]);
        $this->assertSame('Obat Rekap', $handoverSheet->getCell('A2')->getValue());
        $directExport = $this->get(route('farmasi.laporan.pemberian-langsung.export', ['kolom' => [4, 5]]));
        $directExport->assertDownload();
        $directSheet = IOFactory::load($directExport->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Obat', 'Jumlah'], $directSheet->rangeToArray('A1:B1')[0]);
        $this->assertSame(2, $directSheet->getHighestDataRow());
        $this->get(route('farmasi.laporan.resep-luar.export', ['kolom' => [999]]))->assertSessionHasErrors('kolom.0');
        $this->get(route('farmasi.laporan.rekap-obat', ['dari' => '2027-01-01']))->assertSessionHasErrors('sampai');
        $this->actingAs(User::factory()->create(['role' => 'dokter']))->get(route('farmasi.laporan.rekap-obat.export'))->assertForbidden();
        $admin = User::factory()->create(['role' => 'super_admin']);
        $adminDirect = $this->actingAs($admin)->get(route('admin.laporan.obat-langsung.export', ['kolom' => [5, 8]]));
        $adminDirect->assertDownload();
        $adminSheet = IOFactory::load($adminDirect->baseResponse->getFile()->getPathname())->getActiveSheet();
        $this->assertSame(['Nama obat', 'Jumlah diserahkan'], $adminSheet->rangeToArray('A1:B1')[0]);
    }
}
