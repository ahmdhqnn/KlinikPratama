<?php

namespace App\Console\Commands;

use App\ClinicalAuditRecorder;
use App\ClinicalNoteRecorder;
use App\ClinicDocumentNumber;
use App\GeneralConsentService;
use App\HakLayananVerifier;
use App\MedicalDocumentVerificationService;
use App\MedicalLetterData;
use App\Models\Diagnosa;
use App\Models\Farmasi;
use App\Models\GeneralConsent;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\OdontogramFinding;
use App\Models\Pasien;
use App\Models\Pemeriksaan;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\ResepObat;
use App\Models\RuangPoli;
use App\Models\Screening;
use App\Models\SuratMedis;
use App\Models\User;
use App\PersediaanRecorder;
use Illuminate\Console\Command;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SeedDemoClinic extends Command
{
    protected $signature = 'clinic:seed-demo';

    protected $description = 'Membuat pasien sintetis Ahmad Hakin beserta alur demo klinik';

    public function handle(): int
    {
        if (Pasien::withTrashed()->exists()) {
            $this->error('Data pasien sudah ada. Perintah ini tidak menambah pasien demo ganda.');

            return self::FAILURE;
        }

        $request = Request::create('/console/clinic-seed-demo', 'POST');
        $request->setUserResolver(fn () => User::where('role', 'admin')->where('is_active', true)->firstOrFail());

        DB::transaction(function () use ($request): void {
            $admin = $request->user();
            $patient = $this->createPatient($admin, $request);
            $this->addDemoStock();
            $this->createVisits($patient, $admin, $request);
        });

        $this->info('Pasien sintetis Ahmad Hakin dibuat: '.Kunjungan::count().' kunjungan.');

        return self::SUCCESS;
    }

    private function createPatient(User $admin, Request $request): Pasien
    {
        // NIK/NIP sengaja kosong: data sintetis tidak boleh memakai nomor identitas
        // yang tampak sah. Pasien tanpa kepesertaan tetap dapat dilayani (snapshot
        // pending_verification), sehingga demo tidak menuntut direktori kepesertaan.
        $patient = Pasien::create([
            'no_rm' => app(ClinicDocumentNumber::class)->next('pasien', 'RM-DEMO-', 4, 'pasien', 'no_rm'),
            'nama' => 'Ahmad Hakin',
            'nik' => null,
            'nip' => null,
            'kepesertaan_id' => null,
            'tempat_lahir' => 'Jakarta',
            'tanggal_lahir' => '1990-01-01',
            'jenis_kelamin' => 'L',
            'golongan_darah' => 'O',
            'agama' => 'Islam',
            'alamat' => 'Data sintetis untuk demo klinik',
            'pekerjaan' => 'Pegawai (data demo)',
            'riwayat_alergi' => 'Tidak ada alergi obat',
        ]);
        app(ClinicalAuditRecorder::class)->record($request, 'demo.synthetic_patient_created', $patient->id,
            metadata: ['synthetic' => true, 'identity_numbers' => 'not_provided']);

        return $patient;
    }

    private function addDemoStock(): void
    {
        $recorder = app(PersediaanRecorder::class);
        $actor = User::where('role', 'farmasi')->where('is_active', true)->firstOrFail();
        $dental = fn (string $name): bool => str_contains(mb_strtolower($name), '(gigi)')
            || str_contains(mb_strtolower($name), ' gigi')
            || str_ends_with(mb_strtolower(trim($name)), 'gigi');

        Obat::withTrashed()->orderBy('id')->each(function (Obat $medicine) use ($recorder, $actor, $dental): void {
            // Batch bernomor tetap menandai stok yang sudah ditambahkan, sehingga
            // perintah ini tidak pernah menggandakan saldo bila dijalankan ulang.
            if ($medicine->batches()->where('nomor_batch', 'DEMO-2026-'.$medicine->id)->exists()) {
                return;
            }
            if (! $medicine->is_active) {
                // Katalog klinis hanya berisi nama; satuan tampilan diseragamkan
                // agar demo tidak menampilkan kolom kosong. Farmasi tetap wajib
                // memverifikasi metadata sebelum pemakaian nyata.
                $medicine->forceFill([
                    'is_active' => true,
                    'satuan_kecil' => $medicine->satuan_kecil ?: 'Unit',
                    'stok_minimum' => $medicine->stok_minimum ?: 5,
                ])->save();
            }
            $recorder->receive($medicine->id, [
                'depo_id' => $dental($medicine->nama) ? 2 : 1,
                'nomor_batch' => 'DEMO-2026-'.$medicine->id,
                'expired_at' => '2028-12-31',
                'jumlah' => 50,
                'sumber' => 'saldo_awal',
                'referensi' => 'Stok demo klinik (50 unit per item)',
            ], $actor, 'DemoSeed', null);
        });
    }

    private function createVisits(Pasien $patient, User $admin, Request $request): void
    {
        $umum = Poliklinik::where('jenis', 'umum')->where('is_active', true)->firstOrFail();
        $gigi = Poliklinik::where('jenis', 'gigi')->where('is_active', true)->firstOrFail();
        $roomUmum = RuangPoli::where('poliklinik_id', $umum->id)->firstOrFail();
        $roomGigi = RuangPoli::where('poliklinik_id', $gigi->id)->firstOrFail();
        $doctorUmum = Nakes::where('poliklinik_id', $umum->id)->where('jabatan', 'dokter')->firstOrFail();
        $doctorGigi = Nakes::where('poliklinik_id', $gigi->id)->where('jabatan', 'dokter')->firstOrFail();
        $nurseUmum = Nakes::where('poliklinik_id', $umum->id)->where('jabatan', 'perawat')->firstOrFail();
        $nurseGigi = Nakes::where('poliklinik_id', $gigi->id)->where('jabatan', 'terapis_gigi')->firstOrFail();
        $pharmacist = User::where('role', 'farmasi')->where('is_active', true)->orderBy('id')->firstOrFail();
        $registrar = User::where('role', 'pendaftaran')->where('is_active', true)->firstOrFail();
        $today = today();

        $makeVisit = function (Poliklinik $clinic, RuangPoli $room, Nakes $doctor, string $status, int $queue, string $note) use ($patient, $admin, $request, $registrar, $today): Kunjungan {
            $date = $today->toDateString();
            $compact = str_replace('-', '', $date);
            $visit = Kunjungan::create([
                ...app(HakLayananVerifier::class)->patient($patient, $request),
                'no_kunjungan' => app(ClinicDocumentNumber::class)->next('kunjungan-'.$compact, 'KNJ-'.$compact.'-', 4, 'kunjungan', 'no_kunjungan'),
                'no_antrian' => $queue,
                'pasien_id' => $patient->id,
                'poliklinik_id' => $clinic->id,
                'layanan_poli_id' => $clinic->layananPoli()->active()->ordered()->value('id'),
                'ruang_poli_id' => $room->id,
                'dokter_id' => $doctor->id,
                'registered_by' => $registrar->id,
                'tanggal' => $date,
                'status' => $status,
                'jenis_pasien' => 'baru',
                'catatan' => $note,
                'arrived_at' => now()->subMinutes(90),
            ]);
            $this->recordConsent($visit, $patient, $admin);

            return $visit;
        };

        // 1. Poli Umum selesai penuh: pengkajian, RME final, resep diserahkan, surat QR.
        $umumDone = $makeVisit($umum, $roomUmum, $doctorUmum, 'selesai', 1, 'Demam dan batuk berdahak sejak dua hari');
        $this->screening($umumDone, $nurseUmum, [
            'keluhan' => 'Demam naik turun, batuk berdahak, tenggorokan nyeri sejak 2 hari',
            'lama_keluhan' => '2 hari',
            'td_sistole' => 118, 'td_diastole' => 76, 'nadi' => 88, 'suhu' => 38.0, 'respirasi' => 18, 'spo2' => 98,
            'berat_badan' => 70, 'tinggi_badan' => 170, 'lingkar_perut' => 84,
            'status_alergi' => 'tidak_ada', 'riwayat_alergi' => 'Tidak ada alergi obat',
            'kesimpulan_triase' => 'hijau', 'triase_perawat' => 'hijau', 'prioritas_layanan' => 'normal',
            'konfirmasi_riwayat' => true,
        ]);
        $exam = $this->examination($umumDone, $doctorUmum, [
            'anamnesis' => 'Febris hari ke-2, batuk berdahak, odinofagia ringan. Tidak ada sesak atau nyeri dada.',
            'pemeriksaan_fisik' => 'KU sakit ringan, kompos mentis. Faring hiperemis (+), tonsil T1-T1. Paru vesikuler, ronki (-).',
            'edukasi' => 'Istirahat cukup, minum air 2 liter/hari, obat sesuai aturan. Kembali bila demam > 3 hari atau sesak.',
            'non_farmakologis' => 'Istirahat dan kompres hangat bila demam.',
            'kondisi_akhir' => 'Stabil, rawat jalan',
            'disposisi' => 'pulang',
            'kontrol_berikutnya' => $today->copy()->addDays(3)->toDateString(),
        ]);
        Diagnosa::create(['pemeriksaan_id' => $exam->id, 'kode_icd10' => 'J06.9', 'code_system' => 'icd10_who', 'coding_status' => 'verified', 'nama_diagnosa' => 'Infeksi saluran napas atas akut, tidak spesifik', 'jenis' => 'utama']);

        $rx = Resep::create(['no_resep' => 'RSP-DEMO-'.$today->format('Ymd').'-01', 'kunjungan_id' => $umumDone->id, 'dokter_id' => $doctorUmum->id, 'status' => 'selesai']);
        $pcm = Obat::where('kode', 'KP-OBT-01')->firstOrFail();
        $omp = Obat::where('kode', 'KP-OBT-08')->firstOrFail();
        $itemPcm = ResepObat::create(['resep_id' => $rx->id, 'obat_id' => $pcm->id, 'nama_obat' => $pcm->nama, 'jumlah' => 10, 'satuan' => 'Tablet', 'rute_pemberian' => 'oral', 'aturan_pakai' => '3 x 1 tablet sesudah makan bila demam', 'jenis' => 'jadi', 'stok_dikurangi' => true]);
        $itemOmp = ResepObat::create(['resep_id' => $rx->id, 'obat_id' => $omp->id, 'nama_obat' => $omp->nama, 'jumlah' => 10, 'satuan' => 'Kapsul', 'rute_pemberian' => 'oral', 'aturan_pakai' => '2 x 1 kapsul 30 menit sebelum makan', 'jenis' => 'jadi', 'stok_dikurangi' => true]);
        $this->finalizeNote($exam, $umumDone, $doctorUmum);

        $dispensing = Farmasi::create([
            'kunjungan_id' => $umumDone->id, 'resep_id' => $rx->id, 'petugas_id' => $pharmacist->id,
            'status' => 'selesai', 'prepared_at' => now()->subMinutes(20), 'dispensed_by' => $pharmacist->id,
            'dispensed_at' => now()->subMinutes(10),
            'recipient_name' => $patient->nama, 'recipient_relationship' => 'Pasien sendiri',
            'recipient_verified' => true, 'counseling_completed' => true,
            'counseling_notes' => 'Cara minum, penyimpanan, dan tanda bahaya telah dijelaskan kepada pasien demo.',
            'catatan' => 'Obat diserahkan lengkap.',
        ]);
        foreach ([[$itemPcm, $pcm, 10], [$itemOmp, $omp, 10]] as [$item, $medicine, $qty]) {
            $pharmacyItem = $dispensing->items()->create(['resep_obat_id' => $item->id, 'obat_id' => $medicine->id, 'jumlah_diberikan' => $qty, 'aturan_pakai' => $item->aturan_pakai]);
            app(PersediaanRecorder::class)->issue($medicine->id, $qty, $pharmacist, $umumDone->fresh(), 'Farmasi', $dispensing->id, $pharmacyItem->id);
        }
        $umumDone->forceFill(['finished_at' => now()->subMinutes(5)])->update();

        $snapshot = app(MedicalLetterData::class)->snapshot($umumDone->fresh(), $doctorUmum, $today);
        $sakit = SuratMedis::create([
            'kunjungan_id' => $umumDone->id, 'dokter_id' => $doctorUmum->id, 'jenis' => 'sakit',
            'nomor_surat' => 'SKS-DEMO-'.$today->format('Ymd'), 'tanggal' => $today,
            'konten' => 'Dianjurkan beristirahat cukup dan kontrol kembali bila keluhan berlanjut.',
            'document_data' => $snapshot + ['details' => ['rest_start' => $today->toDateString(), 'rest_end' => $today->copy()->addDay()->toDateString()], 'replacement' => null],
        ]);
        app(MedicalDocumentVerificationService::class)->issue($sakit, $admin);
        $resume = SuratMedis::create([
            'kunjungan_id' => $umumDone->id, 'dokter_id' => $doctorUmum->id, 'jenis' => 'ringkasan',
            'nomor_surat' => 'RSM-DEMO-'.$today->format('Ymd'), 'tanggal' => $today, 'konten' => null,
            'document_data' => $snapshot + ['details' => [], 'replacement' => null],
        ]);
        app(MedicalDocumentVerificationService::class)->issue($resume, $admin);

        // 2. Poli Gigi selesai: pengkajian gigi, odontogram, diagnosis, RME final.
        $gigiDone = $makeVisit($gigi, $roomGigi, $doctorGigi, 'selesai', 1, 'Ngilu gigi geraham kanan bawah saat minum dingin');
        $this->screening($gigiDone, $nurseGigi, [
            'keluhan' => 'Gigi geraham kanan bawah berlubang dan ngilu saat minum dingin sejak 4 hari',
            'lama_keluhan' => '4 hari',
            'td_sistole' => 120, 'td_diastole' => 78, 'nadi' => 78, 'suhu' => 36.6, 'respirasi' => 18, 'spo2' => 99,
            'berat_badan' => 70, 'tinggi_badan' => 170,
            'status_alergi' => 'tidak_ada', 'riwayat_alergi' => 'Tidak ada alergi obat',
            'skala_nyeri' => 5, 'lokasi_nyeri_gigi' => 'Regio 46 kanan bawah',
            'pemicu_nyeri_gigi' => ['dingin', 'manis', 'mengunyah'],
            'durasi_keluhan_gigi' => 'Nyeri tajam 1-2 menit setelah rangsang dingin',
            'extraoral_symmetry' => 'symmetric', 'extraoral_swelling' => 'none',
            'dental_red_flags' => ['none'],
            'mukosa_mulut' => ['lidah' => 'normal', 'pipi' => 'normal', 'bibir' => 'normal', 'palatum' => 'normal', 'gusi' => 'normal'],
            'kesimpulan_triase' => 'hijau', 'triase_perawat' => 'hijau', 'prioritas_layanan' => 'normal',
            'konfirmasi_riwayat' => true,
        ]);
        $gigiExam = $this->examination($gigiDone, $doctorGigi, [
            'anamnesis' => 'Ngilu tajam pada gigi 46 saat rangsang dingin dan manis sejak 4 hari, tanpa nyeri spontan.',
            'pemeriksaan_fisik' => 'Gigi 46 kavitas oklusal, sondasi nyeri (+), perkusi (-), mobilitas normal. Mukosa oral normal.',
            'pemeriksaan_ekstraoral' => 'Wajah simetris, tidak ada pembengkakan atau pembesaran kelenjar.',
            'riwayat_perawatan_gigi' => 'Belum pernah dilakukan perawatan pada gigi 46',
            'kebiasaan_gigi' => 'Menyikat gigi 2 x sehari, jarang menggunakan dental floss',
            'edukasi' => 'Hindari makanan manis dan dingin sementara, sikat gigi 2 x sehari, kontrol untuk restorasi.',
            'non_farmakologis' => 'Hindari rangsang termal pada gigi 46.',
            'kondisi_akhir' => 'Stabil, rawat jalan',
            'disposisi' => 'pulang',
            'ringkasan_odontogram' => 'Karies oklusal gigi 46',
        ]);
        Diagnosa::create(['pemeriksaan_id' => $gigiExam->id, 'kode_icd10' => 'K02.1', 'code_system' => 'icd10_who', 'coding_status' => 'verified', 'nama_diagnosa' => 'Karies dentin', 'jenis' => 'utama', 'dental_location' => '46']);
        OdontogramFinding::create([
            'kunjungan_id' => $gigiDone->id, 'tooth_fdi' => '46', 'surface' => 'O', 'finding_code' => 'caries',
            'notes' => 'Kavitas oklusal dengan nyeri rangsang dingin',
            'details' => ['activity' => 'active', 'site' => 'primary', 'depth' => 'dentin', 'pulpal' => 'reversible', 'periapical' => 'normal', 'icdas' => '5', 'black_class' => 'I', 'assessment' => 'Karies dentin aktif, rencana restorasi komposit'],
            'recorded_by_user_id' => $doctorGigi->user_id,
        ]);
        $this->finalizeNote($gigiExam, $gigiDone, $doctorGigi);

        // 3. Antrean menunggu hari ini, siap didemokan dari pendaftaran/perawat.
        $makeVisit($umum, $roomUmum, $doctorUmum, 'menunggu', 2, 'Kontrol tekanan darah dan keluhan pusing ringan');

        // 4. Menunggu telaah dan penyerahan farmasi, siap didemokan apoteker.
        $rxVisit = $makeVisit($umum, $roomUmum, $doctorUmum, 'farmasi', 3, 'Ruam gatal pada tangan sejak dua hari');
        $this->screening($rxVisit, $nurseUmum, [
            'keluhan' => 'Bercak kemerahan dan gatal pada punggung tangan setelah kontak cairan pembersih',
            'lama_keluhan' => '2 hari',
            'td_sistole' => 116, 'td_diastole' => 74, 'nadi' => 76, 'suhu' => 36.5, 'respirasi' => 18, 'spo2' => 99,
            'berat_badan' => 70, 'tinggi_badan' => 170,
            'status_alergi' => 'tidak_ada', 'riwayat_alergi' => 'Tidak ada alergi obat',
            'kesimpulan_triase' => 'hijau', 'triase_perawat' => 'hijau', 'prioritas_layanan' => 'normal',
            'konfirmasi_riwayat' => true,
        ]);
        $rxExam = $this->examination($rxVisit, $doctorUmum, [
            'anamnesis' => 'Makula eritematosa berbatas tegas dan pruritus pada dorsum manus bilateral setelah kontak deterjen baru.',
            'pemeriksaan_fisik' => 'Dorsum manus: plak eritematosa ringan, skuama tipis, tanda infeksi sekunder (-).',
            'edukasi' => 'Hindari deterjen pemicu, gunakan pelembap setelah mencuci tangan.',
            'non_farmakologis' => 'Kompres sejuk bila gatal memberat.',
            'kondisi_akhir' => 'Keadaan umum baik',
            'disposisi' => 'pulang',
        ]);
        Diagnosa::create(['pemeriksaan_id' => $rxExam->id, 'kode_icd10' => 'L23.9', 'code_system' => 'icd10_who', 'coding_status' => 'verified', 'nama_diagnosa' => 'Dermatitis kontak alergi, penyebab tidak spesifik', 'jenis' => 'utama']);
        $this->finalizeNote($rxExam, $rxVisit, $doctorUmum);
        $rxPending = Resep::create(['no_resep' => 'RSP-DEMO-'.$today->format('Ymd').'-02', 'kunjungan_id' => $rxVisit->id, 'dokter_id' => $doctorUmum->id, 'status' => 'menunggu']);
        $cetirizine = Obat::where('kode', 'KP-OBT-07')->firstOrFail();
        $cream = Obat::where('kode', 'KP-OBT-10')->firstOrFail();
        ResepObat::create(['resep_id' => $rxPending->id, 'obat_id' => $cetirizine->id, 'nama_obat' => $cetirizine->nama, 'jumlah' => 10, 'satuan' => 'Tablet', 'rute_pemberian' => 'oral', 'aturan_pakai' => '1 x 1 tablet malam hari sesudah makan', 'jenis' => 'jadi', 'is_resep_luar' => false]);
        ResepObat::create(['resep_id' => $rxPending->id, 'obat_id' => $cream->id, 'nama_obat' => $cream->nama, 'jumlah' => 1, 'satuan' => 'Tube', 'rute_pemberian' => 'topikal', 'aturan_pakai' => '2 x sehari oles tipis pada area ruam', 'jenis' => 'jadi', 'is_resep_luar' => false]);
        Farmasi::create(['kunjungan_id' => $rxVisit->id, 'resep_id' => $rxPending->id, 'status' => 'menunggu']);
    }

    private function screening(Kunjungan $visit, Nakes $nurse, array $data): void
    {
        Screening::create([
            'kunjungan_id' => $visit->id,
            'petugas_id' => $nurse->id,
            'recorded_by_user_id' => $nurse->user_id,
            'started_at' => now()->subMinutes(60),
            'submitted_at' => now()->subMinutes(50),
            'last_submitted_at' => now()->subMinutes(50),
            'submitted_by_user_id' => $nurse->user_id,
            'submitted_petugas_id' => $nurse->id,
            'vitals_measured_at' => now()->subMinutes(55),
            'triaged_at' => now()->subMinutes(52),
            'sumber_informasi' => 'pasien',
            ...$data,
            'signature_path_snapshot' => $nurse->user?->signature_path,
        ]);
    }

    private function examination(Kunjungan $visit, Nakes $doctor, array $data): Pemeriksaan
    {
        return Pemeriksaan::create([
            'kunjungan_id' => $visit->id,
            'dokter_id' => $doctor->id,
            'started_at' => now()->subMinutes(40),
            'status' => 'selesai',
            ...$data,
        ]);
    }

    private function finalizeNote(Pemeriksaan $examination, Kunjungan $visit, Nakes $doctor): void
    {
        $recorder = app(ClinicalNoteRecorder::class);
        $recorder->recordFinal($examination, $recorder->snapshot($visit->fresh(), $examination), $doctor->user_id);
        $examination->update([
            'signed_at' => now()->subMinutes(15),
            'signed_by_user_id' => $doctor->user_id,
            'signature_path_snapshot' => $doctor->user?->signature_path,
        ]);
    }

    private function recordConsent(Kunjungan $visit, Pasien $patient, User $admin): void
    {
        $requestId = (string) Str::uuid();
        $consent = new GeneralConsent([
            'pasien_id' => $patient->id, 'kunjungan_id' => $visit->id,
            'request_id' => $requestId, 'request_hash' => hash('sha256', $requestId),
            'decision' => 'accepted', 'satusehat_sharing_decision' => 'undocumented',
            'text_version' => GeneralConsentService::VERSION, 'text_snapshot' => GeneralConsentService::TEXT,
            'signer_name' => $patient->nama, 'signer_relationship' => 'patient',
            'recorded_by' => $admin->id, 'recorded_at' => now()->subMinutes(85),
            'signature_token' => (string) Str::uuid(),
        ]);
        $consent->signature_hash = app(GeneralConsentService::class)->signature($consent, (string) config('app.key'));
        $consent->save();
        $visit->forceFill(['general_consent_id' => $consent->id])->save();
    }
}
