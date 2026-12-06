# Audit SOP dan kesiapan presentasi — 7 Desember 2026

## Integrasi kedua workbook

`SOP_Persetujuan_Revisi_4_Template_Aktif.xlsx` berisi 4 revisi `KP-2026-v2`, dan `SOP_Persetujuan_Tindakan_Tambahan_RME.xlsx` berisi 28 tambahan `KP-2026-v1`. Seluruh 32 kode ditemukan aktif pada katalog `icd9cm_procedure` / `ICD9CM_2010` database lokal.

Migrasi `2026_12_07_004238_import_december_procedure_consent_drafts` memasukkan isi lembar Data sebagai **draf**, termasuk ketujuh bagian penjelasan dan pemicu kondisional. Snapshot JSON menyimpan nama sumber dan SHA-256 workbook. Kedua file asli disertakan untuk keterlacakan. Migrasi tidak menambahkan Master Tindakan, mengubah delegasi petugas, atau menerbitkan SOP. Versi dengan identitas kode/rilis/poli/versi yang sudah ada dipertahankan, termasuk arsip dan hasil telaah sebelumnya. Rollback sengaja ditolak untuk mempertahankan versi yang mungkin sudah diterbitkan; koreksi melalui migrasi baru.

Status draf mengikuti isi lembar **Telaah dan Referensi**: materi belum disahkan, penomoran harus dicocokkan dengan register klinik, dan tindakan bersyarat/opsional tidak diaktifkan otomatis. Nama file revisi “Template Aktif” menunjuk template lama yang direvisi; bukan bukti bahwa revisi baru sudah disahkan. Setelah penanggung jawab menyetujui, Admin membuka **Master data → SOP persetujuan tindakan → Detail/Edit → Terbitkan** dan mencentang konfirmasi pengesahan.

Penerbitan dan perubahan SOP terbit sekarang memeriksa ulang bahwa kode serta rilis masih aktif. Sebelumnya, pemeriksaan hanya ada saat menyimpan draf; kode yang dinonaktifkan setelahnya masih dapat diterbitkan. Referensi SOP, tujuh bagian penjelasan, pemicu kondisional, konfirmasi pengesahan, hak Admin, dan audit penerbitan tetap berlaku. Aturan persetujuan yang lebih ketat pada Master Tindakan tetap menang; mengimpor template kondisional tidak menurunkan klasifikasi tertulis pada master.

## Audit alur aplikasi

Regresi Feature mencakup autentikasi dan batas peran, pendaftaran dan identitas, antrean dan jadwal, pengkajian kedua poli, pemeriksaan dokter, diagnosis/odontogram, persetujuan umum dan tindakan, tanda tangan/saksi dan pelaksanaan, resep/telaah/penyerahan/stok farmasi, rujukan, versi RME, persuratan, lampiran, laporan, serta inventaris akses route. Ini merupakan cakupan otomatis yang tersedia dalam repositori, bukan bukti setiap kombinasi pengguna dan perangkat telah diuji manual.

Browser Edge diuji dengan build produksi dan SQLite audit terpisah tanpa data pasien kerja: login Admin sintetis, navigasi menu SOP, ringkasan **32 draf**, paginasi, detail tujuh bagian penjelasan, pencarian `93.57` yang menemukan revisi `KP-2026-v2`, serta dialog penerbitan yang menonaktifkan tombol sebelum pengesahan dicentang. Rincian dan daftar diperiksa secara visual pada tema gelap; tidak ditemukan error konsol selama skenario. Tidak ada SOP kerja yang diterbitkan untuk pengujian.

Pada lingkungan lokal terdapat `public/hot` untuk Vite development. Audit build memakai router audit yang mengabaikan marker tersebut tanpa mengubah proses development pengguna. Di server produksi, marker ini harus tidak ada agar halaman mengambil aset `public/build`, bukan mencoba menghubungi Vite development.

## Audit dependensi

Audit awal menemukan 19 advisori Composer pada Laravel/Symfony dan 1 kerentanan npm pada `ws`. Lockfile diperbarui: Laravel `13.42.0 → 13.45.0`, dependensi Symfony terkait ke `8.2.0`, dan `ws` ke versi aman yang dipilih npm. Audit akhir Composer dan npm melaporkan **0 advisori/kerentanan**. Batas versi pada manifest tidak dilonggarkan dan tidak ada dependensi langsung baru yang ditambahkan.

## Audit database dan pemulihan

Docker Desktop/PostgreSQL lokal awalnya mati. Setelah dinyalakan, cadangan custom PostgreSQL dibuat pada `storage/app/private/audit-backups/pre-sop-20261207.dump` dan berhasil dipulihkan ke database terpisah `klinik_pratama_sop_20261207_test`. Migrasi SOP berhasil pada salinan terisi sebelum diterapkan ke database kerja lokal. Seluruh **14 guard keamanan/skema** lolos pada keduanya. Database kerja lokal tidak memiliki migrasi Pending setelah penerapan.

Pemeriksaan data kerja setelah migrasi menemukan **36 template: 32 draf baru yang seluruh field-nya cocok dengan snapshot sumber dan 4 versi terbit sebelumnya**. Cadangan ini adalah cadangan lokal untuk perubahan ini; bukan bukti cadangan server atau pengujian pemulihan infrastruktur produksi. Tidak ada transaksi klinis uji yang dilakukan pada database kerja.

## Hasil pemeriksaan

- SOP terarah: **24/24 lulus**, 777 assertion, termasuk kecocokan data dengan kedua workbook, impor endpoint Admin, rollback duplikat, preservasi versi/arsip, serta penerbitan dengan katalog aktif.
- Frontend render/keamanan sesi: **332/332 lulus**.
- TypeScript dan build Vite produksi: **lulus**.
- Pint dan `git diff --check`: **lulus**.
- Composer validate: valid; peringatan constraint tepat Inertia `3.0` sudah ada sebelumnya. Pembuatan optimized autoload berhasil dengan 9.132 kelas.
- Backend Feature lengkap setelah perubahan dan pembaruan dependensi: **690/690 lulus**, **12.447 assertion**, sekitar 17 menit 58 detik pada mesin audit ini.
- Integrasi PostgreSQL asli dengan fallback SQLite dilarang: **1/1 lulus**, **118 assertion**, sekitar 21 detik. Pengujian dijalankan sendiri pada `klinik_pratama_audit_20261203_test`.

Putaran PostgreSQL awal bersamaan dengan suite Feature gagal saat memulihkan lampiran (409). Kedua suite menggunakan direktori fake storage lokal yang sama; pengujian Feature dapat membersihkannya. Pengulangan PostgreSQL secara terpisah lulus tanpa perubahan kode lampiran. Jangan menjalankan kedua suite bersamaan dengan konfigurasi storage pengujian saat ini.

## Penerapan ke server Docker Compose

`git pull` saja tidak memperbarui vendor, aset frontend, atau skema database. Jalankan dari direktori checkout server sesuai instalasi Docker Compose pada README. Node/npm dan Composer harus tersedia di host yang digunakan membangun dependensi; PHP host harus memenuhi lockfile dan ekstensi proyek. Contoh berikut mengasumsikan branch server `stagingdeploy`, service `app` dan `postgres`, serta konfigurasi `.env` produksi sudah benar.

1. Pastikan tidak ada perubahan server yang belum disimpan, lakukan backup server dengan prosedur yang telah digunakan klinik, dan hentikan sementara layanan melalui maintenance. Simpan backup di luar direktori web dan periksa keberhasilan perintah backup sebelum melanjutkan.
2. Tarik kode dan bangun dependensi/aset:

```sh
docker compose exec -T app php artisan down
git pull --ff-only origin stagingdeploy
composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction
npm ci --ignore-scripts
npm run build
```

3. Jika `public/hot` ada pada server, hapus **file marker development tersebut saja**. Jangan menghapus `public/build` atau direktori storage. Jalankan migrasi dan cache:

```sh
docker compose exec -T app php artisan optimize:clear
docker compose exec -T app php artisan clinic:verify-database
docker compose exec -T app php artisan migrate --force
docker compose exec -T --user www-data app php artisan optimize
docker compose restart app scheduler
docker compose exec -T app php artisan migrate:status
docker compose exec -T app php artisan clinic:security-check --production --json
```

4. Seluruh migrasi harus Ran dan pemeriksaan produksi harus lolos. Perintah produksi juga menilai konfigurasi HTTPS, cookie, dan status backup; hasil lokal 14 guard tidak menggantikannya. Jika gagal, perbaiki sebabnya sebelum membuka layanan.

```sh
docker compose exec -T app php artisan up
```

5. Login melalui domain server, pastikan master SOP memuat draf baru, dan jalankan satu kunjungan pasien sintetis yang diizinkan untuk setiap poli. Periksa pengkajian → dokter → persetujuan/tanda tangan/saksi → tindakan → finalisasi → farmasi → surat/rujukan. Uji QR dari ponsel pada jaringan presentasi dan buka cetak. Gunakan data demo yang jelas ditandai; jangan menjalankan seeder utama pada database terisi untuk menyiapkan presentasi.

Pembaruan ini belum membuktikan kesiapan server: akses server, konfigurasi produksi, QR/perangkat/jaringan klinik, dan cetak fisik harus diperiksa pada target. Materi SOP baru siap ditinjau dan didemonstrasikan sebagai draf; penggunaan klinis memerlukan penerbitan sesuai pengesahan klinik.
