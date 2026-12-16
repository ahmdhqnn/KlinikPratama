# Audit & Sinkronisasi Data Menyeluruh (2-Phase) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Melaksanakan audit menyeluruh berbasis bukti kode nyata (*zero assumption*) pada seluruh *role*, alur layanan, skema database, dan antarmuka `klinik-pratama` sesuai `audit-sinkronasi.md`, lalu menyelaraskan seluruh data & menyempurnakan fitur lintas-peran dalam 2 *phase* ketat: **Phase 1 (Audit Lengkap & Rencana Perbaikan Tanpa Mengubah Kode)** dan **Phase 2 (Eksekusi Patch, Ekspansi Fitur Terpilih, Penambahan Test & Verifikasi Multi-Driver)**.

**Architecture:** Phase 1 mengorkestrasi diagnostik *read-only* dan 4 jalur audit mendalam (RBAC/Isolasi Poli/Bantuan Lintas-Peran; Sinkronisasi Catatan Final/Poli Gigi/Odontogram/Profil/Cetak/Ekspor; Master vs Transaksional/Merge Pasien/Farmasi/FEFO/Obat Langsung; Anti-Duplikasi/Konkurensi/N+1/Kontrak UI) untuk menerbitkan cetak biru perbaikan & ekspansi fitur di `docs/audit-sinkronisasi-phase1-2026-12-15.md` dengan **0 perubahan kode aplikasi**, diikuti *Hard Gate* persetujuan pengguna. Phase 2 mengeksekusi setiap item yang disetujui secara TDD per domain menggunakan abstraksi proyek yang sudah ada (`ClinicScopeResolver`, `ProtectClinicalInformation`, `ClinicalNoteRecorder`, `EffectiveClinicalNote`, `PersediaanRecorder`, `ClinicalWorkflowSettings`), memverifikasi seluruh suite SQLite + PostgreSQL *disposable* (`*_test`) + Frontend + TypeScript + Build + Pint, dan menutup dengan laporan akhir 5 bagian di `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md`.

**Tech Stack:** PHP 8.3+, Laravel 13, PostgreSQL 16 & SQLite `:memory:`, Inertia.js 3, React 19, TypeScript 5.9, Tailwind CSS 4, PHPUnit 12, Node Test Runner (`node --test`), Maatwebsite Excel 4, Laravel Pint.

**Spec:** `docs/superpowers/specs/2026-12-15-audit-sinkronisasi-menyeluruh-design.md`

## Global Constraints

- **Phase 1 Zero Code Mutation:** Selama Tasks 1–6 (Phase 1), direktori `app/`, `routes/`, `config/`, `database/`, `resources/`, dan `tests/` bersifat **100% read-only**. Hanya berkas laporan `docs/audit-sinkronisasi-phase1-2026-12-15.md` (dan log diagnostik sementara yang tidak menyentuh kode) yang boleh ditulis.
- **Hard Gate Antar-Phase:** Eksekusi **wajib berhenti** pada akhir Task 6 untuk mendapatkan persetujuan pengguna atas daftar patch & opsi ekspansi fitur sebelum menjalankan Task 7 (awal Phase 2).
- **Zero Assumption & Bukti Baris Kode:** Setiap temuan wajib mencantumkan path berkas aktual, nama class/method/komponen, serta kolom/tabel database yang nyata di repositori.
- **Multi-Driver Compatibility (`pgsql` & `sqlite`):** Semua query SQL/JSON/UUID/boolean, *partial unique index*, dan asersi numerik/desimal pada Phase 2 wajib lulus baik di SQLite `:memory:` maupun PostgreSQL 16 (`*_test`).
- **Retention Triggers & Append-Only Integrity:** Tabel `kunjungan`, `farmasi_mandiris`, `clinical_audit_events`, `clinical_note_versions`, `pharmacy_clinical_reviews`, dan `pharmacy_direct_reviews` dilindungi aturan retensi/*append-only*. Setiap migrasi yang memicu *table rebuild* di SQLite wajib merestorasi trigger `protect_kunjungan_delete` / `protect_farmasi_mandiris_delete` pada `up()` dan `down()`.
- **Clinical Signing Sovereignty:** Ekspansi fitur bantuan/perangkapan tugas lintas peran tidak pernah mengizinkan role administratif menandatangani catatan medis final atas nama dokter/apoteker; setiap bantuan draf wajib ter-scope poli, berbatas waktu, beralasan, tercatat di `clinical_audit_events`, dan diverifikasi ulang oleh klinisi penanggung jawab sebelum finalisasi.

## Review Focus

1. **Mismatch pemetaan method controller baru di `ProtectClinicalInformation` & grup rute campuran:** Method baru seperti `ProcedureConsentController@storeInline` (saat ini terpetakan ke `procedure_consent_read` alih-alih `procedure_consent_write`) atau `DirectMedicinePatientSearchController` di bawah grup `farmasi` (`EnsureRole:super_admin,admin,farmasi` sementara controller tidak masuk `match` pada `ProtectClinicalInformation`) dapat membuka celah akses identitas/aksi klinis di luar niat desain (diaudit di Task 2, dipagari & diuji di Task 7).
2. **Yatim relasi atau bentrok unik saat penggabungan pasien duplikat (`PasienController@gabung`):** Penambahan tabel/fitur baru pada rilis Desember (`farmasi_mandiris`, `patient_allergies`, `patient_documents`, `general_consents`, `informed_consents`, `medical_information_release_events`, `clinical_audit_events`, serta reservasi `kontrol_asal_id`) berisiko tertinggal saat dua rekam pasien digabung oleh `super_admin` (diaudit di Task 4, diperbaiki & diuji di Task 9).
3. **Diskontinuitas status Odontogram per kunjungan vs kondisi gigi kumulatif pasien lintas multi-kunjungan:** Pada pasien Poli Gigi yang datang berulang (mis. kunjungan 1 pencabutan gigi `36` / tambal `16`, kunjungan 2 *scaling* `RA`), dokter dan halaman Profil/RME memerlukan kejelasan antara kondisi gigi kumulatif terkini dengan temuan spesifik kunjungan berjalan tanpa mencampur snapshot final historis (diaudit di Task 3, diselaraskan & diuji di Task 8).
4. **Kontradiksi arsitektur Bantuan Tugas Admin (`AdminClinicalAssistance` vs `KunjunganPolicy`):** Rute `pelayanan.pemeriksaan.assist`, tabel `admin_clinical_assistances`, UI `resources/js/pages/admin/audit-bantuan.tsx`, dan validasi `assistance_review_hash` di `PemeriksaanController@selesai` sudah ada, namun `KunjunganPolicy::accessService('examination')` menolak `admin`/`super_admin` mutlak tanpa *toggle* pengaturan klinik sehingga fitur tersebut menjadi jalur buntu kontradiktif (diaudit & dirancang opsi ekspansinya di Task 2, dieksekusi sesuai pilihan pengguna di Task 7).
5. **Perbedaan tipe data PostgreSQL vs SQLite pada pencarian, filter laporan, dan kalkulasi stok/kuantitas:** Perbandingan kolom UUID dengan string bebas, string desimal PostgreSQL (`"3.00"`) vs integer SQLite (`3`), serta zona waktu `Asia/Jakarta` dekat pergantian hari (`23:30–00:30 WIB`) dapat memicu HTTP 500 atau selisih angka antara tabel UI, *badge* antrean, dan ekspor Excel (diaudit di Task 5, diuji lintas driver di Tasks 10 & 11).

---

## File Structure & Responsibility Map

### Artefak Dokumentasi Audit (Dibuat Baru)
- `docs/audit-sinkronisasi-phase1-2026-12-15.md` — Deliverable utama Phase 1: inventaris temuan faktual per *role* & lintas fitur, klasifikasi keparahan + proposal ekspansi fitur, matriks sinkronisasi data, dan daftar patch spesifik per berkas untuk Phase 2.
- `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md` — Deliverable akhir Phase 2: laporan paripurna 5 bagian sesuai format wajib `audit-sinkronasi.md` beserta bukti eksekusi seluruh *test suite*.

### Area Kode Target Audit (Phase 1 Read-Only) & Kandidat Patch Terukur (Phase 2)
- **RBAC, Scoping Poli & Alur Bantuan/Fleksibilitas:** `routes/web.php`, `app/Http/Middleware/ProtectClinicalInformation.php`, `app/Http/Middleware/Ensure*.php`, `app/Http/Middleware/AuditAdminAssistanceFailures.php`, `app/Http/Middleware/HandleInertiaRequests.php`, `app/Policies/KunjunganPolicy.php`, `app/Policies/PatientDocumentPolicy.php`, `app/ClinicScopeResolver.php`, `app/DoctorAccessService.php`, `app/PerawatClinicResolver.php`, `app/FarmasiClinicResolver.php`, `app/AdminClinicalAssistance.php`, `app/AdminPharmacyAssistance.php`, `app/ClinicalWorkflowSettings.php`, `app/StaffAccountAccess.php`, `resources/js/layouts/app-layout.tsx`, `resources/js/pages/setting/index.tsx`, `resources/js/pages/admin/audit-bantuan.tsx`.
- **Alur Klinis, Snapshot Final, Poli Gigi/Odontogram, Profil/RME, Cetak & Ekspor:** `app/Http/Controllers/Pelayanan/ScreeningController.php`, `app/Http/Controllers/Pelayanan/PemeriksaanController.php`, `app/Http/Controllers/Pelayanan/TindakanPerawatController.php`, `app/Http/Controllers/Pelayanan/PasienController.php`, `app/Http/Controllers/DiagnosisCodingCorrectionController.php`, `app/Http/Controllers/ProcedureConsentController.php`, `app/Http/Controllers/PersuratanController.php`, `app/ClinicalNoteRecorder.php`, `app/EffectiveClinicalNote.php`, `app/PatientClinicalDetail.php`, `app/PatientClinicalHistory.php`, `app/PatientProfileSections.php`, `app/DentalCatalog.php`, `app/DentalAssessment.php`, `app/ProcedureConsentService.php`, `app/EffectiveDiagnosisReport.php`, `app/Exports/*.php`, `resources/js/components/pemeriksaan/*.tsx`, `resources/js/components/odontogram/*.tsx`, `resources/js/components/pasien/*.tsx`, `resources/js/pages/pelayanan/pasien/*.tsx`, `resources/js/pages/pelayanan/pemeriksaan/*.tsx`.
- **Master Data, Merge Pasien, Farmasi/FEFO & Obat Langsung 2 Arah:** `app/Http/Controllers/Master/*.php`, `app/Http/Controllers/KepesertaanController.php`, `app/Http/Controllers/Pelayanan/FarmasiController.php`, `app/Http/Controllers/PharmacyClinicalReviewController.php`, `app/Http/Controllers/FarmasiMandiriController.php`, `app/Http/Controllers/DokterObatLangsungController.php`, `app/Http/Controllers/DirectMedicinePatientSearchController.php`, `app/Http/Controllers/Stok/PersediaanController.php`, `app/Http/Controllers/AggregateClinicalReportController.php`, `app/PersediaanRecorder.php`, `app/DirectMedicineWorkflowService.php`, `app/PatientAllergyHistory.php`, `resources/js/pages/farmasi/**/*.tsx`, `resources/js/pages/dokter/obat-langsung/*.tsx`, `resources/js/pages/master/**/*.tsx`.
- **Pendaftaran, Konkurensi, Jadwal & Kontrak UI/TypeScript:** `app/Http/Controllers/Pendaftaran/RegistrationController.php`, `app/Http/Controllers/Pelayanan/KunjunganController.php`, `app/PatientRegistrationService.php`, `app/VisitSchedulingService.php`, `app/VisitQueryService.php`, `app/VisitOverviewService.php`, `app/VisitCareWorkflow.php`, `app/ClinicDocumentNumber.php`, `app/JadwalPraktikResolver.php`, `resources/js/types/index.ts`, `resources/js/types/index.d.ts`, `resources/js/pages/pendaftaran/*.tsx`.
- **Suite Pengujian Baru pada Phase 2:**
  - `tests/Feature/AuditRbacAndAssistanceSyncTest.php`
  - `tests/Feature/AuditClinicalAndDentalSyncTest.php`
  - `tests/Feature/AuditMasterMergeAndPharmacySyncTest.php`
  - `tests/Feature/AuditConcurrencyAndContractSyncTest.php`
  - Pembaruan/penambahan pada `tests/Postgres/PostgresLiveCrudAndUploadTest.php` dan `tests/frontend-render.test.mjs` bila kontrak UI/query lintas-driver bertambah.

---

## PHASE 1: AUDIT LENGKAP & RENCANA PERBAIKAN (TANPA MENGUBAH KODE)

### Task 1: Baseline Read-Only Diagnostics & Inventaris Skema/Rute/Keamanan

**Files:**
- Inspect (Read-Only): `routes/web.php`, `database/migrations/*.php`, `app/Console/Commands/AuditDatabase.php`, `app/Console/Commands/CheckClinicalSecurity.php`, `tsconfig.json`, `composer.json`, `package.json`

**Interfaces:**
- Produces: Ringkasan baseline faktual (jumlah & daftar rute aktif, status kontrol `clinic:security-check --json`, hasil `clinic:audit-database`, status `npm run types:check`, `npm run test:frontend`, dan `php vendor/bin/pint --test`, serta peta tabel + trigger retensi) untuk dikonsumsi Tasks 2–6.

- [ ] **Step 1: Jalankan pemeriksaan diagnostik read-only pada repositori**

Run:
```powershell
php artisan route:list --json | Out-File -FilePath "$env:TEMP\klinik-routes-audit.json" -Encoding utf8
php artisan clinic:audit-database
php artisan clinic:security-check --json
npm run types:check
npm run test:frontend
php vendor/bin/pint --test
```
Expected: Seluruh perintah berjalan tanpa mengubah berkas apa pun di workspace (`git status -sb` tetap bersih dari perubahan file tracked). Catat setiap output atau peringatan aktual.

- [ ] **Step 2: Inventarisasi skema database aktual, foreign keys, partial unique indexes, dan trigger retensi**

Baca migrasi terbaru pada `database/migrations/` (khususnya migrasi November–Desember 2026: *role slots*, `poliklinik_id`, `layanan_poli`, `farmasi_mandiris`, `dental_revamp`, `estimated_arrival_time`, serta migrasi trigger retensi/*append-only*) untuk memetakan daftar lengkap tabel ber-FK `pasien_id`, `kunjungan_id`, `poliklinik_id`, `dokter_id`, `obat_id`, `tindakan_id`, dan daftar trigger SQLite vs PostgreSQL.

- [ ] **Step 3: Verifikasi kebersihan workspace pasca-diagnostik**

Run: `git status -sb`
Expected: Tidak ada satu pun berkas kode/test yang termodifikasi.

---

### Task 2: Audit Domain 1 — RBAC, Isolasi Poli & Desain Fleksibilitas Bantuan Tugas / Cross-Role (Read-Only)

**Files:**
- Inspect (Read-Only): `routes/web.php`, `app/Http/Middleware/ProtectClinicalInformation.php`, `app/Http/Middleware/EnsureSuperAdminRole.php`, `app/Http/Middleware/EnsureAdminRole.php`, `app/Http/Middleware/EnsureRegistrationRole.php`, `app/Http/Middleware/EnsureRole.php`, `app/Http/Middleware/EnsureWorkflowAccess.php`, `app/Http/Middleware/AuditAdminAssistanceFailures.php`, `app/Http/Middleware/HandleInertiaRequests.php`, `app/Policies/KunjunganPolicy.php`, `app/Policies/PatientDocumentPolicy.php`, `app/ClinicScopeResolver.php`, `app/DoctorAccessService.php`, `app/PerawatClinicResolver.php`, `app/FarmasiClinicResolver.php`, `app/AdminClinicalAssistance.php`, `app/AdminPharmacyAssistance.php`, `app/ClinicalWorkflowSettings.php`, `app/StaffAccountAccess.php`, `app/Http/Controllers/UserController.php`, `app/Http/Controllers/SettingController.php`, `app/Http/Controllers/AdminActivityLogController.php`, `app/Http/Controllers/AdminAssistanceAuditController.php`, `app/Http/Controllers/DirectMedicinePatientSearchController.php`, `resources/js/layouts/app-layout.tsx`, `resources/js/pages/setting/index.tsx`, `resources/js/pages/admin/audit-bantuan.tsx`, `resources/js/pages/users/index.tsx`

**Interfaces:**
- Consumes: Daftar rute JSON & inventaris skema dari Task 1.
- Produces: Daftar temuan terklasifikasi (Critical/High/Medium/Low + Expansion) untuk **Super Admin**, **Admin Poli Umum & Gigi**, **Pendaftaran Poli Umum & Gigi**, **Perawat/TGM**, **Dokter Umum/Gigi**, dan **Farmasi Umum/Gigi**, lengkap dengan rancangan penyelesaian untuk **Bantuan Tugas Admin & `ClinicalWorkflowSettings`**.

- [ ] **Step 1: Audit matriks rute × middleware × policy × controller authorization untuk seluruh 6 role**

Periksa setiap grup rute di `routes/web.php` terhadap `ProtectClinicalInformation::handle()`, `KunjunganPolicy`, dan pengecekan `ClinicScopeResolver` di dalam masing-masing method controller, termasuk:
- Pemetaan method `ProcedureConsentController@storeInline` pada `ProtectClinicalInformation`.
- Akses `DirectMedicinePatientSearchController` (`patients` & `members`) di dalam grup `farmasi` yang memakai `EnsureRole:super_admin,admin,farmasi`.
- Isolasi lintas poli pada `UserController`, `NakesController`, `PharmacyCredentialController`, `PoliklinikController`, `PersediaanController`, `AdminActivityLogController`, `AdminAssistanceAuditController`, `AggregateClinicalReportController`, `LaporanController`, `PasienController`, `PatientDocumentController`, `GeneralConsentController`, `MedicalInformationReleaseController`, `PersuratanController`, dan `RegistrationController`.
- Keselarasan menu/tombol di `resources/js/layouts/app-layout.tsx` dan halaman React terhadap izin server aktual (tidak boleh ada tombol aktif yang berujung 403 tak terduga, maupun endpoint terbuka yang hanya disembunyikan dari UI).

- [ ] **Step 2: Evaluasi menyeluruh fitur Bantuan Tugas Admin & `ClinicalWorkflowSettings` untuk ekspansi fungsional**

Telusuri end-to-end:
- Bagaimana `AdminClinicalAssistance`, tabel `admin_clinical_assistances`, `PemeriksaanController@assist`, `AuditAdminAssistanceFailures`, halaman `/admin/audit-bantuan`, dan validasi `assistance_review_hash` pada `PemeriksaanController@selesai` berinteraksi saat ini.
- Bagaimana seluruh kunci pengaturan pada `ClinicalWorkflowSettings` dan `resources/js/pages/setting/index.tsx` memengaruhi izin aktual di backend & frontend.
- Rumuskan desain ekspansi terkendali (mis. opsi toggle Super Admin `allow_scoped_admin_clinical_assistance` atau mekanisme bantuan draf operasional berbatas waktu + *poli-scoped* + wajib *re-review hash* dokter, atau perapian/penyelarasan fitur bantuan lintas peran lainnya yang ditemukan) beserta dampaknya pada `AdminClinicalAssistanceTest` dan `RoleBoundaryTest`.

---

### Task 3: Audit Domain 2 — Sinkronisasi Pemeriksaan Final, Poli Gigi/Odontogram, Profil/RME, Cetak & Ekspor (Read-Only)

**Files:**
- Inspect (Read-Only): `app/Http/Controllers/Pelayanan/ScreeningController.php`, `app/Http/Controllers/Pelayanan/PemeriksaanController.php`, `app/Http/Controllers/Pelayanan/TindakanPerawatController.php`, `app/Http/Controllers/Pelayanan/PasienController.php`, `app/Http/Controllers/DiagnosisCodingCorrectionController.php`, `app/Http/Controllers/ProcedureConsentController.php`, `app/Http/Controllers/ProcedureSignatureController.php`, `app/Http/Controllers/PersuratanController.php`, `app/ClinicalNoteRecorder.php`, `app/EffectiveClinicalNote.php`, `app/PatientClinicalDetail.php`, `app/PatientClinicalHistory.php`, `app/PatientProfileSections.php`, `app/DentalCatalog.php`, `app/DentalAssessment.php`, `app/GeneralAssessment.php`, `app/ProcedureConsentService.php`, `app/EffectiveDiagnosisReport.php`, `app/DoctorExaminationReport.php`, `app/DoctorActivityReportQuery.php`, `app/ScreeningReportQuery.php`, `app/NursingProcedureReportQuery.php`, `app/Exports/*.php`, `resources/js/components/pemeriksaan/*.tsx`, `resources/js/components/odontogram/*.tsx`, `resources/js/components/pasien/*.tsx`, `resources/js/pages/pelayanan/pasien/*.tsx`, `resources/js/pages/pelayanan/pemeriksaan/*.tsx`, `resources/js/pages/pelayanan/screening/*.tsx`, `resources/js/pages/persuratan/*.tsx`

**Interfaces:**
- Consumes: Inventaris skema & rute dari Task 1.
- Produces: Matriks perbandingan field-demi-field antara *write-path* pemeriksaan/pengkajian/tindakan/consent dengan seluruh *read-path* (Snapshot `ClinicalNoteVersion`, Antrean, Profil Pasien 9 tab, RME Lengkap, Odontogram per kunjungan vs kumulatif terkini, Cetakan, Laporan & 19 kelas Ekspor Excel) + rancangan patch/ekspansi.

- [ ] **Step 1: Bandingkan field simpanan pengkajian, pemeriksaan final, koreksi koding, dan addendum dengan snapshot & tampilan baca**

Telusuri apakah seluruh field baru maupun lama (`keluhan_lokal` / anamnesis Poli Umum, triase & serah terima perawat, pengkajian TGM + `Hamil`/`Menyusui`/`Pengencer Darah`, `dental_region`, `tooth_fdis`, `tooth_fdi`, `surfaces`, `coding_display` vs `nama_diagnosa`, `dental_follow_up` + `dental_follow_up_notes`, tindakan delegasi perawat/TGM, *inline consent* vs *written consent*, resep klinik + resep luar, rujukan internal, lampiran penunjang aktif/arsip) tersimpan ke `ClinicalNoteRecorder::snapshot()` dan terbaca identik di:
- `PatientProfileSections` (`/pelayanan/pasien/{pasien}` semua tab)
- `PatientClinicalDetail` & `PatientClinicalHistory` (`/pelayanan/pasien/{pasien}/rekam-medis` & `/catatan/{section}/{visit}`)
- Halaman cetak (`screening/print.tsx`, `persuratan/cetak.tsx`, bukti consent, resep)
- Laporan & Ekspor Excel (`PemeriksaanExport`, `DoctorActivityExport`, `DiagnosisExport`, `ScreeningExport`, `NursingProcedureExport`, `KunjunganExport`, `OperationalReportExport`).

- [ ] **Step 2: Audit mendalam Odontogram per kunjungan vs status gigi kumulatif terkini lintas kunjungan**

Periksa bagaimana `OdontogramFinding`, `storeOdontogram`, `storeCalculusCoverage`, `storeSoundTeeth`, `destroyOdontogram`, dan `addendumOdontogram` ditampilkan pada:
1. Kunjungan Poli Gigi baru untuk pasien lama yang sudah punya riwayat temuan odontogram/tindakan gigi sebelumnya (`PemeriksaanController@show` & `DentalExamWorkspace`).
2. Tab `odontogram` pada Profil Pasien & RME Lengkap.
3. Kasus tindakan tanpa temuan gigi tunggal (mis. *scaling* `RA`/`RB`, konsultasi, medikasi, kalkulus).
Identifikasi setiap celah sinkronisasi atau kebutuhan ekspansi tampilan *Status Odontogram Kumulatif Terkini vs Riwayat Per Kunjungan* agar klinisi melihat kondisi gigi mutakhir pasien secara akurat tanpa mencemari snapshot kunjungan lama.

---

### Task 4: Audit Domain 3 — Master Data vs Transaksional, Merge Pasien, Farmasi/FEFO & Obat Langsung 2 Arah (Read-Only)

**Files:**
- Inspect (Read-Only): `app/Http/Controllers/Master/*.php`, `app/Http/Controllers/KepesertaanController.php`, `app/Http/Controllers/Pelayanan/PasienController.php`, `app/Http/Controllers/Pelayanan/FarmasiController.php`, `app/Http/Controllers/PharmacyClinicalReviewController.php`, `app/Http/Controllers/FarmasiMandiriController.php`, `app/Http/Controllers/DokterObatLangsungController.php`, `app/Http/Controllers/Stok/PersediaanController.php`, `app/Http/Controllers/AggregateClinicalReportController.php`, `app/Http/Controllers/LaporanController.php`, `app/PersediaanRecorder.php`, `app/DirectMedicineWorkflowService.php`, `app/PharmacyClinicalReviewService.php`, `app/PatientAllergyHistory.php`, `app/Models/Pasien.php`, `app/Models/Obat.php`, `app/Models/ObatBatch.php`, `app/Models/FarmasiMandiri.php`, `app/Models/TindakanBhp.php`, `app/Models/KlinikSetting.php`, `resources/js/pages/farmasi/**/*.tsx`, `resources/js/pages/dokter/obat-langsung/*.tsx`, `resources/js/pages/master/**/*.tsx`, `resources/js/pages/stok/persediaan/*.tsx`

**Interfaces:**
- Consumes: Inventaris FK & trigger dari Task 1.
- Produces: Daftar temuan integritas master-transaksional, audit lengkap `PasienController@gabung`, audit stok FEFO/resep/BHP/obat langsung 2 arah, dan audit kesiapan metadata SATUSEHAT.

- [ ] **Step 1: Audit mutasi/nonaktif/arsip Master Data & kelengkapan `PasienController@gabung`**

Periksa:
- Apa yang terjadi pada kunjungan berjalan, tampilan RME historis, laporan, dan ekspor ketika record Master (`Obat`, `Tindakan`, `LayananPoli`, `RuangPoli`, `Poliklinik`, `Nakes`, `PharmacyStaffCredential`, `ClinicalTerminology`, `ProcedureConsentTemplate`, `CorrespondenceTemplate`, `Kepesertaan`) diubah namanya/satuannya, dinonaktifkan (`is_active = false`), diarsipkan, atau di-*soft-delete*.
- Bandingkan daftar seluruh tabel ber-FK `pasien_id` di skema database dengan logika pemindahan relasi di `PasienController@gabung` (termasuk `kunjungan`, `farmasi_mandiris`, `patient_allergies`, `patient_documents`, `general_consents`, `informed_consents`, `medical_information_release_events`, `clinical_audit_events`, kepesertaan, dan potensi konflik kunjungan aktif di tanggal yang sama saat penggabungan!).

- [ ] **Step 2: Audit siklus Farmasi Kunjungan, Stok Depo FEFO, BHP Tindakan, Obat Langsung 2 Arah & Metadata SATUSEHAT**

Periksa:
- `FarmasiController` + `PharmacyClinicalReviewController` + `PersediaanRecorder`: pemotongan stok FEFO per depo poli, *partial dispensing*, pengalihan ke resep luar (`markExternal`), pembatalan/retur mutasi (`returnDispensing`), opname/rekonsiliasi batch, dan pemakaian BHP tindakan (`TindakanBhp`) agar tidak terjadi pemotongan stok ganda atau kebocoran stok antar-depo poli.
- `FarmasiMandiriController` + `DokterObatLangsungController` + `DirectMedicineWorkflowService`: konsistensi transisi status (`menunggu_verifikasi`, `siap_diserahkan`, `diserahkan`, `ditolak`, `dibatalkan`), snapshot penyesuaian dokter (`adjusted_from`), konsistensi angka antara halaman Dokter, Farmasi, tab `obat-langsung` Profil Pasien, cetakan bukti, ekspor, dan Laporan Agregat Obat Langsung Admin/Super Admin.
- Validasi & konsistensi metadata `KlinikSetting` (`satusehat_org_id`, `kode_fasyankes`, kode wilayah), identitas NIK/STR/SIP Nakes, dan sistem kode `clinical_terminologies`.

---

### Task 5: Audit Domain 4 — Anti-Duplikasi, Race Condition/Idempotency, Performa N+1 & Kontrak Backend–Frontend (Read-Only)

**Files:**
- Inspect (Read-Only): `app/Http/Controllers/Pendaftaran/RegistrationController.php`, `app/Http/Controllers/Pelayanan/KunjunganController.php`, `app/PatientRegistrationService.php`, `app/VisitSchedulingService.php`, `app/VisitQueryService.php`, `app/VisitOverviewService.php`, `app/VisitCareWorkflow.php`, `app/ClinicDocumentNumber.php`, `app/JadwalPraktikResolver.php`, `app/NurseQueueCounts.php`, `app/AuditLogQuery.php`, `app/Http/Middleware/HandleInertiaRequests.php`, `resources/js/types/index.ts`, `resources/js/types/index.d.ts`, `resources/js/pages/pendaftaran/*.tsx`, `resources/js/pages/pelayanan/kunjungan/*.tsx`, `resources/js/pages/dashboard/index.tsx`, `resources/js/pages/dokter/*.tsx`, `resources/js/pages/perawat/dashboard.tsx`

**Interfaces:**
- Consumes: Baseline diagnostik dari Task 1.
- Produces: Daftar temuan anti-duplikasi, celah *race condition* / *double-submit*, daftar query N+1, serta daftar ketidaksinkronan kontrak props/validasi/badge/zona waktu WIB antara Laravel dan React/TypeScript.

- [ ] **Step 1: Audit anti-duplikasi identitas/kunjungan/penomoran & ketahanan terhadap concurrent request / double-submit**

Periksa:
- Deduplikasi pasien pada `RegistrationController` & `PasienController` (normalisasi NIK 16 digit, NIP, nama + tanggal lahir, `identitySuggestions`, serta pembuatan `no_rm` di bawah request paralel).
- Pembentukan nomor kunjungan, nomor antrean per poli/tanggal, dan nomor dokumen/surat (`ClinicDocumentNumber`, `PatientRegistrationService`, `VisitSchedulingService`) di bawah request bersamaan (*race condition*).
- Idempotensi dan *locking* pada aksi mutasi kritis: konfirmasi kedatangan (`arrive`), mulai/klaim pemeriksaan (`start`, `claim`), simpan diagnosa/tindakan/resep, finalisasi pemeriksaan (`selesai`), penyelesaian tindakan perawat (`complete`), penyerahan farmasi (`FarmasiController@store`, `selesai`, `FarmasiMandiriController@store`, `handover`), serta guard `processing` di tombol submit React.

- [ ] **Step 2: Audit kontrak props Backend–Frontend, aturan validasi, zona waktu WIB, N+1 query, dan sinkronisasi counter badge**

Periksa:
- Apakah hitungan badge antrean di `HandleInertiaRequests` (`adminQueues`, `nurseQueues`, `doctorQueues`, `pharmacyQueues`, `registrationReferralCount`) memakai kondisi filter yang 100% sama dengan query tabel di halaman tujuan masing-masing *role* (termasuk *carry-over* kunjungan belum selesai dari tanggal sebelumnya).
- Potensi *N+1 query* atau *eager loading* yang hilang pada daftar kunjungan, daftar pasien, halaman pemeriksaan, laporan, dan ekspor.
- Penanganan nilai `nullable`, format angka desimal PostgreSQL vs SQLite, dan zona waktu `Asia/Jakarta` (WIB) di komponen React.

---

### Task 6: Konsolidasi Laporan Audit Phase 1, Rencana Patch Spesifik & Hard Gate Review

**Files:**
- Create: `docs/audit-sinkronisasi-phase1-2026-12-15.md`

**Interfaces:**
- Consumes: Seluruh temuan faktual & rancangan solusi dari Tasks 1–5.
- Produces: Dokumen lengkap `docs/audit-sinkronisasi-phase1-2026-12-15.md` yang memetakan setiap temuan ke ID unik (`AUD-CRIT-*`, `AUD-HIGH-*`, `AUD-MED-*`, `AUD-LOW-*`, `AUD-EXP-*`) beserta spesifikasi patch presisi (path berkas, signature/perubahan, migrasi bila diperlukan, dan *test case* TDD) untuk dieksekusi oleh Tasks 7–10 di Phase 2.

- [ ] **Step 1: Tulis laporan lengkap Phase 1 ke `docs/audit-sinkronisasi-phase1-2026-12-15.md`**

Susun dokumen mencakup 5 bagian terstruktur:
1. **Ringkasan Eksekutif & Status Baseline** (hasil diagnostik Task 1 + rekap jumlah temuan per kategori keparahan & area paling berisiko).
2. **Temuan Audit Faktual per Role** (diawali **Super Admin**, lalu **Admin Poli Umum & Poli Gigi**, diikuti **Pendaftaran Poli**, **Perawat Umum & TGM**, **Dokter Umum & Gigi**, dan **Farmasi/Apoteker** — lengkap dengan file:line, kolom/tabel, akar masalah, dan dampak).
3. **Matriks Sinkronisasi Data Lintas Fitur** (Master Data, Pendaftaran & Antrean, Pengkajian & Pemeriksaan/Odontogram/SOAP, Tindakan & Consent, Farmasi & Obat Langsung 2 Arah, Profil Pasien & RME Lengkap, Cetakan & Ekspor Excel).
4. **Proposal Ekspansi & Penyempurnaan Fitur Terarah** (termasuk rancangan aktivasi terkendali Bantuan Tugas Admin / fleksibilitas peran, penyempurnaan proyeksi Odontogram lintas kunjungan, penguatan *merge* pasien duplikat, dsb. dengan rekomendasi default yang jelas).
5. **Blueprint Eksekusi Phase 2 (Daftar Patch & Test per Batch)** yang mengunci berkas, perubahan, dan *failing test* untuk Tasks 7, 8, 9, dan 10.

- [ ] **Step 2: Verifikasi kepatuhan aturan Phase 1 (Zero Code Change)**

Run: `git status -sb`
Expected: Hanya berkas dokumentasi (`audit-sinkronasi.md`, `docs/superpowers/...`, `docs/audit-sinkronisasi-phase1-2026-12-15.md`) yang untracked; **0 berkas kode aplikasi atau test berubah**.

- [ ] **Step 3: HARD GATE — Serahkan laporan Phase 1 kepada pengguna dan tunggu persetujuan sebelum masuk Phase 2**

Tampilkan tautan `docs/audit-sinkronisasi-phase1-2026-12-15.md`, sorot temuan terpenting dan pilihan ekspansi fitur yang membutuhkan konfirmasi pengguna, lalu **HENTIKAN eksekusi tool** sampai pengguna menyetujui dimulainya Phase 2.

---

## PHASE 2: EKSEKUSI PATCH, PENAMBAHAN TEST & VERIFIKASI MENYELURUH

> **Prasyarat Eksekusi Phase 2:** Hanya dijalankan setelah pengguna menyetujui `docs/audit-sinkronisasi-phase1-2026-12-15.md` pada Gate Task 6. Setiap batch wajib mengikuti `superpowers:test-driven-development`, `laravel-best-practices`, `tailwindcss-development` (bila menyentuh TSX), dan `testing-best-practices`.

### Task 7: Batch 1 — Patch & TDD RBAC, Isolasi Poli, `ProtectClinicalInformation` & Alur Bantuan/Cross-Role Terpilih

**Files:**
- Modify: Berkas middleware, policy, resolver, controller, setting, dan komponen UI yang ditetapkan pada bagian **Batch 1** di `docs/audit-sinkronisasi-phase1-2026-12-15.md` (mencakup kandidat utama `app/Http/Middleware/ProtectClinicalInformation.php`, `app/Policies/KunjunganPolicy.php`, `app/AdminClinicalAssistance.php`, `app/ClinicalWorkflowSettings.php`, `routes/web.php`, serta controller/halaman terkait).
- Create/Modify Test: `tests/Feature/AuditRbacAndAssistanceSyncTest.php` (serta penyesuaian selaras pada test batas role eksisting hanya bila perilaku fitur bantuan/workflow resmi diperluas atas persetujuan pengguna).

**Interfaces:**
- Consumes: Spesifikasi item `AUD-*` Batch 1 yang telah disetujui pengguna dari `docs/audit-sinkronisasi-phase1-2026-12-15.md`.
- Produces: Otorisasi lintas 6 role × 2 poli yang 100% rapat & konsisten antara backend dan UI, termasuk alur bantuan tugas / *cross-role* teraudit yang telah disetujui.

- [ ] **Step 1: Tulis *failing feature tests* di `tests/Feature/AuditRbacAndAssistanceSyncTest.php`**

Cakup seluruh temuan RBAC/isolasi poli Batch 1 serta skenario Tahap 3 `audit-sinkronasi.md`:
- Isolasi mutlak antar-poli (`Admin Poli Umum` vs `Admin Poli Gigi`, `Pendaftaran PU` vs `PG`, `Perawat PU` vs `TGM`, `Dokter PU` vs `PG`, `Farmasi PU` vs `PG`) pada baca, tulis, pencarian JSON/autocomplete, cetak, dan ekspor (manipulasi ID langsung → `403`/`404` + tercatat di `clinical_audit_events` bila menyentuh layanan klinis).
- Pemetaan tepat seluruh method baru pada `ProtectClinicalInformation` (termasuk `storeInline` & endpoint pencarian pasien obat langsung).
- Skenario lengkap perangkapan/bantuan tugas & *cross-role* sesuai keputusan pengguna pada Gate Task 6 (termasuk batas waktu, *scope* poli, alasan wajib, larangan finalisasi oleh non-dokter, kewajiban *re-review hash* dokter sebelum tanda tangan, dan pencatatan di `/admin/audit-bantuan`).

- [ ] **Step 2: Jalankan test baru untuk memastikan test gagal pada kondisi sebelum patch**

Run: `php artisan test --filter=AuditRbacAndAssistanceSyncTest`
Expected: FAIL pada asersi celah/ekspansi yang belum diimplementasikan.

- [ ] **Step 3: Implementasikan patch minimal & koheren untuk seluruh item Batch 1**

Terapkan perubahan sesuai spesifikasi Batch 1 di `docs/audit-sinkronisasi-phase1-2026-12-15.md` dengan mengikuti pola `ClinicScopeResolver`, `ProtectClinicalInformation`, dan `ClinicalAuditRecorder` yang berlaku di aplikasi.

- [ ] **Step 4: Jalankan test baru beserta suite keamanan & batas role terkait**

Run:
```powershell
php artisan test --filter="AuditRbacAndAssistanceSyncTest|RoleBoundaryTest|SuperAdminVsPoliAdminBoundaryTest|PoliAdminAndRegistrationScopingTest|AdminClinicalAssistanceTest|AdminAssistanceAuditTest|ClinicalSecurityHardeningTest|RouteAccessInventoryTest|KunjunganPolicyTest|PharmacyPoliSeparationTest"
```
Expected: PASS seluruhnya tanpa regresi.

---

### Task 8: Batch 2 — Patch & TDD Sinkronisasi Pemeriksaan Final, Poli Gigi/Odontogram, Profil/RME, Cetak & Ekspor

**Files:**
- Modify: Berkas layanan snapshot, detail RME, controller pemeriksaan/pasien/persuratan, ekspor Excel, dan komponen React yang ditetapkan pada **Batch 2** di `docs/audit-sinkronisasi-phase1-2026-12-15.md` (kandidat utama: `app/ClinicalNoteRecorder.php`, `app/EffectiveClinicalNote.php`, `app/PatientClinicalDetail.php`, `app/PatientClinicalHistory.php`, `app/PatientProfileSections.php`, `app/Http/Controllers/Pelayanan/PemeriksaanController.php`, `app/Http/Controllers/Pelayanan/PasienController.php`, `app/Exports/*.php`, `resources/js/components/pemeriksaan/*.tsx`, `resources/js/components/odontogram/*.tsx`, `resources/js/components/pasien/*.tsx`).
- Create/Modify Test: `tests/Feature/AuditClinicalAndDentalSyncTest.php`, `tests/frontend-render.test.mjs` (bila komponen UI berubah).

**Interfaces:**
- Consumes: Spesifikasi item `AUD-*` Batch 2 dari `docs/audit-sinkronisasi-phase1-2026-12-15.md`.
- Produces: Konsistensi 100% (*single source of truth*) antara hasil pemeriksaan final/addendum dengan Antrean, Profil Pasien, RME Lengkap, Odontogram (per kunjungan & proyeksi status kumulatif terkini lintas kunjungan), Cetakan, Laporan, dan Ekspor Excel.

- [ ] **Step 1: Tulis *failing feature tests* di `tests/Feature/AuditClinicalAndDentalSyncTest.php`**

Cakup seluruh temuan Batch 2 serta skenario klinis & Poli Gigi Tahap 3 `audit-sinkronasi.md`:
- Alur penuh Poli Umum: Pendaftaran → Pengkajian Perawat → Pemeriksaan Dokter (anamnesis + keluhan lokal, fisik, diagnosa ICD-10, tindakan + consent, resep) → Tindakan Perawat → Farmasi → Finalisasi & Addendum → semua field tampil identik dan tidak ter-reset di Profil Pasien, RME Lengkap, Cetak, Laporan, dan Ekspor.
- Alur penuh Poli Gigi:
  1. Kunjungan 1 dengan temuan gigi spesifik + permukaan (mis. karies `16` `O,M` + tambal `23.2` + *inline oral consent*) dan tindakan invasif tertulis (mis. cabut `36` `23.09` + *written consent*).
  2. Kunjungan 2 untuk pasien yang sama dengan tindakan non-per-gigi (*scaling* `RA` / `RB` + `storeCalculusCoverage`, tanpa baris temuan gigi baru) dan `dental_follow_up = 'kontrol'` / `'rujuk_foto'`: verifikasi 1 baris tindakan, 1 consent, pelestarian `nama_diagnosa` vs `coding_display`, sinkronisasi reservasi kontrol, serta konsistensi tampilan **Odontogram per kunjungan vs kondisi gigi kumulatif terkini** di workspace dokter maupun Profil/RME & Ekspor Excel.

- [ ] **Step 2: Jalankan test baru untuk memastikan test gagal sebelum patch**

Run: `php artisan test --filter=AuditClinicalAndDentalSyncTest`
Expected: FAIL pada celah sinkronisasi/ekspansi yang belum diterapkan.

- [ ] **Step 3: Implementasikan patch backend & frontend untuk seluruh item Batch 2**

Pastikan perubahan tetap kompatibel penuh dengan `ClinicalNoteVersion` historis yang sudah tertandatangani (tidak memutus verifikasi SHA-256 hash catatan lama).

- [ ] **Step 4: Jalankan regresi RME, Profil Pasien, Persuratan, Poli Gigi, dan Frontend Render**

Run:
```powershell
php artisan test --filter="AuditClinicalAndDentalSyncTest|PatientProfileTest|ClinicalNoteVersionFlowTest|RmeEndToEndFlowTest|DentalEncounterEndToEndTest|DentalDoctorWorkflowRevampTest|DentalNursingScreeningRevampTest|DentalRmeAndExportTest|OdontogramFlowTest|PersuratanFlowTest|ProcedureConsentFlowTest"
npm run test:frontend
npm run types:check
```
Expected: PASS seluruhnya.

---

### Task 9: Batch 3 — Patch & TDD Integritas Master vs Transaksional (`PasienController::gabung` & Arsip Master), Farmasi/FEFO, BHP & Obat Langsung 2 Arah

**Files:**
- Modify: Berkas controller/service/model Master, Pasien, Farmasi, Stok, dan Obat Langsung yang ditetapkan pada **Batch 3** di `docs/audit-sinkronisasi-phase1-2026-12-15.md` (kandidat utama: `app/Http/Controllers/Pelayanan/PasienController.php`, `app/PersediaanRecorder.php`, `app/DirectMedicineWorkflowService.php`, `app/Http/Controllers/Pelayanan/FarmasiController.php`, `app/Http/Controllers/FarmasiMandiriController.php`, `app/Http/Controllers/DokterObatLangsungController.php`, `app/Http/Controllers/AggregateClinicalReportController.php`, `app/Http/Controllers/Master/*.php`, serta migrasi restorasi trigger bila ada perubahan skema).
- Create/Modify Test: `tests/Feature/AuditMasterMergeAndPharmacySyncTest.php`.

**Interfaces:**
- Consumes: Spesifikasi item `AUD-*` Batch 3 dari `docs/audit-sinkronisasi-phase1-2026-12-15.md`.
- Produces: Pemindahan relasi *merge* pasien yang utuh tanpa data yatim, ketahanan riwayat transaksi saat Master Data diubah/dinonaktifkan/diarsipkan, serta akurasi mutlak stok FEFO, BHP tindakan, dan Obat Langsung 2 Arah.

- [ ] **Step 1: Tulis *failing feature tests* di `tests/Feature/AuditMasterMergeAndPharmacySyncTest.php`**

Cakup seluruh temuan Batch 3:
- Penggabungan pasien duplikat (`PasienController@gabung`) dengan data multi-kunjungan, `farmasi_mandiris`, `patient_allergies`, `patient_documents`, `general_consents`, `informed_consents`, `medical_information_release_events`, reservasi kontrol, dan pencegahan konflik kunjungan aktif di hari yang sama.
- Perubahan/penonaktifan/*soft-delete*/pengarsipan pada Master Obat, Master Tindakan, Layanan Poli, Nakes/Kredensial Farmasi, dan Template SOP setelah kunjungan berjalan maupun selesai (memastikan riwayat medis masa lalu tidak rusak atau berubah makna).
- Integritas stok FEFO depo poli pada *partial dispensing*, *mark external*, retur mutasi, perubahan/pembatalan BHP tindakan, serta siklus lengkap Obat Langsung 2 Arah (Alur A Permintaan Apoteker + penyesuaian dokter `adjusted_from` & Alur B Rekomendasi Dokter → penyerahan FEFO / penolakan / pembatalan → kesesuaian laporan agregat tanpa kebocoran identitas pasien).

- [ ] **Step 2: Jalankan test baru untuk memastikan test gagal sebelum patch**

Run: `php artisan test --filter=AuditMasterMergeAndPharmacySyncTest`
Expected: FAIL pada celah yang belum dipatch.

- [ ] **Step 3: Implementasikan patch untuk seluruh item Batch 3**

Gunakan `DB::transaction` + `lockForUpdate()` pada mutasi penggabungan pasien dan stok; pastikan tidak ada operasi `DELETE` yang melanggar trigger retensi.

- [ ] **Step 4: Jalankan regresi Master, Pasien, Farmasi, Inventori, dan Obat Langsung**

Run:
```powershell
php artisan test --filter="AuditMasterMergeAndPharmacySyncTest|PasienInertiaTest|InventoryTraceabilityTest|FarmasiInertiaTest|PharmacyClinicalReviewTest|DirectMedicineStateMachineTest|DokterDirectMedicineFlowTest|FarmasiDirectMedicineFlowTest|DirectMedicineNotificationsAndAggregateReportTest|PatientAllergyContinuityTest"
```
Expected: PASS seluruhnya.

---

### Task 10: Batch 4 — Patch & TDD Anti-Duplikasi, Race Condition/Idempotency, Eliminasi N+1 & Kontrak Backend–Frontend

**Files:**
- Modify: Berkas layanan pendaftaran/penjadwalan/penomoran, query antrean/badge, controller, dan komponen React/TypeScript yang ditetapkan pada **Batch 4** di `docs/audit-sinkronisasi-phase1-2026-12-15.md` (kandidat utama: `app/PatientRegistrationService.php`, `app/VisitSchedulingService.php`, `app/ClinicDocumentNumber.php`, `app/VisitQueryService.php`, `app/Http/Middleware/HandleInertiaRequests.php`, `app/NurseQueueCounts.php`, `resources/js/types/index.ts`, serta halaman form terkait).
- Create/Modify Test: `tests/Feature/AuditConcurrencyAndContractSyncTest.php`.

**Interfaces:**
- Consumes: Spesifikasi item `AUD-*` Batch 4 dari `docs/audit-sinkronisasi-phase1-2026-12-15.md`.
- Produces: Ketahanan terhadap *double-submit*/duplikasi pendaftaran & penomoran, keselarasan 100% antara angka *badge* sidebar dan tabel antrean, eliminasi N+1 query terukur (`DB::enableQueryLog()` assertions), dan keselarasan tipe TypeScript/validasi form.

- [ ] **Step 1: Tulis *failing feature tests* di `tests/Feature/AuditConcurrencyAndContractSyncTest.php`**

Cakup seluruh temuan Batch 4:
- Anti-duplikasi pasien & kunjungan (variasi spasi/format NIK/NIP, percobaan pendaftaran ganda poli sama & lintas poli di hari yang sama, pendaftaran ulang sah setelah kunjungan selesai/batal, pembatalan kunjungan & rujukan lintas poli).
- Idempotensi / *double-submit* pada konfirmasi kedatangan, mulai/finalisasi pemeriksaan, penyerahan resep & obat langsung, serta pembuatan surat/dokumen.
- Keselarasan jumlah *badge* antrean (`HandleInertiaRequests`) dengan isi daftar antrean aktual pada setiap *role* (termasuk kunjungan *carry-over* lintas hari dan batas waktu tengah malam WIB).
- Batas jumlah query (*eager loading* / anti-N+1) pada endpoint daftar kunjungan, profil pasien, dan laporan.

- [ ] **Step 2: Jalankan test baru untuk memastikan test gagal sebelum patch**

Run: `php artisan test --filter=AuditConcurrencyAndContractSyncTest`
Expected: FAIL pada item Batch 4 yang belum dipatch.

- [ ] **Step 3: Implementasikan patch untuk seluruh item Batch 4**

Selaraskan *locking*, *eager loading*, perhitungan badge antrean, aturan validasi form, dan definisi tipe TypeScript.

- [ ] **Step 4: Jalankan regresi Pendaftaran, Kunjungan, Antrean, Laporan, Frontend & TypeScript**

Run:
```powershell
php artisan test --filter="AuditConcurrencyAndContractSyncTest|VisitAuditRevisionTest|RegistrationFlowEnhancementTest|RegistrationSearchAndIdentityTest|ManualPatientRegistrationTest|DentalReservationTest|NurseQueueBadgeTest|AdminOperationalQueueTest|LaporanInertiaTest|AdminReportHubTest"
npm run test:frontend
npm run types:check
```
Expected: PASS seluruhnya.

---

### Task 11: Verifikasi Penuh Multi-Driver (SQLite + PostgreSQL Disposable + Build + Pint + Audit FK) & Laporan Akhir 5 Bagian

**Files:**
- Modify (bila cakupan integrasi Postgres ditambah): `tests/Postgres/PostgresLiveCrudAndUploadTest.php`
- Create: `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md`

**Interfaces:**
- Consumes: Seluruh patch & test dari Tasks 7–10.
- Produces: Bukti verifikasi hijau menyeluruh di seluruh *runtime* uji + dokumen laporan akhir `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md` sesuai 5 bagian wajib `audit-sinkronasi.md`.

- [ ] **Step 1: Jalankan seluruh suite pengujian backend SQLite, frontend, TypeScript, Vite build, Pint, diff check, dan audit database**

Run:
```powershell
composer run test
npm run test:frontend
npm run types:check
npm run build
php vendor/bin/pint --test
git diff --check
php artisan clinic:audit-database
php artisan clinic:security-check --json
```
Expected: Seluruh perintah keluar dengan kode `0` tanpa kegagalan, *warning* tipe, pelanggaran gaya kode, atau pelanggaran *foreign key*.

- [ ] **Step 2: Jalankan verifikasi integrasi PostgreSQL pada database uji disposable (`*_test`)**

Pastikan container PostgreSQL lokal berjalan dan variabel database uji mengarah **hanya** ke database *disposable* berakhiran `_test` (mis. `klinik_audit_sync_20261215_test`, tidak pernah menyentuh database pengembangan/klinis utama), lalu jalankan:
```powershell
$env:DB_TEST_DATABASE="klinik_audit_sync_20261215_test"
$env:DB_TEST_REQUIRE_POSTGRES="true"
composer run test:postgres
```
Serta jalankan suite audit baru (`AuditRbacAndAssistanceSyncTest`, `AuditClinicalAndDentalSyncTest`, `AuditMasterMergeAndPharmacySyncTest`, `AuditConcurrencyAndContractSyncTest`) terhadap database PostgreSQL *disposable* tersebut untuk membuktikan kompatibilitas UUID, JSON, desimal, *locking*, dan *trigger* di PostgreSQL 16.
Expected: PASS 100% pada PostgreSQL 16.

- [ ] **Step 3: Tulis laporan paripurna `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md`**

Susun hasil akhir mengikuti tepat 5 bagian pada `audit-sinkronasi.md`:
1. **Ringkasan Eksekutif & Status Kesiapan Data** (temuan kritis/tinggi/sedang/rendah + ekspansi fitur yang diterapkan + area paling berisiko yang telah ditutup).
2. **Temuan Audit per Role** (**Super Admin** → **Admin Poli Umum & Poli Gigi** → **Pendaftaran Poli**, **Perawat/TGM**, **Dokter Umum & Gigi**, **Farmasi/Apoteker** — lengkap dengan lokasi file, akar masalah, dan dampak data).
3. **Matriks Sinkronisasi Data Lintas Fitur** (Master, Pendaftaran/Antrean, Pemeriksaan/Odontogram/SOAP, Tindakan/Consent, Farmasi & Obat Langsung, Profil & Riwayat RME, Cetakan & Ekspor).
4. **Perbaikan yang Diterapkan & Bukti Verifikasi** (daftar perubahan kode/migrasi/test, perintah *test* yang dijalankan pada SQLite, PostgreSQL *disposable*, Frontend, TypeScript, Build, Pint, dan angka aktual hasil verifikasinya).
5. **Sisa Risiko / Kasus Lanjutan** (hanya hal yang murni memerlukan keputusan regulasi/SOP klinik atau kredensial environment produksi/SATUSEHAT di luar repo).
