# Laporan Audit & Rencana Perbaikan Phase 1 (Tanpa Mengubah Kode) — Aplikasi RME `klinik-pratama`

**Tanggal:** 2026-12-15
**Branch / Commit Baseline:** `stagingdeploy` (`9623db9`)
**Status Phase 1:** Selesai (100% Read-Only — **0 berkas kode aplikasi/test diubah**)
**Acuan:** `audit-sinkronasi.md`, Spec `docs/superpowers/specs/2026-12-15-audit-sinkronisasi-menyeluruh-design.md`, Plan `docs/superpowers/plans/2026-12-15-audit-sinkronisasi-menyeluruh.md`.

---

## 1. Ringkasan Eksekutif & Status Baseline

### 1.1 Hasil Diagnostik Baseline (Task 1 — Read-Only)
| Pemeriksaan Baseline | Status | Catatan Faktual |
|---|---|---|
| `php artisan route:list --json` | **PASS** | `314` rute aktif terinventarisasi (`routes.json`). |
| `php artisan clinic:audit-database` | **PASS** | `0` pelanggaran foreign key. |
| `php artisan clinic:security-check --json` | **PASS (14/14)** | Seluruh trigger retensi (16 tabel), voided-row immutability (5 tabel), dan tabel append-only (10 tabel) aktif. |
| `npm run types:check` | **PASS** | `0` error TypeScript. |
| `npm run test:frontend` | **PASS** | `377/377` test lulus. |
| `php vendor/bin/pint --test` | **FAIL (Baseline)** | 9 berkas tracked (`app/DocumentVerificationQr.php`, `PemeriksaanController.php`, `PharmacyClinicalReviewController.php`, `MedicalDocumentVerificationService.php`, `Models/Screening.php`, `PatientProfileSections.php`, `docker/migrate-sqlite-to-pgsql.php`, `docker/reconcile-duplicate-poliklinik.php`, `tests/Feature/DentalDoctorWorkflowRevampTest.php`) + folder untracked `tmp/*`, `work/*` melanggar format Pint. Akan dirapikan pada Phase 2 Task 11. |

### 1.2 Rekapitulasi Temuan Audit Terverifikasi (*Zero Assumption*)
Seluruh hipotesis awal telah diverifikasi baris-demi-baris terhadap kode sumber dan migrasi database (hipotesis palsu seperti `dental_finding_draft` unfillable, `TindakanKunjungan::$fillable` hilang, FK `kunjungan.layanan_poli_id` hilang, dan `new Date()` WIB shift telah dieliminasi):

| Kategori Keparahan | Jumlah | Area Risiko Tertinggi |
|---|---:|---|
| **CRITICAL** | **5** | IDOR lintas poli `GeneralConsentController`; mutasi stok/karantina `PersediaanController` oleh `admin` & null-depo; deadlock kunjungan saat penolakan consent tindakan perawat; `PasienController@gabung` tidak fungsional & `hasPatientHistory` lewatkan `patient_allergies`; korupsi reaktivasi kontrol `VisitSchedulingService::syncFollowUp`. |
| **HIGH** | **15** | `session_version` tidak naik saat pindah poli/cabut kredensial; orphan account Nakes/User; IDOR dokumen pasien lintas poli perawat; celah poli terpendam bantuan admin; koreksi ICD-10 menimpa nama klinis & tidak sinkron ke ekspor/profil; lokasi gigi regional/multi-gigi hilang di perawat/profil/surat; pemotongan `ScreeningExport`; `DentalQuickDiagnosis` meng-null-kan lokasi; tab `tindakan`/`persetujuan`/`odontogram` profil tidak sinkron; `addendum` baca tabel live; `ObatController@destroy/update`; unique index soft-delete `pasien` & tanpa restore; `PersediaanRecorder::issue` null-depo leak; double-submit surat/resep luar/obat langsung dokter; ketidakcocokan badge antrean carry-over. |
| **MEDIUM** | **10** | Misklasifikasi & payload `storeInline`; `DirectMedicinePatientSearchController`; dead setting `pelaksana_ttv`; bug filter 422 & `usableStock=0` di `stok/persediaan/show.tsx` + `canDelete` + `reason=null`; laporan pribadi perawat tanpa pending; deteksi `PG-TDK-19` berbasis string; divergensi tanggal 3 laporan obat langsung; audit/validasi `SettingController`; race `defaultTemplate` Postgres; N+1 dashboard pendaftaran & `PemeriksaanExport`. |
| **LOW** | **3** | Polling `adminQueues` 30 detik tanpa badge; drift middleware `EnsureRole` & cabang mati; drift kontrak TypeScript `AppUser`/`SharedProps`. |
| **EXPANSION** | **3** | Aktivasi terkendali **Bantuan Tugas Admin & `pelaksana_ttv`** (`AUD-EXP-01`), **Proyeksi Odontogram Kumulatif Terkini** (`AUD-EXP-02`), dan **True Patient Merge Berpengaman Lineage + Restore Pasien** (`AUD-EXP-03`). |

---

## 2. Temuan Audit Faktual per Role

### 2.1 Super Admin (`super_admin`)
1. **`AUD-CRIT-02` (CRITICAL — Persediaan / Batch Yatim `depo_id = null`):** `PersediaanController@receive` (`app/Http/Controllers/Stok/PersediaanController.php:159-163`) dan UI `resources/js/pages/stok/persediaan/show.tsx:75-100` tidak mengirim `poliklinik_id`, sehingga penerimaan batch oleh Super Admin selalu membentuk `obat_batch` dengan `depo_id = null`. `FarmasiClinicResolver::authorizeBatch` (`app/FarmasiClinicResolver.php:121-127`) meloloskan batch `depo_id = null` untuk semua poli.
2. **`AUD-CRIT-04` (CRITICAL — Merge Pasien `PasienController@gabung`):** `app/Http/Controllers/Pelayanan/PasienController.php:1200-1237` gagal menggabungkan pasien yang memiliki riwayat, mensyaratkan `nip` & `kepesertaan_id` identik (mustahil karena unique constraint DB), dan `hasPatientHistory()` (:1230-1237) melewatkan `patient_allergies` (FK restrict).
3. **`AUD-HIGH-01` (HIGH — Sesi Aktif Tidak Gugur):** `NakesController@update` (`app/Http/Controllers/Master/NakesController.php:244-260`) dan `PharmacyCredentialController@store` (`app/Http/Controllers/Master/PharmacyCredentialController.php:58-63`) tidak menaikkan `users.session_version` saat `poliklinik_id`, `jabatan`, `no_sip`/`no_str`, atau kualifikasi/status apoteker berubah.
4. **`AUD-HIGH-11` (HIGH — Master Obat vs Transaksi):** `Master/ObatController@destroy` (`app/Http/Controllers/Master/ObatController.php:204-208`) tidak mengecek `FarmasiMandiri` dan `FarmasiItem` (berisiko FK 500), dan `update()` (:174) membolehkan perubahan `jenis` (`bhp` ↔ `obat`) pada item terpakai sehingga `VisitCareWorkflow::consumeSupplies:38` memblokir finalisasi pemeriksaan/tindakan.
5. **`AUD-HIGH-12` (HIGH — Unique Index Soft-Delete & Tanpa Restore):** `pasien.no_rm` (`2026_10_05_162839`), `pasien.kepesertaan_id` (`2026_10_08_152823:33`), dan `pasien.nip` (`2026_10_20_145323:13`) memakai full `UNIQUE` tanpa `WHERE deleted_at IS NULL`, `pasien.nik` tidak punya partial unique index, dan tidak ada endpoint `restore` pasien arsip.
6. **`AUD-MED-03` (MEDIUM — Dead Setting `pelaksana_ttv`):** `SettingController.php:41,67,94` dan `setting/index.tsx:351-365` menyimpan `pelaksana_ttv = pendaftaran`, tetapi `KlinikSetting::pelaksanaTtv()` tidak pernah dibaca di alur pelayanan mana pun.
7. **`AUD-MED-08` (MEDIUM — Audit Profil Klinik / SATUSEHAT):** `SettingController@update` (`app/Http/Controllers/SettingController.php:48-81`) tidak mencatat `ClinicalAuditRecorder` saat `satusehat_org_id` / `kode_fasyankes` diubah.
8. **`AUD-LOW-01` & `AUD-LOW-02` (LOW):** Polling `adminQueues` 30 detik di `app-layout.tsx:580-600` tanpa elemen badge tujuan; drift `EnsureRole` vs `ProtectClinicalInformation` di `routes/web.php:121,174,289-296` dan cabang mati di `LaporanController.php:26-77,113-125`.

### 2.2 Admin Poli (`admin` — Admin Poli Umum & Admin Poli Gigi)
1. **`AUD-CRIT-01` (CRITICAL — Cross-Poli IDOR General Consent):** `GeneralConsentController` (`app/Http/Controllers/GeneralConsentController.php:30-37,193-215`) tidak memanggil `ClinicScopeResolver` untuk `admin`/`pendaftaran`. Admin Poli Umum dapat melihat, mengunduh bukti, dan mencatat/mencabut `general_consents` (append-only permanen) milik kunjungan Poli Gigi.
2. **`AUD-CRIT-02` (CRITICAL — Mutasi Stok Farmasi oleh Non-Farmasi):** `routes/web.php:231-239` & `PersediaanController.php:125,152-203` mengizinkan `admin` melakukan `receive`, `adjust` (`pemusnahan`/`opname`), `reconcile` (pelepasan karantina ke stok aktif), dan `returnDispensing` tanpa kualifikasi kefarmasian.
3. **`AUD-HIGH-02` (HIGH — Orphan Account & Hilang Visibilitas):** `NakesController@destroy` (`:267-286`) diizinkan bagi Admin Poli untuk soft-delete Nakes, menyebabkan akun `User` lenyap dari `StaffAccountAccess::manageableUsers()` (`app/StaffAccountAccess.php:24-30`, tanpa `withTrashed`) sambil tetap mengunci `nakes_user_id_unique`. Selain itu, `UserController@update:173-185` membolehkan perubahan role menjadi `dokter`/`perawat`/`farmasi` saat `is_active = false` tanpa `nakes_id`.
4. **`AUD-HIGH-03` (HIGH — Atribut Poli Dokumen Kosong):** `PatientDocumentController.php:52` dan `PasienController.php:284,516` membaca `$user->nakes?->poliklinik`, menghasilkan `poliklinik_id = null` pada dokumen unggahan Admin Poli tanpa `kunjungan_id`.
5. **`AUD-HIGH-04` (HIGH — Celah Poli Terpendam Bantuan Admin):** `PemeriksaanController@assist` (`:606-631`), `ScreeningController` (`:246,449,875`), dan `StoreScreeningRequest::authorize` (`:67-74`) tidak memanggil `ClinicScopeResolver::authorizeClinic()` untuk `admin`. Wajib ditambal **sebelum** mengaktifkan `AUD-EXP-01`.
6. **`AUD-MED-04` (MEDIUM — Bug UI & Props Admin):** `KepesertaanController.php:61` mengirim `canDelete => isAdmin()` (seharusnya `isSuperAdmin()`); `stok/persediaan/show.tsx:51,103-106,128-129` menampilkan `usableStock = 0` (`'aktif'` vs `'tersedia'`) dan memicu 422 pada dropdown filter; `AdminAssistanceAuditController.php:68` meng-hardcode `'reason' => null`.
7. **`AUD-MED-07` (MEDIUM — Divergensi Tanggal Laporan Obat Langsung):** `AggregateClinicalReportController.php:36-37` memfilter `created_at`, berbeda dengan laporan Dokter (`verified_at ?? created_at`) dan Farmasi (`diserahkan_pada`).

### 2.3 Pendaftaran Poli (`pendaftaran` — Poli Umum & Poli Gigi)
1. **`AUD-CRIT-01` (CRITICAL — Cross-Poli IDOR General Consent):** Sama seperti Admin Poli, `pendaftaran` Poli Umum dapat membaca dan memutasi permanen `general_consents` kunjungan Poli Gigi.
2. **`AUD-HIGH-03` (HIGH — `poliklinik_id = null` pada Dokumen):** Unggahan dokumen administratif oleh `pendaftaran` tanpa `kunjungan_id` tersimpan dengan `poliklinik_id = null` (`PatientDocumentController.php:52`).
3. **`AUD-HIGH-14` (HIGH — Celah Anti-Duplikasi Pasien):** `PatientRegistrationService.php:24,56-88,96-100` melewatkan cek duplikasi demografis (`nama + tanggal_lahir + jenis_kelamin`) ketika NIK baru diisi (menciptakan duplikat pasien lama tanpa NIK), tidak menormalisasi spasi/tanda hubung NIK, dan tidak menormalisasi spasi ganda `nama` di `updateIdentity()`.
4. **`AUD-MED-10` (MEDIUM — N+1 Dashboard Pendaftaran):** `RegistrationController@dashboard` (`app/Http/Controllers/Pendaftaran/RegistrationController.php:63-67`) memanggil `$this->schedule->doctorSchedule($doctor->id, $today)` di dalam loop per dokter aktif.

### 2.4 Perawat Umum & Terapis Gigi dan Mulut (`perawat`)
1. **`AUD-CRIT-03` (CRITICAL — Deadlock Penolakan Consent Tindakan Delegasi):** `TindakanPerawatController@recordRefusal` (`app/Http/Controllers/Pelayanan/TindakanPerawatController.php:262-344`) mencatat `informed_consent` (`refused`/`withdrawn`) tetapi membiarkan `tindakan_kunjungan.execution_status = 'pending'`. Akibatnya `complete()` ditolak, `destroyTindakan()` ditolak pasca-`signed_at`, dan kunjungan terjebak permanen di status `'tindakan'` (`VisitCareWorkflow::advance:15-19`).
2. **`AUD-HIGH-03` (HIGH — Cross-Poli IDOR Dokumen Pasien):** `StorePatientDocumentRequest.php:26,37-43` dan `PatientDocumentPolicy::hasDocumentScope` (`app/Policies/PatientDocumentPolicy.php:105-115`) tidak membatasi `perawat` ke polinya, sehingga Perawat Poli Umum dapat melihat/mengunduh/menautkan dokumen kunjungan Poli Gigi.
3. **`AUD-HIGH-06` (HIGH — Lokasi Gigi Regional/Multi-Gigi Hilang):** `TindakanPerawatController@show:197`, `mapReportProcedure:536`, dan `NursingProcedureExport:50` hanya membaca `tooth_fdi` (bukan `DentalCatalog::formatLocation()`), sehingga tindakan seperti *Scaling* `RA`/`RB` atau multi-gigi tampil tanpa lokasi.
4. **`AUD-HIGH-07` (HIGH — Pemotongan Data `ScreeningExport`):** `app/Exports/ScreeningExport.php:56-57` memotong 21 key pertama dari `handoverSummary()` **sebelum** `array_filter`, menghilangkan data maternal (`Status kehamilan`/`menyusui`), kategori obat, risiko jatuh, kesadaran, dan diagnosis asuhan gigi dari Excel.
5. **`AUD-HIGH-14` (HIGH — Double-Submit Penolakan/Darurat):** `TindakanPerawatController@recordRefusal:305` dan `recordEmergency:386` membuat UUID `request_id` di server sehingga double-submit menghasilkan dua baris `informed_consent` bertumpuk.
6. **`AUD-HIGH-15` (HIGH — Badge vs Antrean & Filter Poli Aktif):** `NurseQueueCounts.php:26-37` tidak memfilter poliklinik aktif (`umum`/`gigi`), dan badge menghitung semua tanggal sedangkan `todayVisits` hanya menampilkan `today()`.
7. **`AUD-MED-05` (MEDIUM — Laporan Pribadi Perawat Kosong untuk `pending`):** `NursingProcedureReportQuery.php:18` memfilter `where('performed_by', $userId)`, padahal tindakan `pending` memiliki `performed_by = NULL`.

### 2.5 Dokter Umum & Dokter Gigi (`dokter`)
1. **`AUD-CRIT-05` (CRITICAL — Bug Reaktivasi & Pembatalan Kontrol `VisitSchedulingService::syncFollowUp`):** `app/VisitSchedulingService.php:96-158` tidak membersihkan `no_antrian`/`cancelled_at`/`arrived_at` saat mengaktifkan ulang kontrol berstatus `'batal'` (memicu SQL unique violation pada `kunjungan_poli_tanggal_antrian_unique`), serta dapat membatalkan reservasi yang sudah dikonfirmasi/tiba saat tanggal kontrol dihapus melalui addendum.
2. **`AUD-HIGH-05` (HIGH — Koreksi Koding ICD-10):** `DiagnosisCodingCorrectionController@store:101-105` menimpa `nama_diagnosa` kustom dengan `$term->display`, tidak memperbarui `coding_display`, tidak mengirim lokasi gigi di `show()`, dan koreksinya diabaikan oleh `PemeriksaanExport:65`, `DokterDashboardController@appointments:180`, kartu `clinicalNotes` `PasienController@show:391-402`, dan pencarian `PasienController@rekamMedis:770-772`.
3. **`AUD-HIGH-08` (HIGH — Lokasi Diagnosis Poli Gigi Terbuang di UI):** `resources/js/components/pemeriksaan/dental-quick-diagnosis.tsx:55,165-167` mengabaikan prop `selectedTooth`/`selectedSurfaces` dan meng-hardcode `tooth_fdi: null, dental_region: null, surfaces: []`.
4. **`AUD-HIGH-09` (HIGH — Profil Pasien Tidak Sinkron):** `PatientProfileSections.php:237,333,405-407,426` menimpa realisasi tindakan perawat dengan snapshot dokter, melabeli consent `oral`/`not_required`/`emergency` sebagai "Belum terdokumentasi", dan menghitung jumlah odontogram dari tabel live (`odontogram_findings_count`) alih-alih snapshot final.
5. **`AUD-HIGH-10` (HIGH — Addendum Odontogram & Follow-Up Umum):** `PemeriksaanController@addendum:1891` mengecek tabel live `odontogram_findings` (bukan `$payload['odontogram']`), dan `:1911-1918` tidak menyinkronkan `kontrol_berikutnya`/`disposisi` Poli Umum kembali ke tabel `pemeriksaan`.
6. **`AUD-HIGH-14` (HIGH — Double-Submit Surat, Resep Luar & Obat Langsung Dokter):** `PemeriksaanController@storeSurat:1387-1447` tanpa `request_id` (membakar nomor surat permanen); `storeResep:1058-1060` tidak mencegah duplikasi item resep luar (`obat_id = null`); `DirectMedicineWorkflowService@recommendByDoctor:77-104` tanpa `request_key`.
7. **`AUD-HIGH-15` (HIGH — Badge Dokter vs Antrean Hari Ini):** `HandleInertiaRequests.php:230-231` menghitung kunjungan `tanggal <= today()`, sedangkan `PemeriksaanController@index:85,121` hanya menampilkan `today()`.
8. **`AUD-MED-01`, `AUD-MED-06`, `AUD-MED-09`, `AUD-MED-10`:** Misklasifikasi & payload `storeInline` (`ProtectClinicalInformation.php:28`, `ProcedureConsentController.php:85-123`), deteksi `PG-TDK-19` berbasis string nama di `dental-quick-procedure.tsx:204`, race condition `CorrespondenceService::defaultTemplate:68` di Postgres, dan N+1 `tindakanKunjungan.tindakan` di `PemeriksaanExport:29`.

### 2.6 Farmasi / Apoteker (`farmasi`)
1. **`AUD-CRIT-02` (CRITICAL — Kredensial & Batch Null-Depo):** `PersediaanController` tidak memeriksa `PharmacyStaffAccess::current($user)` (farmasi tanpa kredensial terverifikasi atau berstatus `revoked` tetap dapat memutasi stok & rilis karantina; TTK dapat melakukan `reconcile`/`pemusnahan` yang seharusnya khusus Apoteker), dan `FarmasiClinicResolver::authorizeBatch:124` meloloskan batch `depo_id = null`.
2. **`AUD-HIGH-13` (HIGH — Kebocoran Stok Antar-Depo saat `depo_obat_id = null`):** `PersediaanRecorder::issue:40-41` meneruskan `$depoId = null` ke `ObatBatch::scopeForDepo` (`app/Models/ObatBatch.php:35-38`) yang menarik batch dari seluruh depo poli lain alih-alih fail-closed.
3. **`AUD-HIGH-15` (HIGH — Badge Farmasi vs Antrean Hari Ini):** `HandleInertiaRequests::pendingHandovers:296-303` menghitung semua tanggal tanpa batas, sedangkan `FarmasiController@index:58-60` hanya menampilkan `today()`.
4. **`AUD-MED-02` (MEDIUM — Search Pasien Obat Langsung):** `DirectMedicinePatientSearchController` belum dipetakan di `ProtectClinicalInformation` dan tidak memverifikasi poli aktif apoteker (`FarmasiClinicResolver::clinicId`).
5. **`AUD-MED-04` (MEDIUM — UI Stok Persediaan):** `stok/persediaan/show.tsx:51,103-106,128-129` selalu menampilkan `usableStock = 0` dan memicu 422 pada filter status batch & jenis mutasi.

---

## 3. Matriks Sinkronisasi Data Lintas Fitur

| Domain / Alur Data | Sumber Tulis (*Write*) | Penyimpanan / Snapshot | Konsumen Baca (*Read*) | Status Sinkronisasi | ID Temuan |
|---|---|---|---|---|---|
| **Master Data & SDM** (`Nakes`, `User`, `Obat`, `KlinikSetting`) | `NakesController`, `UserController`, `PharmacyCredentialController`, `ObatController`, `SettingController` | `nakes`, `users.session_version`, `pharmacy_staff_credentials`, `obat`, `klinik_settings` | `EnforceClinicalSession`, `StaffAccountAccess`, `VisitCareWorkflow`, `FarmasiMandiri` | **TIDAK SINKRON** (`session_version`, orphan user, `Obat@destroy/update`, dead `pelaksana_ttv`) | `AUD-HIGH-01`, `AUD-HIGH-02`, `AUD-HIGH-11`, `AUD-MED-03`, `AUD-MED-08` |
| **Master Pasien, Merge & General Consent** | `RegistrationController`, `PasienController@update/destroy/gabung`, `GeneralConsentController` | `pasien` (soft-delete), `general_consents` (append-only HMAC), `patient_allergies` | Pencarian pasien, `GeneralConsentService`, Profil Pasien | **TIDAK SINKRON** (IDOR lintas poli, soft-delete lock, merge gagal, bypass cek demografis) | `AUD-CRIT-01`, `AUD-CRIT-04`, `AUD-HIGH-12`, `AUD-HIGH-14`, `AUD-EXP-03` |
| **Antrean, Kontrol & Badge Sidebar** | `VisitSchedulingService::syncFollowUp`, transisi status `Kunjungan` | `kunjungan` (`no_antrian`, `kontrol_pending`, `cancelled_at`) | `HandleInertiaRequests`, `NurseQueueCounts`, `Pemeriksaan/Farmasi/TindakanPerawat@index` | **TIDAK SINKRON** (reaktivasi tabrak unique index, carry-over badge ≠ tabel hari ini) | `AUD-CRIT-05`, `AUD-HIGH-15`, `AUD-LOW-01` |
| **Pengkajian Awal & Serah Terima** | `ScreeningController` | `screening`, `screening_versions` | `PemeriksaanController@show`, `screening/print.tsx`, `ScreeningExport` | **TIDAK SINKRON** (truncation `ScreeningExport`, celah poli admin terpendam) | `AUD-HIGH-04`, `AUD-HIGH-07` |
| **Pemeriksaan Final, Koreksi ICD & Addendum** | `PemeriksaanController@selesai/addendum`, `DiagnosisCodingCorrectionController` | `pemeriksaan`, `diagnosa`, `clinical_note_versions` | `EffectiveClinicalNote`, `DokterDashboardController`, `PasienController`, `PemeriksaanExport` | **TIDAK SINKRON** (timpa `nama_diagnosa`, read-path baca tabel mentah, `kontrol_berikutnya` umum stale) | `AUD-HIGH-05`, `AUD-HIGH-10`, `AUD-MED-06` |
| **Poli Gigi & Odontogram** | `DentalExamWorkspace`, `DentalQuickDiagnosis`, `storeOdontogram`, `addendumOdontogram` | `odontogram_findings`, `diagnosa`, `tindakan_kunjungan`, `clinical_note_versions` | `PemeriksaanController@show`, `PatientProfileSections`, `TindakanPerawatController`, `MedicalLetterData`, Ekspor | **TIDAK SINKRON** (diagnosis null-kan lokasi, lokasi regional hilang, count odontogram stale, tanpa proyeksi kumulatif) | `AUD-HIGH-06`, `AUD-HIGH-08`, `AUD-HIGH-09`, `AUD-HIGH-10`, `AUD-EXP-02` |
| **Tindakan Delegasi & Informed Consent** | `PemeriksaanController@storeTindakan`, `ProcedureConsentController@store/storeInline`, `TindakanPerawatController@recordRefusal/complete` | `tindakan_kunjungan`, `informed_consent`, `procedure_signature_sessions` | `VisitCareWorkflow::advance`, `PatientProfileSections` (`tindakan`, `persetujuan`), `NursingProcedureExport` | **TIDAK SINKRON** (deadlock penolakan, payload `storeInline`, tab profil salah label/timpa realisasi, laporan perawat tanpa pending) | `AUD-CRIT-03`, `AUD-HIGH-09`, `AUD-MED-01`, `AUD-MED-05` |
| **Farmasi FEFO, BHP & Obat Langsung 2 Arah** | `PersediaanController`, `PersediaanRecorder`, `FarmasiController`, `DirectMedicineWorkflowService` | `obat`, `obat_batch`, `stok_mutasi`, `farmasi`, `farmasi_mandiris` | `stok/persediaan/show.tsx`, `FarmasiController`, `DokterObatLangsungController`, `AggregateClinicalReportController` | **TIDAK SINKRON** (mutasi stok oleh admin/non-verified, null-depo leak, filter UI 422 & `usableStock=0`, double-submit dokter, beda kolom tanggal) | `AUD-CRIT-02`, `AUD-HIGH-13`, `AUD-HIGH-14`, `AUD-MED-02`, `AUD-MED-04`, `AUD-MED-07` |
| **Dokumen Pasien, Persuratan & Kontrak UI** | `PatientDocumentController`, `PemeriksaanController@storeSurat`, `CorrespondenceService` | `patient_documents`, `surat_medis`, `correspondence_templates` | `PatientDocumentPolicy`, `persuratan/cetak.tsx`, `resources/js/types/index.ts` | **TIDAK SINKRON** (IDOR perawat lintas poli, double-submit surat, race template Postgres, drift `SharedProps`) | `AUD-HIGH-03`, `AUD-HIGH-14`, `AUD-MED-09`, `AUD-LOW-03` |

---

## 4. Proposal Ekspansi & Penyempurnaan Fitur Terarah (`AUD-EXP-*`)

Sesuai arahan pengguna (*Pendekatan A — fleksibel untuk menyempurnakan fitur yang setengah jadi/kaku demi hasil akhir maksimal*), berikut 3 proposal ekspansi berpengaman beserta **rekomendasi default** untuk dikonfirmasi di Hard Gate:

### `AUD-EXP-01` — Aktivasi Terkendali Bantuan Tugas Admin Poli & Penghidupan `pelaksana_ttv` *(Rekomendasi: SETUJUI)*
- **Latar Belakang:** Infrastruktur `admin_clinical_assistances`, `AdminClinicalAssistance::draftHash()`, banner review hash dokter di `PemeriksaanController@selesai`, dan halaman `/admin/audit-bantuan` sudah ada, tetapi tertutup total. Sementara `pelaksana_ttv = pendaftaran` di Pengaturan Klinik adalah *dead setting*.
- **Desain & Guardrails Mutlak:**
  1. Tambahkan kunci `scoped_admin_clinical_assistance` pada `ClinicalWorkflowSettings` dengan opsi: `'nonaktif'` (**default tertutup**), `'draf_subjektif_administratif'`, dan `'draf_scribe_pemeriksaan'`.
  2. **Wajib menambal `AUD-HIGH-04` terlebih dahulu:** isolasi poli mutlak (`ClinicScopeResolver::requireClinicId`), `super_admin` tetap diblokir 403 dari layar klinis, sesi kedaluwarsa 2 jam, alasan wajib ≥ 15 karakter, tampil di `/admin/audit-bantuan` (alasan non-PHI).
  3. **Draft-Only:** Admin Poli tetap **403** pada `selesai`, `addendum`, `claim`, `storeSurat`, `storeRujukan`, `ProcedureConsent`, `startDoctorProcedure`, dan seluruh layanan farmasi (`AdminPharmacyAssistance` tetap ditutup permanen). Dokter **wajib** memverifikasi `assistance_review_id` + SHA-256 `assistance_review_hash` terbaru + PIN/password sebelum menandatangani.
  4. **Penghidupan `pelaksana_ttv`:** Bila Super Admin memilih `'pendaftaran'`, petugas pendaftaran di poli yang sama dapat mengisi **draf objektif TTV & antropometri awal** pada kunjungan `menunggu` (`POST /pendaftaran/kunjungan/{kunjungan}/ttv-awal`), tanpa akses RME lampau dan tanpa hak `submit` ke dokter (Perawat/TGM tetap memverifikasi & mengirim ke dokter).
  5. **Kompatibilitas Test:** Seluruh test eksisting `AdminClinicalAssistanceTest` dan `RoleBoundaryTest` tetap lulus 100% pada default `'nonaktif'`, ditambah 5+ test baru untuk mode aktif & batas lintas poli/kedaluwarsa/re-review hash.

### `AUD-EXP-02` — Proyeksi Status Odontogram Kumulatif Terkini vs Riwayat Per Kunjungan *(Rekomendasi: SETUJUI)*
- **Latar Belakang:** `PemeriksaanController@show` hanya memuat odontogram kunjungan hari ini sehingga pasien lama Poli Gigi selalu tampil dengan peta gigi kosong di layar dokter.
- **Desain & Guardrails:**
  1. Buat service read-only `App\PatientOdontogramProjection` yang merangkum kondisi terkini per `(tooth_fdi, surface)` dari seluruh kunjungan Poli Gigi final sebelumnya (berbasis `ClinicalNoteVersion` terverifikasi secara kronologis, tanpa menyentuh atau mencemari snapshot historis).
  2. Kirim prop `priorOdontogram` ke `DentalExamWorkspace` sebagai lapisan referensi *read-only* yang dibedakan visualnya dari temuan kunjungan aktif (lengkap dengan tanggal & nomor kunjungan asal), serta tampilkan ringkasan **"Status Odontogram Terkini (Kumulatif)"** di bagian atas tab `odontogram` Profil Pasien & RME Lengkap di samping daftar per kunjungan.

### `AUD-EXP-03` — True Patient Merge Berpengaman Lineage & Restore Pasien Arsip *(Rekomendasi: SETUJUI)*
- **Latar Belakang:** `PasienController@gabung` saat ini menolak setiap pasien duplikat yang punya riwayat, dan pasien yang di-soft-delete mengunci `nik`/`nip`/`kepesertaan_id` secara permanen tanpa fitur restore.
- **Desain & Guardrails:**
  1. Tambahkan kolom nullable `pasien.merged_into_pasien_id` (FK ke `pasien.id`) dan tabel append-only `patient_merge_events` (dengan trigger proteksi UPDATE/DELETE) serta partial unique index `WHERE deleted_at IS NULL` untuk `nik`, `nip`, `kepesertaan_id` (dan restorasi trigger `protect_pasien_delete` di SQLite).
  2. `PasienController@gabung` (khusus `super_admin`, alasan wajib ≥ 15 kar) dalam transaksi ber-`lockForUpdate()` memvalidasi tidak ada tabrakan kunjungan aktif di tanggal yang sama, memindahkan relasi mutable (`kunjungan`, `farmasi_mandiris`, `patient_documents`, seluruh `patient_allergies` dengan versi reaksi/status tetap utuh), mewariskan identitas kosong ke pasien utama, lalu menandai duplikat `merged_into_pasien_id` + soft-delete. Perbedaan teks riwayat alergi legacy menghentikan merge untuk peninjauan dokter.
  3. **Preservasi Integritas Kriptografi:** `general_consents`, `medical_information_release_events`, dan `clinical_audit_events` **TIDAK PERNAH di-UPDATE**; `GeneralConsentService::latest()` diperluas untuk membaca lineage `merged_into_pasien_id` sehingga hash HMAC dan trigger append-only tetap 100% utuh.
  4. Tambahkan endpoint `POST /pelayanan/pasien/{pasien}/restore` (khusus `super_admin`, ditolak bila `merged_into_pasien_id !== null`) untuk memulihkan pasien arsip.

---

## 5. Blueprint Eksekusi Phase 2 (Daftar Patch & Test TDD per Batch)

> **Aturan Partitioning:** Setiap file kritis dipetakan jelas per batch agar eksekusi Task 7 → 8 → 9 → 10 berjalan sekuensial tanpa konflik. Setiap migrasi yang memicu *table rebuild* di SQLite pada tabel ber-trigger retensi **wajib** merestorasi trigger terkait pada `up()` dan `down()`.

### Task 7 — Batch 1: RBAC, Isolasi Poli, `ProtectClinicalInformation` & Bantuan Tugas (`AUD-EXP-01`)
- **ID Temuan:** `AUD-CRIT-01`, `AUD-HIGH-01`, `AUD-HIGH-02`, `AUD-HIGH-03`, `AUD-HIGH-04`, `AUD-MED-01` (bagian middleware), `AUD-MED-02`, `AUD-MED-03`, `AUD-MED-04` (`KepesertaanController` & `AdminAssistanceAuditController`), `AUD-LOW-01`, `AUD-LOW-02`, `AUD-EXP-01`.
- **File Target:**
  - `app/Http/Controllers/GeneralConsentController.php` (`authorizeVisit`, `authorizePatientConsentView` → `ClinicScopeResolver`)
  - `app/Http/Controllers/Master/NakesController.php` (`update` naikkan `session_version`; `destroy` khusus `super_admin`) & `resources/js/pages/master/nakes/index.tsx` (`canDelete`)
  - `app/Http/Controllers/Master/PharmacyCredentialController.php` (`store` naikkan `session_version`)
  - `app/Http/Controllers/UserController.php` (`update` wajibkan `nakes_id` saat ubah role/non-super-admin) & `app/StaffAccountAccess.php` (`withTrashed` pada relasi `nakes`)
  - `app/Http/Requests/Pelayanan/StorePatientDocumentRequest.php`, `app/Policies/PatientDocumentPolicy.php`, `app/Http/Controllers/Pelayanan/PatientDocumentController.php`, `app/Http/Controllers/Pelayanan/PasienController.php` (`:284,516`)
  - `app/Http/Middleware/ProtectClinicalInformation.php` (`storeInline` → write, `DirectMedicinePatientSearchController`, split `examination_draft` vs `examination_final`) & `app/Policies/KunjunganPolicy.php`
  - `app/Http/Controllers/DirectMedicinePatientSearchController.php`, `app/Http/Controllers/KepesertaanController.php`, `app/Http/Controllers/AdminAssistanceAuditController.php`, `app/Http/Controllers/PersuratanController.php`, `routes/web.php`
  - `app/ClinicalWorkflowSettings.php`, `app/AdminClinicalAssistance.php`, `app/Http/Controllers/Pelayanan/PemeriksaanController.php` (`index`/`show`/`assist`/`authorizeMutableVisit`), `app/Http/Controllers/Pelayanan/ScreeningController.php`, `app/Http/Requests/Pelayanan/StoreScreeningRequest.php`, `resources/js/lib/clinical-workflow.ts`, `resources/js/pages/setting/index.tsx`, `resources/js/layouts/app-layout.tsx`
- **Test TDD Baru:** `tests/Feature/AuditRbacAndAssistanceSyncTest.php` + tambahan skenario di `AdminClinicalAssistanceTest.php` (IDOR GeneralConsent lintas poli 403, `session_version` bump, orphan account prevention, perawat lintas poli dokumen 403, `AUD-HIGH-04` poli scope sebelum `AUD-EXP-01`, siklus lengkap bantuan admin + kadaluwarsa 2 jam + re-review hash dokter + `pelaksana_ttv` draf TTV awal pendaftaran).

### Task 8 — Batch 2: Sinkronisasi Pemeriksaan Final, Poli Gigi/Odontogram, Profil/RME, Cetak & Ekspor
- **ID Temuan:** `AUD-CRIT-03`, `AUD-HIGH-05`, `AUD-HIGH-06`, `AUD-HIGH-07`, `AUD-HIGH-08`, `AUD-HIGH-09`, `AUD-HIGH-10`, `AUD-MED-01` (bagian payload `storeInline` & `ProcedureConsentService::plan`), `AUD-MED-05`, `AUD-MED-06`, `AUD-EXP-02`.
- **File Target:**
  - `app/Http/Controllers/Pelayanan/TindakanPerawatController.php`, `app/VisitCareWorkflow.php`, `routes/web.php` (resolusi penolakan consent tindakan delegasi pasca-finalisasi agar kunjungan lanjut ke `farmasi`/`selesai`)
  - `app/Http/Controllers/DiagnosisCodingCorrectionController.php` (pertahankan nama klinis, perbarui `coding_display`, kirim lokasi gigi)
  - `app/Http/Controllers/ProcedureConsentController.php` (`storeInline` selaras dengan `store`), `app/ProcedureConsentService.php` (`plan` sertakan `surfaces`)
  - `app/Http/Controllers/Pelayanan/PemeriksaanController.php` (`addendum` cek `$payload['odontogram']` & sinkron `kontrol_berikutnya`/`disposisi` umum; `show` kirim `code` tindakan & `priorOdontogram`)
  - `app/PatientOdontogramProjection.php` (baru — `AUD-EXP-02`)
  - `app/PatientProfileSections.php`, `app/Http/Controllers/Pelayanan/PasienController.php` (`show`, `rekamMedis`), `app/MedicalLetterData.php`
  - `app/NursingProcedureReportQuery.php`, `app/Http/Controllers/DokterDashboardController.php`, `app/Exports/PemeriksaanExport.php`, `app/Exports/ScreeningExport.php`, `app/Exports/NursingProcedureExport.php`
  - `resources/js/components/pemeriksaan/dental-quick-diagnosis.tsx`, `dental-quick-procedure.tsx`, `dental-exam-workspace.tsx`, `resources/js/pages/pelayanan/pasien/*.tsx`
- **Test TDD Baru:** `tests/Feature/AuditClinicalAndDentalSyncTest.php` + frontend test (deadlock penolakan tindakan perawat teratasi & resep masuk farmasi, koreksi ICD-10 sinkron ke Profil/RME/Export tanpa timpa nama klinis gigi, `ScreeningExport` tidak memotong maternal/DHE, lokasi regional/multi-gigi tampil di perawat/profil/surat/ekspor, proyeksi odontogram kumulatif multi-kunjungan tidak mencemari snapshot lama).

### Task 9 — Batch 3: Master Data vs Transaksional, True Patient Merge (`AUD-EXP-03`), Farmasi FEFO & Obat Langsung 2 Arah
- **ID Temuan:** `AUD-CRIT-02`, `AUD-CRIT-04`, `AUD-HIGH-11`, `AUD-HIGH-12`, `AUD-HIGH-13`, `AUD-MED-04` (`stok/persediaan/show.tsx`), `AUD-MED-07`, `AUD-MED-08`, `AUD-EXP-03`.
- **File Target:**
  - Migrasi baru: partial unique index `WHERE deleted_at IS NULL` pada `pasien` (`nik`, `nip`, `kepesertaan_id`), kolom `pasien.merged_into_pasien_id`, tabel append-only `patient_merge_events` (+ trigger proteksi UPDATE/DELETE + **restorasi trigger `protect_pasien_delete` untuk SQLite**).
  - `app/Http/Controllers/Pelayanan/PasienController.php` (`hasPatientHistory` tambah `patient_allergies`, `gabung` true merge lineage, `restore` khusus Super Admin), `app/GeneralConsentService.php` (resolusi lineage `merged_into_pasien_id`), `routes/web.php`
  - `app/Http/Controllers/Stok/PersediaanController.php`, `app/FarmasiClinicResolver.php` (`authorizeBatch` tolak `depo_id = null`), `app/PersediaanRecorder.php` (fail-closed bila `$depoId === null`), `app/Models/ObatBatch.php`, `resources/js/pages/stok/persediaan/show.tsx` (perbaiki `usableStock` `'tersedia'`, filter 422, prop `canReceiveOrAdjust`/`canReleaseQuarantineOrDestroy`, dropdown depo)
  - `app/Http/Controllers/Master/ObatController.php` (`destroy` cek `FarmasiMandiri`/`FarmasiItem`; `update` kunci `jenis` bila sudah terpakai)
  - `app/Http/Controllers/AggregateClinicalReportController.php`, `app/Http/Controllers/DokterObatLangsungController.php`, `app/Http/Controllers/FarmasiMandiriController.php`, `app/Http/Controllers/SettingController.php`
- **Test TDD Baru:** `tests/Feature/AuditMasterMergeAndPharmacySyncTest.php` (Admin Poli ditolak 403 mutasi stok, TTK ditolak 403 `reconcile`/`pemusnahan`, batch `depo_id = null` ditolak 422 & fail-closed di `issue`, `Obat@destroy/update` terproteksi, true merge pasien memindahkan kunjungan/obat langsung/alergi/dokumen tanpa merusak hash HMAC `GeneralConsent`, tolak merge bila kunjungan aktif tanggal sama, restore pasien arsip, filter `stok/persediaan/show` 200 & `usableStock` akurat).

### Task 10 — Batch 4: Anti-Duplikasi, Konkurensi/Idempotency, Badge Parity, Eliminasi N+1 & Kontrak UI
- **ID Temuan:** `AUD-CRIT-05`, `AUD-HIGH-14`, `AUD-HIGH-15`, `AUD-MED-09`, `AUD-MED-10`, `AUD-LOW-03`.
- **File Target:**
  - `app/VisitSchedulingService.php` (`syncFollowUp`: bersihkan `no_antrian`/`cancelled_at`/`arrived_at` saat reaktivasi; lindungi reservasi yang sudah dikonfirmasi/tiba)
  - `app/PatientRegistrationService.php` (normalisasi `nik`/`nip`/`nama` seragam + cek demografis walau NIK baru diisi)
  - `app/Http/Controllers/Pelayanan/PemeriksaanController.php` (`storeSurat` idempotensi `request_id`; `storeResep` anti-duplikasi resep luar), `app/DirectMedicineWorkflowService.php` (`recommendByDoctor` `request_key`), `app/Http/Controllers/Pelayanan/TindakanPerawatController.php` (`recordRefusal`/`recordEmergency` idempotensi)
  - `app/CorrespondenceService.php` (`defaultTemplate` aman Postgres via `insertOrIgnore` + `lockForUpdate`)
  - `app/Http/Middleware/HandleInertiaRequests.php`, `app/NurseQueueCounts.php`, `app/Http/Controllers/Pelayanan/PemeriksaanController.php` (`index`), `app/Http/Controllers/Pelayanan/FarmasiController.php` (`index`) — sinkronisasi badge carry-over & filter poli aktif
  - `app/JadwalPraktikResolver.php` & `app/Http/Controllers/Pendaftaran/RegistrationController.php` (batch schedule query hilangkan N+1)
  - `resources/js/types/index.ts` (lengkapi `AppUser` & `SharedProps`)
- **Test TDD Baru:** `tests/Feature/AuditConcurrencyAndContractSyncTest.php` (reaktivasi kontrol batal tidak tabrak unique index & tidak membatalkan kunjungan terkonfirmasi, anti-duplikasi pasien saat NIK baru diisi, idempotensi double-submit surat/resep luar/obat langsung dokter/penolakan perawat, paritas angka badge sidebar vs antrean tujuan termasuk carry-over, dan verifikasi bebas N+1).

### Task 11 — Verifikasi Penuh Multi-Driver & Laporan Akhir 5 Bagian
- Menjalankan seluruh gerbang verifikasi: `composer run test` (SQLite), PostgreSQL disposable (`DB_TEST_DATABASE="klinik_audit_sync_20261215_test"`, `DB_TEST_REQUIRE_POSTGRES="true"`, `composer run test:postgres`), `npm run test:frontend`, `npm run types:check`, `npm run build`, pembersihan 9 berkas Pint baseline + `php vendor/bin/pint --test`, `git diff --check`, `php artisan clinic:audit-database`, `php artisan clinic:security-check --json`, serta menyusun laporan akhir 5 bagian `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md`.
