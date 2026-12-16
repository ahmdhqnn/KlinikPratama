# Desain Eksekusi Audit & Sinkronisasi Data Menyeluruh (2-Phase) — Aplikasi RME `klinik-pratama`

**Tanggal:** 2026-12-15
**Status:** Menunggu Persetujuan
**Acuan Misi:** `audit-sinkronasi.md`
**Ruang Lingkup:** Audit menyeluruh lintas seluruh *role* & layanan, penyelarasan *single source of truth* data klinis/operasional, serta perbaikan defek + ekspansi/penyempurnaan fitur terarah dalam 2 *phase* terpisah.

---

## 1. Tujuan & Latar Belakang (Intent & Why)

Dokumen `audit-sinkronasi.md` menugaskan audit tingkat *Principal Fullstack & Healthcare Data Systems Auditor* pada repositori `klinik-pratama` untuk memastikan seluruh data, alur kerja, otorisasi peran, dan antarmuka berjalan **sinkron, konkret, akurat, dan konsisten** dari hulu ke hilir.

Dalam beberapa iterasi sebelumnya (8–14 Desember 2026), aplikasi telah mengalami perubahan arsitektur besar:
1. Pemisahan `super_admin` (global), `admin` (Admin Poli Umum & Admin Poli Gigi), dan `pendaftaran` (Pendaftaran Poli Umum & Poli Gigi) melalui `ClinicScopeResolver`, disertai master `layanan_poli` dan alur **Obat Langsung 2 Arah** (`FarmasiMandiri`).
2. Pembaruan menyeluruh alur **Poli Gigi** (`DentalExamWorkspace` 1 layar, lokasi `dental_region` `RA`/`RB`/`RA+RB`/`Q1`–`Q4` + `tooth_fdis`, 22 diagnosa & 18+2 layanan gigi dengan ICD *editable*/manual, *inline consent*, dan `dental_follow_up`).
3. Penyesuaian deduplikasi kunjungan lintas poli per hari, pencatatan kedatangan/koreksi waktu beralasan, serta pengerasan log audit dan laporan.

Perubahan berlapis dalam waktu singkat berpotensi menyisakan:
- Celah atau inkonsistensi otorisasi pada rute/method baru maupun interaksi lintas *middleware* & *policy*.
- Ketidaksinkronan antara *write-path* transaksi aktif, *snapshot* versi final (`ClinicalNoteVersion`), tampilan **Profil Pasien / RME Lengkap**, **Odontogram** (status per kunjungan vs status kumulatif terkini lintas kunjungan), cetakan dokumen, laporan agregat, dan ekspor Excel.
- Fitur yang masih setengah terpasang, saling bertabrakan, atau terlalu kaku untuk operasional klinik nyata—misalnya mekanisme **Bantuan Tugas Admin (`AdminClinicalAssistance` / `pelayanan.pemeriksaan.assist`)** yang tabel, layanan, dan halaman auditnya (`/admin/audit-bantuan`) ada di codebase tetapi jalurnya tertutup total di `KunjunganPolicy`, atau pengaturan fleksibilitas lintas peran pada `ClinicalWorkflowSettings`.

**Arahan khusus pengguna:**
1. Audit harus **berfokus pada temuan nyata (*zero assumption*)** dan **fleksibel**—tidak terpatok sekadar mempertahankan kondisi kode sekarang bila ditemukan fitur yang setengah jadi, kaku, atau layak disempurnakan/diekspansi (seperti bantuan tugas teraudit oleh Admin, sinkronisasi odontogram lintas kunjungan, manajemen duplikasi pasien, maupun penyempurnaan UX/alur lintas *role*) demi hasil akhir yang maksimal.
2. Pelaksanaan wajib dibagi tegas menjadi **2 Phase**:
   - **Phase 1:** *Audit Lengkap & Rencana Perbaikan (Tanpa Mengubah Kode)*
   - **Phase 2:** *Eksekusi Patch, Penambahan Test & Verifikasi*

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Pemetaan Faktual 100% Berbasis Bukti Kode & Skema (Phase 1):** Mengaudit seluruh 6 `User::ROLES` pada seluruh konteks poliklinik (`super_admin`, `admin` Poli Umum & Gigi, `pendaftaran` Poli Umum & Gigi, `perawat` Umum & TGM, `dokter` Umum & Gigi, `farmasi` Umum & Gigi) dengan rujukan eksplisit ke file, class/method, kolom DB, relasi, dan komponen React/TypeScript.
- **Verifikasi *Single Source of Truth* Lintas Fitur:** Memastikan hasil pengkajian, pemeriksaan final/addendum, odontogram (per kunjungan & status terkini), tindakan & *informed consent*, resep & penyerahan farmasi, obat langsung 2 arah, persuratan, rujukan internal, laporan, dan ekspor Excel selalu membaca dan menampilkan kebenaran data yang sama tanpa kehilangan *field*, *stale state*, atau pergeseran makna historis.
- **Fleksibilitas Penyempurnaan & Ekspansi Fitur Terarah:** Mengidentifikasi dan merancang penyelesaian untuk fitur yang saat ini kontradiktif, setengah terhubung, atau membatasi operasional (termasuk evaluasi penyempurnaan alur bantuan tugas teraudit oleh Admin, pengaturan fleksibilitas alur kerja `ClinicalWorkflowSettings`, deteksi/penggabungan duplikasi pasien, serta penyelarasan kesiapan metadata SATUSEHAT/terminologi lokal).
- **Pemisahan Gate Phase 1 → Phase 2 yang Ketat:** Menghasilkan laporan audit lengkap beserta rencana patch & opsi ekspansi terukur di akhir Phase 1 **tanpa menyentuh kode aplikasi**, lalu mengeksekusi perbaikan, *automated tests*, dan verifikasi multi-lapisan secara menyeluruh di Phase 2 setelah tinjauan pengguna.

### Non-Goals
- Tidak melakukan *deployment*, migrasi, atau perubahan data pada server produksi (seluruh verifikasi database dijalankan pada SQLite `:memory:` dan database PostgreSQL *disposable* khusus pengujian `*_test`).
- Tidak membangun koneksi HTTP langsung ke server eksternal SATUSEHAT Kemenkes yang membutuhkan kredensial lingkungan produksi di luar repositori (fokus SATUSEHAT adalah kelengkapan, validasi, dan konsistensi struktur data/terminologi/identitas lokal yang menyuplai kesiapan integrasi).
- Tidak mengaktifkan poliklinik baru di luar `Poli Umum` dan `Poli Gigi` kecuali ditemukan residu `Poli KIA` yang mengganggu konsistensi data/laporan.

### Anti-Goals (Kegagalan Meskipun Secara Teknis Jalan)
- Mengubah kode aplikasi, migrasi, komponen UI, atau berkas *test* selama **Phase 1** berlangsung.
- Menyembunyikan kelemahan arsitektur atau fitur setengah jadi dengan alasan *"memang sudah begitu di kode/test saat ini"* tanpa mengevaluasi apakah perilaku tersebut masuk akal secara operasional klinis.
- Membuka fitur bantuan/perangkapan tugas lintas peran secara liar tanpa *scoping* poli, tanpa batas waktu & alasan, tanpa jejak audit *append-only*, atau dengan mengizinkan non-dokter menandatangani/memfinalisasi keputusan medis atas nama dokter.
- Merusak integritas catatan klinis historis yang sudah ditandatangani (`ClinicalNoteVersion`), *append-only* audit/pharmacy review, atau *trigger* retensi (`protect_kunjungan_delete`, `protect_farmasi_mandiris_delete`, dsb.).

---

## 3. Kendala Teknis & Aturan Sistem (Constraints)

1. **Zero Code Mutation pada Phase 1:** Selama Phase 1, kode produksi (`app/`, `routes/`, `config/`, `database/`, `resources/`) dan `tests/` bersifat **100% read-only**. Perintah CLI yang diizinkan pada Phase 1 hanya perintah inspeksi/diagnostik yang tidak mengubah berkas kode maupun database aplikasi (mis. `php artisan route:list --json`, `php artisan clinic:audit-database`, serta menjalankan *test suite* pada SQLite `:memory:`).
2. **Kompatibilitas Multi-Driver (`pgsql` & `sqlite`):** Aplikasi produksi berjalan di atas **PostgreSQL 16**, sedangkan *Feature test* standar berjalan di atas **SQLite `:memory:`** (dengan *suite* khusus PostgreSQL pada database *disposable* berakhiran `_test`). Setiap kueri SQL, ekspresi JSON/UUID/boolean, *partial unique index*, dan asersi desimal wajib kompatibel pada kedua driver.
3. **Trigger Retensi & Tabel *Append-Only*:**
   - Tabel dengan proteksi *trigger* retensi (seperti `kunjungan`, `farmasi_mandiris`, `clinical_audit_events`, `clinical_note_versions`, `pharmacy_clinical_reviews`, `pharmacy_direct_reviews`) tidak boleh dilanggar oleh operasi `DELETE`/`UPDATE` langsung.
   - Bila pada Phase 2 diperlukan migrasi `ALTER TABLE` yang memicu *table rebuild* di SQLite, *trigger* terkait wajib direstorasi pada `up()` dan `down()`.
4. **Kepatuhan Medis & Tanda Tangan Klinis:**
   - Hanya klinisi berwenang yang dapat menandatangani/mengesahkan dokumen medis final (`Pemeriksaan`, `InformedConsent`, `SuratMedis`, `PharmacyClinicalReview`, `PharmacyDirectReview`).
   - Bila mekanisme bantuan draf administratif/lintas-peran diperluas atau diaktifkan melalui pengaturan klinik, draf tersebut **tidak pernah** menggantikan verifikasi eksplisit (`assistance_review_hash`) dan pengesahan akhir oleh dokter/apoteker penanggung jawab.

---

## 4. Pendekatan yang Dipertimbangkan (Approaches)

### Pendekatan A *(Dipilih oleh Pengguna)*: Audit Paralel Multi-Domain Berbasis Subagent Read-Only (Phase 1) → Gate Persetujuan Patch & Ekspansi → Eksekusi TDD Terisolasi & Verifikasi Penuh (Phase 2)
- **Cara kerja:**
  - **Phase 1** membagi ruang lingkup kode (~46 model, ~45 controller, ~59 service domain, 488 baris rute, dan puluhan halaman React/TypeScript) ke **4 jalur audit paralel** menggunakan subagent riset *read-only*, diperkuat pemeriksaan silang dan eksekusi diagnostik *read-only* oleh koordinator utama, lalu merangkum seluruh temuan beserta rencana patch & rekomendasi ekspansi fitur dalam dokumen laporan Phase 1.
  - **Gate Antar-Phase:** Pengguna meninjau temuan & menyetujui cakupan patch/ekspansi fitur (termasuk keputusan pada fitur opsional seperti model aktivasi Bantuan Tugas Admin).
  - **Phase 2** mengeksekusi perubahan kode dan skema secara bertahap per domain dengan siklus TDD (*failing test* → *minimal coherent implementation* → *targeted & full suite verification*) hingga seluruh suite SQLite, PostgreSQL *disposable*, Frontend, TypeScript, Build, Pint, dan audit FK lulus, diakhiri laporan akhir 5 bagian sesuai format `audit-sinkronasi.md`.
- **Trade-off & Alasan Dipilih:** Membutuhkan koordinasi yang disiplin di awal, tetapi mencegah kehilangan fokus akibat kompresi konteks pada codebase besar, menjamin setiap temuan didukung bukti baris kode nyata, dan memberi kendali penuh kepada pengguna sebelum perubahan kode dilakukan.

### Pendekatan B *(Ditolak)*: Audit Sekuensial Tunggal di Sesi Utama → Patch Sekaligus di Phase 2
- **Alasan ditolak:** Pembacaan berurutan puluhan controller besar (seperti `PemeriksaanController`, `RegistrationController`, `PasienController`, `FarmasiController`) dan halaman React ribuan baris dalam satu konteks tunggal berisiko melewatkan ketidakcocokan kontrak *field* halus dan menyulitkan isolasi regresi saat patching.

### Pendekatan C *(Ditolak)*: Eksplorasi Berbasis Penulisan Test/Patch Langsung Sejak Phase 1
- **Alasan ditolak:** Melanggar pemisahan tegas Phase 1 (*Tanpa Mengubah Kode*) yang diminta pengguna.

---

## 5. Rancangan Detail Arsitektur 2 Phase

### 5.1 Phase 1 — Audit Lengkap & Rencana Perbaikan (Tanpa Mengubah Kode)

Phase 1 dijalankan melalui **4 Jalur Audit Paralel** yang masing-masing menghasilkan bukti terstruktur (*File/Line, Simptom, Akar Masalah, Dampak Data/Keamanan, Kategori Keparahan, dan Usulan Solusi*):

#### Jalur Audit 1: RBAC, Isolasi Poli, Perangkapan Tugas & Guard Lintas Role
1. **Super Admin (`super_admin`):**
   - Manajemen akun & slot unik aktif (`UserController`, `StaffAccountAccess`), manajemen `Nakes` & kualifikasi SIP/STR farmasi (`PharmacyCredentialController`), master poliklinik/ruang/layanan/tindakan, master obat global, terminologi ICD-10/ICD-9-CM, template SOP persetujuan, template persuratan, pengaturan klinik & alur kerja (`SettingController`, `ClinicalWorkflowSettings`), *Master Indeks Pasien* (deteksi duplikat, ekspor, arsip/hapus, dan `PasienController::gabung`), log aktivitas & audit bantuan, serta pusat laporan agregat lintas poli.
   - Pemeriksaan N+1 query, potensi kebocoran kredensial/PIN/hash di Inertia props atau log, serta sinkronisasi perubahan master/akun terhadap sesi aktif (`EnforceClinicalSession`).
2. **Admin Poli (`admin` — Admin Poli Umum & Admin Poli Gigi) & Pendaftaran Poli (`pendaftaran`):**
   - Verifikasi isolasi ketat `ClinicScopeResolver` pada seluruh *endpoint* baca, mutasi, cetak, dan ekspor: pendaftaran baru/lama, reservasi & kedatangan, antrean, koreksi waktu kedatangan beralasan, rujukan internal masuk vs keluar, jadwal dokter & pengecualian, manajemen staf/nakes poli, verifikasi SIP/STR apoteker poli, persediaan depo poli, dokumen pasien, *general consent*, dan pelepasan informasi medis (`MedicalInformationReleaseController`).
   - Pemeriksaan celah lintas poli via manipulasi URL/ID parameter langsung (IDOR) maupun payload `poliklinik_id` / `depo_obat_id` / `dokter_id` / `layanan_poli_id`.
3. **Role Klinis (`perawat` Umum & TGM, `dokter` Umum & Gigi, `farmasi` Umum & Gigi) & Mekanisme Lintas-Peran / Bantuan Tugas:**
   - Verifikasi *hand-off* berantai: Pendaftaran → Pengkajian & Serah Terima Perawat (`ScreeningController`) → Pemeriksaan Dokter (`PemeriksaanController`) → Tindakan Dokter / Delegasi Perawat & TGM (`TindakanPerawatController`, `ProcedureConsentController`, `ProcedureSignatureController`) → Telaah & Penyerahan Farmasi (`PharmacyClinicalReviewController`, `FarmasiController`) + **Obat Langsung 2 Arah** (`FarmasiMandiriController` ↔ `DokterObatLangsungController`) → Penutupan kunjungan.
   - **Evaluasi Mendalam Bantuan Tugas / Cross-Role (Fokus Ekspansi Fleksibel):**
     - Mengaudit ketidaksinkronan arsitektur saat ini antara `routes/web.php` (yang mendaftarkan `pelayanan.pemeriksaan.assist` dengan `EnsureRole:super_admin,admin,dokter`), `AdminClinicalAssistance.php` (yang memiliki logika sesi bantuan berbatas waktu pada tabel `admin_clinical_assistances` + hash tinjauan dokter), halaman `/admin/audit-bantuan` (`AdminAssistanceAuditController`), dengan `ProtectClinicalInformation` + `KunjunganPolicy::accessService('examination')` yang memblokir `admin`/`super_admin` sepenuhnya.
     - Mengaudit seluruh *toggle* `ClinicalWorkflowSettings` (`EnsureWorkflowAccess` untuk `membership`, `medicine`, `medicine-read`, `schedule`, `pelaksana_ttv`, *general consent*, dan pengaturan Poli Gigi) untuk menemukan pengaturan yang ada di UI/config tetapi belum efektif atau belum konsisten di seluruh rute/komponen.
     - Menyusun rancangan konkret di laporan Phase 1 untuk menyelaraskan/memperluas fitur bantuan tugas & fleksibilitas peran secara terkendali (mis. opsi pengaturan eksplisit di Super Admin dengan *time-boxed session*, *poli-scoping*, alasan wajib, jejak `/admin/audit-bantuan`, dan kewajiban *re-review hash* oleh dokter sebelum tanda tangan final).

#### Jalur Audit 2: Sinkronisasi Hasil Pemeriksaan Final, Odontogram/Poli Gigi, Profil Pasien, RME, Cetak & Ekspor
1. **Kebenaran Tunggal (*Single Source of Truth*) Catatan Final & Addendum:**
   - Membandingkan seluruh *field* yang disimpan saat draf, finalisasi (`PemeriksaanController::selesai`), koreksi koding (`DiagnosisCodingCorrectionController`), dan addendum (`addendum`, `addendumOdontogram`) terhadap:
     - Payload `ClinicalNoteRecorder::snapshot()` & pembacaan `EffectiveClinicalNote`.
     - Ringkasan kunjungan & status antrean (`VisitOverviewService`, `VisitCareWorkflow`).
     - **Profil Pasien** (`PasienController::show`, `PatientProfileSections`) pada setiap tab (`ringkasan`, `kunjungan`, `catatan-medis`, `odontogram`, `tindakan`, `obat`, `obat-langsung`, `penunjang`, `surat`) dan **RME Lengkap** (`PasienController::rekamMedis`, `PatientClinicalDetail`, `PatientClinicalHistory`).
     - Cetakan administratif/klinis (`screening/print`, resep, bukti obat langsung, surat keterangan/rujukan, bukti *consent*) serta seluruh ekspor Excel (`KunjunganExport`, `ScreeningExport`, `PemeriksaanExport`, `DoctorActivityExport`, `FarmasiMandiriExport`, dsb.).
2. **Audit Khusus Poli Gigi & Odontogram:**
   - Memverifikasi konsistensi peta **Odontogram per kunjungan** vs **status terkini gigi pasien lintas multi-kunjungan** (apakah temuan kunjungan sebelumnya seperti *missing*, tambalan, PSA, sisa akar, atau karies terbawa/terproyeksi secara akurat atau justru terisolasi/membingungkan di kunjungan baru & tab Odontogram Profil Pasien, serta apakah layak ditingkatkan dengan proyeksi status odontogram kumulatif yang jelas membedakan *temuan kunjungan ini* vs *riwayat gigi sebelumnya*).
   - Memverifikasi kasus lokasi non-per-gigi (`dental_region`: `RA`, `RB`, `RA+RB`, `Q1`–`Q4`), multi-gigi (`tooth_fdis`), gigi tunggal + permukaan (`tooth_fdi` + `surfaces`), `storeCalculusCoverage`, `storeSoundTeeth`, pelestarian `nama_diagnosa` vs `coding_display`, *inline consent* (`storeInline` — termasuk pemetaannya di `ProtectClinicalInformation`), serta sinkronisasi `dental_follow_up` (`selesai`, `kontrol`, `rujuk_foto`) ke `disposisi` dan reservasi kontrol otomatis (`VisitSchedulingService::syncFollowUp`).

#### Jalur Audit 3: Master Data vs Transaksional, Farmasi/Resep, Stok FEFO & Kesiapan Integrasi
1. **Dampak Perubahan Master Data terhadap Transaksi Aktif & Riwayat Historis:**
   - Memeriksa perilaku *foreign key*, `SoftDeletes`, `is_active = false`, pengarsipan template SOP, perubahan nama/satuan/konversi obat, perubahan kode ICD/tindakan, penonaktifan dokter/perawat/apoteker atau pencabutan kredensial SIP/STR, perubahan jadwal praktik, pembaruan unit kerja/kepesertaan, serta penggabungan pasien duplikat (`PasienController::gabung` — apakah seluruh tabel relasi termasuk `farmasi_mandiris`, `patient_allergies`, `patient_documents`, `general_consents`, `informed_consents`, `medical_information_release_events`, `clinical_audit_events`, dan reservasi kontrol ikut berpindah tanpa yatim atau konflik unik!).
2. **Integritas Stok Depo, Resep Kunjungan, BHP Tindakan & Obat Langsung 2 Arah:**
   - Memeriksa `PersediaanRecorder` (penerimaan batch, FEFO, batch kedaluwarsa/karantina, *partial dispensing*, *mark external*, pembatalan/retur mutasi, stok BHP tindakan `TindakanBhp` saat tindakan diedit/dibatalkan/diulang, serta *guard* `lockForUpdate()` terhadap pengurangan stok ganda).
   - Memeriksa alur penuh `FarmasiMandiri` 2 arah (`menunggu_verifikasi` → `siap_diserahkan` → `diserahkan` / `ditolak` / `dibatalkan`), pencarian pasien obat langsung (`DirectMedicinePatientSearchController` & batas aksesnya), riwayat alergi lintas sumber (`PatientAllergyHistory`), serta kesesuaian angka dengan Laporan Agregat Obat Langsung.
3. **Kesiapan Metadata Eksternal / SATUSEHAT:**
   - Memeriksa konsistensi penyimpanan & validasi metadata `klinik_settings` (`satusehat_org_id`, `kode_fasyankes`, kode wilayah), kelengkapan atribut identitas Nakes/Pasien, dan rilis `clinical_terminologies`.

#### Jalur Audit 4: Anti-Duplikasi, Race Condition/Idempotency, Kontrak Backend–Frontend & Performa Query
1. **Anti-Duplikasi, Konkurensi & Idempotency:**
   - Memeriksa potensi duplikasi pasien (normalisasi NIK/NIP/nama/tanggal lahir, `identitySuggestions`, *race condition* pembuatan `no_rm`), duplikasi pendaftaran/antrean/nomor kunjungan/nomor surat (`ClinicDocumentNumber`, `PatientRegistrationService`, `VisitSchedulingService`), serta proteksi *double-submit* baik di backend (`lockForUpdate`, *idempotency key*, validasi state transisi) maupun di frontend (`processing` state pada form/tombol aksi cepat).
2. **Kontrak Backend–Frontend, Validasi & Query N+1:**
   - Memeriksa kecocokan *validation rules* & pesan error backend dengan payload form React, konsistensi penamaan prop (`snake_case` vs `camelCase`), penanganan `null`/string desimal PostgreSQL vs number SQLite, konsistensi zona waktu `Asia/Jakarta` (WIB), serta audit *eager loading* / N+1 query dan keselarasan angka *badge* antrean (`HandleInertiaRequests`) dengan isi tabel halaman tujuan.

#### Taksonomi Klasifikasi Temuan & Struktur Laporan Phase 1
Seluruh temuan Phase 1 dikelompokkan ke dalam 5 kategori tegas:
- **CRITICAL (Data Corruption / Security / Clinical Integrity Breach):** Kebocoran data RME lintas role/poli, korupsi/kehilangan data medis atau stok, bypass pengesahan klinis, atau kegagalan relasi saat *merge*/mutasi data.
- **HIGH (Broken Flow / Data Sync Mismatch / Race Condition):** Ketidaksinkronan data antara pemeriksaan final dengan Profil/RME/Odontogram/Farmasi/Laporan/Ekspor, alur terputus, atau *race condition* nyata pada penomoran/pendaftaran/stok.
- **MEDIUM (UX, Validation, Performance/N+1, or Contract Gap):** Validasi backend–frontend tidak selaras, query N+1, *filter/counter* tidak sinkron, atau penanganan *edge-case* *nullable*/nonaktif yang kurang mulus.
- **LOW (Cleanup & Hardening):** Kode mati, inkonsistensi label/format minor, atau perapian tipe TypeScript.
- **EXPANSION / FEATURE COMPLETION (Peluang Penyempurnaan Fungsional):** Fitur yang kerangkanya sudah ada atau dibutuhkan operasional agar alur makin matang (mis. aktivasi terkendali Bantuan Tugas Admin, proyeksi Odontogram kumulatif lintas kunjungan vs per kunjungan, penguatan deteksi/gabung duplikat pasien, dsb.), disajikan lengkap dengan desain & dampaknya agar pengguna dapat memilih/menyetujui untuk dieksekusi di Phase 2.

**Deliverable Phase 1:** Dokumen `docs/audit-sinkronisasi-phase1-2026-12-15.md` + pemaparan ringkas untuk **Gate Persetujuan Pengguna** sebelum masuk Phase 2.

---

### 5.2 Phase 2 — Eksekusi Patch, Ekspansi Fitur Terpilih, Penambahan Test & Verifikasi

Setelah pengguna menyetujui rencana perbaikan & ekspansi dari Phase 1:

1. **Urutan Eksekusi Terukur Berbasis Domain & TDD:**
   - **Batch 1 — Keamanan, RBAC, Isolasi Poli & Penyempurnaan Alur Bantuan/Cross-Role:** Patch middleware/policy/scoping & fitur bantuan tugas/fleksibilitas peran yang disetujui + *feature tests* batas akses.
   - **Batch 2 — Integritas & Sinkronisasi RME, Snapshot Final, Poli Gigi/Odontogram, Profil, Cetak & Ekspor:** Patch konsistensi baca-tulis pemeriksaan, odontogram per kunjungan vs terkini, profil pasien, persuratan, dan ekspor + *feature & frontend render tests*.
   - **Batch 3 — Master vs Transaksional (termasuk Merge Pasien), Farmasi/Stok FEFO & Obat Langsung 2 Arah:** Patch relasi/archive/merge pasien, mutasi stok/BHP, dan alur obat langsung + *transactional tests*.
   - **Batch 4 — Anti-Duplikasi, Konkurensi/Idempotency, N+1 Query & Kontrak UI/TypeScript:** Patch *locking*/idempotensi, optimasi query, dan sinkronisasi validasi/props React + *concurrency & contract tests*.
2. **Cakupan Skenario Uji Wajib (Tahap 3 `audit-sinkronasi.md`):**
   - Alur klinis penuh hulu-ke-hilir (Poli Umum & Poli Gigi): Pendaftaran → Pengkajian Perawat/TGM → Pemeriksaan Dokter/Odontogram/SOAP → Tindakan & *Informed Consent* → Farmasi/Dispensing → Finalisasi → Verifikasi kesamaan data di Antrean, Profil Pasien, RME Lengkap, Cetakan, Laporan, dan Ekspor.
   - Kasus spesifik Poli Gigi: temuan gigi + permukaan, tindakan non-per-gigi (`RA`/`RB`/`RA+RB`/kuadran seperti *scaling*/kalkulus), koding ICD *editable*/manual, *inline consent* vs *written consent*, dan riwayat odontogram multi-kunjungan.
   - Kasus lintas-peran & perangkapan/bantuan tugas (alur resmi yang diizinkan vs penolakan `403` + pencatatan audit untuk akses ilegal lintas *role* atau lintas poli).
   - Kasus batas, cacat data & *race condition*: input kosong/invalid, master data dinonaktifkan/*soft-deleted*/diarsipkan setelah transaksi berjalan, pembatalan kunjungan & rujukan lintas poli, pasien multi-kunjungan & *merge* pasien duplikat, serta *double-submit* / permintaan paralel.
3. **Gerbang Verifikasi Akhir (*Verification Before Completion*):**
   - `composer run test` (seluruh *Feature test* SQLite lulus)
   - Pengujian integrasi pada database **PostgreSQL *disposable*** (`*_test`) untuk membuktikan kompatibilitas SQL/JSON/UUID/desimal, *row locking*, dan *trigger* di PostgreSQL 16
   - `npm run test:frontend`
   - `npm run types:check`
   - `npm run build`
   - `php vendor/bin/pint --test` & `git diff --check`
   - `php artisan clinic:audit-database`
4. **Deliverable Akhir Phase 2:**
   - Seluruh patch kode & *automated tests* baru yang bersih dan terverifikasi.
   - Dokumen laporan paripurna `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md` yang mengikuti secara presisi 5 bagian pada `audit-sinkronasi.md`:
     1. *Ringkasan Eksekutif & Status Kesiapan Data*
     2. *Temuan Audit per Role* (Super Admin → Admin Poli Umum & Gigi → Role Lainnya)
     3. *Matriks Sinkronisasi Data Lintas Fitur*
     4. *Perbaikan yang Diterapkan & Bukti Verifikasi*
     5. *Sisa Risiko / Kasus Lanjutan*

---

## 6. Keputusan Panggilan Arsitektur (Calls Made by Architect)

1. **Pemisahan Artefak Dokumen:** Desain disimpan di `docs/superpowers/specs/2026-12-15-audit-sinkronisasi-menyeluruh-design.md`, rencana implementasi 2-Phase di `docs/superpowers/plans/2026-12-15-audit-sinkronisasi-menyeluruh.md`, hasil lengkap Phase 1 di `docs/audit-sinkronisasi-phase1-2026-12-15.md`, dan laporan akhir pasca-Phase 2 di `docs/laporan-akhir-audit-sinkronisasi-2026-12-15.md` sehingga jejak audit rapi dan tidak menimpa laporan historis proyek.
2. **Perintah Diagnostik Read-Only di Phase 1:** Diizinkan menjalankan `route:list`, `clinic:audit-database`, dan eksekusi *test* pembacaan pada SQLite `:memory:` selama tidak memodifikasi file kode atau database aplikasi.
3. **Database PostgreSQL Disposable di Phase 2:** Verifikasi PostgreSQL wajib menggunakan database uji terpisah berakhiran `_test` sesuai pengaman proyek, tidak pernah menyentuh database pengembangan/klinis utama.
4. **Prinsip Ekspansi Fitur Berpengaman (*Guarded Feature Expansion*):** Setiap ekspansi fitur (seperti menghidupkan/menyempurnakan alur Bantuan Tugas Admin atau proyeksi Odontogram kumulatif) dirancang sebagai opsi terkonfigurasi/terkontrol yang menjaga kedaulatan tanda tangan medis dokter/apoteker serta jejak audit *append-only*, dan diajukan dengan jelas pada Gate Phase 1 → Phase 2.

---

## 7. Diserahkan ke Implementer / Auditor Pelaksana (What's Left to the Builder)

- Pembagian spesifik daftar berkas antar-4 subagent riset pada Phase 1 serta format tabel internal selama seluruh komponen/rute/model tercakup tanpa celah.
- Penamaan *test class* dan *helper fixture* baru pada `tests/Feature/`, `tests/Postgres/`, atau `tests/*.test.mjs` mengikuti konvensi penamaan PHPUnit 12 & Node test runner yang sudah digunakan di proyek.
- Pengelompokan *commit* atau pemaketan perubahan di Phase 2 sesuai instruksi git pengguna saat eksekusi Phase 2 dimulai.
