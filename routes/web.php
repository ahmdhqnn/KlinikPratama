<?php

use App\Http\Controllers\AdminActivityLogController;
use App\Http\Controllers\AdminAssistanceAuditController;
use App\Http\Controllers\AdminReportController;
use App\Http\Controllers\AggregateClinicalReportController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DiagnosisCodingCorrectionController;
use App\Http\Controllers\DirectMedicinePatientSearchController;
use App\Http\Controllers\DoctorPatientRecapController;
use App\Http\Controllers\DokterDashboardController;
use App\Http\Controllers\DokterObatLangsungController;
use App\Http\Controllers\DokterTindakanController;
use App\Http\Controllers\FarmasiDashboardController;
use App\Http\Controllers\FarmasiMandiriController;
use App\Http\Controllers\GeneralConsentController;
use App\Http\Controllers\KepesertaanController;
use App\Http\Controllers\LaporanController;
use App\Http\Controllers\Master\ClinicalTerminologyController;
use App\Http\Controllers\Master\MasterDataExportController;
use App\Http\Controllers\Master\NakesController;
use App\Http\Controllers\Master\ObatController;
use App\Http\Controllers\Master\PharmacyCredentialController;
use App\Http\Controllers\Master\PoliklinikController;
use App\Http\Controllers\MedicalDocumentVerificationController;
use App\Http\Controllers\MedicalInformationReleaseController;
use App\Http\Controllers\Pelayanan\FarmasiController;
use App\Http\Controllers\Pelayanan\KunjunganController;
use App\Http\Controllers\Pelayanan\PasienController;
use App\Http\Controllers\Pelayanan\PatientDocumentController;
use App\Http\Controllers\Pelayanan\PemeriksaanController;
use App\Http\Controllers\Pelayanan\ScreeningController;
use App\Http\Controllers\Pelayanan\TindakanPerawatController;
use App\Http\Controllers\Pelayanan\VisitAttachmentController;
use App\Http\Controllers\Pelayanan\VisitNurseController;
use App\Http\Controllers\Pendaftaran\RegistrationController;
use App\Http\Controllers\PerawatDashboardController;
use App\Http\Controllers\PersuratanController;
use App\Http\Controllers\PharmacyClinicalReviewController;
use App\Http\Controllers\PharmacyMedicineUsageController;
use App\Http\Controllers\ProcedureConsentController;
use App\Http\Controllers\ProcedureConsentTemplateController;
use App\Http\Controllers\ProcedureSignatureController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\SessionActivityController;
use App\Http\Controllers\SettingController;
use App\Http\Controllers\Stok\InventoryHistoryController;
use App\Http\Controllers\Stok\PersediaanController;
use App\Http\Controllers\UserController;
use App\Http\Middleware\AuditAdminAssistanceFailures;
use App\Http\Middleware\EnforceClinicalSession;
use App\Http\Middleware\EnsureAdminRole;
use App\Http\Middleware\EnsureRegistrationRole;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\EnsureSuperAdminRole;
use App\Http\Middleware\EnsureWorkflowAccess;
use App\Http\Middleware\RedirectRegistrationRole;
use Illuminate\Support\Facades\Route;

// Auth
Route::get('/verification-document/{token}', [MedicalDocumentVerificationController::class, 'show'])
    ->where('token', '[a-f0-9]{64}')->middleware('throttle:30,1')
    ->withoutMiddleware(EnforceClinicalSession::class)->name('medical-document.verify');
Route::get('tanda-tangan/tindakan/selesai', [ProcedureSignatureController::class, 'complete'])
    ->withoutMiddleware(EnforceClinicalSession::class)->name('procedure-signature.complete');
Route::prefix('tanda-tangan/tindakan/{token}')->where(['token' => '[a-f0-9]{64}'])
    ->name('procedure-signature.')->withoutMiddleware(EnforceClinicalSession::class)->group(function (): void {
        Route::get('/', [ProcedureSignatureController::class, 'patient'])->middleware('throttle:30,1')->name('patient');
        Route::post('/hubungkan', [ProcedureSignatureController::class, 'pair'])->middleware('throttle:8,1')->name('pair');
        Route::post('/kirim', [ProcedureSignatureController::class, 'sign'])->middleware('throttle:8,1')->name('sign');
    });
Route::get('/login', [LoginController::class, 'showLoginForm'])->name('login')->middleware('guest');
Route::get('/bantuan-akses', [LoginController::class, 'assistance'])->name('auth.assistance');
Route::post('/login', [LoginController::class, 'login'])->middleware(['guest', 'throttle:login']);
Route::post('/logout', [LoginController::class, 'logout'])->name('logout');
Route::post('/session/activity', SessionActivityController::class)->middleware(['auth', 'throttle:30,1'])->name('session.activity');
Route::get('/session/status', [SessionActivityController::class, 'status'])->middleware(['auth', 'throttle:60,1'])->name('session.status');

Route::middleware(['auth', EnsureRole::class.':super_admin,admin,dokter,perawat,farmasi,pendaftaran'])->prefix('profile')->name('profile.')->group(function (): void {
    Route::get('/', [ProfileController::class, 'show'])->name('show');
    Route::put('/', [ProfileController::class, 'update'])->name('update');
    Route::put('/password', [ProfileController::class, 'updatePassword'])->name('password');
    Route::put('/signing-pin', [ProfileController::class, 'updateSigningPin'])->name('signing-pin');
    Route::get('/photo', [ProfileController::class, 'photo'])->name('photo');
    Route::post('/photo', [ProfileController::class, 'uploadPhoto'])->name('photo.upload');
    Route::delete('/photo', [ProfileController::class, 'deletePhoto'])->name('photo.delete');
    Route::get('/signature', [ProfileController::class, 'signature'])->name('signature');
    Route::post('/signature', [ProfileController::class, 'uploadSignature'])->name('signature.upload');
    Route::delete('/signature', [ProfileController::class, 'deleteSignature'])->name('signature.delete');
});

// Authenticated routes
Route::middleware(['auth', EnsureRole::class.':super_admin,admin,dokter,perawat,farmasi,pendaftaran', RedirectRegistrationRole::class])->group(function () {
    Route::prefix('persetujuan-tindakan/sesi/{signing}')->name('procedure-signature.')
        ->middleware(EnsureRole::class.':dokter,perawat')->group(function (): void {
            Route::get('/', [ProcedureSignatureController::class, 'show'])->name('show');
            Route::post('/perangkat-perawat', [ProcedureSignatureController::class, 'nurseSign'])->middleware(EnsureRole::class.':perawat')->name('nurse-sign');
            Route::post('/saksi', [ProcedureSignatureController::class, 'witness'])->middleware(EnsureRole::class.':perawat')->name('witness');
            Route::post('/batal', [ProcedureSignatureController::class, 'cancel'])->middleware(EnsureRole::class.':dokter')->name('cancel');
        });
    Route::get('verifikasi/persetujuan-umum/{token}', [GeneralConsentController::class, 'verify'])
        ->whereUuid('token')->middleware(EnsureRole::class.':super_admin,admin,pendaftaran,perawat,dokter')
        ->withoutMiddleware(RedirectRegistrationRole::class)->name('general-consent.verify');

    Route::prefix('kunjungan/{kunjungan}/persetujuan-umum')->name('general-consent.')
        ->middleware(EnsureRole::class.':super_admin,admin,pendaftaran,perawat,dokter')->withoutMiddleware(RedirectRegistrationRole::class)->group(function (): void {
            Route::get('/', [GeneralConsentController::class, 'show'])->name('show');
            Route::post('/', [GeneralConsentController::class, 'store'])->name('store');
            Route::get('/bukti/{consent}', [GeneralConsentController::class, 'evidence'])->name('evidence');
        });

    Route::prefix('kunjungan/{kunjungan}/tindakan/{procedure}/persetujuan')->name('procedure-consent.')
        ->middleware(EnsureRole::class.':dokter,perawat')->group(function (): void {
            Route::get('/', [ProcedureConsentController::class, 'show'])->name('show');
            Route::post('/', [ProcedureConsentController::class, 'store'])->middleware(EnsureRole::class.':dokter')->name('store');
            Route::get('/bukti/{consent}', [ProcedureConsentController::class, 'evidence'])->name('evidence');
        });

    Route::middleware(EnsureRole::class.':dokter,pendaftaran')->withoutMiddleware(RedirectRegistrationRole::class)->group(function (): void {
        Route::get('/pelepasan-informasi/{kunjungan}', [MedicalInformationReleaseController::class, 'show'])->name('information-release.show');
        Route::post('/pelepasan-informasi/{kunjungan}', [MedicalInformationReleaseController::class, 'store'])->name('information-release.store');
    });

    Route::prefix('persuratan')->name('persuratan.')->middleware(EnsureRole::class.':super_admin,admin,dokter')->group(function (): void {
        Route::get('/', [PersuratanController::class, 'index'])->name('index');
        Route::get('terbitkan/{kunjungan}', [PersuratanController::class, 'createLetter'])->name('surat.create');
        Route::post('terbitkan/{kunjungan}', [PersuratanController::class, 'storeLetter'])->name('surat.store');
        Route::get('kunjungan/{kunjungan}/resep', [PersuratanController::class, 'printPrescription'])->name('resep.cetak');
        Route::get('surat/{suratMedis}', [PersuratanController::class, 'printLetter'])->name('surat.cetak');
        Route::post('surat/{suratMedis}/batalkan', [MedicalDocumentVerificationController::class, 'void'])->middleware(EnsureRole::class.':dokter')->name('surat.void');
        Route::get('rujukan/{rujukanInternal}', [PersuratanController::class, 'printReferral'])->name('rujukan.cetak');
        Route::middleware(EnsureSuperAdminRole::class)->group(function (): void {
            Route::post('template', [PersuratanController::class, 'storeTemplate'])->name('template.store');
            Route::put('template/{template}', [PersuratanController::class, 'updateTemplate'])->name('template.update');
            Route::delete('template/{template}', [PersuratanController::class, 'destroyTemplate'])->name('template.destroy');
        });
    });

    Route::middleware(EnsureRole::class.':perawat')->group(function (): void {
        Route::get('/perawat/laporan-pengkajian', [ScreeningController::class, 'history'])->name('perawat.laporan-pengkajian');
        Route::get('/perawat/laporan-pengkajian/export', [ScreeningController::class, 'exportReport'])->name('perawat.laporan-pengkajian.export');
        Route::get('/perawat/laporan-tindakan', [TindakanPerawatController::class, 'report'])->name('perawat.laporan-tindakan');
        Route::get('/perawat/laporan-tindakan/cetak', [TindakanPerawatController::class, 'printReport'])->name('perawat.laporan-tindakan.cetak');
        Route::get('/perawat/laporan-tindakan/export', [TindakanPerawatController::class, 'exportReport'])->name('perawat.laporan-tindakan.export');
    });

    // Dashboard
    Route::get('/', [DashboardController::class, 'index'])->name('dashboard');
    Route::get('/admin/log-aktivitas', [AdminActivityLogController::class, 'index'])
        ->withoutMiddleware(RedirectRegistrationRole::class)
        ->middleware(EnsureAdminRole::class)->name('admin.log-aktivitas');
    Route::get('/admin/log-aktivitas/export', [AdminActivityLogController::class, 'export'])->middleware(EnsureAdminRole::class)->name('admin.log-aktivitas.export');
    Route::get('/admin/log-aktivitas/cetak', [AdminActivityLogController::class, 'print'])->middleware(EnsureAdminRole::class)->name('admin.log-aktivitas.print');
    Route::get('/admin/audit-bantuan', [AdminAssistanceAuditController::class, 'index'])
        ->middleware(EnsureAdminRole::class)
        ->name('admin.audit-bantuan');
    Route::prefix('admin/laporan')->name('admin.laporan.')->middleware(EnsureAdminRole::class)->group(function (): void {
        Route::get('rekap-pasien', [DoctorPatientRecapController::class, 'index'])->name('rekap-pasien');
        Route::get('rekap-pasien/export', [DoctorPatientRecapController::class, 'export'])->name('rekap-pasien.export');
        Route::get('/', [AdminReportController::class, 'index'])->name('index');
        Route::get('obat-langsung/export', [AggregateClinicalReportController::class, 'exportDirectMedicines'])->name('obat-langsung.export');
        Route::get('obat-langsung', [AggregateClinicalReportController::class, 'directMedicines'])->name('obat-langsung');
        Route::get('pengkajian/export', [AggregateClinicalReportController::class, 'export'])->name('pengkajian.export');
        Route::get('pengkajian', [AggregateClinicalReportController::class, 'index'])->name('pengkajian');
        Route::get('tindakan-perawat/cetak', [AggregateClinicalReportController::class, 'export'])->name('tindakan-perawat.cetak');
        Route::get('tindakan-perawat/export', [AggregateClinicalReportController::class, 'export'])->name('tindakan-perawat.export');
        Route::get('tindakan-perawat', [AggregateClinicalReportController::class, 'index'])->name('tindakan-perawat');
        Route::get('pemeriksaan', [AggregateClinicalReportController::class, 'index'])->name('pemeriksaan');
        Route::get('pemeriksaan/export', [AggregateClinicalReportController::class, 'export'])->name('pemeriksaan.export');
        Route::get('dokter/{jenis}/export', [AggregateClinicalReportController::class, 'export'])->where('jenis', 'tindakan|obat')->name('dokter.export');
        Route::get('dokter/{jenis}', [AggregateClinicalReportController::class, 'index'])->where('jenis', 'tindakan|obat')->name('dokter');
    });
    Route::get('/perawat/dashboard', PerawatDashboardController::class)
        ->middleware(EnsureRole::class.':perawat')
        ->name('perawat.dashboard');
    Route::get('/farmasi/dashboard', [FarmasiDashboardController::class, 'index'])
        ->middleware(EnsureRole::class.':farmasi')
        ->name('farmasi.dashboard');
    Route::prefix('farmasi')->name('farmasi.')->middleware(EnsureRole::class.':super_admin,admin,farmasi')->group(function (): void {
        Route::get('laporan/rekap-obat', [PharmacyMedicineUsageController::class, 'index'])->name('laporan.rekap-obat');
        Route::get('laporan/rekap-obat/export', [PharmacyMedicineUsageController::class, 'export'])->name('laporan.rekap-obat.export');
        Route::get('resep-luar', [FarmasiController::class, 'externalPrescriptions'])->name('resep-luar.index');
        Route::get('resep-luar/{kunjungan}/cetak', [PersuratanController::class, 'printPrescription'])->name('resep-luar.cetak');
        Route::get('laporan/resep-luar', [FarmasiController::class, 'externalReport'])->name('laporan.resep-luar');
        Route::get('laporan/resep-luar/export', [FarmasiController::class, 'exportExternalReport'])->name('laporan.resep-luar.export');
        Route::get('pasien', [FarmasiMandiriController::class, 'patients'])->name('pasien');
        Route::get('pasien/kunjungan/{kunjungan}', [FarmasiMandiriController::class, 'patientVisit'])->name('pasien.kunjungan');
        Route::get('pemberian-obat', [FarmasiMandiriController::class, 'index'])->name('pemberian-obat.index');
        Route::get('pemberian-obat/baru', [FarmasiMandiriController::class, 'create'])->name('pemberian-obat.create');
        Route::get('pemberian-obat/pasien/search', [DirectMedicinePatientSearchController::class, 'patients'])->name('pemberian-obat.patients.search');
        Route::get('pemberian-obat/kepesertaan/search', [DirectMedicinePatientSearchController::class, 'members'])->name('pemberian-obat.members.search');
        Route::post('pemberian-obat', [FarmasiMandiriController::class, 'store'])->name('pemberian-obat.store');
        Route::get('pemberian-obat/{farmasiMandiri}/serahkan', [FarmasiMandiriController::class, 'handoverForm'])->name('pemberian-obat.handover.form');
        Route::post('pemberian-obat/{farmasiMandiri}/serahkan', [FarmasiMandiriController::class, 'handover'])->name('pemberian-obat.handover');
        Route::post('pemberian-obat/{farmasiMandiri}/batal', [FarmasiMandiriController::class, 'cancel'])->name('pemberian-obat.cancel');
        Route::get('pemberian-obat/{farmasiMandiri}/cetak', [FarmasiMandiriController::class, 'print'])->name('pemberian-obat.cetak');
        Route::get('laporan/penyerahan-obat', [FarmasiController::class, 'report'])->name('laporan');
        Route::get('laporan/penyerahan-obat/export', [FarmasiController::class, 'exportReport'])->name('laporan.export');
        Route::get('laporan/pemberian-langsung', [FarmasiMandiriController::class, 'report'])->name('laporan.pemberian-langsung');
        Route::get('laporan/pemberian-langsung/export', [FarmasiMandiriController::class, 'export'])->name('laporan.pemberian-langsung.export');
    });
    Route::prefix('dokter')->name('dokter.')->middleware(EnsureRole::class.':dokter')->group(function (): void {
        Route::get('rekap-pasien', [DoctorPatientRecapController::class, 'index'])->name('rekap-pasien');
        Route::get('rekap-pasien/export', [DoctorPatientRecapController::class, 'export'])->name('rekap-pasien.export');
        Route::get('obat-langsung', [DokterObatLangsungController::class, 'index'])->name('obat-langsung.index');
        Route::get('obat-langsung/baru', [DokterObatLangsungController::class, 'create'])->name('obat-langsung.create');
        Route::get('obat-langsung/pasien/search', [DirectMedicinePatientSearchController::class, 'patients'])->name('obat-langsung.patients.search');
        Route::get('obat-langsung/kepesertaan/search', [DirectMedicinePatientSearchController::class, 'members'])->name('obat-langsung.members.search');
        Route::post('obat-langsung', [DokterObatLangsungController::class, 'store'])->name('obat-langsung.store');
        Route::post('obat-langsung/kunjungan/{kunjungan}/tanpa-obat', [DokterObatLangsungController::class, 'closeWithoutMedicine'])->name('obat-langsung.no-medicine');
        Route::post('obat-langsung/{farmasiMandiri}/verifikasi', [DokterObatLangsungController::class, 'verify'])->name('obat-langsung.verify');
        Route::post('obat-langsung/{farmasiMandiri}/batal', [DokterObatLangsungController::class, 'cancel'])->name('obat-langsung.cancel');
        Route::get('obat-langsung/{farmasiMandiri}/cetak', [DokterObatLangsungController::class, 'print'])->name('obat-langsung.print');
        Route::get('/', [DokterDashboardController::class, 'index'])->name('dashboard');
        Route::get('kunjungan', [DokterDashboardController::class, 'appointments'])->name('kunjungan');
        Route::get('janji-kunjungan', [DokterDashboardController::class, 'appointments'])->name('janji-kunjungan');
        Route::get('pasien', [DokterDashboardController::class, 'patients'])->name('pasien');
        Route::get('stok-obat', [DokterDashboardController::class, 'stock'])->name('stok-obat');
        Route::get('laporan-pemeriksaan', [DokterDashboardController::class, 'appointments'])->name('laporan-pemeriksaan');
        Route::get('laporan-pemeriksaan/export', [DokterDashboardController::class, 'exportExaminations'])->name('laporan-pemeriksaan.export');
        Route::get('laporan/obat-langsung/export', [DokterObatLangsungController::class, 'exportReport'])->name('laporan.obat-langsung.export');
        Route::get('laporan/obat-langsung', [DokterObatLangsungController::class, 'report'])->name('laporan.obat-langsung');
        Route::get('laporan/{jenis}/export', [DokterDashboardController::class, 'exportActivityReport'])->where('jenis', 'tindakan|obat')->name('laporan.export');
        Route::get('laporan/{jenis}', [DokterDashboardController::class, 'reports'])->where('jenis', 'tindakan|obat')->name('laporan');
        Route::get('tindakan', [DokterTindakanController::class, 'index'])->name('tindakan');
        Route::get('laporan-top-diagnosa', [DokterDashboardController::class, 'topDiagnoses'])->name('laporan-top-diagnosa');
    });

    Route::prefix('kepesertaan')->name('kepesertaan.')->withoutMiddleware(RedirectRegistrationRole::class)->middleware(EnsureRole::class.':super_admin,admin,pendaftaran')->group(function (): void {
        Route::get('/', [KepesertaanController::class, 'index'])->name('index');
        Route::get('search', [KepesertaanController::class, 'search'])->name('search');
        Route::get('template', [KepesertaanController::class, 'template'])->name('template');
        Route::get('{kepesertaan}', [KepesertaanController::class, 'show'])->name('show');
        Route::middleware(EnsureWorkflowAccess::class.':membership')->group(function (): void {
            Route::post('import', [KepesertaanController::class, 'import'])->name('import');
            Route::post('/', [KepesertaanController::class, 'store'])->name('store');
            Route::put('{kepesertaan}', [KepesertaanController::class, 'update'])->name('update');
            Route::delete('{kepesertaan}', [KepesertaanController::class, 'destroy'])->middleware(EnsureSuperAdminRole::class)->name('destroy');
        });
    });
    Route::prefix('stok')->name('stok.')->middleware(EnsureRole::class.':super_admin,admin,farmasi')->group(function (): void {
        Route::get('laporan-riwayat', [InventoryHistoryController::class, 'index'])->name('persediaan.history');
        Route::get('laporan-riwayat/export', [InventoryHistoryController::class, 'export'])->name('persediaan.history.export');
        Route::get('persediaan', [PersediaanController::class, 'index'])->name('persediaan.index');
        Route::get('persediaan/export', [PersediaanController::class, 'export'])->name('persediaan.export');
        Route::get('persediaan/{obat}', [PersediaanController::class, 'show'])->name('persediaan.show');
        Route::post('persediaan/{obat}/terima', [PersediaanController::class, 'receive'])->name('persediaan.receive');
        Route::post('batch/{batch}/opname', [PersediaanController::class, 'adjust'])->name('batch.adjust');
        Route::post('batch/{batch}/verifikasi', [PersediaanController::class, 'reconcile'])->name('batch.reconcile');
        Route::post('mutasi/{mutasi}/retur', [PersediaanController::class, 'returnDispensing'])->name('mutasi.return');
    });

    // Master Data
    Route::prefix('master')->name('master.')->middleware(EnsureAdminRole::class)->group(function () {
        Route::get('export/{catalog}', MasterDataExportController::class)
            ->whereIn('catalog', ['pengguna', 'tenaga-kerja', 'kepesertaan', 'poliklinik', 'ruang-poli', 'referensi-medis', 'template-surat'])
            ->name('data.export');
        Route::get('template-persetujuan', [ProcedureConsentTemplateController::class, 'index'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.index');
        Route::get('template-persetujuan/template', [ProcedureConsentTemplateController::class, 'template'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.template');
        Route::get('template-persetujuan/export', [ProcedureConsentTemplateController::class, 'export'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.export');
        Route::post('template-persetujuan/import', [ProcedureConsentTemplateController::class, 'import'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.import');
        Route::post('template-persetujuan', [ProcedureConsentTemplateController::class, 'store'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.store');
        Route::put('template-persetujuan/{template}', [ProcedureConsentTemplateController::class, 'update'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.update');
        Route::delete('template-persetujuan/{template}', [ProcedureConsentTemplateController::class, 'destroy'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.destroy');
        Route::post('template-persetujuan/{template}/pulihkan', [ProcedureConsentTemplateController::class, 'restore'])->whereNumber('template')->middleware(EnsureSuperAdminRole::class)->name('consent-templates.restore');
        Route::post('template-persetujuan/{template}/terbitkan', [ProcedureConsentTemplateController::class, 'publish'])->middleware(EnsureSuperAdminRole::class)->name('consent-templates.publish');
        Route::get('terminologi-klinis', [ClinicalTerminologyController::class, 'index'])->middleware(EnsureSuperAdminRole::class)->name('terminologi.index');
        Route::get('terminologi-klinis/detail', [ClinicalTerminologyController::class, 'show'])->middleware(EnsureSuperAdminRole::class)->name('terminologi.show');
        Route::get('terminologi-klinis/template', [MasterDataExportController::class, 'terminologyTemplate'])->middleware(EnsureSuperAdminRole::class)->name('terminologi.template');
        Route::post('terminologi-klinis/import', [ClinicalTerminologyController::class, 'import'])->middleware(EnsureSuperAdminRole::class)->name('terminologi.import');
        Route::delete('terminologi-klinis', [ClinicalTerminologyController::class, 'destroy'])->middleware(EnsureSuperAdminRole::class)->name('terminologi.destroy');
        Route::resource('poliklinik', PoliklinikController::class)->only(['index', 'show']);
        Route::post('poliklinik/{poliklinik}/ruang', [PoliklinikController::class, 'storeRuang'])->name('poliklinik.ruang.store');
        Route::put('poliklinik/ruang/{ruang}', [PoliklinikController::class, 'updateRuang'])->name('poliklinik.ruang.update');
        Route::post('poliklinik/{poliklinik}/layanan', [PoliklinikController::class, 'storeLayanan'])->name('poliklinik.layanan.store');
        Route::put('poliklinik/layanan/{layanan}', [PoliklinikController::class, 'updateLayanan'])->name('poliklinik.layanan.update');
        Route::post('poliklinik/{poliklinik}/tindakan', [PoliklinikController::class, 'storeTindakan'])->name('poliklinik.tindakan.store');
        Route::put('poliklinik/tindakan/{tindakan}', [PoliklinikController::class, 'updateTindakan'])->name('poliklinik.tindakan.update');

        Route::resource('nakes', NakesController::class)->except(['create', 'show', 'edit']);
        Route::get('nakes/{nakes}/kualifikasi-farmasi', [PharmacyCredentialController::class, 'show'])->name('nakes.pharmacy-credential.show');
        Route::post('nakes/{nakes}/kualifikasi-farmasi', [PharmacyCredentialController::class, 'store'])->name('nakes.pharmacy-credential.store');

    });

    Route::prefix('master')->name('master.')->middleware(EnsureWorkflowAccess::class.':medicine-read')->group(function (): void {
        Route::get('obat', [ObatController::class, 'index'])->name('obat.index');
        Route::get('obat-export', [ObatController::class, 'export'])->name('obat.export');
        Route::get('obat/{obat}/stok', [ObatController::class, 'stok'])->name('obat.stok');
        Route::middleware(EnsureWorkflowAccess::class.':medicine')->group(function (): void {
            Route::resource('obat', ObatController::class)->only(['store', 'update', 'destroy']);
            Route::post('obat-import', [ObatController::class, 'import'])->name('obat.import');
            Route::get('obat-template', [ObatController::class, 'template'])->name('obat.template');
            Route::post('obat/{obat}/tambah-stok', [ObatController::class, 'tambahStok'])->name('obat.tambah-stok');
        });
    });

    // Pelayanan
    Route::prefix('pelayanan')->name('pelayanan.')->group(function () {
        Route::get('kunjungan/{kunjungan}/lampiran/{attachment}', [VisitAttachmentController::class, 'show'])
            ->whereUuid('attachment')->middleware(EnsureRole::class.':super_admin,admin,perawat,dokter')->name('kunjungan.attachments.show');
        Route::middleware(EnsureRole::class.':super_admin,admin,perawat')->group(function (): void {
            Route::post('kunjungan/{kunjungan}/lampiran', [VisitAttachmentController::class, 'store'])->name('kunjungan.attachments.store');
            Route::delete('kunjungan/{kunjungan}/lampiran/{attachment}', [VisitAttachmentController::class, 'destroy'])
                ->whereUuid('attachment')->name('kunjungan.attachments.destroy');
            Route::post('kunjungan/{kunjungan}/lampiran/{attachment}/pulihkan', [VisitAttachmentController::class, 'restore'])
                ->whereUuid('attachment')->name('kunjungan.attachments.restore');
        });
        Route::middleware(EnsureAdminRole::class)->group(function (): void {
            Route::post('pasien/{pasien}/verifikasi-kepesertaan', [PasienController::class, 'verifyMembership'])->name('pasien.verify-membership');
            Route::post('pasien/{pasien}/verifikasi-hak-khusus', [PasienController::class, 'verifyMembership'])->name('pasien.verify-special-access');
            Route::resource('pasien', PasienController::class)->except(['index', 'show', 'edit', 'update', 'destroy']);
            Route::delete('pasien/{pasien}', [PasienController::class, 'destroy'])->middleware(EnsureSuperAdminRole::class)->name('pasien.destroy');
        });
        Route::middleware(EnsureRole::class.':super_admin,admin,pendaftaran')->withoutMiddleware(RedirectRegistrationRole::class)->group(function (): void {
            Route::resource('pasien', PasienController::class)->only(['edit', 'update']);
        });
        Route::middleware(EnsureRole::class.':super_admin,admin,perawat,pendaftaran,dokter,farmasi')->group(function (): void {
            Route::resource('pasien', PasienController::class)->only(['index']);
            Route::get('pasien/{pasien}', [PasienController::class, 'show'])->withoutMiddleware(RedirectRegistrationRole::class)->name('pasien.show');
        });
        Route::middleware(EnsureRole::class.':super_admin,admin,perawat,dokter')->group(function (): void {
            Route::get('pasien/{pasien}/rekam-medis', [PasienController::class, 'rekamMedis'])->name('pasien.rekam-medis');
            Route::get('pasien/{pasien}/catatan/{section}/{visit}', [PasienController::class, 'rekamMedis'])
                ->whereIn('section', ['catatan-medis', 'odontogram', 'jaringan-lunak', 'penunjang', 'tindakan', 'obat'])
                ->whereNumber('visit')->name('pasien.catatan.show');
            Route::get('screening/{kunjungan}/cetak', [ScreeningController::class, 'print'])->name('screening.print');
        });
        Route::middleware(EnsureRole::class.':super_admin,admin,pendaftaran,perawat,dokter')
            ->withoutMiddleware(RedirectRegistrationRole::class)
            ->prefix('pasien/{pasien}/dokumen')
            ->name('pasien.documents.')
            ->group(function (): void {
                Route::post('/', [PatientDocumentController::class, 'store'])->name('store');
                Route::get('{document}/pratinjau', [PatientDocumentController::class, 'preview'])->name('preview');
                Route::get('{document}/unduh', [PatientDocumentController::class, 'download'])->name('download');
                Route::post('{document}/arsip', [PatientDocumentController::class, 'archive'])
                    ->middleware(EnsureRole::class.':super_admin,admin,perawat,dokter')
                    ->name('archive');
            });
        Route::middleware(EnsureSuperAdminRole::class)->group(function (): void {
            Route::get('pasien-export', [PasienController::class, 'export'])->name('pasien.export');
            Route::post('pasien/gabung', [PasienController::class, 'gabung'])->name('pasien.gabung');
            Route::post('pasien/{pasien}/restore', [PasienController::class, 'restore'])->whereNumber('pasien')->name('pasien.restore');
        });

        Route::middleware(EnsureRole::class.':super_admin,admin,pendaftaran')->group(function (): void {
            Route::get('kunjungan/pasien/search', [KunjunganController::class, 'searchPatients'])->name('kunjungan.pasien.search');
            Route::resource('kunjungan', KunjunganController::class)->except(['index', 'show']);
            Route::get('antrian', [KunjunganController::class, 'antrian'])->name('antrian');
            Route::post('kunjungan/{kunjungan}/batal', [KunjunganController::class, 'batal'])->name('kunjungan.batal');
        });
        Route::middleware(EnsureRole::class.':super_admin,admin,perawat,pendaftaran')->group(function (): void {
            Route::get('kunjungan', [KunjunganController::class, 'index'])->name('kunjungan.index');
            Route::get('kunjungan/{kunjungan}', [KunjunganController::class, 'show'])->name('kunjungan.show');
        });
        Route::get('dokter/by-poli', [KunjunganController::class, 'doctorsByClinic'])
            ->withoutMiddleware(RedirectRegistrationRole::class)
            ->middleware(EnsureRole::class.':super_admin,admin,pendaftaran')
            ->name('dokter.by-poli');

        Route::middleware([AuditAdminAssistanceFailures::class, EnsureRole::class.':super_admin,admin,perawat'])->group(function (): void {
            Route::get('screening', [ScreeningController::class, 'index'])->name('screening.index');
            Route::get('screening/riwayat', [ScreeningController::class, 'history'])->name('screening.history');
            Route::post('screening/{kunjungan}/mulai', [ScreeningController::class, 'start'])->name('screening.start');
            Route::get('screening/{kunjungan}', [ScreeningController::class, 'show'])->name('screening.show');
            Route::post('screening/{kunjungan}/serah-terima', [ScreeningController::class, 'saveHandover'])->name('screening.handover');
            Route::post('screening/{kunjungan}', [ScreeningController::class, 'store'])->name('screening.store');
            Route::put('screening/{kunjungan}', [ScreeningController::class, 'update'])->name('screening.update');
            Route::post('kunjungan/{kunjungan}/screening', [ScreeningController::class, 'store'])->name('kunjungan.screening.store');
        });

        Route::put('kunjungan/{kunjungan}/perawat', [VisitNurseController::class, 'update'])
            ->middleware(EnsureRole::class.':super_admin,admin,perawat,dokter')->name('kunjungan.perawat.update');

        Route::middleware([AuditAdminAssistanceFailures::class, EnsureRole::class.':super_admin,admin,dokter'])->group(function (): void {
            Route::post('pemeriksaan/{kunjungan}/bantuan', [PemeriksaanController::class, 'assist'])->name('pemeriksaan.assist');
            Route::get('pemeriksaan', [PemeriksaanController::class, 'index'])->name('pemeriksaan.index');
            Route::get('pemeriksaan/{kunjungan}', [PemeriksaanController::class, 'show'])->name('pemeriksaan.show');
            Route::get('pemeriksaan/{kunjungan}/resep/cetak', [PersuratanController::class, 'printPrescription'])->name('pemeriksaan.resep.cetak');
            Route::post('pemeriksaan/{kunjungan}/mulai', [PemeriksaanController::class, 'start'])->name('pemeriksaan.start');
            Route::post('pemeriksaan/{kunjungan}/ambil', [PemeriksaanController::class, 'claim'])->name('pemeriksaan.claim');
            Route::post('pemeriksaan/{kunjungan}', [PemeriksaanController::class, 'store'])->name('pemeriksaan.store');
            Route::put('pemeriksaan/{kunjungan}', [PemeriksaanController::class, 'update'])->name('pemeriksaan.update');
            Route::post('pemeriksaan/{kunjungan}/diagnosa', [PemeriksaanController::class, 'storeDiagnosa'])->name('pemeriksaan.diagnosa.store');
            Route::get('pemeriksaan/{kunjungan}/diagnosa/koreksi', [DiagnosisCodingCorrectionController::class, 'show'])->name('pemeriksaan.diagnosa.correction.show');
            Route::post('pemeriksaan/{kunjungan}/diagnosa/koreksi', [DiagnosisCodingCorrectionController::class, 'store'])->name('pemeriksaan.diagnosa.correction.store');
            Route::patch('pemeriksaan/diagnosa/{diagnosa}/utama', [PemeriksaanController::class, 'primaryDiagnosa'])->name('pemeriksaan.diagnosa.primary');
            Route::delete('pemeriksaan/diagnosa/{diagnosa}', [PemeriksaanController::class, 'destroyDiagnosa'])->name('pemeriksaan.diagnosa.destroy');
            Route::post('pemeriksaan/{kunjungan}/resep', [PemeriksaanController::class, 'storeResep'])->name('pemeriksaan.resep.store');
            Route::delete('pemeriksaan/resep/{resepObat}', [PemeriksaanController::class, 'destroyResep'])->name('pemeriksaan.resep.destroy');
            Route::post('pemeriksaan/{kunjungan}/tindakan', [PemeriksaanController::class, 'storeTindakan'])->name('pemeriksaan.tindakan.store');
            Route::post('pemeriksaan/{kunjungan}/tindakan/{procedure}/coding', [PemeriksaanController::class, 'reviewProcedureCoding'])->name('pemeriksaan.tindakan.coding');
            Route::post('pemeriksaan/{kunjungan}/tindakan/{procedure}/mulai', [PemeriksaanController::class, 'startDoctorProcedure'])
                ->middleware(EnsureRole::class.':dokter')->name('pemeriksaan.tindakan.start');
            Route::post('pemeriksaan/tindakan/{tindakan}/consent-inline', [ProcedureConsentController::class, 'storeInline'])
                ->middleware(EnsureRole::class.':dokter')->name('pemeriksaan.tindakan.consent-inline');
            Route::delete('pemeriksaan/tindakan/{tindakanKunjungan}', [PemeriksaanController::class, 'destroyTindakan'])->name('pemeriksaan.tindakan.destroy');
            Route::post('pemeriksaan/{kunjungan}/surat', [PemeriksaanController::class, 'storeSurat'])->name('pemeriksaan.surat.store');
            Route::post('pemeriksaan/{kunjungan}/rujukan', [PemeriksaanController::class, 'storeRujukan'])->name('pemeriksaan.rujukan.store');
            Route::post('pemeriksaan/{kunjungan}/selesai', [PemeriksaanController::class, 'selesai'])->name('pemeriksaan.selesai');
            Route::post('pemeriksaan/{kunjungan}/addendum', [PemeriksaanController::class, 'addendum'])->name('pemeriksaan.addendum');
            Route::post('pemeriksaan/{kunjungan}/odontogram', [PemeriksaanController::class, 'storeOdontogram'])->name('pemeriksaan.odontogram.store');
            Route::post('pemeriksaan/{kunjungan}/odontogram/cakupan-kalkulus', [PemeriksaanController::class, 'storeCalculusCoverage'])->name('pemeriksaan.odontogram.calculus-coverage');
            Route::post('pemeriksaan/{kunjungan}/temuan-gusi-mukosa', [PemeriksaanController::class, 'storeDentalSoftTissueFinding'])->name('pemeriksaan.dental-soft-tissue.store');
            Route::put('pemeriksaan/{kunjungan}/temuan-gusi-mukosa/{finding}', [PemeriksaanController::class, 'updateDentalSoftTissueFinding'])->name('pemeriksaan.dental-soft-tissue.update');
            Route::delete('pemeriksaan/{kunjungan}/temuan-gusi-mukosa/{finding}', [PemeriksaanController::class, 'destroyDentalSoftTissueFinding'])->name('pemeriksaan.dental-soft-tissue.destroy');
            Route::post('pemeriksaan/{kunjungan}/odontogram/sound', [PemeriksaanController::class, 'storeSoundTeeth'])->name('pemeriksaan.odontogram.sound');
            Route::delete('pemeriksaan/{kunjungan}/odontogram', [PemeriksaanController::class, 'destroyOdontogram'])->name('pemeriksaan.odontogram.destroy');
            Route::post('pemeriksaan/{kunjungan}/odontogram/addendum', [PemeriksaanController::class, 'addendumOdontogram'])->name('pemeriksaan.odontogram.addendum');
            Route::get('icd10/search', [PemeriksaanController::class, 'searchIcd10'])->name('icd10.search');
            Route::get('icd9cm/search', [PemeriksaanController::class, 'searchIcd9cm'])->name('icd9cm.search');
        });

        Route::middleware([AuditAdminAssistanceFailures::class, EnsureRole::class.':super_admin,admin,perawat'])->group(function (): void {
            Route::get('tindakan-perawat', [TindakanPerawatController::class, 'index'])->name('tindakan.index');
            Route::get('tindakan-perawat/{kunjungan}', [TindakanPerawatController::class, 'show'])->name('tindakan.show');
            Route::post('tindakan-perawat/{kunjungan}/mulai', [TindakanPerawatController::class, 'start'])->name('tindakan.start');
            Route::post('tindakan-perawat/{kunjungan}/{tindakanKunjungan}/selesai', [TindakanPerawatController::class, 'complete'])->name('tindakan.complete');
            Route::post('tindakan-perawat/{kunjungan}/{tindakanKunjungan}/tolak', [TindakanPerawatController::class, 'recordRefusal'])
                ->middleware(EnsureRole::class.':perawat')->name('tindakan.refuse');
            Route::post('tindakan-perawat/{kunjungan}/{tindakanKunjungan}/selesaikan-penolakan', [TindakanPerawatController::class, 'resolveRefusal'])
                ->middleware(EnsureRole::class.':perawat')->name('tindakan.resolve-refusal');
            Route::post('tindakan-perawat/{kunjungan}/{tindakanKunjungan}/darurat', [TindakanPerawatController::class, 'recordEmergency'])
                ->middleware(EnsureRole::class.':perawat')->name('tindakan.emergency');
        });

        Route::middleware([AuditAdminAssistanceFailures::class, EnsureRole::class.':super_admin,admin,farmasi'])->group(function (): void {
            Route::get('farmasi', [FarmasiController::class, 'index'])->name('farmasi.index');
            Route::get('farmasi/{kunjungan}', [FarmasiController::class, 'show'])->name('farmasi.show');
            Route::get('farmasi/{kunjungan}/review', [PharmacyClinicalReviewController::class, 'show'])->name('farmasi.review.show');
            Route::post('farmasi/{kunjungan}/review', [PharmacyClinicalReviewController::class, 'store'])->name('farmasi.review.store');
            Route::post('farmasi/{kunjungan}', [FarmasiController::class, 'store'])->name('farmasi.store');
            Route::post('farmasi/{kunjungan}/resep-luar/{resepObat}', [FarmasiController::class, 'markExternal'])->name('farmasi.resep-luar');
            Route::post('farmasi/{kunjungan}/selesai', [FarmasiController::class, 'selesai'])->name('farmasi.selesai');
        });

    });

    // Manajemen Stok

    // Laporan
    Route::prefix('laporan')->name('laporan.')->middleware(EnsureRole::class.':super_admin,admin')->group(function () {
        Route::get('daftar-kunjungan', [LaporanController::class, 'kunjungan'])->name('daftar-kunjungan');
        Route::get('daftar-kunjungan/export', [LaporanController::class, 'exportKunjungan'])->name('daftar-kunjungan.export');
        Route::get('kunjungan', [AggregateClinicalReportController::class, 'index'])->name('kunjungan');
        Route::get('stok', [LaporanController::class, 'stok'])->name('stok');
        Route::get('stok/export', [LaporanController::class, 'exportStok'])->name('stok.export');
        Route::get('kunjungan/export', [AggregateClinicalReportController::class, 'export'])->name('kunjungan.export');
    });

    // Setting
    Route::middleware(EnsureSuperAdminRole::class)->group(function (): void {
        Route::get('setting', [SettingController::class, 'index'])->name('setting.index');
        Route::put('setting', [SettingController::class, 'update'])->name('setting.update');
        Route::put('setting/alur-klinis', [SettingController::class, 'updateClinicalWorkflow'])->name('setting.clinical-workflow.update');
        Route::put('setting/sesi', [SettingController::class, 'updateSessionIdle'])->name('setting.session-idle.update');
        Route::put('setting/kuota/{poliklinik}', [SettingController::class, 'updateClinicQuota'])->name('setting.quota.update');
        Route::get('setting/backup/download', [SettingController::class, 'downloadBackup'])->name('setting.backup.download');
        Route::post('setting/logo', [SettingController::class, 'uploadLogo'])->name('setting.logo');
    });

    Route::middleware(EnsureAdminRole::class)->group(function () {
        Route::resource('users', UserController::class)->except(['create', 'show', 'edit']);
        Route::post('users/{user}/toggle-active', [UserController::class, 'toggleActive'])->name('users.toggle-active');
        Route::post('users/{user}/reset-password', [UserController::class, 'resetPassword'])->name('users.reset-password');
        Route::post('users/{user}/reset-signing-pin', [UserController::class, 'resetSigningPin'])->name('users.reset-signing-pin');
    });

    // Pendaftaran (Registration Role)
    Route::prefix('pendaftaran')->name('pendaftaran.')->withoutMiddleware(RedirectRegistrationRole::class)->middleware(EnsureRegistrationRole::class)->group(function () {
        Route::get('/', [RegistrationController::class, 'dashboard'])->name('dashboard');

        Route::get('sugesti-identitas', [RegistrationController::class, 'identitySuggestions'])->name('identity-suggestions');
        Route::get('laporan-kunjungan/export', [RegistrationController::class, 'exportKunjungan'])->name('laporan-kunjungan.export');
        Route::get('laporan-top-diagnosa/export', [RegistrationController::class, 'exportTopDiagnosa'])->name('laporan-top-diagnosa.export');
        Route::get('laporan-kunjungan', [RegistrationController::class, 'laporanKunjungan'])->name('laporan-kunjungan');
        Route::get('kunjungan/{kunjungan}', [KunjunganController::class, 'show'])->name('kunjungan.show');
        Route::get('kunjungan/{kunjungan}/cetak-antrian', [RegistrationController::class, 'cetakAntrian'])->name('cetak-antrian');
        Route::get('kunjungan/{kunjungan}/edit', [RegistrationController::class, 'editKunjungan'])->name('edit-kunjungan');
        Route::put('kunjungan/{kunjungan}', [RegistrationController::class, 'updateKunjungan'])->name('update-kunjungan');
        Route::post('kunjungan/{kunjungan}/kedatangan', [KunjunganController::class, 'arrive'])->name('kunjungan.arrive');
        Route::post('kunjungan/{kunjungan}/ttv-awal', [RegistrationController::class, 'storeInitialVitals'])->name('kunjungan.ttv-awal');
        Route::post('kunjungan/{kunjungan}/batal', [RegistrationController::class, 'batalKunjungan'])->name('batal-kunjungan');

        Route::get('pendaftaran-baru', [RegistrationController::class, 'pendaftaranBaru'])->name('pendaftaran-baru');
        Route::post('pendaftaran-baru', [RegistrationController::class, 'storePasienBaru'])->name('store-pasien-baru');

        Route::get('rujukan-internal', [RegistrationController::class, 'rujukanInternal'])->name('rujukan-internal');

        Route::get('pendaftaran-lama', [RegistrationController::class, 'pendaftaranLama'])->name('pendaftaran-lama');
        Route::post('pendaftaran-lama', [RegistrationController::class, 'storePasienLama'])->name('store-pasien-lama');
        Route::get('pasien/search', [RegistrationController::class, 'searchPasien'])->name('pasien.search');
        Route::get('pasien/{pasien}/detail', [RegistrationController::class, 'getPasienDetail'])->name('pasien.detail');

        Route::get('database-pasien', [RegistrationController::class, 'databasePasien'])->name('database-pasien');

        Route::get('kunjungan-per-poli', [RegistrationController::class, 'kunjunganPerPoli'])->name('kunjungan-per-poli');

        Route::get('laporan-top-diagnosa', [RegistrationController::class, 'laporanTopDiagnosa'])->name('laporan-top-diagnosa');

        Route::get('jadwal-praktik', [RegistrationController::class, 'jadwalPraktik'])->name('jadwal-praktik');
        Route::middleware(EnsureWorkflowAccess::class.':schedule')->group(function (): void {
            Route::post('jadwal-praktik', [RegistrationController::class, 'storeJadwalPraktik'])->name('store-jadwal-praktik');
            Route::put('jadwal-praktik/{jadwal}', [RegistrationController::class, 'updateJadwalPraktik'])->name('update-jadwal-praktik');
            Route::delete('jadwal-praktik/{jadwal}', [RegistrationController::class, 'destroyJadwalPraktik'])->name('destroy-jadwal-praktik');
            Route::post('jadwal-praktik/asn', [RegistrationController::class, 'applyAsnSchedule'])->name('jadwal-praktik.asn');
            Route::post('jadwal-praktik/libur', [RegistrationController::class, 'storeHoliday'])->middleware(EnsureSuperAdminRole::class)->name('jadwal-praktik.libur.store');
            Route::delete('jadwal-praktik/libur/{holiday}', [RegistrationController::class, 'destroyHoliday'])->middleware(EnsureSuperAdminRole::class)->name('jadwal-praktik.libur.destroy');
            Route::post('jadwal-praktik/pengecualian', [RegistrationController::class, 'storeScheduleException'])->name('jadwal-praktik.pengecualian.store');
            Route::delete('jadwal-praktik/pengecualian/{exception}', [RegistrationController::class, 'destroyScheduleException'])->name('jadwal-praktik.pengecualian.destroy');
        });
        Route::get('dokter/by-poli', [RegistrationController::class, 'getDokterByPoli'])->name('dokter.by-poli');
        Route::get('dokter/terjadwal', [RegistrationController::class, 'getDokterTerjadwal'])->name('dokter.terjadwal');
        Route::get('kuota/status', [RegistrationController::class, 'quotaStatus'])->name('kuota.status');
    });
});
