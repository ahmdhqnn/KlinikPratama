# Laporan Akhir Audit & Sinkronisasi Data Menyeluruh — Aplikasi RME `klinik-pratama`

**Tanggal Perbaikan:** 2026-12-15; **revalidasi sebelum push:** 2026-12-16
**Branch / Baseline Commit:** `stagingdeploy` (`9623db9`) — laporan ini mencatat perubahan audit sejak baseline tersebut.
**Dokumen Acuan:** `audit-sinkronasi.md`, Spec `docs/superpowers/specs/2026-12-15-audit-sinkronisasi-menyeluruh-design.md`, Plan `docs/superpowers/plans/2026-12-15-audit-sinkronisasi-menyeluruh.md`, dan Laporan Phase 1 `docs/audit-sinkronisasi-phase1-2026-12-15.md`.

---

## 1. Ringkasan Eksekutif & Status Kesiapan Data

Audit menyeluruh 2 fase (Phase 1 *read-only* dan Phase 2 implementasi TDD + verifikasi multi-driver SQLite & PostgreSQL 17 *disposable*) telah diselesaikan terhadap seluruh 6 role (`super_admin`, `admin` Poli Umum & Gigi, `pendaftaran`, `perawat`/TGM, `dokter` Umum & Gigi, `farmasi`/Apoteker) serta seluruh alur data klinis dan administratif.

### 1.1 Rekapitulasi Penyelesaian Temuan & Ekspansi Fitur
| Kategori | Jumlah Temuan | Status Penyelesaian | Cakupan Utama yang Ditutup |
|---|---:|---|---|
| **CRITICAL** | **5** | **5 / 5 Selesai** | IDOR lintas poli `GeneralConsentController`; pembatasan mutasi stok karantina/pemusnahan & null-depo `PersediaanController`; resolusi deadlock penolakan consent tindakan perawat; True Patient Merge `PasienController@gabung` berpengaman lineage; perbaikan reaktivasi & proteksi kunjungan tiba pada `VisitSchedulingService::syncFollowUp`. |
| **HIGH** | **15** | **15 / 15 Selesai** | Invalidasi sesi `session_version` saat pindah poli/kredensial; pencegahan orphan account Nakes/User; isolasi poli dokumen pasien perawat & admin; penutupan celah poli bantuan admin; pelestarian nama klinis pada koreksi ICD-10 + sinkronisasi ekspor/profil/laporan top diagnosa; lokasi gigi regional/multi-gigi di seluruh tampilan; anti-pemotongan `ScreeningExport`; sinkronisasi `DentalQuickDiagnosis`, Profil Pasien (`tindakan`, `persetujuan`, `odontogram`), dan `addendum`; proteksi `ObatController@destroy/update`; partial unique index soft-delete `pasien` + `restore`; fail-closed `PersediaanRecorder::issue`; anti-duplikasi pasien & idempotensi surat/resep luar/obat langsung dokter/consent perawat; paritas badge antrean carry-over & filter poli aktif. |
| **MEDIUM** | **10** | **10 / 10 Selesai** | Klasifikasi & payload `storeInline`; pemetaan & scope `DirectMedicinePatientSearchController`; penghidupan `pelaksana_ttv = pendaftaran`; perbaikan UI `stok/persediaan/show.tsx` (`usableStock` `'tersedia'`, filter 200), `KepesertaanController` `canDelete`, `AdminAssistanceAuditController` `reason`; laporan pribadi perawat mencakup `pending`; deteksi `PG-TDK-19` berbasis kode; penyelarasan tanggal laporan agregat obat langsung; audit perubahan `kode_fasyankes`/`satusehat_org_id`; `CorrespondenceService::defaultTemplate` aman Postgres (`insertOrIgnore`); eliminasi N+1 `RegistrationController@dashboard` (batch schedule resolver) & `PemeriksaanExport`. |
| **LOW** | **3** | **3 / 3 Selesai** | Penghapusan polling 30 detik `adminQueues` tak terpakai di `app-layout.tsx`; pembersihan cabang mati `PersuratanController`; pelengkapan kontrak TypeScript `AppUser` & `SharedProps`. |
| **EXPANSION** | **3** | **3 / 3 Selesai** | `AUD-EXP-01` (Bantuan Tugas Admin Poli terkendali + `pelaksana_ttv`), `AUD-EXP-02` (Proyeksi Odontogram Kumulatif Terkini lintas kunjungan), `AUD-EXP-03` (True Patient Merge berpengaman HMAC lineage + Restore Pasien Arsip). |

### 1.2 Status Kesiapan Data
- **Status Verifikasi Lokal:** perubahan kode dan alur yang diuji lulus gerbang otomatis SQLite/Frontend. PostgreSQL lokal terkonfigurasi juga lulus pemeriksaan skema, foreign key, dan trigger retensi. Status ini tidak membuktikan UAT klinisi atau deployment/server produksi.
- **Integritas Keamanan & Retensi:** PostgreSQL lokal lulus `15/15` kontrol `php artisan clinic:security-check --json`, termasuk append-only `patient_merge_events`; suite penuh SQLite juga lulus. Pemeriksaan foreign key PostgreSQL lokal menemukan `0` pelanggaran. Status ini mencakup database lokal dan test otomatis, bukan server produksi.

---

## 2. Temuan Audit per Role (Tutup 100%)

### 2.1 Super Admin (`super_admin`)
- **`AUD-CRIT-02`:** Penambahan pemilihan `poliklinik_id` opsional pada `PersediaanController@receive` & `stok/persediaan/show.tsx` (prop `clinics`, tanpa mematahkan kontrak `missing('depots')`), serta penutupan kebocoran batch `depo_id = null`.
- **`AUD-CRIT-04` + `AUD-EXP-03`:** `PasienController@gabung` mendukung penggabungan riwayat pasien duplikat (`pindahkan_riwayat = true`, alasan minimal 15 karakter) dalam transaksi ber-`lockForUpdate()`, memindahkan `kunjungan`, `farmasi_mandiris`, `patient_documents`, dan seluruh catatan `patient_allergies` tanpa menghapus versi reaksi/status, mewariskan teks riwayat alergi bila data utama kosong, meminta tinjauan dokter jika teks alergi legacy berbeda, menolak tabrakan kunjungan aktif tanggal sama, dan merekam tabel append-only `patient_merge_events` tanpa mengubah `general_consents` (HMAC tetap valid via `GeneralConsentService::patientLineageIds()`).
- **`AUD-HIGH-01`:** `NakesController@update` dan `PharmacyCredentialController@store` menaikkan `users.session_version` serta menghapus sesi aktif & `remember_token` saat penugasan poli/jabatan/SIP/STR/kredensial berubah.
- **`AUD-HIGH-11`:** `Master/ObatController@destroy` memblokir penghapusan obat yang direferensikan di `FarmasiItem` atau `FarmasiMandiri`; `update()` memblokir perubahan `jenis` (`obat` ↔ `bhp`) jika sudah terpakai transaksi.
- **`AUD-HIGH-12`:** Migrasi `2026_12_15_190000_harden_patient_merge_and_active_identity_indexes.php` mengganti full unique index `pasien.nip` dan `pasien.kepesertaan_id` menjadi partial unique index `WHERE deleted_at IS NULL`, merestorasi trigger `protect_pasien_delete` di SQLite, dan menambahkan endpoint `POST /pelayanan/pasien/{pasien}/restore` khusus `super_admin`.
- **`AUD-MED-03` + `AUD-EXP-01`:** Menghidupkan `pelaksana_ttv = pendaftaran` dan menambahkan pengaturan `scoped_admin_clinical_assistance` (`nonaktif` default, `draf_subjektif_administratif`, `draf_scribe_pemeriksaan`).
- **`AUD-MED-08`, `AUD-LOW-01`, `AUD-LOW-02`:** Audit perubahan `kode_fasyankes`/`satusehat_org_id` di `SettingController@update`; penghapusan polling `adminQueues` 30 detik di `app-layout.tsx`; pembersihan cabang mati `PersuratanController`.

### 2.2 Admin Poli (`admin` — Admin Poli Umum & Admin Poli Gigi)
- **`AUD-CRIT-01`:** `GeneralConsentController` menerapkan `ClinicScopeResolver` untuk `admin` dan `pendaftaran` sehingga akses lintas poli ditolak `403`.
- **`AUD-CRIT-02`:** `PersediaanController@reconcile` (rilis karantina) dan `PersediaanController@adjust` (`jenis = pemusnahan`) diblokir `403` bagi `admin` (diselaraskan dengan hak operasional opname/penerimaan/retur ke karantina pada depo polinya sendiri).
- **`AUD-HIGH-02`:** `NakesController@destroy` dibatasi hanya `super_admin` (`canDelete` dikirim ke UI); `StaffAccountAccess::manageableUsers()` memakai `withTrashed()` pada relasi `nakes`; `UserController@update` mewajibkan `nakes_id` saat mengubah role menjadi `dokter`/`perawat`/`farmasi` walau `is_active = false`.
- **`AUD-HIGH-03` & `AUD-HIGH-04`:** `PatientDocumentController` memakai `scopedClinicIdOrFail()`; `PasienController` fallback ke `$user->poliklinik`; `PemeriksaanController@assist`, `ScreeningController`, dan `StoreScreeningRequest` menegakkan isolasi poli mutlak sebelum bantuan tugas diaktifkan.
- **`AUD-MED-04` & `AUD-MED-07`:** `KepesertaanController` mengirim `canDelete => isSuperAdmin()`; `AdminAssistanceAuditController` menampilkan `reason` non-PHI; `AggregateClinicalReportController@directMedicines` menyelaraskan filter tanggal efektif (`COALESCE(diserahkan_pada, verified_at, created_at)` driver-aware SQLite/PostgreSQL).

### 2.3 Pendaftaran Poli (`pendaftaran`)
- **`AUD-CRIT-01` & `AUD-HIGH-03`:** Isolasi poli mutlak pada `GeneralConsentController` dan pengisian `poliklinik_id` pada dokumen administratif unggahan pendaftaran.
- **`AUD-EXP-01` (`pelaksana_ttv`):** Endpoint `POST /pendaftaran/kunjungan/{kunjungan}/ttv-awal` (`RegistrationController@storeInitialVitals`) aktif hanya jika `pelaksana_ttv = pendaftaran` dan poli sesuai; menyimpan draf objektif TTV/antropometri tanpa mengisi `submitted_at` (Perawat/TGM tetap meninjau & mengirim ke dokter).
- **`AUD-HIGH-14`:** `PatientRegistrationService` menormalisasi spasi/tanda hubung `nik`/`nip` & spasi ganda `nama`, serta memblokir pembuatan pasien duplikat saat `nik` baru diisi padahal pasien aktif tanpa NIK dengan `nama + tanggal_lahir + jenis_kelamin` sama sudah ada.
- **`AUD-MED-10`:** `JadwalPraktikResolver::doctorSchedulesForDate()` menggantikan loop per-dokter di `RegistrationController@dashboard` sehingga jumlah query konstan O(1) berapapun jumlah dokter aktif.

### 2.4 Perawat Umum & Terapis Gigi dan Mulut (`perawat`)
- **`AUD-CRIT-03`:** Penambahan endpoint `POST /pelayanan/tindakan-perawat/{kunjungan}/{tindakanKunjungan}/selesaikan-penolakan` (`TindakanPerawatController@resolveRefusal`) + modal di `resources/js/pages/pelayanan/tindakan/show.tsx` untuk membatalkan tindakan tertolak pasca-koordinasi dokter dan memajukan kunjungan via `VisitCareWorkflow::advance()`.
- **`AUD-HIGH-03`:** `StorePatientDocumentRequest` dan `PatientDocumentPolicy` mengunci akses dokumen pasien perawat ke polinya sendiri.
- **`AUD-HIGH-06`, `AUD-HIGH-07`, `AUD-MED-05`:** `DentalCatalog::formatLocation()` diterapkan di `TindakanPerawatController` & `NursingProcedureExport`; `ScreeningExport` menerapkan `array_filter` sebelum pemotongan kolom; `NursingProcedureReportQuery` menyertakan tindakan `pending` (`performed_by IS NULL`) pada poli perawat.
- **`AUD-HIGH-14` & `AUD-HIGH-15`:** Idempotensi `request_id` pada `recordRefusal` & `recordEmergency`; `NurseQueueCounts` memfilter hanya poliklinik `registrable()`.

### 2.5 Dokter Umum & Dokter Gigi (`dokter`)
- **`AUD-CRIT-05`:** `VisitSchedulingService::syncFollowUp()` membersihkan `no_antrian`, `arrived_at`, `cancelled_at`, `cancelled_by`, `cancellation_reason` saat reaktivasi kontrol batal, dan melindungi reservasi yang sudah tiba (`arrived_at !== null`) dari pembatalan akibat addendum.
- **`AUD-HIGH-05`:** `DiagnosisCodingCorrectionController` melestarikan `name` klinis asli dan menyimpan display WHO di `coding_display`; `EffectiveDiagnosisReport` memakai `COALESCE(coding_display, name)` untuk agregasi top ICD-10; `PemeriksaanExport`, `DokterDashboardController`, dan `PasienController` (`show` & `rekamMedis`) membaca diagnosis terkoreksi dari `clinicalNoteVersions`.
- **`AUD-HIGH-08`, `AUD-HIGH-09`, `AUD-HIGH-10`, `AUD-MED-01`, `AUD-MED-06`, `AUD-EXP-02`:** `DentalQuickDiagnosis` menyinkronkan `selectedTooth`/`selectedSurfaces`; `DentalQuickProcedure` memakai `item.code === 'PG-TDK-19'`; `PatientProfileSections` menggabungkan realisasi tindakan perawat, melabeli consent `oral`/`not_required`/`emergency`, menghitung odontogram dari snapshot final, dan menyajikan `cumulativeOdontogram` via `App\PatientOdontogramProjection` (juga dikirim sebagai `priorOdontogram` ke `DentalExamWorkspace`); `PemeriksaanController@addendum` mengecek `$payload['odontogram']` dan menyinkronkan `kontrol_berikutnya`/`disposisi` Poli Umum; `ProcedureConsentController@storeInline` dan `ProtectClinicalInformation` diselaraskan penuh.
- **`AUD-HIGH-14`, `AUD-HIGH-15`, `AUD-MED-09`, `AUD-MED-10`:** Idempotensi `request_id` di `storeSurat`, anti-duplikasi item resep luar di `storeResep`, idempotensi `request_key` di `DirectMedicineWorkflowService::recommendByDoctor`; `PemeriksaanController@index` menampilkan antrean aktif `tanggal <= today()` selaras dengan badge; `CorrespondenceService::defaultTemplate()` memakai `insertOrIgnore`; `PemeriksaanExport` melakukan eager-loading `tindakanKunjungan.tindakan`.

### 2.6 Farmasi / Apoteker (`farmasi`)
- **`AUD-CRIT-02` & `AUD-HIGH-13`:** `PersediaanController` memvalidasi `PharmacyStaffCredential` (kredensial dicabut/kedaluwarsa ditolak `403`, TTK ditolak `403` pada `reconcile`/`pemusnahan`); `FarmasiClinicResolver::authorizeBatch` dan `PersediaanController` menolak batch `depo_id = null`; `PersediaanRecorder::issue()` & `issueWithoutVisit()` fail-closed jika `depo_obat_id = null` pada lingkungan ber-depo.
- **`AUD-HIGH-15`, `AUD-MED-02`, `AUD-MED-04`:** `FarmasiController@index` menyertakan antrean aktif `tanggal <= today()` dan `HandleInertiaRequests::pendingHandovers()` memfilter poli `registrable()` & `tanggal <= today()`; `DirectMedicinePatientSearchController` dipetakan di `ProtectClinicalInformation` dan memeriksa poli aktif farmasi; `stok/persediaan/show.tsx` memperbaiki `usableStock` (`'tersedia'`) dan dropdown filter (`tersedia`/`karantina`/`near_expiry`/`kedaluwarsa`, `masuk`/`keluar`).

---

## 3. Matriks Sinkronisasi Data Lintas Fitur (Status Akhir)

| Domain / Alur Data | Sumber Tulis (*Write*) | Penyimpanan / Snapshot | Konsumen Baca (*Read*) | Status Akhir |
|---|---|---|---|---|
| **Master Data & SDM** | `NakesController`, `UserController`, `PharmacyCredentialController`, `ObatController`, `SettingController` | `nakes`, `users.session_version`, `pharmacy_staff_credentials`, `obat`, `klinik_settings` | `EnforceClinicalSession`, `StaffAccountAccess`, `VisitCareWorkflow`, `FarmasiMandiri` | **SINKRON & TERVERIFIKASI** |
| **Master Pasien, Merge & General Consent** | `RegistrationController`, `PasienController@store/update/gabung/restore`, `GeneralConsentController` | `pasien` (partial unique + `merged_into_pasien_id`), `patient_merge_events` (append-only), `general_consents` (HMAC utuh) | `PatientRegistrationService`, `GeneralConsentService::patientLineageIds()`, Profil Pasien | **SINKRON & TERVERIFIKASI** |
| **Antrean, Kontrol & Badge Sidebar** | `VisitSchedulingService::syncFollowUp`, transisi status `Kunjungan` | `kunjungan` (`no_antrian`, `kontrol_pending`, `arrived_at`, `cancelled_at`) | `HandleInertiaRequests`, `NurseQueueCounts`, `Pemeriksaan/Farmasi@index` | **SINKRON & TERVERIFIKASI** |
| **Pengkajian Awal & Serah Terima** | `ScreeningController`, `RegistrationController@storeInitialVitals` | `screening`, `screening_versions` | `PemeriksaanController@show`, `screening/print.tsx`, `ScreeningExport` | **SINKRON & TERVERIFIKASI** |
| **Pemeriksaan Final, Koreksi ICD & Addendum** | `PemeriksaanController@selesai/addendum`, `DiagnosisCodingCorrectionController` | `pemeriksaan`, `diagnosa`, `clinical_note_versions` | `EffectiveClinicalNote`, `EffectiveDiagnosisReport`, `DokterDashboardController`, `PasienController`, `PemeriksaanExport` | **SINKRON & TERVERIFIKASI** |
| **Poli Gigi & Odontogram** | `DentalExamWorkspace`, `DentalQuickDiagnosis`, `storeOdontogram`, `addendumOdontogram` | `odontogram_findings`, `diagnosa`, `tindakan_kunjungan`, `clinical_note_versions` | `PatientOdontogramProjection`, `PemeriksaanController@show`, `PatientProfileSections`, `TindakanPerawatController`, `MedicalLetterData`, Ekspor | **SINKRON & TERVERIFIKASI** |
| **Tindakan Delegasi & Informed Consent** | `PemeriksaanController@storeTindakan`, `ProcedureConsentController@store/storeInline`, `TindakanPerawatController@recordRefusal/resolveRefusal/complete` | `tindakan_kunjungan`, `informed_consent`, `procedure_signature_sessions` | `VisitCareWorkflow::advance`, `PatientProfileSections`, `NursingProcedureReportQuery`, `NursingProcedureExport` | **SINKRON & TERVERIFIKASI** |
| **Farmasi FEFO, BHP & Obat Langsung 2 Arah** | `PersediaanController`, `PersediaanRecorder`, `FarmasiController`, `DirectMedicineWorkflowService` | `obat`, `obat_batch`, `stok_mutasi`, `farmasi`, `farmasi_mandiris` | `stok/persediaan/show.tsx`, `FarmasiController`, `DokterObatLangsungController`, `AggregateClinicalReportController` | **SINKRON & TERVERIFIKASI** |
| **Dokumen Pasien, Persuratan & Kontrak UI** | `PatientDocumentController`, `PemeriksaanController@storeSurat`, `CorrespondenceService` | `patient_documents`, `surat_medis`, `correspondence_templates` | `PatientDocumentPolicy`, `persuratan/cetak.tsx`, `resources/js/types/index.ts` | **SINKRON & TERVERIFIKASI** |

---

## 4. Perbaikan yang Diterapkan & Bukti Verifikasi

### 4.1 Ringkasan Perubahan Kode, Migrasi & Test
- **Perubahan:** seluruh perubahan audit sejak baseline `9623db9`, termasuk kontrol backend, UI, migrasi, tes, dan dokumen audit.
- **Berkas Baru:**
  - `app/PatientOdontogramProjection.php` (`AUD-EXP-02`)
  - `database/migrations/2026_12_15_190000_harden_patient_merge_and_active_identity_indexes.php` (`AUD-HIGH-12`, `AUD-CRIT-04`, `AUD-EXP-03`)
  - `pint.json` (konfigurasi preset Laravel & eksklusi folder scratch `tmp`/`work`)
  - 4 suite feature test TDD baru (18 test):
    - `tests/Feature/AuditRbacAndAssistanceSyncTest.php` (7 test)
    - `tests/Feature/AuditClinicalAndDentalSyncTest.php` (4 test)
    - `tests/Feature/AuditMasterMergeAndPharmacySyncTest.php` (4 test)
    - `tests/Feature/AuditConcurrencyAndContractSyncTest.php` (3 test)
  - Revalidasi 16 Desember menambah uji agar mode Admin Poli subjektif menolak payload tanpa bagian eksplisit, serta agar merge mempertahankan semua catatan alergi dan meminta tinjauan dokter saat teks alergi legacy berbeda.

### 4.2 Bukti Verifikasi Multi-Driver (Hasil Aktual)
| Gerbang Verifikasi | Perintah | Hasil Aktual | Status |
|---|---|---|---|
| **Backend SQLite (Suite Penuh, revalidasi 16 Desember)** | `php artisan test` | **`918/918` lulus (`16.207` assertions, 0 gagal, 438,6 detik)**. Ini merupakan pengulangan penuh setelah dua celah ditemukan dan diperbaiki; bukan hanya tujuh suite terpilih. | **PASS** |
| **PostgreSQL 17 Disposable (`Postgres` Suite, revalidasi 16 Desember)** | `$env:DB_TEST_DATABASE="klinik_pratama_test"; $env:DB_TEST_REQUIRE_POSTGRES="true"; composer run test:postgres` | **`2/2` lulus (`159` assertions, 49,4 detik)**; suite memakai database khusus berakhiran `_test`, terpisah dari database klinik lokal. | **PASS** |
| **PostgreSQL 17 Disposable (4 Suite Audit + 3 Suite Regresi, run 15 Desember)** | `$env:DB_CONNECTION="pgsql"; $env:DB_DATABASE="klinik_audit_sync_20261215_test"; php artisan test ...` | **`41/41` lulus (`564` assertions)** — hasil run sebelumnya untuk migrasi partial unique index, trigger `patient_merge_events`, locking, dan idempotensi. | **PASS (run sebelumnya)** |
| **Frontend Render & Session Security** | `npm run test:frontend` | **`377/377` lulus (`0` gagal)** | **PASS** |
| **TypeScript Type Check** | `npm run types:check` | **`0` error** | **PASS** |
| **Production Asset Build (Vite)** | `npm run build` | **Selesai tanpa error (`public/build/manifest.json` terbaru, termasuk UI `AUD-EXP-01..03`)** | **PASS** |
| **Code Style (Laravel Pint)** | `php vendor/bin/pint --test` | **`passed` (exit `0`)** — termasuk pembersihan 9 berkas baseline Pint | **PASS** |
| **Whitespace / Patch Hygiene** | `git diff --check` | **`0` error (exit `0`)** | **PASS** |
| **Status Migrasi PostgreSQL Lokal** | `php artisan migrate:status --database=pgsql --pending` dan `php artisan clinic:verify-database` | Host lokal `127.0.0.1:5433`, database `klinik_pratama`: **163 migrasi tercatat, tidak ada yang tertunda**. Tidak membuktikan status server produksi. | **PASS (lokal)** |
| **Integritas Foreign Key PostgreSQL Lokal** | `php artisan clinic:audit-database` | Database lokal `klinik_pratama`: **tidak ditemukan pelanggaran foreign key**. | **PASS (lokal)** |
| **Keamanan & Trigger Retensi PostgreSQL Lokal** | `php artisan clinic:security-check --json` | Database lokal `klinik_pratama`: **15/15 kontrol true**, termasuk `patient_merge_append_only`. | **PASS (lokal)** |
| **Uji Smoke HTTP Runtime Lokal** | `GET /login` dan `GET /` pada `127.0.0.1:8000` | **`GET /login` → `200 OK`, `GET /` → `302` ke login.** | **PASS (lokal)** |

---

## 5. Sisa Risiko / Kasus Lanjutan (Di Luar Kode Repo)

Tidak ada temuan *CRITICAL* atau *HIGH* yang diketahui tersisa setelah perbaikan dan uji otomatis lokal. Hal-hal berikut masih memerlukan bukti klinis atau environment di luar repository:
1. **Keputusan Aktivasi Fitur Operasional:** `scoped_admin_clinical_assistance` (default `'nonaktif'`) dan `pelaksana_ttv` (default `'perawat'`) sengaja disetel konservatif; aktivasi di produksi memerlukan pengesahan SOP internal klinik dan pengaturan oleh `super_admin` melalui menu Pengaturan Alur Klinis.
2. **UAT Klinisi dan Konfigurasi Server:** alur akhir perlu dikonfirmasi klinisi. Uji TLS/HTTPS, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`, `SESSION_ENCRYPT=true`, serta jadwal *offsite backup & restore* perlu diverifikasi pada server tujuan sebelum cutover.
3. **Kredensial & Sandbox SATUSEHAT:** Pengiriman transaksi live ke SATUSEHAT (di luar pencatatan audit perubahan `kode_fasyankes`/`satusehat_org_id`) memerlukan kredensial client ID/secret resmi Kementerian Kesehatan pada environment staging/produksi.
