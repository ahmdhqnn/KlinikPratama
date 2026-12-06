# Laporan Hasil Audit Menyeluruh & Usulan Rancangan Arsitektur

Dokumen ini merangkum temuan teknis terverifikasi dari seluruh modul aplikasi **Klinik Pratama** beserta alternatif rancangan sebelum penyusunan rencana implementasi detail.

---

## 1. Audit Data 190 Obat & BHP dari Pihak Klinis

Saat ini katalog obat pada [DatabaseSeeder.php](file:///c:/Project/LARAVEL/klinik-pratama/database/seeders/DatabaseSeeder.php#L90-L125) (6 item) dan [KemenparPreReleaseSeeder.php](file:///c:/Project/LARAVEL/klinik-pratama/database/seeders/KemenparPreReleaseSeeder.php#L353-L366) (12 item contoh `KP-OBT-01` s/d `KP-OBT-12`) masih menggunakan data contoh, belum menggunakan katalog 190 item resmi dari pihak klinis.

### Hasil Analisis terhadap 190 Baris Lampiran Klinis
1. **Klasifikasi Obat vs BHP (`jenis`)**:
   - **Obat (`obat`)**: **164 item** (tablet, kaplet, kapsul, sirup, krim/salep, gel mulut/gigi, gargle/mouthwash, spray, minidose tetes mata, suppositoria, nebules, serbuk/effervescent).
   - **Bahan Habis Pakai / Alkes (`bhp`)**: **26 item** (`DARYANTULE`, `DENTAL FLOSS ORAL B`, `DENTAL FLOSS TOOTPICK`, `DERMAFIX FOAM DRESS 20X10`, `HANSAPLAST PLESTER`, `IRA HAND SANITIZER 100ML`, `KASSA GAUZE ONEMED 5X5`, `KASSA GULUNG 4X10`, `KASSA STERIL 16X16`, 9 varian `MASKER ...`, `NASAL KANUL`, `PLASTIK KLIP 25X16`, `SENSI GLOVE UKURAN S`, `SPUIT TERUMO 3CC`, `SPUIT TERUMO 5CC`, 3 varian `TENSOCREPE ...`).
2. **Penanda Poliklinik pada Nama Item**:
   - Terdapat item berlabel poli eksplisit:
     - **Umum**: `#5 ACLAM (umum)` (berdampingan dengan `#4 ACLAM`), `#36 CEFILA 200 MG (umum)`, `#87 IREMAX umum`.
     - **Gigi**: `#28 BUFAMOXY 500 MG (gigi)`, `#35 CEFILA 200 MG (gigi)`, `#79 GORALGIN GIGI`, `#120 MAGANOL GIGI`, `#123 MASKER KF94 (GIGI)`, `#147 NUCEF 200 MG (GIGI)`, `#165 SIMCOX 90 (gigi)`, `#166 SIMFLAMFAS 50 MG (gigi)`, `#173 STENIROL 4 MG (gigi)`, `#184 TOFEDEX 25 Mg (GIGI)`.
   - Saat ini tabel `obat` bersifat global (isolasi stok ada di `obat_batch.depo_id`), sehingga di [PemeriksaanController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Pelayanan/PemeriksaanController.php#L169-L171) dokter Poli Umum ikut melihat obat bertanda `(gigi)` pada pilihan resep (dan sebaliknya).
3. **Kemiripan / Potensi Duplikat Penulisan pada File Lampiran Klinis**:
   - `#179 TENSOCREPE 7.5 CMX 4.5 M` dan `#180 TENSOCREPE 7.5CM X 4.5CM` (perbedaan satuan panjang `4.5 M` vs `4.5CM` dan spasi).
   - `#188 ZEGREN 50MG` dan `#190 ZERGEN` (kemungkinan typo penulisan merek *Zegren* / *Diclofenac*).
   - `#95 KONI E` dan `#96 KONI E STRIP`; `#6 ACYCLOVIR 5GR SATUAN`, `#7 ACYCLOVIR BOX`, dan `#8 ACYCLOVIR TAB 200 MG`; `#107 LANSOPRAZOL` dan `#108 LANSOPRAZOL INTERBAT`.
4. **Celah Keamanan & Duplikasi di Modul Master Obat Saat Ini**:
   - [ObatController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Master/ObatController.php#L98) & [ObatImport.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Imports/ObatImport.php#L44) belum memvalidasi duplikasi `nama` (case-insensitive / trim spasi) dan belum menangani kode milik item *soft-deleted*.
   - [ObatController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Master/ObatController.php#L164-L169) (`destroy`) mengizinkan penghapusan langsung tanpa memeriksa apakah obat masih memiliki stok aktif, riwayat resep, atau mutasi persediaan, serta belum mencatat ke `ClinicalAuditRecorder`.

---

## 2. Audit Pengaturan Fleksibel Lintas Role (On/Off di Pengaturan Admin)

Aplikasi sudah memiliki fondasi pengaturan yang rapi melalui kolom JSON `clinical_workflow` pada `klinik_settings` yang dikelola oleh [ClinicalWorkflowSettings.php](file:///c:/Project/LARAVEL/klinik-pratama/app/ClinicalWorkflowSettings.php) dan [SettingController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/SettingController.php) lengkap dengan pencatatan log audit perubahan.

### Matriks Temuan Fitur Lintas Role yang Saat Ini Terkunci Kaku

| Role | Fitur / Modul | Kondisi Saat Ini | Usulan Opsi Fleksibel di Pengaturan Admin |
|---|---|---|---|
| **Apoteker / Farmasi** | **Master Obat & BHP** (`/master/obat*`) | Terkunci `EnsureAdminRole` di [web.php](file:///c:/Project/LARAVEL/klinik-pratama/routes/web.php#L220-L255) & tidak ada di sidebar `farmasi`. | **Wajib sesuai permintaan**: Opsi `nonaktif` (Hanya Admin), `apoteker` (Apoteker terverifikasi SIPA/STRA aktif), atau `semua_farmasi` (Seluruh staf Farmasi aktif). Otomatis menampilkan menu sidebar & mencatat audit setiap perubahan katalog. |
| **Perawat & Dokter** | **Metode Penandatanganan Tindakan** | Hanya QR ke HP pasien + tombol *"Tanda tangan di perangkat ini"* milik Dokter di [ProcedureSignatureController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/ProcedureSignatureController.php#L31-L33). | **Wajib sesuai permintaan**: Opsi `patient_qr` (Metode sekarang), `nurse_device` (Tanda tangan pasien langsung di perangkat Perawat), atau `keduanya` (Fleksibel keduanya aktif; tombol *"Tanda tangan di perangkat ini"* tidak diubah). |
| **Pendaftaran** | **Kelola Kepesertaan Internal** (`/kepesertaan`) | Pendaftaran melihat menu `/kepesertaan`, dan pesan validasi di [KepesertaanController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/KepesertaanController.php#L74) menyuruh petugas melengkapi data di menu Kepesertaan, tetapi aksi tambah/edit/impor dikunci `admin` saja. | **Temuan Audit RBAC**: Toggle on/off agar Staf Pendaftaran dapat menambah/memperbarui data Kepesertaan (dengan pencatatan `verified_by` & audit log) tanpa harus menunggu Admin. |
| **Pendaftaran & Perawat** | **Kelola Jadwal Praktik, Libur, & Pengecualian Dokter** (`/pendaftaran/jadwal-praktik`) | [PracticeScheduleAccess.php](file:///c:/Project/LARAVEL/klinik-pratama/app/PracticeScheduleAccess.php#L11-L14) mengunci `canManage()` hanya untuk `admin`, padahal menu tampil di Pendaftaran, Perawat, dan Dokter. | **Temuan Audit RBAC**: Opsi hak kelola jadwal praktik (`admin` saja / + `pendaftaran` / + `perawat` sesuai poli) untuk memudahkan penyesuaian cuti/izin dokter harian. |
| **Perawat** | **Pencatatan General Consent** (`/kunjungan/{id}/persetujuan-umum`) | [GeneralConsentController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/GeneralConsentController.php#L32) membatasi simpan hanya `admin` & `pendaftaran`. Jika terlewat di loket, perawat/dokter tertahan saat tindakan rutin. | **Temuan Audit RBAC**: Toggle on/off mengizinkan Perawat mendokumentasikan General Consent tatap muka bila belum tercatat di pendaftaran. |
| **Dokter** | **Kelola Master Tindakan Poli & Template Surat** | [PoliklinikController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Master/PoliklinikController.php#L140) & [web.php](file:///c:/Project/LARAVEL/klinik-pratama/routes/web.php#L124-L128) mengunci pembuatan tindakan poli dan template surat hanya untuk `admin`. | **Temuan Audit RBAC (Opsional)**: Toggle on/off bila klinik mengizinkan Dokter mengelola template surat atau katalog tindakan polikliniknya. |

---

## 3. Rancangan Alur Tanda Tangan Tindakan di Perangkat Perawat

```mermaid
flowchart LR
    D["Dokter: Isi Penjelasan & Keputusan Tindakan"] --> S["Buka Sesi Tanda Tangan (ProcedureSignatureSession)"]
    S --> M1["Metode Sekarang (Tetap Utuh): QR HP Pasien + Tombol 'Tanda tangan di perangkat ini' di Layar Dokter -> Saksi Perawat"]
    S --> M2["Metode Baru (Jika Aktif di Setting Admin): Perawat Buka Sesi di Perangkat Perawat"]
    M2 --> P["Pasien Baca Penjelasan & Tanda Tangan Langsung di Kanvas Perangkat Perawat (Tanpa QR / Kode 6 Digit)"]
    P --> W["Perawat Centang Konfirmasi Saksi & Identitas"]
    W --> PDF["Generate Arsip PDF SHA-256 + InformedConsent Tercatat"]
```

- Opsi **"Tanda tangan di perangkat ini"** pada layar Dokter ([procedure-signature.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/pelayanan/pemeriksaan/procedure-signature.tsx#L95)) dan alur QR ponsel pasien **sama sekali tidak diubah**.
- Saat opsi perangkat perawat diaktifkan Admin, ketika Perawat membuka sesi dari Dasbor Perawat (`#saksi-persetujuan`) atau halaman Tindakan Perawat saat status masih `waiting`, Perawat dapat langsung menyerahkan layar/tabletnya kepada pasien untuk membaca ringkasan 7 poin penjelasan dokter dan membubuhkan tanda tangan di kanvas, lalu Perawat mengonfirmasi kesaksian dan sistem langsung menerbitkan PDF bukti resmi.

---

## 4.Daftar Temuan Bug Krusial yang Ditemukan dalam Audit

> [!IMPORTANT]
> Selain contoh yang Anda sebutkan (`Keputusan telaah` dan `Pratinjau dokumen`), audit menemukan sejumlah bug kritis dan tinggi yang berdampak langsung pada operasional klinis, akurasi cetak RME, dan integritas data.

### A. Modul Farmasi & Stok Obat (Termasuk Crash 500!)
1. **[CRITICAL] Error 500 SQL saat Dokter Mencari Stok Obat**: Pada [DokterDashboardController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/DokterDashboardController.php#L405), pencarian memakai kolom `kandungan_aktif` yang **tidak ada di database** (nama kolom sebenarnya adalah `kandungan`). Setiap pencarian stok oleh dokter langsung gagal 500.
2. **[CRITICAL] 100% Obat Terhitung "Stok Habis" di Stok Dokter & Laporan Stok Admin**: Pada [DokterDashboardController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/DokterDashboardController.php#L392) dan [LaporanController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/LaporanController.php#L80), subquery mengecek `obat_batch.status = 'aktif'`, padahal nilai status batch yang valid di [ObatBatch.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Models/ObatBatch.php#L32) adalah `'tersedia'`. Akibatnya seluruh obat selalu dihitung habis (`0 tersedia`).
3. **[HIGH] Penghapusan Field `Keputusan telaah` di Telaah Resep Klinis**: Pada [review.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/pelayanan/farmasi/review.tsx#L71) dan [PharmacyClinicalReviewController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/PharmacyClinicalReviewController.php#L69), field dropdown `Keputusan telaah` akan dihapus dari UI karena redundan dengan status `Klarifikasi dokter` dan tahapan penyerahan. Nilai keputusan di backend diturunkan otomatis: `follow_up` bila pasca-penyerahan, `hold` bila klarifikasi dokter masih `pending`, dan `approved` bila ketiga aspek telaah terpenuhi & klarifikasi selesai/tidak diperlukan.
4. **[MEDIUM] Statistik `lowStock` Master Obat Tidak Konsisten dengan Batch FEFO**: [ObatController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Master/ObatController.php#L50) masih membaca `stok <= stok_minimum` alih-alih `lowUsableStock()` berbasis batch layak pakai.

### B. Fitur Pratinjau Dokumen (`Document Preview`)
1. **[CRITICAL] Pratinjau PDF Pasien Diblokir Browser 100% (`X-Frame-Options: DENY`)**: [DocumentPreviewModal](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/components/pasien/document-uploader-modal.tsx#L324-L328) memuat endpoint pratinjau PDF di dalam `<iframe>`, tetapi [ProtectClinicalInformation.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Middleware/ProtectClinicalInformation.php#L58) menimpa seluruh respons terautentikasi dengan `X-Frame-Options: DENY`. Browser memblokir render PDF walaupun satu origin.
2. **[HIGH] Tidak Ada Fitur Pratinjau pada Lampiran Kunjungan & Bukti Consent**: Lampiran di [visit-attachments.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/components/kunjungan/visit-attachments.tsx#L62), bukti General Consent, dan PDF bukti Informed Consent Tindakan hanya menyediakan tombol **Unduh** (`Content-Disposition: attachment`) tanpa modal **Pratinjau**.
3. **[HIGH] Error 403/404 Akses Dokumen & Lampiran pada Alur Rujukan Internal & Bantuan Admin**:
   - Dokter penerima rujukan internal melihat daftar dokumen/lampiran/surat di RME pasien, namun mendapat `403`/`404` saat membuka pratinjau/cetak karena mismatch scope di [PatientDocumentPolicy.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Policies/PatientDocumentPolicy.php#L116-L120), [VisitAttachmentController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Pelayanan/VisitAttachmentController.php#L151), dan `PersuratanController`.
   - Cetak resep luar oleh Admin (`farmasi.resep-luar.cetak`) terkena `403` di [ProtectClinicalInformation.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Middleware/ProtectClinicalInformation.php#L36).
   - Tombol `"Kembali"` pada pratinjau cetak surat dari pemeriksaan (`?asal=pemeriksaan`) salah mengarah ke profil pasien.
4. **[MEDIUM] Penanganan Error Integritas & Batas Input Unggah Dokumen**: `DocumentPreviewModal` belum menampilkan pesan error jelas saat berkas gagal verifikasi SHA-256 (`409`), serta batas panjang `issuer_facility` di UI (`160`) tidak sinkron dengan validasi server (`150`).

### C. Cetak RME, Layar RME, & Cetak Skrining Tidak Sesuai Form
1. **[CRITICAL] TTV Pengukuran Ulang Dokter Hilang Total**: `td_sistole_ulang`, `td_diastole_ulang`, `nadi_ulang`, dan `suhu_ulang` tersimpan di DB & snapshot final, tetapi tidak dikirim di [PasienController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/Pelayanan/PasienController.php#L930-L997), tidak tampil di layar RME, tidak tercetak di Cetak RME, dan tidak ada di form Addendum.
2. **[CRITICAL] Catatan Pemeriksaan Terstruktur Dokter Poli Gigi Hilang di Layar RME**: Di [rekam-medis.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/pelayanan/pasien/rekam-medis.tsx#L267), blok ringkasan dokter dikunci `visit.clinicType === 'umum'`, sehingga seluruh rincian nyeri gigi dokter, observasi mukosa dokter, dan klarifikasi pengkajian perawat pada Poli Gigi hilang dari layar RME; selain itu saat cetak rincian keluhan/nyeri dokter salah masuk ke tabel `O · Objektif` (seharusnya `S · Subjektif`).
3. **[HIGH] Field Klinis Penting Tidak Ikut Tercetak di RME**:
   - Permukaan gigi pada tindakan (`surfaces`) dan daftar pemakaian BHP tindakan (`TindakanBhp`).
   - `catatan` obat resep, penanda `Resep luar` vs `Resep klinik`, dan alasan klinis `allergy_override_reason`.
   - Rincian **Rujukan Internal** & **Surat Medis** yang diterbitkan pada kunjungan tersebut, serta daftar `PatientDocument` yang ditautkan ke kunjungan.
   - `lingkar_perut` & kategori IMT pada pengkajian awal, `konfirmasi_riwayat`, nomor SIP/STR dokter pemeriksa, dan tanda tangan perawat pengkaji.
4. **[HIGH] Duplikasi Baris, Dead Code Tabel Gigi, & Bug Tombol Cetak**:
   - Tabel `"Keluhan dan riwayat gigi"` di [rekam-medis.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/pelayanan/pasien/rekam-medis.tsx#L438-L445) tidak pernah ter-render (dead code), baris kebiasaan gigi terduplikasi dua kali di [Screening.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Models/Screening.php#L293), dan `risiko_jatuh` tercetak huruf kecil mentah.
   - Key lookup `'Dampak nyeri pada aktivitas/tidur'` di [pemeriksaan/show.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/pelayanan/pemeriksaan/show.tsx#L237) meleset dari `'Dampak nyeri pada aktivitas atau tidur'`, sehingga isian perawat tidak muncul di kartu acuan dokter gigi.
   - 1 kunjungan draf/batal pada halaman RME mematikan tombol cetak untuk seluruh kunjungan lain yang sudah final, serta link `recordUrl` tampil untuk `admin` yang memicu `403`.
   - Pada [persuratan/cetak.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/persuratan/cetak.tsx#L129) masih terdapat hardcode kota `"Jakarta"` dan nama klinik, serta tanda tangan resep luar belum menggunakan snapshot historis.

### D. Popup, Status Message, & Pencegahan Data Duplikat
1. **[HIGH] Popup Pembatalan Kunjungan di Laporan Pendaftaran Selalu Gagal**: Di [laporan-kunjungan.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/pages/pendaftaran/laporan-kunjungan.tsx#L146), tombol `"Batalkan"` memanggil `confirmAction` tanpa input `reason`, sehingga POST pembatalan selalu gagal validasi.
2. **[MEDIUM] Mismatch Panjang Alasan pada Popup `confirmReason`**: [confirm-dialog.tsx](file:///c:/Project/LARAVEL/klinik-pratama/resources/js/components/ui/confirm-dialog.tsx#L58) mengizinkan submit alasan 5 karakter dan langsung menutup popup, sedangkan pembatalan sesi tanda tangan di [ProcedureSignatureController.php](file:///c:/Project/LARAVEL/klinik-pratama/app/Http/Controllers/ProcedureSignatureController.php#L216) mewajibkan minimal 10 karakter.
3. **[HIGH] Pencegahan Data Duplikat pada Transaksi & Master**:
   - Cegah duplikasi item obat yang sama pada satu resep klinik (`PemeriksaanController::storeResep`) dan tindakan identik pada gigi yang sama (`storeTindakan`).
   - Cegah pembuatan pasien manual ganda tanpa NIK dengan kombinasi nama + tanggal lahir + jenis kelamin yang identik (`PatientRegistrationService::createManual`).
   - Cegah duplikasi nama katalog Obat/BHP (case-insensitive & normalisasi spasi) pada form maupun impor Excel.
