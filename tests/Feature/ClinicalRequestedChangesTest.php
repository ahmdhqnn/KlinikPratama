<?php

namespace Tests\Feature;

use App\ClinicalNoteRecorder;
use App\JadwalPraktikResolver;
use App\KepesertaanRegistry;
use App\Models\JadwalDokter;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\User;
use App\PatientRegistrationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class ClinicalRequestedChangesTest extends TestCase
{
    use RefreshDatabase;

    public function test_quantity_choices_are_validated_saved_and_do_not_change_stock(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $payload = ['kode' => 'QTY', 'nama' => 'Obat uji jumlah', 'jenis' => 'obat', 'satuan_kecil' => 'tablet', 'konversi_satuan' => 1, 'stok_minimum' => 0, 'is_active' => true, 'pilihan_jumlah' => '5, 10, 15'];
        $this->post(route('master.obat.store'), $payload)->assertSessionHasNoErrors();
        $medicine = Obat::where('kode', 'QTY')->sole();
        $this->assertSame([5, 10, 15], $medicine->prescriptionQuantities());
        $this->assertEquals(0, $medicine->stok);
        foreach (['5,5', '0,10', '1.5,10', '-1', '10000', '5,abc'] as $invalid) {
            $this->put(route('master.obat.update', $medicine), [...$payload, 'pilihan_jumlah' => $invalid])->assertSessionHasErrors('pilihan_jumlah');
            $this->assertSame([5, 10, 15], $medicine->fresh()->prescriptionQuantities());
        }
        $this->actingAs(User::factory()->create(['role' => 'dokter']))->put(route('master.obat.update', $medicine), $payload)->assertForbidden();
    }

    public function test_service_days_have_no_fixed_hours_and_friday_requires_an_explicit_exception(): void
    {
        $this->travelTo('2026-12-07 09:00:00');
        $clinic = Poliklinik::create(['kode' => 'DAY', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'DAY', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'is_active' => true]);
        $resolver = app(JadwalPraktikResolver::class);
        $this->assertSame(4, $resolver->applyAsnTemplate($doctor->id, $clinic->id, today()->toDateString()));
        $this->assertSame(0, $resolver->applyAsnTemplate($doctor->id, $clinic->id, today()->toDateString()));
        $this->assertSame(0, JadwalDokter::whereNotNull('jam_mulai')->count());
        $this->assertTrue($resolver->doctors($clinic->id, today())->contains('id', $doctor->id));
        $friday = today()->addDays(4);
        JadwalDokter::create(['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'hari' => 'jumat', 'jam_mulai' => '08:00', 'jam_selesai' => '16:00', 'is_active' => true]);
        $this->assertCount(0, $resolver->doctors($clinic->id, $friday));
        DB::table('jadwal_khusus_dokter')->insert(['dokter_id' => $doctor->id, 'poliklinik_id' => $clinic->id, 'tanggal' => $friday->toDateString(), 'is_active' => true, 'alasan' => 'Pelayanan khusus disetujui klinik']);
        $this->assertTrue($resolver->doctors($clinic->id, $friday)->contains('id', $doctor->id));
        $this->assertSame('', $resolver->doctorSchedule($doctor->id, $friday)->first()['start']);
    }

    public function test_local_complaint_saves_independently_from_physical_findings_and_is_snapshotted(): void
    {
        [$user, $visit] = $this->clinicalVisit();
        $this->actingAs($user)->post(route('pelayanan.pemeriksaan.store', $visit), ['section' => 'anamnesis', 'anamnesis' => 'Keluhan pasien', 'keluhan_lokal' => 'Siku kanan: nyeri saat bergerak'])->assertSessionHasNoErrors();
        $exam = Pemeriksaan::where('kunjungan_id', $visit->id)->sole();
        $this->assertSame('Siku kanan: nyeri saat bergerak', $exam->keluhan_lokal);
        $this->post(route('pelayanan.pemeriksaan.store', $visit), ['section' => 'pemeriksaan', 'pemeriksaan_fisik' => 'Tidak tampak pembengkakan'])->assertSessionHasNoErrors();
        $this->assertSame('Siku kanan: nyeri saat bergerak', $exam->fresh()->keluhan_lokal);
        $this->assertSame('Siku kanan: nyeri saat bergerak', app(ClinicalNoteRecorder::class)->snapshot($visit, $exam->fresh())['keluhan_lokal']);
    }

    public function test_stale_schedules_and_new_exceptions_cannot_cross_the_doctors_assignment(): void
    {
        [$user, $visit] = $this->clinicalVisit();
        $other = Poliklinik::create(['kode' => 'OTHER', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'is_active' => true]);
        $data = ['dokter_id' => $visit->dokter_id, 'poliklinik_id' => $other->id, 'tanggal' => today()->toDateString(), 'is_active' => true, 'alasan' => 'Uji penugasan'];
        $this->actingAs(User::factory()->create(['role' => 'super_admin']))
            ->post(route('pendaftaran.jadwal-praktik.pengecualian.store'), $data)->assertSessionHasErrors('poliklinik_id');
        $this->assertDatabaseCount('jadwal_khusus_dokter', 0);
        DB::table('jadwal_khusus_dokter')->insert($data);
        $resolver = app(JadwalPraktikResolver::class);
        $this->assertCount(0, $resolver->doctors($other->id, today()));
        $this->assertCount(0, $resolver->doctorSchedule($visit->dokter_id, today()));
        $this->actingAs($user)->post(route('pendaftaran.jadwal-praktik.pengecualian.store'), $data)->assertForbidden();
    }

    public function test_prescription_uses_master_unit_and_accepts_manual_quantity(): void
    {
        [$user, $visit] = $this->clinicalVisit();
        $medicine = Obat::create(['kode' => 'RX', 'nama' => 'Obat resep uji', 'jenis' => 'obat', 'satuan_kecil' => 'tablet', 'pilihan_jumlah' => [5, 10], 'is_active' => true]);
        $this->actingAs($user)->post(route('pelayanan.pemeriksaan.resep.store', $visit), ['obat_id' => $medicine->id, 'jumlah' => 7, 'satuan' => 'botol', 'jenis' => 'jadi', 'aturan_pakai' => 'Sesuai instruksi dokter'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('resep_obat', ['obat_id' => $medicine->id, 'jumlah' => 7, 'satuan' => 'tablet']);
        $this->assertEquals(0, $medicine->fresh()->stok);
        $this->post(route('pelayanan.pemeriksaan.resep.store', $visit), ['obat_id' => $medicine->id, 'jumlah' => 5, 'jenis' => 'jadi', 'aturan_pakai' => 'Sesuai instruksi dokter'])->assertSessionHasErrors('obat_id');
        $this->assertDatabaseCount('resep_obat', 1);
    }

    public function test_nonemployee_unit_is_optional_and_legacy_unit_is_only_accepted_for_its_existing_patient(): void
    {
        $actor = User::factory()->create(['role' => 'pendaftaran']);
        $patient = Pasien::create(['no_rm' => 'UNIT-OLD', 'nama' => 'Pasien Uji', 'unit_kerja' => 'Biro lama belum dipetakan']);
        $request = Request::create('/test', 'POST', ['nama' => 'Pasien Uji', 'unit_kerja' => $patient->unit_kerja]);
        $request->setUserResolver(fn () => $actor);
        $service = app(PatientRegistrationService::class);
        $this->assertSame($patient->unit_kerja, $service->validateManual($request, existingPatient: $patient)['unit_kerja']);
        $request->merge(['unit_kerja' => null]);
        $this->assertNull($service->validateManual($request)['unit_kerja']);
        $request->merge(['unit_kerja' => 'Umum / Non-Pegawai']);
        $this->assertSame('Umum / Non-Pegawai', $service->validateManual($request)['unit_kerja']);
        $request->merge(['unit_kerja' => $patient->unit_kerja]);
        $this->expectException(ValidationException::class);
        $service->validateManual($request);
    }

    public function test_membership_unit_update_syncs_current_identity_but_preserves_visit_snapshot(): void
    {
        [$actor, $visit] = $this->clinicalVisit();
        $registry = app(KepesertaanRegistry::class);
        $payload = ['nama' => 'Peserta Uji', 'nik' => '0000000000000099', 'nip' => '000000000000000099', 'kategori' => 'asn', 'status_kepegawaian' => 'aktif', 'unit_kerja' => 'SETMEN', 'tempat_lahir' => 'Jakarta', 'tanggal_lahir' => '1990-01-01', 'jenis_kelamin' => 'P', 'agama' => 'Islam', 'alamat' => 'Alamat sintetis', 'hak_layanan' => true, 'referensi_bukti' => 'Daftar sintetis'];
        $member = $registry->save($payload, $actor);
        $visit->pasien->update(['kepesertaan_id' => $member->id, 'nik' => $member->nik, 'unit_kerja' => 'SETMEN']);
        $visit->update(['unit_kerja' => 'SETMEN', 'hak_layanan_snapshot' => ['unit_kerja' => 'SETMEN']]);
        $snapshot = $visit->fresh()->hak_layanan_snapshot;
        $registry->save([...$payload, 'unit_kerja' => 'D2'], $actor, $member);
        $this->assertSame('D2', $visit->pasien->fresh()->unit_kerja);
        $this->assertSame($member->nik, $visit->pasien->fresh()->nik);
        $this->assertSame('SETMEN', $visit->fresh()->unit_kerja);
        $this->assertSame($snapshot, $visit->fresh()->hak_layanan_snapshot);
        $this->assertTrue((bool) $member->fresh()->hak_layanan);
    }

    private function clinicalVisit(): array
    {
        $this->travelTo('2026-12-10 09:00:00');
        $user = User::factory()->create(['role' => 'dokter', 'is_active' => true]);
        $clinic = Poliklinik::create(['kode' => 'REQ', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $doctor = Nakes::create(['kode' => 'REQ', 'nama' => 'Dokter Uji', 'kategori' => 'medis', 'jabatan' => 'dokter', 'poliklinik_id' => $clinic->id, 'user_id' => $user->id, 'is_active' => true]);
        $patient = Pasien::create(['no_rm' => 'REQ', 'nama' => 'Pasien Uji']);
        $visit = Kunjungan::create(['no_kunjungan' => 'REQ', 'pasien_id' => $patient->id, 'poliklinik_id' => $clinic->id, 'dokter_id' => $doctor->id, 'tanggal' => today(), 'status' => 'pemeriksaan']);
        Screening::create(['kunjungan_id' => $visit->id, 'submitted_at' => now()]);

        return [$user, $visit];
    }
}
