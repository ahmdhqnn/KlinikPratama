<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\Models\DepoObat;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\SuratMedis;
use App\Models\User;
use App\PatientRegistrationService;
use Database\Seeders\ClinicalMedicineCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AuditExecutionRegressionTest extends TestCase
{
    use RefreshDatabase;

    public function test_stock_counts_use_usable_batches_and_doctor_search_uses_ingredients(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $doctor = User::factory()->create(['role' => 'dokter']);
        $clinic = Poliklinik::create(['kode' => 'AUDIT-U', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        Nakes::create(['kode' => 'AUDIT-D', 'nama' => 'Dokter Sintetis', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'user_id' => $doctor->id, 'is_active' => true]);
        $medicine = Obat::create(['kode' => 'AUDIT-A', 'nama' => 'Obat tersedia', 'kandungan' => 'Bahan sintetis', 'jenis' => 'obat', 'stok' => 100, 'stok_minimum' => 5, 'is_active' => true]);
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'stok' => 10, 'status' => 'tersedia', 'expired_at' => today()->addMonth()]);
        $expired = Obat::create(['kode' => 'AUDIT-E', 'nama' => 'Obat kedaluwarsa', 'jenis' => 'obat', 'stok' => 100, 'stok_minimum' => 5, 'is_active' => true]);
        ObatBatch::factory()->create(['obat_id' => $expired->id, 'stok' => 100, 'status' => 'tersedia', 'expired_at' => today()]);

        $this->actingAs($admin)->get(route('master.obat.index', ['stok_rendah' => 1]))->assertInertia(fn (Assert $page) => $page->where('stats.lowStock', 1)->where('medicines.data.0.id', $expired->id));
        $this->get(route('laporan.stok'))->assertInertia(fn (Assert $page) => $page->where('stats.outOfStockItems', 1));
        $this->actingAs($doctor)->get(route('dokter.stok-obat', ['search' => 'Bahan sintetis']))->assertInertia(fn (Assert $page) => $page->where('stats.available', 1)->where('stats.outOfStock', 1)->where('medicines.data.0.id', $medicine->id));
    }

    public function test_catalog_rejects_normalized_names_archived_codes_and_deletion_with_stock(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $medicine = Obat::create(['kode' => 'AUDIT-N', 'nama' => 'Obat   Sintetis', 'jenis' => 'obat', 'is_active' => true]);
        $payload = ['kode' => 'AUDIT-NEW', 'nama' => '  obat sintetis  ', 'jenis' => 'obat', 'konversi_satuan' => 1, 'stok_minimum' => 0];
        $this->actingAs($admin)->post(route('master.obat.store'), $payload)->assertSessionHasErrors('nama');
        $this->assertDatabaseRejects(fn () => Obat::create(['kode' => 'RACE-NAME', 'nama' => 'obat sintetis', 'jenis' => 'obat']), 'normalized_name');
        ObatBatch::factory()->create(['obat_id' => $medicine->id, 'stok' => 2]);
        $this->delete(route('master.obat.destroy', $medicine))->assertSessionHasErrors('obat');
        $this->assertNotSoftDeleted($medicine);
        $medicine->delete();
        $this->post(route('master.obat.store'), [...$payload, 'kode' => $medicine->kode, 'nama' => 'Nama baru'])->assertSessionHasErrors('kode');
    }

    public function test_import_rejects_duplicate_normalized_names_with_no_partial_rows(): void
    {
        $admin = User::factory()->create(['role' => 'super_admin']);
        $file = UploadedFile::fake()->createWithContent('obat.csv', "kode,nama,jenis,konversi_satuan,stok_minimum\nIMP-1,Obat Baru,obat,1,0\nIMP-2,obat  baru,obat,1,0\n");
        $this->actingAs($admin)->post(route('master.obat.import'), ['file' => $file])->assertRedirect()->assertSessionHas('error');
        $this->assertDatabaseCount('obat', 0);
        $this->assertDatabaseMissing('clinical_audit_events', ['action' => 'medicine.imported']);
    }

    public function test_clinic_markers_filter_only_explicit_labels_and_catalog_seed_is_idempotent(): void
    {
        $this->seed(ClinicalMedicineCatalogSeeder::class);
        $this->seed(ClinicalMedicineCatalogSeeder::class);
        $this->assertDatabaseCount('obat', 190);
        $this->assertDatabaseCount('clinical_audit_events', 1);
        $this->assertDatabaseHas('clinical_audit_events', ['action' => 'medicine.catalog_seeded']);
        $this->assertSame(164, Obat::where('jenis', 'obat')->count());
        $this->assertSame(26, Obat::where('jenis', 'bhp')->count());
        $this->assertSame(0, Obat::where('is_active', true)->count());
        $this->assertSame(0, (int) Obat::sum('stok'));
        $this->assertFalse(Obat::forClinicType('umum')->where('nama', 'CEFILA 200 MG (gigi)')->exists());
        $this->assertFalse(Obat::forClinicType('gigi')->where('nama', 'IREMAX umum')->exists());
        $this->assertTrue(Obat::forClinicType('umum')->where('nama', 'CEFILA 200 MG (umum)')->exists());
        $this->assertTrue(Obat::forClinicType('gigi')->where('nama', 'ACLAM')->exists());
        $this->assertDatabaseHas('obat', ['nama' => 'TENSOCREPE 7.5CM X 4.5CM']);
        $this->assertDatabaseHas('obat', ['nama' => 'ZERGEN']);
    }

    public function test_farmasi_catalog_and_registration_membership_are_opt_in(): void
    {
        $depo = DepoObat::create(['kode' => 'SCOPE-DEPO', 'nama' => 'Depo Poli Umum', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'SCOPE-PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depo->id, 'is_active' => true]);
        $pharmacist = User::factory()->create(['role' => 'farmasi']);
        Nakes::create(['kode' => 'SCOPE-FARMASI', 'nama' => 'Farmasi Umum', 'kategori' => 'non_medis', 'jabatan' => 'farmasi', 'user_id' => $pharmacist->id, 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $registration = User::factory()->create(['role' => 'pendaftaran', 'poliklinik_id' => $clinic->id]);
        $this->actingAs($pharmacist)->get(route('master.obat.index'))->assertForbidden();
        $this->actingAs($registration)->post(route('kepesertaan.store'), [])->assertForbidden();
        $setting = KlinikSetting::create(['nama_klinik' => 'Klinik Sintetis', 'clinical_workflow' => ['medicine_catalog_access' => 'apoteker']]);
        $this->actingAs($pharmacist)->get(route('master.obat.index'))->assertForbidden();
        $setting->update(['clinical_workflow' => ['medicine_catalog_access' => 'semua_farmasi', 'registration_membership_manage' => 'aktif']]);
        $this->get(route('master.obat.index'))->assertInertia(fn (Assert $page) => $page->where('canManageMedicines', true));
        $medicine = Obat::create(['kode' => 'SCOPE-MED', 'nama' => 'Obat Sintetis untuk Uji Akses', 'jenis' => 'obat']);
        $unassigned = User::factory()->create(['role' => 'farmasi']);
        $this->actingAs($unassigned);
        $this->get(route('master.obat.stok', $medicine))->assertForbidden();
        $this->actingAs($registration)->post(route('kepesertaan.store'), [])->assertSessionHasErrors('nama');
        $this->get(route('kepesertaan.index'))->assertInertia(fn (Assert $page) => $page->where('canManage', true)->where('canDelete', false));
    }

    public function test_manual_patient_without_nik_rejects_normalized_duplicate_identity(): void
    {
        $service = app(PatientRegistrationService::class);
        $service->createManual(['nama' => 'Pasien Sintetis', 'tanggal_lahir' => '1990-01-01', 'jenis_kelamin' => 'P']);
        try {
            $service->createManual(['nama' => ' pasien   sintetis ', 'tanggal_lahir' => '1990-01-01', 'jenis_kelamin' => 'P']);
            $this->fail('Identitas ganda diterima.');
        } catch (ValidationException $error) {
            $this->assertArrayHasKey('nama', $error->errors());
        }
        $this->assertDatabaseCount('pasien', 1);
    }

    public function test_dental_rme_exposes_repeat_vitals_and_clinical_summary_from_verified_note(): void
    {
        $doctor = User::factory()->create(['role' => 'dokter']);
        $clinic = Poliklinik::create(['kode' => 'AUDIT-G', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $staff = Nakes::create(['kode' => 'AUDIT-DG', 'nama' => 'Dokter Gigi Sintetis', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'user_id' => $doctor->id, 'no_sip' => 'SIP-SINTETIS', 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'AUDIT-RM', 'nama' => 'Pasien Sintetis']);
        $visit = Kunjungan::create(['no_kunjungan' => 'AUDIT-K', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'dokter_id' => $staff->id, 'tanggal' => today(), 'status' => 'selesai']);
        $exam = Pemeriksaan::create(['kunjungan_id' => $visit->id, 'dokter_id' => $staff->id, 'anamnesis' => 'Nyeri sintetis', 'td_sistole_ulang' => 123, 'td_diastole_ulang' => 81, 'nadi_ulang' => 77, 'suhu_ulang' => 36.7, 'clinical_assessment' => ['dental_pain' => ['location' => 'Gigi 36']]]);
        $notes = app(ClinicalNoteRecorder::class);
        $notes->recordFinal($exam, $notes->snapshot($visit, $exam), $doctor->id);
        $exam->update(['signed_at' => now(), 'signed_by_user_id' => $doctor->id]);
        SuratMedis::create(['kunjungan_id' => $visit->id, 'dokter_id' => $staff->id, 'jenis' => 'sakit', 'nomor_surat' => 'SURAT-SINTETIS', 'tanggal' => today()]);
        $this->actingAs($doctor)->get(route('pelayanan.pasien.rekam-medis', $patient))->assertInertia(fn (Assert $page) => $page
            ->where('visits.0.examination.integrityValid', true)
            ->where('visits.0.examination.generalClinicalSummary.TD sistole ulang dokter', '123 mmHg')
            ->where('visits.0.examination.generalClinicalSummary.Nadi ulang dokter', '77 kali/menit')
            ->where('visits.0.examination.generalClinicalSummary.Nyeri gigi (dokter) - Lokasi', 'Gigi 36')
            ->where('visits.0.doctorSip', 'SIP-SINTETIS'));
        $nurse = User::factory()->create(['role' => 'perawat']);
        Nakes::create(['kode' => 'AUDIT-NG', 'nama' => 'Perawat Gigi Sintetis', 'kategori' => 'medis', 'jabatan' => 'perawat', 'poliklinik_id' => $clinic->id, 'user_id' => $nurse->id, 'is_active' => true]);
        $this->actingAs($nurse)->get(route('pelayanan.pasien.rekam-medis', $patient))->assertInertia(fn (Assert $page) => $page->has('visits.0.documents', 0)->where('visits.0.issuedDocuments.0.name', 'SURAT-SINTETIS'));
    }
}
