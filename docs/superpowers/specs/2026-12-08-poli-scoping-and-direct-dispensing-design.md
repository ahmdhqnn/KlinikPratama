# Desain Penyesuaian Klinis: Isolasi Poli (Super Admin, Admin Poli, Pendaftaran Poli), Layanan Spesifik per Poli, dan Obat Langsung 2 Arah (Dokter ↔ Farmasi)

**Tanggal:** 2026-12-08
**Status:** Menunggu Persetujuan
**Ruang Lingkup:** 3 Domain Terintegrasi (Otorisasi & Isolasi Poli, Master Jenis Layanan Poli Lintas Role, dan Alur 2 Arah Obat Langsung Dokter ↔ Farmasi)

---

## 1. Tujuan & Latar Belakang (Intent & Why)

Pihak klinis mengajukan tiga paket revisi untuk menyelaraskan aplikasi Klinik Pratama dengan operasional nyata per poliklinik serta tata kelola keselamatan penggunaan obat:

1. **Admin berdasarkan Poli (Super Admin + 2 Admin Poli):** Memisahkan peran **Super Admin** (kendali penuh lintas klinik & pengaturan global) dan **2 Admin Poli** (**Admin Poli Umum** & **Admin Poli Gigi**) sebagai *operational owner* penuh polinya masing-masing—memastikan perubahan menjadi penyempurnaan standar profesional, bukan downgrade.
2. **Pendaftaran berdasarkan Poli + Jenis Layanan Spesifik per Poli:** Memisahkan petugas **Pendaftaran Poli Umum** dan **Pendaftaran Poli Gigi**, disertai master **Jenis Layanan Spesifik per Poli** yang dipilih saat pendaftaran dan diselaraskan ke seluruh role terdampak (Pendaftaran, Perawat, Dokter, Farmasi, Admin Poli, Super Admin, cetakan, profil pasien, laporan & ekspor).
3. **Obat Langsung 2 Arah (Apoteker ↔ Dokter):** Memastikan **setiap pengeluaran obat langsung diketahui, dicatat secara medis, dan diverifikasi oleh dokter** melalui 2 centang klinis & konseling, baik dimulai dari permintaan apoteker maupun rekomendasi langsung dari dokter, untuk seluruh obat aktif yang tersedia di depo poli terkait, dengan UI/UX konsisten di menu baru Dokter, menu Obat Langsung Apoteker, tabel aksi, dan Profil Pasien.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Pemisahan tegas antara `super_admin` (lintas klinik), `admin` (Admin Poli Umum / Poli Gigi), dan `pendaftaran` (Pendaftaran Poli Umum / Poli Gigi) menggunakan resolver scoping poli terpusat (`ClinicScopeResolver`).
- Master **Jenis Layanan Poli** (`layanan_poli`) per poliklinik yang wajib dipilih saat pendaftaran kunjungan baru dan tampil konsisten di seluruh alur klinis, antrean, tiket cetak, profil pasien, laporan, dan ekspor Excel.
- Alur Obat Langsung 2 arah pada tabel `farmasi_mandiris`:
  - **Alur A (Permintaan Apoteker):** Input permintaan apoteker → notifikasi & verifikasi singkat dokter (2 centang klinis tanpa PIN, boleh ubah jumlah/aturan pakai atau tolak dengan alasan) → notifikasi kembali ke apoteker → telaah farmasi, penyerahan & potong stok FEFO oleh apoteker.
  - **Alur B (Rekomendasi Dokter):** Input rekomendasi dokter (dari menu Obat Langsung dokter, aksi tabel pasien/kunjungan dokter, atau Profil Pasien) sekaligus 2 centang klinis → notifikasi masuk ke apoteker → penerimaan, penyiapan, telaah farmasi, penyerahan & potong stok FEFO oleh apoteker.
- Semua obat aktif (`jenis = 'obat'`, `is_active = true`) yang tersedia di depo poli terkait dapat diminta/direkomendasikan sebagai obat langsung.
- Notifikasi dan badge antrean 2 arah antara Dokter dan Apoteker memanfaatkan pola Inertia shared queue props + polling + actionable toast yang sudah berjalan di aplikasi.
- Privasi RME tetap terjaga: data obat langsung yang teridentifikasi pasien hanya diakses role klinis (`dokter`, `farmasi`), sedangkan `super_admin` dan `admin` mendapatkan laporan agregat obat langsung.

### Non-Goals
- Tidak menambahkan poliklinik baru di luar poliklinik registrable saat ini (`Poli Umum` dan `Poli Gigi`; `Poli KIA` tetap nonaktif).
- Tidak membangun server WebSocket / Laravel Reverb baru.
- Tidak mengganti alur resep kunjungan pemeriksaan reguler (`resep` / `farmasi` / `PharmacyClinicalReview`).
- Tidak menghapus mekanisme PIN tanda tangan klinis pada telaah resep reguler, pemeriksaan dokter, atau verifikasi kualifikasi SIP/STR apoteker.

### Anti-Goals (Kegagalan Meskipun Secara Teknis Jalan)
- Admin Poli tidak boleh kehilangan menu operasional penting polinya (terasa downgrade), namun **tidak boleh** melihat/mengubah data poli lain atau pengaturan global lintas klinik.
- Pasien yang sudah terdaftar di Poli Umum tidak boleh terduplikasi No. RM saat mendaftar ke Poli Gigi.
- Stok obat tidak boleh terpotong sebelum apoteker benar-benar menyerahkan obat, dan permintaan yang masih menunggu/ditolak/dibatalkan tidak boleh masuk laporan/ekspor penyerahan.
- Tidak boleh ada celah pengeluaran obat langsung yang melewati verifikasi klinis dokter.
- Role non-klinis (`super_admin` / `admin`) tidak boleh melihat nama pasien/No. RM pada laporan obat langsung maupun membuka tab `obat-langsung` di Profil Pasien (menjaga standar privasi RME aplikasi).

---

## 3. Kendala Teknis (Constraints)

- **Multi-Driver Database:** Default/production memakai **PostgreSQL (`pgsql`)**, Feature tests memakai **SQLite `:memory:`**, dan migrasi mempertahankan kompatibilitas `mysql`/`mariadb`/`sqlsrv` (terutama partial unique index: `WHERE is_active` pada `pgsql`, `WHERE is_active = 1` pada `sqlite`/`sqlsrv`, dan virtual generated column pada `mysql`/`mariadb`).
- **Retention Triggers (SQLite Quirk):** Tabel `kunjungan` dan `farmasi_mandiris` dilindungi trigger `BEFORE DELETE` (`protect_kunjungan_delete`, `protect_farmasi_mandiris_delete`). Setiap migrasi yang memicu rebuild tabel pada SQLite (`->change()` atau penambahan FK) **wajib** merestorasi trigger tersebut di `up()` dan `down()`.
- **Immutability `pharmacy_direct_reviews`:** Tabel `pharmacy_direct_reviews` bersifat *append-only* (UPDATE & DELETE diblokir DB trigger dan Eloquent), berelasi 1:1 unique ke `farmasi_mandiris`, dengan `credential_id` wajib milik staf farmasi (`pharmacy_staff_credentials`). Oleh karena itu, `PharmacyDirectReview` hanya dibuat sekali saat penyerahan final oleh apoteker.
- **Clinical Security Boundaries:** `ProtectClinicalInformation`, `KunjunganPolicy`, dan `AdminPharmacyAssistance` menjaga batas klinis. Semua test keamanan & batas role (`RoleBoundaryTest`, `ClinicalSecurityHardeningTest`, `RouteAccessInventoryTest`, `PharmacyPoliSeparationTest`, `PostgresLiveCrudAndUploadTest`) harus tetap hijau dan menjaga isolasi RME.

---

## 4. Pendekatan yang Dipertimbangkan (Approaches)

### Pendekatan 1 *(Dipilih)*: Role `super_admin` Eksplisit + `users.poliklinik_id` + Evolusi Stateful `farmasi_mandiris`
- Menambah role eksplisit `super_admin` di `User::ROLES` (lintas klinik), sementara `admin` adalah Admin Poli (wajib punya `poliklinik_id`) dan `pendaftaran` adalah Pendaftaran Poli (wajib punya `poliklinik_id`).
- Menambah kolom nullable `users.poliklinik_id` (untuk `admin` & `pendaftaran`), sementara `dokter`/`perawat`/`farmasi` tetap terhubung lewat `nakes.poliklinik_id`, disatukan melalui `ClinicScopeResolver`.
- Memperluas `farmasi_mandiris` menjadi stateful (`menunggu_verifikasi`, `siap_diserahkan`, `diserahkan`, `ditolak`, `dibatalkan`) sehingga seluruh siklus obat langsung dari permintaan/rekomendasi hingga penyerahan & audit berada dalam satu sumber kebenaran (*single source of truth*).
- **Alasan dipilih:** Batas otorisasi paling tegas dan aman dari kelalaian cek `poliklinik_id`, struktur sidebar bersih per role, dan riwayat obat langsung tidak terpecah antar tabel.

### Pendekatan 2 *(Ditolak)*: Role `admin` Tunggal (`poliklinik_id` null vs terisi) + Tabel Terpisah `permintaan_obat_langsung`
- **Alasan ditolak:** Membedakan Super Admin hanya dari `poliklinik_id IS NULL` rentan kebocoran otorisasi jika ada endpoint global yang lupa mengecek `poliklinik_id`, dan memisahkan tabel permintaan dari `farmasi_mandiris` memecah riwayat, profil pasien, dan audit ke dua model berbeda.

---

## 5. Desain Domain 1: Super Admin, Admin Poli & Pendaftaran Poli

### 5.1 Arsitektur Role & Skema Database `users`
- `User::ROLES = ['super_admin', 'admin', 'dokter', 'perawat', 'farmasi', 'pendaftaran']`.
- Tambah kolom nullable `poliklinik_id` pada tabel `users` (FK `poliklinik.id`, `nullOnDelete`), dengan index `['role', 'poliklinik_id', 'is_active']`:
  - `super_admin`: `poliklinik_id` **wajib `null`**. Maksimal **1 akun aktif global**.
  - `admin` (Admin Poli): `poliklinik_id` **wajib terisi** (poliklinik aktif registrable: `umum` / `gigi`). Maksimal **1 akun aktif per `poliklinik_id`**.
  - `pendaftaran` (Pendaftaran Poli): `poliklinik_id` **wajib terisi** (poliklinik aktif registrable: `umum` / `gigi`). Maksimal **1 akun aktif per `poliklinik_id`**.
  - `dokter`, `perawat`, `farmasi`: tetap terikat melalui `nakes.poliklinik_id` (`users.poliklinik_id = null`).
- **Helper pada `App\Models\User`:**
  - `isSuperAdmin(): bool` (`$this->role === 'super_admin'`)
  - `isPoliAdmin(): bool` (`$this->role === 'admin'`)
  - `isAnyAdmin(): bool` (`in_array($this->role, ['super_admin', 'admin'], true)`)
  - `isAdmin(): bool` — diaudit di seluruh codebase: setiap fitur eksklusif lintas klinik wajib memakai `isSuperAdmin()` / middleware `EnsureSuperAdminRole`; fitur bersama Super Admin & Admin Poli memakai `isAnyAdmin()` (dengan scoping poli untuk `admin`).
  - `poliklinik(): BelongsTo` → `Poliklinik::class`.
  - `supportsSigningPin()`: mencakup `['super_admin', 'admin', 'dokter', 'perawat', 'farmasi']` (Admin Poli tetap mendukung Signing PIN karena berwenang memverifikasi kualifikasi SIP/STR apoteker polinya).
- **Database Uniqueness Migration (pengganti `users_active_single_role_unique`):**
  - Drop index `users_active_single_role_unique` (dan kolom virtual `active_single_role` pada MySQL/MariaDB).
  - Buat 2 aturan unik aktif multi-driver (`sqlite`, `pgsql`, `mysql`/`mariadb`, `sqlsrv`):
    1. `users_active_super_admin_unique`: unik pada `(role)` saat `is_active` aktif dan `role = 'super_admin'`.
    2. `users_active_poli_slot_unique`: unik pada `(role, poliklinik_id)` saat `is_active` aktif dan `role IN ('admin', 'pendaftaran')` dan `poliklinik_id IS NOT NULL`.
  - Perbarui `App\StaffAccountAccess` & `User::occupiedRoleSlots(?int $except = null)` untuk mengecek slot `{ super_admin: bool, admin: int[], pendaftaran: int[] }`.
- **Migrasi Data Eksisting & Seeder *(Keputusan Desain)*:**
  - Migrasi data: akun `role = 'admin'` existing dengan `poliklinik_id IS NULL` dipromosikan menjadi `role = 'super_admin'` (tetap mempertahankan email eksisting `admin@kemenpar.go.id` / `admin@klinik.com` agar tidak memutus login & tidak bentrok saat re-seed); akun `role = 'pendaftaran'` existing dengan `poliklinik_id IS NULL` di-backfill ke Poli Umum (`jenis = 'umum'`) bila tersedia.
  - `KemenparPreReleaseSeeder` & `DatabaseSeeder` membuat:
    - 1 `super_admin`: `admin@kemenpar.go.id` (di `DatabaseSeeder`: `admin@klinik.com`)
    - 2 `admin` (Admin Poli, dengan Signing PIN aktif): `admin.umum@kemenpar.go.id` (`PU`) & `admin.gigi@kemenpar.go.id` (`PG`) (di `DatabaseSeeder`: `admin.umum@klinik.com`, `admin.gigi@klinik.com`)
    - 2 `pendaftaran` (Pendaftaran Poli): `pendaftaran.umum@kemenpar.go.id` (`PU`) & `pendaftaran.gigi@kemenpar.go.id` (`PG`) (di `DatabaseSeeder`: `pendaftaran.umum@klinik.com`, `pendaftaran.gigi@klinik.com`)
    - Hapus fallback overwrite `User::where('role', $spec['role'])->first()` pada `KemenparPreReleaseSeeder` agar tidak menimpa akun poli pertama; lakukan pencocokan berdasarkan `email`.

### 5.2 Resolver Terpusat (`App\ClinicScopeResolver`) & Middleware
- **`App\ClinicScopeResolver`:**
  - `clinicId(User $user): ?int` — `super_admin` → `null`; `admin`/`pendaftaran` → `$user->poliklinik_id`; `perawat` → `PerawatClinicResolver`; `farmasi` → `FarmasiClinicResolver`; `dokter` → `$user->nakes?->poliklinik_id`.
  - `requireClinicId(User $user): int` — abort 403 bila role ter-scope poli tidak memiliki poliklinik aktif registrable.
  - `clinic(User $user): ?Poliklinik` & `depoId(User $user): ?int`.
  - `authorizeClinic(User $user, ?int $poliklinikId): void` — lolos untuk `super_admin`; selain itu wajib cocok `$poliklinikId === $this->requireClinicId($user)` (abort 403/404).
- **Middleware:**
  - `EnsureSuperAdminRole`: khusus `super_admin`.
  - `EnsureAdminRole`: mengizinkan `super_admin` dan `admin` (Admin Poli); controller terkait otomatis membatasi data ke `clinicId` bila `isPoliAdmin()`.
  - `EnsureRegistrationRole`: mengizinkan `super_admin`, `admin`, `pendaftaran` (plus rute terjadwal/read-only `perawat`/`dokter` eksisting).
  - `HandleInertiaRequests`:
    - `auth.user` mengirim `role`, `roleLabel` (`Super Administrator`, `Admin Poli Umum` / `Admin Poli Gigi`, `Pendaftaran Poli Umum` / `Pendaftaran Poli Gigi`, dst.), `isSuperAdmin`, `clinicId`, `clinicType`, `clinicName`.
    - `adminQueues`: aktif untuk `super_admin` (semua poli) dan `admin` (ter-scope ke `poliklinik_id` Admin Poli).
    - `registrationReferralCount`: untuk `pendaftaran`, menghitung rujukan internal terbuka dengan `ke_poli_id = clinicId`.

### 5.3 Matriks Wewenang & Menu: Super Admin vs Admin Poli vs Pendaftaran Poli

| Modul / Fitur | Super Admin (`super_admin`) | Admin Poli (`admin` + `poliklinik_id`) | Pendaftaran Poli (`pendaftaran` + `poliklinik_id`) |
|---|---|---|---|
| **Dasbor** | Ringkasan lintas klinik + filter/breakdown semua poli | Ringkasan operasional & KPI polinya sendiri + alert stok depo polinya | Ringkasan pendaftaran, antrean & jadwal dokter polinya |
| **Kunjungan & Antrean** | Semua poli; bebas pilih poli saat buat/edit | Terkunci ke polinya; buat/edit/konfirmasi/batal kunjungan polinya | Terkunci ke polinya; daftar baru/lama/edit/konfirmasi/batal/cetak antrean polinya |
| **Rujukan Internal** | Lihat semua poli | Lihat masuk (`ke_poli_id`) & keluar (`dari_poli_id`) polinya; daftarkan yg masuk | Lihat masuk (`ke_poli_id` → bisa daftarkan) & keluar (`dari_poli_id` → read-only) |
| **Jadwal Praktik** | Kelola jadwal semua poli + **Kelola Hari Libur Klinik** | Kelola jadwal dokter **polinya sendiri**; Hari Libur tampil read-only | Lihat/kelola jadwal polinya sesuai `PracticeScheduleAccess` |
| **Master Poliklinik (Ruang, Layanan Poli, Tindakan)** | Lihat & kelola semua poli | Akses langsung ke **Poli Saya** (`/master/poliklinik/{myClinicId}`): kelola Ruang, **Jenis Layanan Poli**, dan Master Tindakan polinya | Tidak ada |
| **Pengguna (Users)** | Kelola semua role (Super Admin, Admin Poli, Pendaftaran Poli, Dokter, Perawat, Farmasi) | Kelola akun staf **polinya sendiri** (`dokter`, `perawat`, `farmasi`, `pendaftaran` di `poliklinik_id` sama); tidak dapat membuat/mengubah/reset `super_admin`, `admin`, atau staf poli lain | Tidak ada |
| **Tenaga Kesehatan (Nakes) & Kualifikasi SIP/STR Apoteker** | Kelola semua nakes lintas poli & verifikasi/cabut SIP/STR apoteker semua poli | Kelola nakes **polinya sendiri** (`poliklinik_id` terkunci) & **verifikasi/cabut kualifikasi SIP/STR apoteker polinya sendiri** (dengan Signing PIN Admin Poli) | Tidak ada |
| **Master Pasien** | Global penuh: lihat, tambah, edit, verifikasi, gabung duplikat, arsip/hapus, ekspor | Cari global, lihat profil, edit identitas, verifikasi kepesertaan, dokumen administratif, daftarkan ke polinya; kunjungan di profil ter-scope polinya; **tidak** dapat gabung/hapus pasien | Cari global, lihat database pasien, edit identitas, daftarkan ke polinya, pelepasan informasi & general consent; kunjungan di profil ter-scope polinya |
| **Kepesertaan** | Penuh (termasuk hapus) | Lihat, tambah, edit, impor (tidak dapat hapus permanen) | Sesuai `ClinicalWorkflowSettings::canManageMembership()` |
| **Master Obat (`/master/obat`)** | Penuh (CRUD, impor, ekspor katalog global) | **Baca (read-only)** katalog obat relevan polinya (`forClinicType`) + info stok depo polinya (tanpa tombol tambah/edit/impor/hapus katalog global) | Tidak ada |
| **Persediaan & Mutasi Depo (`/stok/persediaan`)** | Semua depo lintas poli | Kelola penuh persediaan, penerimaan batch, mutasi & retur **depo polinya sendiri** | Tidak ada |
| **Terminologi Klinis, SOP Persetujuan, Template Surat, Pengaturan Klinik** | **Eksklusif Super Admin** | Tidak ada di menu (digunakan otomatis oleh sistem) | Tidak ada |
| **Laporan & Analitik (Agregat & Operasional)** | Gabungan semua poli + filter per poli: Kunjungan, Ringkasan Pelayanan/Agregat (termasuk **Laporan Agregat Obat Langsung** tanpa nama pasien), Pengkajian, Tindakan, Pemeriksaan, Aktivitas Dokter, Stok | Lengkap untuk **polinya sendiri** (Pusat laporan, Ringkasan pelayanan/agregat termasuk **Laporan Agregat Obat Langsung** polinya tanpa nama pasien, Kunjungan, Pengkajian, Tindakan perawat, Pemeriksaan, Aktivitas dokter, Stok depo polinya) | Laporan kunjungan & ekspor **polinya sendiri** |
| **Audit & Aktivitas (Log Aktivitas & Audit Bantuan)** | Lintas klinik penuh | Ter-scope ke event kunjungan polinya & aktor polinya | Tidak ada |

---

## 6. Desain Domain 2: Master Jenis Layanan Spesifik per Poli & Penyelarasan Lintas Role

### 6.1 Skema Database `layanan_poli` & `kunjungan`
- **Tabel baru `layanan_poli`:**
  - `id`
  - `poliklinik_id` (FK `poliklinik.id`, `restrictOnDelete`)
  - `kode` (string 32)
  - `nama` (string 120)
  - `deskripsi` (nullable string 255)
  - `urutan` (unsignedSmallInteger, default `0`)
  - `is_active` (boolean, default `true`)
  - `timestamps`
  - Unique: `['poliklinik_id', 'kode']`; Index: `['poliklinik_id', 'is_active', 'urutan']`.
- **Kolom baru pada `kunjungan`:**
  - `layanan_poli_id` (nullable FK `layanan_poli.id`, `nullOnDelete`) + index `['poliklinik_id', 'layanan_poli_id']`.
  - **Wajib** merestorasi trigger SQLite `protect_kunjungan_delete` setelah alter tabel.
  - Nullable di DB agar kunjungan historis tetap aman; **wajib diisi (`required`)** saat membuat kunjungan baru (`storePasienBaru`, `storePasienLama`, `KunjunganController::store`) dan saat konfirmasi reservasi kontrol.
  - Validasi backend: `Rule::exists('layanan_poli', 'id')->where('poliklinik_id', $selectedClinicId)->where('is_active', true)` (saat edit kunjungan eksisting, nilai `layanan_poli_id` lama yang kebetulan sudah nonaktif tetap diizinkan bila tidak diganti).
- **Seed Default *(Keputusan Desain — dapat diubah dari Master Poliklinik)*:**
  - **Poli Umum (`PU`):**
    1. `PU-UMUM` — Pemeriksaan Umum & Konsultasi
    2. `PU-TIND` — Tindakan Medis Ringan
    3. `PU-KONTROL` — Kontrol & Tindak Lanjut
    4. `PU-SURAT` — Pemeriksaan & Surat Keterangan Medis
  - **Poli Gigi (`PG`):**
    1. `PG-PERIKSA` — Pemeriksaan & Konsultasi Gigi
    2. `PG-SCALING` — Pembersihan Karang Gigi (Scaling)
    3. `PG-TAMBAL` — Penambalan Gigi
    4. `PG-CABUT` — Pencabutan Gigi
    5. `PG-KONTROL` — Kontrol Gigi

### 6.2 Pengelolaan Master Layanan Poli
- Terintegrasi ke `Master\PoliklinikController` mengikuti pola `RuangPoli` dan `Tindakan`:
  - `POST /master/poliklinik/{poliklinik}/layanan` (`storeLayanan`)
  - `PUT /master/poliklinik/layanan/{layanan}` (`updateLayanan`)
  - Audit event: `master_layanan_poli.created`, `master_layanan_poli.updated`.
- Pada `resources/js/pages/master/poliklinik/show.tsx`: tambah bagian **Jenis Layanan Poli** (`ReportTableCard` + `Dialog` Tambah/Edit + toggle aktif/nonaktif) sejajar dengan Ruang Periksa dan Master Tindakan.
- Sidebar **Admin Poli** menyediakan menu *"Poliklinik saya"* langsung ke `/master/poliklinik/{myClinicId}`.

### 6.3 Penyelarasan Lintas Role Terdampak
1. **Pendaftaran & Kunjungan (`VisitFields`, `pendaftaran-baru`, `registered-patient-form`, `edit-kunjungan`, `pelayanan/kunjungan/form`):**
   - Bagi `pendaftaran` dan `admin` (Admin Poli), pilihan `poliklinik_id` terkunci ke polinya dan dropdown **Jenis Layanan** otomatis menampilkan layanan aktif poli tersebut.
   - Bagi `super_admin`, mengganti `poliklinik_id` otomatis me-reset dan memuat daftar layanan poli terpilih.
   - Pada `VisitSchedulingService::syncFollowUp()` (reservasi kontrol otomatis dari dokter): otomatis mengisi layanan kontrol poli (`*-KONTROL` aktif) atau mewarisi `layanan_poli_id` kunjungan asal jika masih aktif, dan petugas pendaftaran dapat menyesuaikannya saat konfirmasi reservasi.
2. **Tiket Antrean & Detail Kunjungan:**
   - `pendaftaran/cetak-antrian.tsx` menampilkan baris **Jenis layanan**.
   - `pelayanan/kunjungan/show.tsx`, `kunjungan-per-poli.tsx`, dan `antrian.tsx` menampilkan info/badge jenis layanan.
3. **Perawat & Dokter:**
   - `PatientContextBar` (`screening/show.tsx` & `pemeriksaan/show.tsx`) menampilkan badge **Jenis layanan** di samping poliklinik.
   - `VisitTable` (dashboard Perawat & Dokter), `screening/index.tsx`, `screening/history.tsx`, `screening/print.tsx`, `tindakan/index.tsx`, `pemeriksaan/index.tsx`, dan `dokter/appointments.tsx` menampilkan jenis layanan.
4. **Farmasi & Profil Pasien:**
   - `pelayanan/farmasi/index.tsx` & `show.tsx` menampilkan jenis layanan kunjungan asal sebagai konteks.
   - Profil Pasien (`pelayanan/pasien/show.tsx` tab Riwayat Kunjungan) & `rekam-medis.tsx` menampilkan jenis layanan per kunjungan.
5. **Laporan & Ekspor Excel:**
   - `VisitQueryService` mendukung filter `layanan_poli_id`.
   - `RegistrationController::laporanKunjungan`, `LaporanController::kunjungan`, `AggregateClinicalReportController` (tambah dimensi pengelompokan `layanan`), serta `KunjunganExport`, `ScreeningExport`, dan `PemeriksaanExport` menyertakan kolom **Jenis Layanan**.

---

## 7. Desain Domain 3: Obat Langsung 2 Arah (Dokter ↔ Farmasi)

### 7.1 State Machine & Skema Database `farmasi_mandiris`

```
[Alur A: Permintaan Apoteker]
  Apoteker input ──▶ menunggu_verifikasi ──(Dokter Tolak)──▶ ditolak
                            │  ▲
              (Apoteker batal) │  │ (Dokter Setujui + 2 centang klinis,
                            ▼  │  opsional ubah jumlah/aturan pakai)
                        dibatalkan         │
                                           ▼
[Alur B: Rekomendasi Dokter]        siap_diserahkan ──(Dokter/Apoteker batal)──▶ dibatalkan
  Dokter input (+ 2 centang) ──────────────┤
                                           │ (Apoteker telaah 5 centang + konseling
                                           │  → Potong stok FEFO + PharmacyDirectReview)
                                           ▼
                                       diserahkan  (Final, cetak bukti & masuk laporan)
```

**Kolom baru & penyesuaian pada `farmasi_mandiris`:**
- `status`: `string(32)->default('diserahkan')` (`menunggu_verifikasi`, `siap_diserahkan`, `diserahkan`, `ditolak`, `dibatalkan`). Semua record lama otomatis menjadi `'diserahkan'`.
- `initiated_by_role`: `string(20)->default('farmasi')` (`'farmasi'` | `'dokter'`).
- `requested_by`: `nullable FK users.id` (`nullOnDelete`) — backfill record lama dari `petugas_id`.
- `dokter_id`: `nullable FK nakes.id` (`nullOnDelete`) — dokter penanggung jawab/verifikator di poli terkait.
- `verified_by`: `nullable FK users.id` (`nullOnDelete`) — akun user dokter yang memverifikasi/merekomendasikan.
- `verified_at`: `nullable timestamp`.
- `doctor_clinical_checked`: `boolean->default(false)` — *"Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa"*.
- `doctor_counseling_given`: `boolean->default(false)` — *"Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan"*.
- `doctor_notes`: `nullable text` — catatan klinis/instruksi dokter.
- `rejection_reason`: `nullable text` — alasan penolakan dokter atau alasan pembatalan.
- `adjusted_from`: `nullable json` — snapshot perubahan jika dokter menyesuaikan permintaan apoteker: `{ jumlah: int, aturan_pakai: string, adjusted_at: string }`.
- `cancelled_by`: `nullable FK users.id` (`nullOnDelete`).
- `cancelled_at`: `nullable timestamp`.
- Ubah `petugas_id` menjadi **nullable** (diisi dengan akun apoteker penyerah saat status menjadi `'diserahkan'`).
- Ubah `diserahkan_pada` menjadi **nullable** (diisi saat status menjadi `'diserahkan'`).
- Index baru: `['poliklinik_id', 'status', 'created_at']`, `['dokter_id', 'status']`, `['pasien_id', 'status']`.
- **Wajib** merestorasi trigger SQLite `protect_farmasi_mandiris_delete` setelah migrasi.

### 7.2 Aturan Obat & Pengurangan Stok
- **Semua obat aktif depo poli boleh diberikan langsung:**
  - Kueri obat di form Permintaan Apoteker maupun form Rekomendasi Dokter: `Obat::query()->where('is_active', true)->where('jenis', 'obat')->forClinicType($clinic->jenis)->withSum(['batches as usable_stock' => fn ($q) => $q->usable()->forDepo($depoId)], 'stok')`.
  - Validasi ketersediaan stok: dicek sebagai guard awal saat input/verifikasi (`usable_stock >= jumlah`), dan **dipotong atomik FEFO** hanya saat apoteker menyelesaikan tahap **Penyerahan Obat** (`DB::transaction` + `lockForUpdate()`).
  - Perbarui `PersediaanRecorder::issueWithoutVisit()`: hilangkan gate `! $medicine->boleh_diberikan_langsung` sehingga semua obat aktif `jenis === 'obat'` yang telah melalui verifikasi dokter dapat dikeluarkan dari depo poli.
  - *(Keputusan Desain)* Kolom `obat.boleh_diberikan_langsung` tetap dibiarkan di skema DB demi kompatibilitas migrasi mundur, tetapi di UI Master Obat (`master/obat/index.tsx`) checkbox pembatas lama dihapus/diselaraskan agar tidak menimbulkan kebingungan bahwa hanya obat tertentu yang boleh diberikan langsung.

### 7.3 Alur Operasional & Aturan Verifikasi

1. **Alur A — Permintaan dari Apoteker:**
   - **Input (`POST /farmasi/pemberian-obat`):** Khusus `farmasi` (`qualification === 'apoteker'`). Pilih pasien (tampil riwayat alergi), pilih obat aktif depo poli, jumlah, aturan pakai, dokter tujuan (opsional — jika kosong terbuka untuk seluruh dokter aktif di poli tersebut), catatan/keluhan untuk dokter. Idempotency via `request_key` + `request_fingerprint`. Status = `menunggu_verifikasi`. Audit: `pharmacy.direct_requested`.
   - **Verifikasi Singkat oleh Dokter (`POST /dokter/obat-langsung/{farmasiMandiri}/verifikasi`):**
     - Khusus `dokter` pada `poliklinik_id` yang sama (dan sesuai `dokter_id` bila ditujukan ke dokter spesifik). Status wajib `menunggu_verifikasi`.
     - **Setujui:** Wajib centang 2 checkbox klinis (**tanpa PIN**):
       1. `doctor_clinical_checked`: *"Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa"*
       2. `doctor_counseling_given`: *"Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan"*
       Dokter boleh menyesuaikan `jumlah` (divalidasi terhadap stok depo poli) dan/atau `aturan_pakai`; jika berubah, nilai awal dicatat ke `adjusted_from` dan metadata audit. Opsional `doctor_notes`. Status → `siap_diserahkan`, set `dokter_id`, `verified_by`, `verified_at`. Audit: `doctor.direct_medicine_approved`.
     - **Tolak:** Wajib isi `rejection_reason` (min 5 karakter). Dua checkbox tidak diwajibkan. Status → `ditolak`, set `dokter_id`, `verified_by`, `verified_at`. Audit: `doctor.direct_medicine_rejected`.

2. **Alur B — Rekomendasi dari Dokter:**
   - **Input (`POST /dokter/obat-langsung`):** Khusus `dokter`. Pilih pasien (bisa terisi otomatis via `?pasien_id=...` dari tabel pasien, tabel kunjungan, atau Profil Pasien; pencarian pasien global + tampil riwayat alergi), pilih obat aktif depo poli dokter, jumlah, aturan pakai, catatan klinis dokter, serta **wajib** mencentang 2 checkbox klinis & konseling (**tanpa PIN**).
   - Status langsung `siap_diserahkan`, `initiated_by_role = 'dokter'`, `requested_by = user->id`, `dokter_id = doctorNakesId`, `verified_by = user->id`, `verified_at = now()`. Audit: `doctor.direct_medicine_recommended`.

3. **Penyerahan Obat oleh Apoteker (Muara Alur A & Alur B):**
   - **Halaman (`GET /farmasi/pemberian-obat/{farmasiMandiri}/serahkan`) & Aksi (`POST /farmasi/pemberian-obat/{farmasiMandiri}/serahkan`):**
     - Khusus `farmasi` (`qualification === 'apoteker'`) di poli yang sama.
     - Status wajib `siap_diserahkan` dan `doctor_clinical_checked && doctor_counseling_given && verified_by !== null`.
     - Menampilkan panel verifikasi dokter (dokter, timestamp, 2 centang klinis, catatan dokter, serta diff bila `adjusted_from` terisi) + riwayat alergi pasien.
     - Apoteker melengkapi 5 centang telaah & penyerahan farmasi (`administrative_review`, `pharmaceutical_review`, `clinical_review`, `recipient_verified`, `counseling_completed`) + `counseling_notes` (min 10 karakter) + `recipient_name` & `recipient_relationship` (default pasien sendiri).
     - Transaksi atomik dengan `lockForUpdate()`: cek ulang status `siap_diserahkan`, buat `PharmacyDirectReview` (immutable), potong stok FEFO via `PersediaanRecorder::issueWithoutVisit(...)`, update status → `diserahkan`, set `petugas_id` & `diserahkan_pada`, catat audit `pharmacy.direct_dispensed`, redirect ke bukti cetak.

4. **Pembatalan Sebelum Diserahkan:**
   - Apoteker dapat membatalkan `menunggu_verifikasi` atau `siap_diserahkan` di polinya dengan alasan (`rejection_reason`).
   - Dokter dapat membatalkan `siap_diserahkan` yang direkomendasikannya sebelum diserahkan apoteker, dengan alasan.
   - Status → `dibatalkan`, set `cancelled_by`, `cancelled_at`. Tidak pernah melakukan `DELETE` (patuh trigger retensi). Audit: `direct_medicine.cancelled`.

### 7.4 Rute, Controller, Privasi RME & Laporan
- **Controller baru Dokter:** `App\Http\Controllers\DokterObatLangsungController` (prefix `/dokter/obat-langsung`, middleware `EnsureRole::class.':dokter'`, dipetakan ke `'examination'` pada `ProtectClinicalInformation`):
  - `GET /dokter/obat-langsung` (`dokter.obat-langsung.index`)
  - `GET /dokter/obat-langsung/baru` (`dokter.obat-langsung.create`)
  - `POST /dokter/obat-langsung` (`dokter.obat-langsung.store`)
  - `POST /dokter/obat-langsung/{farmasiMandiri}/verifikasi` (`dokter.obat-langsung.verify`)
  - `POST /dokter/obat-langsung/{farmasiMandiri}/batal` (`dokter.obat-langsung.cancel`)
  - `GET /dokter/obat-langsung/{farmasiMandiri}/cetak` (`dokter.obat-langsung.print`) — hanya untuk status `diserahkan` pada poli dokter.
- **Controller Farmasi diperbarui:** `App\Http\Controllers\FarmasiMandiriController` (tetap khusus `farmasi` via `ProtectClinicalInformation` `'pharmacy'`):
  - `index` (3 bagian: Siap Diserahkan, Menunggu Verifikasi Dokter, Riwayat), `create` (form permintaan baru tanpa 5 centang penyerahan), `store` (buat `menunggu_verifikasi`), `handoverForm` & `handover` (`/serahkan`), `cancel` (`/batal`), `print` (`/cetak`, khusus `diserahkan`), `report`, `export`, `patients`.
  - `report()`, `export()`, `patients()`, dan `FarmasiMandiriExport` wajib memfilter `status = 'diserahkan'` serta menambahkan kolom `Sumber` (*Rekomendasi Dokter* / *Permintaan Apoteker*) dan `Dokter Verifikator`.
  - Bukti cetak (`farmasi/pemberian-obat/cetak.tsx`) menampilkan nama dokter verifikator, waktu verifikasi, 2 centang klinis dokter, dan memperbarui keterangan bawah sesuai kebijakan bahwa pengeluaran obat langsung telah diverifikasi secara medis oleh dokter.
- **Laporan Agregat Obat Langsung untuk Super Admin & Admin Poli (Privasi RME Terjaga):**
  - Ditambahkan di `AggregateClinicalReportController` (rute `admin.laporan.obat-langsung` + ekspor agregat) tanpa nama pasien / No. RM — menampilkan ringkasan per poli, sumber (Rekomendasi Dokter vs Permintaan Apoteker), status (Menunggu Verifikasi, Siap Diserahkan, Diserahkan, Ditolak, Dibatalkan), dan rekap pemakaian per nama obat.
  - Admin Poli otomatis ter-scope ke polinya; Super Admin melihat semua poli dengan filter poli.

### 7.5 Penyelarasan UI/UX Menyeluruh (Dokter, Farmasi, Profil Pasien & Notifikasi)
- **Sidebar & Badge (`app-layout.tsx` + `HandleInertiaRequests`):**
  - **Dokter:** menu baru `Obat langsung` (`/dokter/obat-langsung`) di grup *Operasional* dengan badge `doctorQueues.directMedicinePending`.
  - **Farmasi:** menu `Obat langsung` (`/farmasi/pemberian-obat`) menampilkan badge `pharmacyQueues.directMedicineReady`.
  - **Super Admin & Admin Poli:** tautan **Laporan Agregat Obat Langsung** tersedia di Pusat Laporan & grup Laporan.
- **Polling & Actionable Toast *(Keputusan Desain)*:**
  - Polling `app-layout.tsx` disamakan menjadi **15 detik** (+ window `focus`) untuk `dokter`, `farmasi`, dan `perawat`.
  - `doctorQueues.notifications` memicu toast interaktif saat ada permintaan baru `menunggu_verifikasi` (deduplikasi via `sessionStorage` `klinik:doctor-direct-meds:${user.id}`) dengan tombol **"Verifikasi"** → `/dokter/obat-langsung`.
  - `pharmacyQueues.notifications` memicu toast interaktif saat ada item baru `siap_diserahkan` atau `ditolak` (deduplikasi via `sessionStorage` `klinik:pharmacy-direct-meds:${user.id}`) dengan tombol **"Siapkan & Serahkan"** / **"Lihat"** → `/farmasi/pemberian-obat`.
- **Titik Aksi Dokter:**
  - **Dasbor Dokter (`/dokter`):** banner `FollowUp` saat ada permintaan obat langsung menunggu verifikasi + `QuickLink` ke `/dokter/obat-langsung`.
  - **Tabel Pasien Dokter (`/dokter/pasien`):** aksi cepat `Obat langsung` (ikon `Pill`) di `VisitActionButtons` → `/dokter/obat-langsung/baru?pasien_id={id}`.
  - **Tabel Kunjungan Dokter (`/dokter/kunjungan`, `/dokter/dashboard`):** aksi cepat `Obat langsung` ke pasien pada baris kunjungan → `/dokter/obat-langsung/baru?pasien_id={id}`.
  - **Profil Pasien (`/pelayanan/pasien/{id}`):**
    - Tombol header untuk `dokter`: tambah **"Rekomendasikan obat"** di samping `Rekam medis lengkap`.
    - Tab **`Obat langsung` (`?bagian=obat-langsung`)**: dibuka di `PatientProfileSections::SECTIONS` khusus role klinis `['farmasi', 'dokter']` (tetap tertutup bagi `admin`/`super_admin`/`pendaftaran` demi privasi RME).
    - Perbarui `PasienController::authorizedVisits()` untuk `dokter` agar dokter tetap dapat membuka profil pasien yang memiliki record `FarmasiMandiri` di polinya meskipun pasien belum memiliki `kunjungan` dengan dokter tersebut.
    - Kartu item di tab `Obat langsung` menampilkan status badge, asal (Rekomendasi Dokter / Permintaan Apoteker), obat/jumlah/aturan pakai, dokter verifikator + indikator 2 centang klinis, apoteker penyerah, dan tombol aksi sesuai role & status (`Verifikasi` untuk dokter saat `menunggu_verifikasi`, `Serahkan` untuk farmasi saat `siap_diserahkan`, `Cetak` ke route role masing-masing saat `diserahkan`).
- **Dasbor Farmasi (`/farmasi/dashboard`):**
  - Menampilkan stat & banner `FollowUp` antrean **Obat langsung siap diserahkan** di samping antrean penyerahan resep kunjungan.

---

## 8. Diserahkan ke Implementer (Left to the Builder)

- Detail spacing, varian warna badge status, dan responsivitas mengikuti komponen UI eksisting (`Card`, `StatCard`, `StatusBadge`, `ActionButton`, `Dialog`, `Checkbox`, `FilterPanel`, `ReportTableCard`).
- Penamaan DTO/helper internal dan pemecahan komponen React kecil di bawah `resources/js/components/`.
- Pembaruan fixture test eksisting (`StaffAccountAccessTest`, `RoleBoundaryTest`, `RouteAccessInventoryTest`, `FarmasiInertiaTest`, `AdminPharmacyAssistanceTest`, `PostgresLiveCrudAndUploadTest`, `tests/frontend-render.test.mjs`) serta penambahan feature test baru untuk ketiga domain.
