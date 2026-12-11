# Audit akhir revisi — 12 Desember 2026

## Batas audit dan status

Audit lokal pada branch `stagingdeploy`, HEAD awal `486a9c1`, mencakup enam commit setelah referensi lokal `origin/stagingdeploy` dan seluruh perubahan kerja yang sudah ada. Referensi remote tidak di-fetch dan tidak membuktikan versi server. Pada awal audit terdapat 44 berkas tracked berubah dan enam berkas untracked. Inventaris kumulatif akhir terhadap referensi lokal origin berisi 128 berkas tracked berbeda dan tujuh untracked (termasuk laporan ini). Pekerjaan tersebut dipertahankan; tidak dilakukan reset, commit, push, deploy, atau mutasi database klinis.

Status: **siap dengan catatan untuk proses pull/deploy setelah perubahan dikemas dalam commit dan push**. Temuan lokal dalam cakupan telah diperbaiki. Pengujian lengkap awal memiliki dua kegagalan yang kemudian ditutup oleh regresi terfokus; jangan menyebut run awal sebagai 835/835 lulus. Keberhasilan lokal tidak membuktikan kesiapan infrastruktur maupun keberhasilan deploy.

## Cakupan yang ditelusuri

- Revisi klinis 10 Desember: triase manual, handover perawat terpisah, konteks riwayat, pemeriksaan selektif/konseling, saran diagnosis, pilihan jumlah obat, jadwal dokter dan pembatasan unit. Acuan keputusan: `rencana-penyesuaian-klinis-2026-12-10.md` dan implementasi aktual.
- Revisi navigasi 11 Desember: konteks pemeriksaan dokter, antrean pengkajian/tindakan, simpan draf versus selesai, obat langsung, profil pasien dan tombol kembali. Acuan: `audit-navigasi-layanan-2026-12-11.md`.
- Profil: `PasienController`, `PatientProfileSections`, `PatientClinicalDetail`, model kunjungan/dokumen, policy/middleware, route dan halaman detail. Menu surat mengambil surat yang benar-benar diterbitkan; surat rujukan dipisahkan. Menu spesifik mengambil pemeriksaan, odontogram, tindakan, resep, penunjang atau lampiran terkait; kunjungan kosong bukan pengganti dokumen.
- Otorisasi: hubungan pasien-kunjungan, penugasan/rujukan dokter, pembatasan poli perawat, akses baca pengkajian dokter, batas akses admin/farmasi dan pelepasan informasi oleh pendaftaran. Integritas catatan final dan sumber snapshot dibandingkan dengan data aktif/arsip.
- Tampilan: komponen header/footer klinis, detail profil, RME, pengkajian, surat, tiket antrean, cetak farmasi, dialog/input, layout bersama, CSS layar/tema/cetak. Pemeriksaan sumber dilakukan lebih luas daripada sampel browser.
- Integrasi rilis: route, request/validasi, controller/service, model, empat migrasi terbaru, lockfile, build aset, konfigurasi Docker dan entrypoint.

## Temuan dan perbaikan audit ini

| Dampak | Bukti | Perbaikan |
| --- | --- | --- |
| Sedang, konsistensi Penunjang | Query memasukkan lampiran arsip, tetapi pembentuk baris hanya mengambil lampiran aktif. Selain itu, query hasil penunjang memakai `whereNotNull`, sehingga teks kosong ikut dihitung sementara renderer membuangnya. Suite menunjukkan jumlah kunjungan satu tetapi baris nol. | `PatientProfileSections` menambahkan baris arsip dengan alasan dan akses detail, serta mengecualikan hasil teks kosong. Tidak memulihkan atau mengubah berkas lampiran. |
| Sedang, keluaran dokumen | Pratinjau cetak native Edge pada resep final sintetis menghasilkan dua halaman, halaman terakhir kosong. | Nama halaman cetak diterapkan konsisten pada root dokumen klinis; minimum tinggi layout dan jarak antarelemen dinonaktifkan saat cetak. Sampel yang sama menjadi satu halaman. |
| Sedang/rendah menurut advisory, dependensi | Composer menemukan sembilan advisory pada tiga paket terpasang. Ini adalah temuan versi rentan, bukan bukti eksploitasi aplikasi. | Lockfile memperbarui Laravel 13.45.0 → 13.46.0, Guzzle 8.6.2 → 8.6.4, Laravel MCP 1.0.1 → 1.2.1. MCP merupakan dependensi pengembangan. Tidak menambah paket atau mengganti versi mayor. |
| Rendah, konsistensi kode | Pint menolak dua controller yang sudah berubah sebelum audit. | Format/import pada `MedicalInformationReleaseController` dan `ScreeningController` dirapikan tanpa perubahan keputusan akses. |
| Rendah, kontrak tes usang | `ClinicalNoteVersionFlowTest` masih mengharapkan tombol penerbitan surat dari kunjungan tanpa surat pada menu Surat. Perilaku itu sengaja dihapus dalam revisi profil. | Tes sekarang mengharapkan daftar Surat kosong sebelum penerbitan; pengujian akses formulir surat dan integritas addendum tetap dipertahankan. |
| Rendah, portabilitas assertion | Pengujian profil tambahan pada PostgreSQL awalnya 14/15 lulus: jumlah obat berupa desimal string `3.00`, bukan integer `3` seperti SQLite. Kontrak UI memang `string \| number` dan memformat nilainya dengan `Number`. | Assertion resep/penyerahan memeriksa nilai numerik 3 dan 2; serialisasi, snapshot final dan data produksi tidak diubah. |

Referensi keamanan: [Laravel operator injection](https://github.com/laravel/framework/security/advisories/GHSA-4829-mfp9-g3rr), [Guzzle response-header parsing](https://github.com/guzzle/guzzle/security/advisories/GHSA-q8xj-qg45-4pvq). Daftar lengkap hasil awal tersimpan dalam log audit Composer lokal.

## Bukti pemeriksaan

Log lokal berada di `storage/logs/final-audit-20261212-*` dan tidak menjadi sumber produksi.

- Otomatis: hasil akhir pengujian dicatat setelah selesai; hasil run yang dihentikan tidak dihitung lulus. Feature memakai SQLite `:memory:` dengan guard database uji. Postgres menggunakan database baru `klinik_final_audit_20261212_test`, dengan `DB_TEST_REQUIRE_POSTGRES=true`; suite dijalankan terpisah karena fake storage dipakai bersama.
- Browser: Edge menggunakan aplikasi localhost dan database SQLite sintetis terpisah, bukan salinan data pasien. Diperiksa login dokter, daftar resep profil, detail resep final, tombol kembali ke menu resep, detail draf dengan cetak dinonaktifkan, tampilan sempit 390 px, dan pratinjau cetak native sampel final. Sumber resep, identitas, SIP, pengesahan, realisasi farmasi yang belum ada, serta footer kerahasiaan tampil sesuai fixture. Tidak mencetak fisik atau menyerahkan dokumen ke pihak luar.
- Server: tidak ada login, deploy, migrasi, restart, pengujian endpoint, maupun pemeriksaan data produksi.
- Instalasi Composer sempat gagal akibat file lock Windows pada `vendor`; percobaan ulang `composer install --no-scripts --no-interaction` berhasil (exit 0), kemudian package discovery berhasil. Audit lockfile dan audit paket terpasang sama-sama tidak menemukan advisory/abandoned package.
- `composer validate` valid dengan peringatan lama tentang constraint Inertia tepat `3.0`; constraint tersebut dipertahankan sesuai ruang lingkup.
- TypeScript akhir lulus; pengujian frontend/session akhir **357 lulus, 0 gagal, 0 dilewati**. Build Vite setelah perbaikan cetak lulus (10,57 detik). Pint akhir dan `git diff --check` lulus.
- `composer check-platform-reqs` lulus pada PHP lokal 8.4.21 beserta ekstensi terpasang; ini bukan bukti runtime server.
- Suite Feature lengkap setelah pembaruan dependensi: **835 tes, 833 lulus, 2 gagal**, 14.921 assertion, 23 menit 11 detik. Kegagalan pertama adalah kontrak menu Surat usang. Kegagalan kedua mengungkap fixture lampiran yang tidak tersimpan karena `lampiran` bukan mass-assignable dan kasus hasil penunjang kosong. Fixture diperbaiki memakai `forceFill` hanya pada data sintetis; guard mass assignment aplikasi tidak diubah. Hasil regresi setelah koreksi dicatat terpisah, bukan mengubah run awal menjadi klaim lulus.
- Regresi final SQLite untuk seluruh `PatientProfileTest` dan `ClinicalNoteVersionFlowTest`: **16/16 lulus, 627 assertion**, 39,65 detik. Mencakup kedua kegagalan di atas beserta akses lintas pasien/poli/peran, menu surat aktual, penunjang, resep, arsip, integritas final dan addendum. Suite lengkap tidak diulang lagi setelah koreksi filter dan kontrak tes terakhir; perubahan tersebut diverifikasi pada cakupan terfokus ini.
- Integrasi PostgreSQL aktual: **1 tes lulus, 147 assertion**, 39,14 detik, fallback SQLite dilarang. Database klinis tidak digunakan.
- Seluruh `PatientProfileTest` juga dijalankan dengan konfigurasi sementara yang memaksa PostgreSQL pada database uji yang sama: **15/15 lulus, 510 assertion**, 50,94 detik. Ini memverifikasi perubahan query JSON Penunjang dan akses profil pada kedua driver, setelah penyesuaian assertion numerik. Konfigurasi sementara berada di storage lokal yang diabaikan Git; `phpunit.xml` proyek tidak diubah.
- Cache route berhasil dibangun lalu dihapus pada path cache khusus audit. Percobaan pertama memakai path absolut Windows yang tidak dikenali normalisasi Laravel; pengulangan dengan path relatif berhasil. Cache route reguler tidak diganti.
- Pada sesi lanjutan, koneksi browser lokal tidak tersedia sehingga pemeriksaan browser tambahan setelah pembaruan dependensi tidak dilaksanakan. Sampel browser di atas dilakukan sebelum pembaruan paket; perubahan CSS final sudah diuji pada pratinjau native sebelum itu.

Log hasil utama: `final-audit-20261212-backend-final.log`, `final-audit-20261212-regression-final.log`, `final-audit-20261212-postgres.log`, `final-audit-20261212-profile-postgres-final.log`, `final-audit-20261212-frontend-final.log`, `final-audit-20261212-types-final.log`, `final-audit-20261212-build-final.log`, `final-audit-20261212-pint-final.log`, `final-audit-20261212-composer-installed-audit.json`, dan `final-audit-20261212-routes-final.log`. Seluruh nama relatif terhadap `storage/logs/`.

## Langkah rilis yang diperlukan

1. Review dan commit/push seluruh perubahan revisi beserta berkas untracked yang diperlukan, perbaikan audit, dan `composer.lock`. Pull server tidak mengambil working tree lokal yang belum masuk commit. Catat SHA rilis dan bandingkan dengan checkout server; referensi lokal audit ini tidak menggantikan pemeriksaan tersebut.
2. Sebelum perubahan server: backup database dan penyimpanan dokumen privat, periksa ruang disk, akses pemulihan, konfigurasi runtime serta hak akses `.env`, `storage` dan `bootstrap/cache`. Jangan menjalankan seed/demo atau `migrate:fresh`/reset pada data klinis.
3. Pasang dependensi dari lockfile: `composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction`. Bangun aset melalui `npm ci --ignore-scripts` dan `npm run build` pada lingkungan build yang sesuai, atau gunakan hasil build rilis yang sama. Jangan menggunakan `composer update`/`npm update` di server untuk rilis ini.
4. Empat migrasi 10 Desember perlu diterapkan bila masih pending di server: `000001_add_dental_nursing_care_to_screening`, `000002_add_prescription_quantities_to_obat`, `000003_add_local_complaint_to_pemeriksaan`, dan `000004_allow_doctor_schedules_without_fixed_hours`. Periksa ledger/migrate status dahulu. Migrasi menambah field nullable dan mengizinkan jam praktik nullable; tidak perlu seed data.
5. Untuk Docker yang disediakan, `docker/entrypoint.sh` otomatis menjalankan `optimize:clear`, verifikasi database, `migrate --force`, storage link dan `optimize`. Karena restart app dapat memicu migrasi, lakukan hanya pada tahap deploy yang sudah diotorisasi dan setelah backup. Pastikan proses cache memakai pemilik yang tepat (default www-data uid/gid 82). Tidak ada key `.env` baru atau perubahan Dockerfile yang diwajibkan revisi ini.
6. Pastikan kode, vendor dan aset sinkron, refresh proses app/scheduler sesuai mekanisme deployment, lalu periksa log dan uji singkat setiap peran pada Umum/Gigi: antrean → pengkajian → dokter → tindakan/farmasi, profil/menu dokumen, kembali, surat, serta cetak. Periksa route/cache, status migrasi, aset dan akses lintas poli. Simpan hasil sebagai bukti server terpisah.
7. Pemulihan tidak boleh mengandalkan rollback migrasi secara buta: down migrasi jam nullable memang tidak mengarang ulang jam lama; rollback migrasi kolom dapat membuang isinya. Gunakan rencana pemulihan yang mempertimbangkan data baru dan backup.

## Keterbatasan dan pekerjaan lanjutan

Audit bukan pengesahan klinis, penetration test, pengujian beban, atau uji seluruh perangkat/printer. Browser hanya sampel yang disebutkan, bukan pengulangan seluruh peran dan seluruh variasi dokumen panjang. Suite otomatis menguji cakupan lebih luas tetapi tidak menggantikan pemeriksaan visual. Penerimaan klinik, printer fisik, konfigurasi target, backup/restore dan smoke test server tetap harus diverifikasi pada tahap deployment. Tidak ada perluasan fitur ke revisi berikutnya.
