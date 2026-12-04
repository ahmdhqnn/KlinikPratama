# Klinik Pratama

Sistem informasi operasional klinik berbasis web untuk mengelola alur pelayanan Poli Umum dan Poli Gigi. Aplikasi mendukung pendaftaran, pencatatan klinis, pelayanan farmasi, persuratan, dan pelaporan dengan akses berbasis peran.

## Daftar Isi

- [Fitur Utama](#fitur-utama)
- [Teknologi](#teknologi-tech-stack)
- [Prasyarat dan Instalasi](#prasyarat-dan-instalasi-getting-started)
- [Konfigurasi Environment](#konfigurasi-environment)
- [Penggunaan](#penggunaan-usage)
- [Struktur Folder](#struktur-folder)
- [Kontribusi dan Lisensi](#kontribusi-dan-lisensi)

## Fitur Utama

- **Alur pelayanan klinik:** pendaftaran dan reservasi, pengkajian awal, pemeriksaan dokter, tindakan perawat, farmasi, serta penyelesaian kunjungan.
- **Rekam medis klinis:** pencatatan pemeriksaan, diagnosis, odontogram, tindakan, resep, edukasi, persetujuan, dan dokumen medis.
- **Pelayanan farmasi:** pemrosesan dan penyerahan obat, termasuk pencatatan batch, kedaluwarsa, dan mutasi stok.
- **Pengelolaan operasional:** data pasien, jadwal praktik, rujukan internal, persuratan, dan laporan.
- **Akses berbasis peran:** menu dan akses layanan disesuaikan dengan peran serta penugasan petugas.
- **Audit dan keterlacakan:** pencatatan aktivitas dan versi catatan klinis untuk mendukung peninjauan perubahan.
- **Pengingat antrean layanan:** badge antrean mengikuti tindakan yang masih diperlukan, termasuk layanan yang belum selesai dari tanggal sebelumnya.

## Teknologi (Tech Stack)

| Area | Teknologi |
| --- | --- |
| Backend | PHP 8.3+, Laravel 13, Eloquent |
| Database | PostgreSQL 16 |
| Frontend | React 19, TypeScript 5, Inertia.js 3 |
| UI dan CSS | Tailwind CSS 4, Radix UI |
| Build | Vite 8 |
| Pengujian backend | PHPUnit 12 |
| Impor/ekspor | Laravel Excel 4 |
| Deployment | Docker Compose, PHP-FPM, Caddy |

Versi dependensi yang tepat tercatat di `composer.lock` dan `package-lock.json`.

## Prasyarat dan Instalasi (Getting Started)

### Prasyarat

- PHP 8.3 atau lebih baru, Composer 2, dan ekstensi PHP yang diperlukan dependensi proyek, termasuk `pdo_pgsql`.
- Node.js 22.13 atau lebih baru dan npm.
- PostgreSQL 16 atau lebih baru.
- Docker Compose v2 jika menjalankan PostgreSQL atau seluruh aplikasi melalui container.

Dockerfile proyek memasang ekstensi PHP `pdo_pgsql`, `gd`, `intl`, dan `zip` untuk container.

### Instalasi lokal di Windows

Jalankan perintah berikut dari direktori proyek menggunakan PowerShell:

```powershell
composer install
npm ci --ignore-scripts

if (-not (Test-Path .env)) {
    Copy-Item .env.example .env
}
```

Lengkapi `.env` sebelum menjalankan database. Untuk aplikasi yang berjalan langsung di host dengan PostgreSQL dari Compose, gunakan `DB_HOST=127.0.0.1`, `DB_PORT=5432`, dan kredensial PostgreSQL yang sesuai. Pada database Compose yang sudah memiliki volume, perubahan `DB_PASSWORD` di `.env` tidak mengubah password pengguna PostgreSQL yang sudah tersimpan.

Untuk instalasi baru, buat application key satu kali:

```powershell
php artisan key:generate --no-interaction
```

Jangan membuat ulang key pada instalasi yang sudah berisi data terenkripsi atau sesi aktif.

Jalankan PostgreSQL dan siapkan skema:

```powershell
docker compose up -d --wait postgres
php artisan migrate
php artisan storage:link
```

Jika menggunakan PostgreSQL eksternal, siapkan database dan kredensialnya terlebih dahulu, lalu lewati perintah Compose.

### Mode Docker

Untuk menjalankan aplikasi di container, set `DB_HOST=postgres` pada `.env`; nama service tersebut dapat diakses dari container `app` dan `scheduler`. Bangun aset frontend sebelum memulai container:

```powershell
npm ci --ignore-scripts
npm run build
docker compose build
docker compose up -d
```

Container `app` menjalankan pemeriksaan database dan migrasi saat mulai. Perintah Artisan untuk mode ini dapat dijalankan melalui `docker compose exec -T app php artisan <perintah>`.

Jangan menjalankan `docker compose down -v` jika data PostgreSQL perlu dipertahankan karena opsi tersebut menghapus volume.

## Konfigurasi Environment

Salin `.env.example` menjadi `.env` dan sesuaikan nilainya untuk lingkungan yang digunakan. Jangan commit `.env`, application key, password, token, atau kredensial layanan ke repositori.

| Variabel | Keterangan |
| --- | --- |
| `APP_NAME` | Nama aplikasi yang ditampilkan. |
| `APP_ENV` | Gunakan `local` untuk pengembangan dan `production` untuk produksi. |
| `APP_KEY` | Kunci enkripsi aplikasi; buat dengan `php artisan key:generate`. |
| `APP_DEBUG` | Aktifkan hanya di lingkungan lokal. Wajib `false` di produksi. |
| `APP_URL` | URL dasar aplikasi; gunakan HTTPS di produksi. |
| `APP_TIMEZONE` | Zona waktu aplikasi; nilai contoh proyek adalah `Asia/Jakarta`. |
| `DB_CONNECTION` | Gunakan `pgsql`. |
| `DB_HOST` / `DB_PORT` | Host dan port PostgreSQL. Host lokal: `127.0.0.1`; host container Compose: `postgres`. Port default: `5432`. |
| `DB_DATABASE` | Nama database PostgreSQL. |
| `DB_USERNAME` / `DB_PASSWORD` | Kredensial database. Gunakan password kuat dan jangan menyimpannya di Git. |
| `DB_SSLMODE` | Mode koneksi SSL PostgreSQL; sesuaikan dengan kebijakan server database. |
| `SESSION_DRIVER` | Penyimpanan sesi; contoh proyek menggunakan `database`. |
| `QUEUE_CONNECTION` | Driver antrean; contoh proyek menggunakan `database`. |
| `CACHE_STORE` | Penyimpanan cache; contoh proyek menggunakan `database`. |
| `FILESYSTEM_DISK` | Disk penyimpanan file aplikasi. |
| `CLINIC_BACKUP_ENABLED`, `CLINIC_BACKUP_DISK`, `CLINIC_BACKUP_KEY_FILE`, `CLINIC_BACKUP_OFFSITE_CONFIRMED` | Pengaturan backup klinis; backup tidak aktif secara default. |

Variabel integrasi opsional dan konfigurasi rinci tercantum di `.env.example` serta direktori `config/`. Backup klinis tidak aktif secara default; aktifkan hanya setelah tujuan backup, kunci, penyimpanan off-site, dan prosedur pemulihan dikonfigurasi.

## Penggunaan (Usage)

### Menjalankan aplikasi untuk pengembangan

```powershell
composer run dev
```

Perintah ini menjalankan server aplikasi, worker antrean, dan Vite untuk pengembangan. Hentikan proses dengan `Ctrl+C`.

### Perintah umum

```powershell
# Terapkan migrasi tanpa menghapus data yang ada
php artisan migrate

# Audit foreign key yang dideklarasikan tanpa mengubah data
php artisan clinic:audit-database

# Pengujian backend dan frontend
composer run test
npm run test:frontend
npm run types:check

# Build aset produksi
npm run build
```

Seeder hanya untuk kebutuhan pengembangan atau pengujian. Jangan menjalankan seeder contoh terhadap database klinis. Jangan gunakan `migrate:fresh` pada database yang datanya harus dipertahankan.

### Pengujian PostgreSQL

Feature test standar memakai SQLite in-memory. Suite PostgreSQL tersedia melalui `composer run test:postgres`, tetapi hanya boleh dijalankan pada database uji disposable yang terpisah. Suite tersebut menghapus dan membuat ulang schema `public`; `DB_TEST_DATABASE` harus berakhiran `_test`. Jangan arahkan suite ini ke database pengembangan atau produksi.

### Deployment produksi

Deployment Compose terdiri dari PostgreSQL, aplikasi PHP-FPM, scheduler, dan Caddy. Atur `.env` produksi—termasuk `APP_KEY`, `APP_URL`, `APP_ENV=production`, `APP_DEBUG=false`, `DB_HOST=postgres`, dan kredensial database—sebelum menjalankan container. Caddy menggunakan domain yang dikonfigurasi di `Caddyfile`.

Migrasi dijalankan oleh entrypoint container. Pastikan backup dan prosedur pemulihan sudah siap sebelum deployment yang mengubah skema atau data.

`.env` dibaca oleh proses PHP-FPM yang berjalan sebagai `www-data` (uid 82), bukan pemilik berkas di host. Berkas dengan mode `640` milik `root:root` tidak terbaca, sehingga `optimize` menyimpan config tanpa `APP_KEY` dan setiap request gagal dengan `MissingAppKeyException` (HTTP 500). Setelah menyunting `.env`, jalankan `chgrp 82 .env && chmod 640 .env`. Entrypoint menolak start bila `www-data` tidak dapat membaca `.env`, dan membangun cache sebagai `www-data` agar restart berikutnya tidak menemui berkas cache milik `root`.

## Struktur Folder

```text
app/
  Console/       Perintah Artisan
  Exports/       Ekspor data
  Http/          Controller, middleware, request, dan endpoint
  Imports/       Impor data
  Models/        Model dan relasi Eloquent
  Policies/      Aturan otorisasi
  Rules/         Validasi domain
  *.php          Layanan dan query domain bersama
bootstrap/       Bootstrap aplikasi Laravel
config/          Konfigurasi aplikasi dan layanan
database/
  factories/     Factory untuk data pengujian
  migrations/    Perubahan skema database
  seeders/       Seeder pengembangan dan pengujian
docker/          Entry point dan konfigurasi container
docs/            Dokumentasi teknis dan operasional
public/          Entry point HTTP dan aset publik
resources/
  css/           Stylesheet
  js/
    components/  Komponen antarmuka
    layouts/     Layout dan navigasi
    pages/       Halaman Inertia
    types/       Tipe TypeScript
  views/         Template server-side
routes/          Route web dan console
scripts/         Skrip pengembangan dan pemeliharaan
storage/         File runtime, log, dan penyimpanan aplikasi
tests/
  Feature/       Pengujian fitur aplikasi
  Postgres/      Pengujian integrasi PostgreSQL
```

## Kontribusi dan Lisensi

### Kontribusi

Untuk menjaga kualitas perubahan, disarankan:

1. Bahas perubahan besar atau perubahan alur klinis sebelum implementasi.
2. Sertakan pengujian untuk perilaku yang berubah.
3. Gunakan data sintetis; jangan sertakan data pasien atau kredensial dalam pengujian, dokumentasi, atau tangkapan layar.
4. Jalankan pemeriksaan yang relevan sebelum mengajukan perubahan:

   ```powershell
   composer run test
   npm run test:frontend
   npm run types:check
   npm run build
   php vendor/bin/pint --test
   git diff --check
   ```

5. Sertakan ringkasan perubahan, dampak terhadap database atau migrasi, dan hasil validasi saat mengajukan pull request.

README ini diperbarui bersama perubahan fitur, dependensi, konfigurasi, dan prosedur operasional.

### Lisensi

Lisensi proyek dinyatakan sebagai MIT di `composer.json`.
