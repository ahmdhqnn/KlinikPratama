# Desain Pembaruan Alur Klinis Poli Gigi (Perawat Gigi / TGM & Dokter Gigi)

**Tanggal:** 2026-12-12  
**Status:** Draft (Menunggu Persetujuan)  
**Cakupan:** Perawat Gigi / TGM (`screening`), Dokter Poli Gigi (`pemeriksaan` 1 layar), Odontogram & Lokasi Gigi/Rahang, Katalog 22 Diagnosa & 16 Tindakan Gigi + ICD-10/ICD-9-CM fleksibel, Informed Consent & Delegasi TGM, serta RME/Cetak/Ekspor Poli Gigi.

---

## 1. Tujuan & Latar Belakang (Intent & Why)

Setelah revisi alur **Poli Umum** selesai, alur **Poli Gigi** saat ini masih mewarisi struktur lama yang memperlambat kerja klinis:
1. **Dokter Gigi** harus berpindah-pindah **8 tab terpisah** (*Anamnesis → Pemeriksaan & Odontogram → Diagnosis → Tindakan → Resep → Tindak Lanjut → Resep Luar → Rujukan Internal*), harus menautkan gigi dari tabel paginasi 4 baris di tab lain, dan tidak bisa memilih **Rahang Atas (RA)** atau **Rahang Bawah (RB)** secara langsung untuk tindakan seperti *scaling*.
2. **Akar masalah teknis pada Scaling & Odontogram:** `storeTindakan` saat ini menolak kode region (`RA`/`RB`), mewajibkan setiap gigi yang ditautkan sudah punya baris `odontogram_findings`, dan memecah 1 baris `tindakan_kunjungan` + 1 *informed consent* per gigi (16 gigi RA = 16 baris tindakan). Selain itu, finalisasi memblokir kunjungan scaling/konsultasi bila tidak ada temuan odontogram atau bila 6 detail karies belum terisi semua.
3. **Perawat Gigi (TGM)** masih dibebani form yang terlalu umum (mewajibkan Nadi & Respirasi, menampilkan Antropometri & 7 item triase umum di mode Ringkas, tumpang tindih observasi mukosa dengan Dokter), input *Keterangan Penunjang* terpecah, *Hepatitis* ganda, label petugas masih generik, dan konteks pegawai pasien (NIP, Status Pegawai, No. WA, Unit Kerja) belum tampil di form/cetak.
4. **Master data & ekspor belum lengkap:** Baru ada 3 ICD-10 gigi dan 2 tindakan master gigi di seeder (jauh dari 22 diagnosa & 16 tindakan RME Poli Gigi), tindak lanjut khusus (*Selesai / Kontrol / Rujuk Foto*) belum terstruktur, dan ekspor Excel belum memuat lokasi gigi/rahang (`RA`/`RB`/`tooth_fdi`).

**Target hasil:** Alur Poli Gigi yang spesifik, terstruktur, cepat (*sat-set*) dalam **1 layar penuh untuk Dokter Gigi** dan **pengkajian ramping khusus gigi untuk Perawat Gigi / TGM**, tanpa mengorbankan kepatuhan standar RME, kode ICD-10/ICD-9-CM, *informed consent*, *audit trail*, maupun stabilitas Poli Umum.

---

## 2. Goals, Non-Goals, & Anti-Goals

### Goals
- **Single-Screen Dokter Poli Gigi:** Seluruh alur pemeriksaan dokter gigi berada di 1 halaman vertikal terstruktur dengan navigasi lompat cepat (*sticky quick-jump bar*), tanpa pindah tab.
- **Pemilihan Lokasi Gigi & Rahang Terpadu:** Mendukung pemilihan cepat **RA (Rahang Atas)**, **RB (Rahang Bawah)**, **RA+RB**, **Kuadran (Q1–Q4)**, maupun **gigi spesifik FDI + permukaan (W/M/O/D/V/L)** dalam **1 baris tindakan & 1 informed consent**.
- **22 Diagnosa & 16 Tindakan RME + Fleksibilitas ICD & Manual:** Tersedia sebagai *quick-select* bawaan Poli Gigi dengan rekomendasi kode ICD-10 / ICD-9-CM bawaan yang **selalu bisa disesuaikan/di-override** atau diisi **manual**.
- **Pengkajian Perawat Gigi / TGM yang Spesifik:** Fokus pada TD, Suhu, Keluhan, Kebiasaan, Riwayat Penyakit (1 blok), Keterangan Penunjang (1 blok), 9 Diagnosa Asuhan Gigi, DHE, dan Serah Terima; label petugas *Perawat Gigi / TGM*.
- **Keluwesan Delegasi TGM:** Tindakan yang memenuhi syarat (mis. scaling, prophylaxis, DHE) dapat tetap dikerjakan Dokter Gigi (default) atau didelegasikan ke Perawat Gigi / TGM.
- **Konsistensi RME, Cetak, & Ekspor:** Lokasi `RA`/`RB`/kuadran/gigi, tindakan gigi, tindak lanjut (*Selesai / Kontrol / Rujuk Foto*), dan identitas pegawai tampil konsisten di RME, cetak, dan Excel.

### Non-Goals
- **Tidak mengubah alur Poli Umum** (`pemeriksaan/show.tsx` untuk Poli Umum, `GeneralAssessment`, maupun `GeneralDiagnosisSuggestions` tetap utuh).
- **Tidak menambahkan entitas/kolom Kementerian Ekraf** (sesuai keputusan: Ekraf dihapus; tetap memakai daftar unit kerja yang sudah ada: `SETMEN`, `D1`, `D2`, `D3`, `D4`, `D5`, `PT`, `Magang`, dan `Umum / Non-Pegawai` / `Lainnya`).
- **Tidak merombak arsitektur Farmasi/Depo, Antrean Pendaftaran, atau Auth/RBAC.**

### Anti-Goals (Kegagalan Meski Secara Teknis Jalan)
- Dokter tetap harus bolak-balik tab atau membuka modal berlapis untuk mencatat scaling RA/RB.
- Memilih scaling RA menghasilkan 16 baris tindakan terpisah atau 16 permintaan *informed consent*.
- Kode ICD-10/ICD-9-CM bawaan bersifat kaku/terkunci sehingga dokter tidak bisa mengganti bila kode default hanya perkiraan.
- Validasi kaku memblokir finalisasi kunjungan konsultasi/scaling rutin tanpa karies.
- Data historis Poli Gigi yang sudah tersimpan rusak atau tidak terbaca di RME/cetak.

---

## 3. Batasan Teknis & Aturan (Constraints)

1. **Stack yang ada:** Laravel + Inertia.js + React (TypeScript/TSX) + Tailwind CSS.
2. **Kompatibilitas data historis:** Seluruh kolom lama (`tooth_fdi`, `surfaces`, `risiko_medis_gigi`, `riwayat_infeksi_gigi`, `dental_medication_categories`, `diagnosa_asuhan_gigi`, `odontogram_findings`) harus tetap terbaca untuk kunjungan lama.
3. **Kepatuhan Informed Consent & Audit Trail:** `ProcedureConsentService` tetap wajib menjaga integritas `planHash()` terhadap perubahan nama/kode/lokasi tindakan dan tetap memberlakukan aturan `written` / `oral` / `general_consent`.
4. **Kepatuhan Unit Kerja & Kepesertaan:** `WorkUnit::CODES` (`SETMEN`, `D1`, `D2`, `D3`, `D4`, `D5`, `PT`, `Magang`) + `Umum / Non-Pegawai` / `Lainnya` tetap menjadi sumber kebenaran; `nik`/`nip` pasien terverifikasi tetap terkunci ke `kepesertaan`.

---

## 4. Pendekatan yang Dipertimbangkan (Approaches)

| Pendekatan | Ringkasan | Trade-off | Keputusan |
| :--- | :--- | :--- | :--- |
| **Pendekatan 1 (Dipilih)** | **Workspace 1 Layar Khusus Poli Gigi + Model Lokasi Gigi/Rahang Terstruktur** (`dental_region` + `tooth_fdis`) + Perawat Gigi ramping + Katalog 22 Diagnosa & 16 Tindakan dengan ICD *editable* | Butuh migrasi kecil + komponen React terpisah untuk Poli Gigi, namun menyentuh akar masalah scaling/odontogram, menjaga Poli Umum aman dari regresi, dan membuat data lokasi terstruktur di RME/ekspor. | **Dipilih oleh User** |
| **Pendekatan 2** | Tambal di atas halaman 8-tab `pemeriksaan/show.tsx` (2.795 baris) dengan tab gabungan; simpan `RA`/`RB` sebagai teks di kolom `catatan`. | Lebih cepat dikerjakan, tetapi memperbesar file monolitik, rawan regresi ke Poli Umum, dan `RA`/`RB` tidak terstruktur untuk laporan/cetak/ekspor. | Ditolak |

---

## 5. Rancangan Detail

### 5.1. Identitas Pasien & Konteks Unit Kerja
- **Keputusan User:** Tidak ada penambahan kolom `Kementerian` / `Ekraf`. Daftar unit kerja tetap merujuk ke data yang tersedia: `SETMEN`, `D1`, `D2`, `D3`, `D4`, `D5`, `PT`, `Magang`, serta `Lainnya` (`Umum / Non-Pegawai`).
- **Perbaikan Tampilan Konteks (Usulan/Call Arsitektur):**
  - Tambahkan field `nip`, `telepon` (No. WA), `unit_kerja`, dan label status pegawai terformat (`ASN (PNS / PPPK)` untuk `asn`/`pppk`, `NON ASN` untuk `staf`/`tenaga_penunjang`/`magang`, `Lainnya` untuk lainnya) ke payload `ScreeningController::show()`, `ScreeningController::print()`, dan `PatientContextBar` agar Perawat Gigi & Dokter Gigi langsung melihat konteks pegawai tanpa membuka profil pasien.
  - Tidak mengubah skema tabel `pasien` maupun `kepesertaan`.

---

### 5.2. Alur Perawat Gigi / TGM (`screening`)

**Prinsip:** Ramping, spesifik gigi, tanpa duplikasi dengan Dokter Gigi, konsisten dengan pola `ClinicalWorkflowSettings` yang baru diterapkan di Poli Umum.

#### A. Struktur Form Perawat Gigi (Tampilan Default / Ringkas)
1. **Header & Identitas Petugas:** Label petugas diubah menjadi **"Perawat Gigi / TGM"** untuk kunjungan Poli Gigi (di form & cetak `screening/print.tsx`).
2. **Keluhan & Anamnesis Awal:**
   - `keluhan` (wajib) — keluhan utama pasien datang ke Poli Gigi.
   - `lama_keluhan` & `sumber_informasi` dibuat **opsional dengan default masuk akal** (`sumber_informasi` default `pasien`) agar tidak menghambat input cepat (tetap dapat diubah).
3. **Tanda Vital (Fokus Poli Gigi):**
   - **Wajib:** `Tekanan Darah` (`td_sistole` / `td_diastole`) dan `Suhu` (`suhu`), dengan tetap mempertahankan toggle `dental_vitals_unmeasurable` bila tidak dapat diukur.
   - **Opsional (tidak memblokir submit untuk Poli Gigi):** `Nadi`, `Respirasi`, `SpO2`, serta `Antropometri` (`BB`, `TB`, `LP`).
   - **Call Arsitektur:** Ubah default `ClinicalWorkflowSettings` khusus Poli Gigi: `gigi_anthropometry_mode => 'lengkap'` (disembunyikan di Ringkas, tetap tersedia di Lengkap), `gigi_mucosa_observation => 'dokter'` (agar tidak duplikasi dengan intraoral/ekstraoral Dokter), `gigi_associated_symptoms => 'nonaktif'`. Data historis tetap tampil via pola `hasX || showX`.
4. **Kebiasaan (1 Blok Langsung):**
   - Pilihan langsung: `Merokok`, `Minum Teh / Kopi`, `Minum Alkohol`, `Tidak` (`tidak_ada`) + opsi `Lainnya` (input teks singkat). Diposisikan berdekatan dengan Riwayat Penyakit.
5. **Riwayat Penyakit & Alergi (1 Blok Langsung tanpa Gating 2 Langkah):**
   - **Alergi:** `status_alergi` (`tidak_ada` default cepat / `ada` / `belum_diketahui`) + detail bila `ada`.
   - **Riwayat Penyakit:** Checkbox langsung dalam 1 blok: `Jantung`, `Darah Tinggi / Hipertensi`, `Diabetes`, `Kelainan Pembekuan Darah`, `Kanker`, `Gastritis / Maag / GERD`, `Hepatitis`, `Lainnya` (+ teks), `Tidak Ada` (memilih `Tidak Ada` otomatis mengosongkan centang lain, dan otomatis menyinkronkan `status_riwayat_penyakit` di backend).
   - **Hapus duplikasi Hepatitis:** Blok `riwayat_infeksi_gigi` tidak lagi ditampilkan terpisah di mode Ringkas (hanya tampil bila sudah ada data historis atau di mode Lengkap), sehingga Hepatitis cukup 1 kali di Riwayat Penyakit.
6. **Keterangan Penunjang (1 Blok Kompak — Baru di UI, Terpetakan ke Kolom yang Ada):**
   - Checkbox langsung dalam 1 blok:
     - `Hamil` (memetakan ke `status_kehamilan = 'hamil'`, detail usia kehamilan/HPHT tetap opsional).
     - `Menyusui` (memetakan ke `status_menyusui = 'menyusui'`). *(Call Arsitektur: dipisah menjadi 2 centang berdampingan `Hamil` & `Menyusui` dalam blok yang sama agar `ClinicalSafetyService::maternalSummary()` tetap akurat untuk keamanan resep.)*
     - `Minum Pengencer Darah` (memetakan ke `dental_medication_categories` berisi `anticoagulant`/`antiplatelet` dan `status_riwayat_obat = 'ada'`, **tanpa mewajibkan** teks `riwayat_obat` bila pasien tidak hafal nama obatnya).
     - `Tidak Ada`.
   - Jika `Hamil`, `Menyusui`, atau `Minum Pengencer Darah` dicentang, sistem menampilkan **badge peringatan klinis (alert banner)** yang langsung terlihat oleh Dokter Gigi di bagian atas layar pemeriksaan.
7. **Diagnosa Kesehatan Gigi dan Mulut (9 Item Asuhan TGM):**
   - Tetap menggunakan `diagnosa_asuhan_gigi` (9 item RME yang sudah ada), ditampilkan rapi dengan tombol pilih cepat di form utama (tidak terkubur setelah triase umum).
8. **Pelaksanaan DHE & Serah Terima:**
   - Pertahankan kartu terpisah **Pelaksanaan DHE** (`dhe_status`, `dhe_catatan`) dan **Ringkasan & Serah Terima** (endpoint `saveHandover` terpisah seperti Poli Umum).
   - **Triase Umum 7 Item:** Untuk Poli Gigi, dipindah ke panel lipat (*collapsible*) / mode Lengkap dengan default prioritas `hijau` (`triase_perawat`), tetap bisa dinaikkan ke `kuning`/`merah` bila ada kondisi darurat gigi (mis. abses berat/perdarahan aktif).

---

### 5.3. Alur Dokter Poli Gigi — Workspace 1 Layar Terstruktur (`pemeriksaan`)

**Call Arsitektur:** Saat `$kunjungan->poliklinik->jenis === 'gigi'`, `PemeriksaanController::show()` merender komponen khusus `DentalExamWorkspace` (bisa sebagai komponen terpisah yang dipanggil dari `pemeriksaan/show.tsx` atau halaman komponen khusus `resources/js/components/pemeriksaan/dental-exam-workspace.tsx`) sehingga **0 risiko regresi** pada `show.tsx` Poli Umum.

#### A. Tata Letak 1 Layar (Single-Screen Vertical Flow)
1. **Sticky Top Bar (Konteks & Navigasi Cepat):**
   - Menampilkan Identitas Pasien (Nama, Usia, JK, No. RM, NIP, Unit Kerja, Layanan Pendaftaran) + **Alert Strip** (Alergi, Riwayat Penyakit berisiko, Hamil/Menyusui, Pengencer Darah).
   - **Quick-Jump Anchor Pills:** `Ringkasan TGM` · `Anamnesis & Klinis` · `Odontogram` · `Diagnosa` · `Tindakan` · `Resep` · `Tindak Lanjut` + indikator status terisi per bagian + tombol **Simpan Draf** & **Finalisasi**.
2. **Bagian 1 — Ringkasan Pengkajian Perawat Gigi / TGM (Read-Only Collapsible Card):**
   - Menampilkan TD, Suhu, Keluhan awal, Kebiasaan, Riwayat Penyakit, Keterangan Penunjang, 9 Diagnosa Asuhan TGM, DHE, dan Catatan Serah Terima.
3. **Bagian 2 — Anamnesis & Pemeriksaan Klinis Gigi:**
   - `Anamnesis` (prefill dari keluhan perawat, bisa diedit dokter).
   - `Pemeriksaan Ekstraoral` & `Pemeriksaan Intraoral` dengan tombol 1-klik **"Normal / Dalam Batas Normal"** (mengisi preset ringkas standar) + OHI-S opsional (collapsible).
   - **Pelunakan aturan:** Ekstraoral & intraoral tidak lagi memblokir dengan form 4-kolom `dental_scope` pada kunjungan rutin/scaling; cukup terisi ringkas atau 1 klik preset normal (opsional bila kunjungan konsultasi murni). `dental_scope` tetap dibaca untuk data historis, namun tidak lagi menjadi gerbang wajib bagi Poli Gigi.
4. **Bagian 3 — Odontogram Interaktif & Pemilih Lokasi Terpadu:**
   - Tetap menggunakan komponen visual FDI (`OdontogramFdi` 32 dewasa + 20 sulung + tampilan gigi & gusi), **diperluas dengan Mode Seleksi Lokasi**:
     - **Quick-Select Region Chips:** `Seluruh RA (Rahang Atas)` · `Seluruh RB (Rahang Bawah)` · `RA + RB` · `Q1 (Kanan Atas)` · `Q2 (Kiri Atas)` · `Q3 (Kiri Bawah)` · `Q4 (Kanan Bawah)` · `Reset`.
     - **Seleksi Gigi Spesifik (Single / Multi-Tooth):** Klik 1 atau beberapa gigi FDI langsung di peta; saat 1 gigi dipilih, muncul pemilih permukaan (`W / M / O / D / V / L`) dan 4 tes klinis (`Vitalitas`, `Perkusi`, `Palpasi`, `Mobilitas`).
     - **Visual Highlight:** Memilih `RA` langsung menyorot seluruh gigi rahang atas (`18–11, 21–28`) secara visual di peta odontogram; memilih `RB` menyorot seluruh gigi rahang bawah (`48–41, 31–38`).
   - **Aksi Langsung dari Odontogram (1 Layar, Tanpa Pindah Tab):**
     - Dari gigi/region yang sedang dipilih, dokter bisa langsung:
       1. **Catat Temuan Odontogram** (untuk gigi spesifik: karies, pulpitis/non-vital, sisa akar, fraktur, tambalan, impaksi, missing, dll. — 6 detail karies `activity/site/depth/pulpal/periapical/assessment` dijadikan **opsional/expandable**, tidak memblokir finalisasi).
       2. **Tautkan langsung ke Diagnosa** (mengisi kolom lokasi di Bagian 4).
       3. **Tautkan langsung ke Tindakan** (mengisi kolom lokasi di Bagian 5, mis. pilih `RA` → klik `Pembersihan Karang Gigi RA` → 1 klik tersimpan!).
   - **Kunjungan tanpa temuan gigi tunggal (Scaling / Konsultasi / Prophylaxis):** Finalisasi **diizinkan** tanpa memaksa baris `odontogram_findings` apabila sudah ada minimal 1 diagnosa utama (dan/atau tindakan) pada kunjungan tersebut.
5. **Bagian 4 — Diagnosa Kedokteran Gigi (22 Quick-Select RME + ICD-10 Editable + Manual):**
   - **Panel Quick-Select 22 Diagnosa Gigi** (dikelompokkan ringan atau bisa difilter ketik cepat) + kolom **Cari ICD-10 Bebas** + opsi **Input Manual**.
   - Saat dokter mengklik salah satu dari 22 diagnosa:
     - Nama diagnosa RME & **kode ICD-10 default (rekomendasi)** langsung terisi di baris input.
     - **Pelestarian Label Klinis RME (Call Arsitektur):** `diagnosa.nama_diagnosa` menyimpan label klinis RME / teks yang diedit dokter (mis. *Pulpitis Akut* vs *Pulpitis Kronis* tetap terjaga meski keduanya default `K04.0`), sedangkan `coding_display` menyimpan label kanonik WHO dari `clinical_terminologies` untuk audit/integrasi.
     - **Keluwesan penuh (Keputusan User — Opsi 1A):** Dokter bisa langsung **mengubah/mengganti kode ICD-10** lewat pencarian `clinical_terminologies`, mengubah teks nama diagnosa, atau memilih mode **Manual** (tanpa kode ICD-10) dan **tetap dapat memfinalisasi kunjungan normal** tanpa diblokir `ClinicalCodingService` (ditandai `coding_status = 'manual'` pada audit/RME).
     - Menempelkan lokasi secara opsional (`RA`, `RB`, `Q1–Q4`, atau `tooth_fdi` + `surfaces`) yang bisa diambil dari seleksi odontogram aktif atau dipilih/diketik langsung **tanpa wajib ada baris `odontogram_findings` terlebih dahulu**.
     - Menandai `Primer` (default untuk diagnosa pertama) atau `Sekunder`.
6. **Bagian 5 — Tindakan / Layanan Poli Gigi (16 Quick-Select RME + Lokasi + ICD-9-CM Editable + Manual + Delegasi TGM):**
   - **Auto-Highlight dari `LayananPoli`:** Jika saat pendaftaran dipilih `PG-SCALING`, sistem menyorot *Pembersihan Karang Gigi RA / RB* di bagian atas daftar cepat (hanya membantu, tetap bisa pilih tindakan lain).
   - **Panel Quick-Select 16 Tindakan Gigi** + opsi **Input Manual** (nama tindakan bebas + lokasi bebas + ICD-9-CM opsional).
   - Saat dokter mengklik salah satu dari 16 tindakan:
     - **Default Lokasi Cerdas:**
       - `Pembersihan Karang Gigi RA` → otomatis set `dental_region = 'RA'` (bisa diubah ke `RA+RB`, kuadran, atau gigi spesifik).
       - `Pembersihan Karang Gigi RB` → otomatis set `dental_region = 'RB'`.
       - Tindakan per-gigi (tambal, PSA, cabut, pin crown, dll.) → mengambil gigi/permukaan yang sedang dipilih di Odontogram (atau bisa dipilih/ketik manual, tanpa wajib ada baris `odontogram_findings` dulu).
       - Tindakan umum (`Konsultasi`, `Medikasi`, `Pencetakan Gigi`, `Prophylaxis`, `Polishing/Splinting`, `Curretage`) → lokasi opsional (`RA`/`RB`/kuadran/gigi/umum).
     - **Default ICD-9-CM Editable & Finalisasi Manual (Keputusan User — Opsi 1A):** Kode ICD-9-CM rekomendasi otomatis terisi dari `clinical_terminologies` (`icd9cm_procedure`) dan **selalu bisa diubah/dikosongkan** oleh dokter. Tindakan manual/tanpa ICD-9-CM tetap dapat difinalisasi langsung untuk Poli Gigi (ditandai `coding_status = 'manual'`, tanpa memaksa form review alasan 20 karakter).
     - **Keluwesan Pelaksana:** Pilihan `Dokter Gigi` (default) atau `Delegasi ke Perawat Gigi / TGM` (tersedia untuk tindakan dengan `can_delegate_to_nurse = true`, dan tetap bisa dikonfigurasi di master `tindakan`).
     - **1 Baris = 1 Tindakan = 1 Informed Consent:** Memilih `RA`, `RB`, `RA+RB`, atau beberapa gigi dalam 1 tindakan menyimpan **1 baris `tindakan_kunjungan`** (tidak memecah menjadi 16 baris) dengan `consent_mode` sesuai tindakan.
     - **Konfirmasi Consent Hybrid Inline (Keputusan User — Opsi 2A):**
       - Untuk tindakan dengan `consent_mode` = **`general_consent`** atau **`oral`** (mis. Konsultasi, Scaling RA/RB, Penambalan, Medikasi, Prophylaxis): dokter dapat melakukan **konfirmasi cepat langsung inline di kartu tindakan** (tanpa pindah halaman, tetap mencatat `InformedConsent` dengan `plan_hash`, penjelasan ringkas, dan konfirmasi dokter/pasien secara sah).
       - Untuk tindakan invasif dengan `consent_mode` = **`written`** (mis. Pencabutan Gigi Tetap, PSA, Pin Crown, Curretage): kartu menampilkan status badge + tombol langsung ke halaman tanda tangan tertulis `procedure-consent.show`.
       - Tombol **Mulai Tindakan** (`startDoctorProcedure`) tersedia inline di kartu yang sama.
7. **Bagian 6 — Terapi Obat Minum (Resep Klinik & Resep Luar):**
   - Inline di layar yang sama (tanpa tab terpisah), memakai ulang komponen `SearchSelect` + `MedicineQuantity` yang sudah ditingkatkan pada revisi Poli Umum. Resep luar & rujukan internal tersedia sebagai panel lipat (*expandable*) bila dibutuhkan.
8. **Bagian 7 — Tindak Lanjut Perawatan & Finalisasi:**
   - **Tindakan Perawatan Selanjutnya (Terstruktur):** Radio/pill pilihan sesuai RME Poli Gigi:
     - `Selesai` (memetakan ke `disposisi = 'pulang'`, `dental_follow_up = 'selesai'`)
     - `Kontrol / Lanjutan` (memetakan ke `disposisi = 'pulang'`, `dental_follow_up = 'kontrol'`, menampilkan input tanggal `kontrol_berikutnya` & catatan rencana lanjutan)
     - `Rujuk Foto` (memetakan ke `disposisi = 'rujukan'`, `dental_follow_up = 'rujuk_foto'`, menampilkan input jenis foto mis. *Periapikal / Panoramik / CBCT* & tujuan/catatan rujukan)
   - Edukasi pasien & tombol **Finalisasi Pemeriksaan**.

---

### 5.4. Katalog Referensi 22 Diagnosa & 16 Tindakan Poli Gigi (Default ICD Editable)

> **Catatan Klinis (Sesuai Permintaan User):** Seluruh kode ICD-10 dan ICD-9-CM di bawah adalah **rekomendasi bawaan (*default*)** untuk mempercepat input. Dokter **selalu dapat mengganti kode ICD, memilih kode lain via pencarian, atau menggunakan input manual** bila kondisi klinis berbeda.

#### A. 22 Diagnosa Kedokteran Gigi (Quick-Select RME → Default ICD-10)
| # | Label RME Poli Gigi | Default ICD-10 (Editable) | Keterangan Pemetaan |
| :-: | :--- | :--- | :--- |
| 1 | IP (Iritasi Pulpa / Karies Email) | `K02.0` | Caries limited to enamel *(bisa diganti `K02.9`)* |
| 2 | HP (Hiperemia Pulpa / Karies Dentin) | `K02.1` | Caries of dentine *(bisa diganti `K04.0`)* |
| 3 | Pulpitis Akut | `K04.0` | Pulpitis |
| 4 | Pulpitis Kronis | `K04.0` | Pulpitis *(bisa diganti `K04.02` bila tersedia)* |
| 5 | Gangren Pulpa | `K04.1` | Necrosis of pulp |
| 6 | Gangren Radiks | `K08.3` | Retained dental root |
| 7 | Caries Sekunder | `K02.9` | Dental caries, unspecified |
| 8 | Fraktur Gigi | `S02.5` | Fracture of tooth |
| 9 | Abrasi | `K03.1` | Abrasion of teeth |
| 10 | Kegoyangan Gigi | `K05.3` | Chronic periodontitis *(bisa diganti `K08.8`)* |
| 11 | Kehilangan Gigi | `K08.1` | Loss of teeth due to accident, extraction or local periodontal disease |
| 12 | Calculus | `K03.6` | Deposits [accretions] on teeth |
| 13 | Periodontitis | `K05.3` | Chronic periodontitis *(bisa diganti `K05.2` akut)* |
| 14 | Pericoronitis, Operculitis | `K05.2` | Acute periodontitis *(atau `K05.3`)* |
| 15 | Impaksi Gigi | `K01.1` | Impacted teeth |
| 16 | Gingivitis | `K05.1` | Chronic gingivitis *(bisa diganti `K05.0` akut)* |
| 17 | Abses Periapikal, Abses Gingival | `K04.7` | Periapical abscess without sinus *(bisa diganti `K05.2`)* |
| 18 | Fistel, Granuloma | `K04.6` | Periapical abscess with sinus *(bisa diganti `K04.5`)* |
| 19 | Abses Mandibula, Maxilla | `K12.2` | Cellulitis and abscess of mouth *(bisa diganti `K10.2`)* |
| 20 | Sariawan, Ulcer, Stomatitis | `K12.0` | Recurrent oral aphthae *(bisa diganti `K12.1`)* |
| 21 | Kelainan Gigi, Mukosa Pipi, Lidah & Langit-langit | `K13.7` | Other and unspecified lesions of oral mucosa *(bisa diganti `K14.9`)* |
| 22 | TMJ (Kelainan Sendi Rahang) | `K07.6` | Temporomandibular joint disorders |

#### B. 16 Tindakan / Layanan Poli Gigi (Quick-Select RME → Default ICD-9-CM, Consent, Delegasi, & Lokasi)
| # | Nama Tindakan RME Poli Gigi | Default ICD-9-CM (Editable) | Default Lokasi | Default Consent | Bisa Delegasi TGM? |
| :-: | :--- | :--- | :--- | :--- | :-: |
| 1 | Konsultasi | `89.03` | Umum / Opsional | `general_consent` | Tidak |
| 2 | Medikasi | `99.29` | Gigi / Umum | `oral` | Ya |
| 3 | Pembersihan Karang Gigi RA | `96.54` | **`RA`** (otomatis) | `oral` | Ya |
| 4 | Pembersihan Karang Gigi RB | `96.54` | **`RB`** (otomatis) | `oral` | Ya |
| 5 | Penambalan Tetap (Composite, GIC) | `23.2` | Gigi + Permukaan | `oral` | Tidak |
| 6 | Penambalan Sementara (TS, Cavit, Fletcher, Clip) | `23.2` | Gigi + Permukaan | `oral` | Tidak |
| 7 | Perawatan Saluran Akar Gigi (PSA) | `23.70` | Gigi | `written` | Tidak |
| 8 | Trepanasi (Open Bor), Irigasi | `23.71` | Gigi | `oral` | Tidak |
| 9 | Pengisian Saluran Akar Gigi | `23.72` | Gigi | `oral` | Tidak |
| 10 | Pemasangan Pin Crown | `23.41` | Gigi | `written` | Tidak |
| 11 | Pencabutan Gigi Tetap (Anesthesi Topical / Injeksi) | `23.09` | Gigi | `written` | Tidak |
| 12 | Pencetakan Gigi | `24.99` | RA / RB / Gigi | `oral` | Ya |
| 13 | Pemasangan Gigi Palsu / Cementing GTC | `23.42` | Gigi / RA / RB | `oral` | Tidak |
| 14 | Prophylaxis | `96.54` | RA / RB / RA+RB | `general_consent` | Ya |
| 15 | Polishing, Splinting | `24.7` | RA / RB / Gigi | `oral` | Ya |
| 16 | Curretage | `24.31` | RA / RB / Gigi | `written` | Tidak |

*(Catatan: Seed/katalog ini disimpan di tabel master `tindakan` & `icd10` / config katalog Poli Gigi sehingga Admin klinik tetap bisa menyesuaikan nama/kode/flag delegasi dari menu Master jika diperlukan.)*

---

### 5.5. Perubahan Skema Database (Minimal & Aman)

1. **`tindakan_kunjungan`:**
   - Tambah `dental_region` (`string(20)`, nullable) — nilai standar: `RA`, `RB`, `RA+RB`, `Q1`, `Q2`, `Q3`, `Q4`, atau `null`.
   - Tambah `tooth_fdis` (`json`, nullable) — mendukung 1 atau beberapa kode gigi FDI dalam 1 baris tindakan (tetap sinkronkan `tooth_fdi` jika hanya 1 gigi demi kompatibilitas ke belakang).
   - Ubah `ProcedureConsentService::planHash()` agar memasukkan `dental_region` dan `tooth_fdis` (backward-compatible bila keduanya `null`).
2. **`diagnosa`:**
   - Tambah `dental_region` (`string(20)`, nullable) — agar diagnosa seperti *Calculus RA/RB*, *Gingivitis RA*, atau *TMJ* bisa ditautkan ke region tanpa wajib 1 kode gigi tunggal.
   - Tambah `coding_display` (`string(255)`, nullable) — menyimpan nama kanonik ICD-10 WHO agar `nama_diagnosa` bebas menyimpan label klinis RME (mis. *Pulpitis Akut* vs *Pulpitis Kronis*) tanpa saling menimpa atau gagal validasi `ClinicalCodingService`.
3. **`pemeriksaan`:**
   - Tambah `dental_follow_up` (`string(32)`, nullable: `selesai`, `kontrol`, `rujuk_foto`) dan `dental_follow_up_notes` (`text`, nullable) — dengan sinkronisasi otomatis ke `disposisi` (`pulang`/`rujukan`) dan `kontrol_berikutnya` agar laporan & reservasi kontrol otomatis tetap bekerja.
4. **`tindakan` (Master Tindakan):**
   - Tambah `default_dental_region` (`string(20)`, nullable: `RA`, `RB`, `RA+RB`, `tooth`, `general`) — agar setiap tindakan Poli Gigi di Master Data dapat menentukan perilaku lokasi default secara fleksibel dari UI Admin.
5. **Master Data & Terminologi Seeder (Idempoten):**
   - Seed 22 kode ICD-10 default gigi & 16 kode ICD-9-CM default gigi ke **`clinical_terminologies`** (dengan `code_system` `icd10_who` & `icd9cm_procedure` pada `release` aktif, serta tabel `icd10` bila dipakai autocomplete) dan 16 tindakan Poli Gigi ke tabel **`tindakan`** tanpa menimpa kustomisasi yang sudah diubah klinik.

---

### 5.6. Master Data, SOP / Consent Template, & Pengaturan Klinik (Fleksibilitas Admin)

Hasil audit pada Master Data, SOP, dan Pengaturan menemukan beberapa titik kaku yang harus dibuka agar kebijakan klinik selalu bisa disesuaikan tanpa ubah kode:

1. **Master Tindakan & Layanan Poli (`PoliklinikController`, `poliklinik/show.tsx`):**
   - Tambah input `default_dental_region` (`Umum / Opsional`, `Per Gigi`, `Rahang Atas (RA)`, `Rahang Bawah (RB)`, `RA + RB`) khusus saat mengelola tindakan Poli Gigi.
   - Tambah autocomplete/validasi lunak `kode_icd9` terhadap `clinical_terminologies` agar tidak salah ketik yang memutus pencocokan SOP.
   - Tampilkan **badge peringatan** di baris tindakan bila `consent_mode` tindakan tersebut sedang ditimpa (*overridden*) oleh `ProcedureConsentTemplate` (SOP) aktif, lengkap dengan tautan cepat ke halaman template SOP.
   - Perbaiki validasi unik `tindakan.kode` agar mengabaikan record yang sudah *soft-deleted* (`withoutTrashed`).
2. **SOP / Informed Consent Templates (`ProcedureConsentTemplate`, `ProcedureConsentService`):**
   - **Perbaikan jebakan arsip (`sop_archived`):** Template SOP yang sengaja diarsipkan oleh SuperAdmin tidak lagi memaksa tindakan baru naik menjadi `written` (riwayat consent lama tetap terlindungi lewat `plan_hash` yang sudah tersimpan).
   - **Dukungan `general_consent` pada template SOP:** Tambahkan opsi `general_consent` (atau *ikuti pengaturan master tindakan*) pada `ProcedureConsentTemplate` sehingga SuperAdmin dapat melonggarkan SOP bila diperlukan tanpa harus menghapus paksa data.
   - **Penyelarasan SOP bawaan Poli Gigi:** Pastikan SOP `23.2` (Penambalan) & `96.54` (Scaling) selaras dengan Opsi 2A (`oral` sebagai default, tetap dapat dinaikkan ke `written` kapan saja oleh SuperAdmin).
3. **Pengaturan Alur Klinis (`ClinicalWorkflowSettings`, `setting/index.tsx`):**
   - **Penyesuaian nilai default Poli Gigi:**
     - `gigi_anthropometry_mode`: `'ringkas'` → **`'lengkap'`** (tidak membebani mode Ringkas perawat gigi).
     - `gigi_mucosa_observation`: `'perawat'` → **`'dokter'`** (mencegah duplikasi dengan Dokter Gigi; tetap bisa diubah ke `'perawat'`/`'keduanya'`).
     - `gigi_associated_symptoms`: `'perawat'` → **`'nonaktif'`**.
     - `gigi_additional_assessment`: `'perawat'` → **`'nonaktif'`**.
   - **Tambahan toggle fleksibilitas baru untuk Poli Gigi (dapat diubah SuperAdmin dari Pengaturan):**
     - `gigi_caries_details_required` (default `false` — detail 6 kolom karies opsional/expandable, bisa diaktifkan kembali jika klinik ingin mewajibkan).
     - `gigi_inline_consent` (default `true` — aktifkan konfirmasi cepat inline untuk `general_consent` & `oral`).
     - `gigi_allow_manual_coding` (default `true` — izinkan finalisasi diagnosa/tindakan manual tanpa blokir ICD).

---

### 5.7. RME, Cetak, & Ekspor Excel Poli Gigi

- **RME (`PatientClinicalDetail.php`, `clinical-document-content.tsx`, `rekam-medis.tsx`):**
  - Tampilkan lokasi terpadu pada Diagnosa & Tindakan: contoh `Rahang Atas (RA)`, `Rahang Bawah (RB)`, `RA + RB`, `Kuadran 1 (Q1)`, atau `Gigi 16 (O, M)`.
  - Tampilkan `Tindak Lanjut Perawatan` (`Selesai`, `Kontrol / Lanjutan`, `Rujuk Foto` + catatan/tanggal).
  - Tampilkan konteks pegawai (NIP, Status Pegawai, No. WA, Unit Kerja) & label *Perawat Gigi / TGM* pada dokumen pengkajian (`screening/print.tsx`).
- **Ekspor Excel (`PemeriksaanExport.php`, `DoctorActivityExport.php`):**
  - Tambahkan kolom lokasi gigi/rahang (`Lokasi Gigi / Rahang`), ringkasan tindakan, dan tindak lanjut pada ekspor pemeriksaan/tindakan dokter sehingga laporan Poli Gigi dapat langsung dipakai sebagai rekap RME bulanan.

---

### 5.8. Diserahkan ke Implementer (What's Left to the Builder)
- Penamaan dan pemecahan sub-komponen React di dalam `resources/js/components/pemeriksaan/` (mis. `dental-exam-workspace.tsx`, `dental-location-picker.tsx`, `dental-quick-diagnosis.tsx`, `dental-quick-procedure.tsx`).
- Detail styling Tailwind (konsisten dengan token desain & komponen `Card`, `Badge`, `Button` yang sudah dipakai di Poli Umum).
- Penulisan test otomatis (Feature test Laravel untuk validasi screening Poli Gigi, single-row scaling RA/RB + consent hash, 22 diagnosa + ICD override/manual, delegasi TGM, finalisasi tanpa temuan dummy, dan ekspor).
