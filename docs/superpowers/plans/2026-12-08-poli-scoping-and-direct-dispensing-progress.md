# Progres implementasi poli dan obat langsung

Rujukan: `2026-12-08-poli-scoping-and-direct-dispensing.md` dan spesifikasi pasangannya.
Metode: implementer baru per task, review independen, perbaikan temuan sebelum lanjut, review menyeluruh setelah semua task.

| Task | Status | Bukti |
| --- | --- | --- |
| 1. Role, migrasi akun, resolver, seeder | Disetujui reviewer independen | 37 tes, 128 assertion; Pint lulus. SQLite upgrade/rollback diuji. |
| 2. Middleware, route, policy, shared props | Disetujui reviewer independen setelah perbaikan | 29 tes, 517 assertion; GeneralConsentFlow 12/132; reviewer mengulang regresi 1/63. Pint dan diff-check lulus. |
| 3. Scoping controller | Disetujui reviewer independen | 111 tes, 1497 assertion; perbaikan provenance audit 44/791; reviewer audit 9/96 dan laporan audit 12/115. |
| 4. Navigasi dan UI role/poli | Disetujui reviewer independen | TypeScript lulus; 338 tes frontend lulus, diulang reviewer. Visual browser belum diuji. |
| 5. Master layanan poli | Disetujui reviewer independen setelah perbaikan | 4 tes, 35 assertion; seeder menjaga pilihan kunjungan dan hanya memilih layanan aktif. TypeScript/Pint lulus. |
| 6. Integrasi layanan lintas role | Disetujui reviewer independen setelah perbaikan | 40 tes PHP fokus, 589 assertion; regresi terbaru 6/6, 144 assertion; TypeScript, 338 tes frontend, Pint, diff-check lulus. Agregat layanan identik dibedakan dengan ID/kode; layanan nonaktif lama tetap tersedia saat edit. |
| 7. State machine dan transaksi obat langsung | Disetujui reviewer independen setelah perbaikan | 11 tes fokus, 56 assertion; Pint, lint PHP, dan diff-check lulus. Idempotensi, batas poli/depo, penyerahan FEFO, serta trigger retensi diperiksa. Controller lama wajib dialihkan pada Task 8. |
| 8. Alur dan UI apoteker | Disetujui reviewer independen setelah perbaikan | 6 tes alur baru, 172 assertion; tes AdminPharmacyAssistance 5/90, PharmacyPoliSeparation 2/84, RoleBoundary 3/36, FarmasiInertia 11/422, dan state machine 11/56 lulus. TypeScript, Pint, diff-check lulus. Penyerahan stok hanya setelah verifikasi dokter; akses TTK dan poli dibatasi. |
| 9. Alur dan UI dokter, profil pasien | Disetujui reviewer independen setelah perbaikan | 5 tes alur dokter, 118 assertion; 17 tes farmasi/state machine, 228 assertion; TypeScript, Pint, diff-check lulus. Profil pasien khusus obat langsung dibuka sesuai poli, sedangkan RME lengkap/dokumen tetap memerlukan kunjungan berizin. Enam kegagalan tes profil/dokumen lama ditelusuri ke fixture/ekspektasi sebelum scoping poli; penyelarasan pada Task 11. |
| 10. Notifikasi dan laporan agregat | Disetujui reviewer independen setelah perbaikan | 4 tes PHP, 125 assertion; tes riwayat notifikasi dan 8 tes navigasi lulus; TypeScript, Pint, diff-check lulus. Laporan/ekspor dikelompokkan berdasarkan ID poli dan obat serta diuji tanpa identitas pasien; notifikasi siap dan ditolak tidak saling menutupi. Empat kegagalan frontend lama dijadwalkan untuk Task 11. |
| 11. Regresi dan verifikasi menyeluruh | Disetujui reviewer independen; selesai lokal & diverifikasi end-to-end | `php artisan test`: 802 tes, 14.196 assertion, lulus; frontend 340/340, TypeScript, build Vite, Pint (`--dirty`), dan diff-check lulus. Tes PostgreSQL 17 (`DB_TEST_REQUIRE_POSTGRES=true`) 1 tes/147 assertion lulus + siklus `down()`/`up()`. Migrasi & virtual generated columns MariaDB 11.4.14 diuji nyata (`up()`, constraint unik slot role/poli, dan `down()`/`up()`). Migrasi & `KemenparPreReleaseSeeder` dijalankan idempoten (2×) pada DB aplikasi PostgreSQL `klinik_pratama`. Verifikasi visual browser & penerimaan operasional 5 alur role lulus (termasuk perbaikan idempotensi depo seeder, urutan `dropForeign` sebelum `dropIndex`, navigasi `Kembali` pada `/farmasi/pemberian-obat/{id}/cetak`, dan tata letak tabel/stat-card obat langsung). |

## Verifikasi akhir (2026-12-09)

- **Database aplikasi (`klinik_pratama` — PostgreSQL 17):** 4 migrasi (`2026_12_08_100000`, `2026_12_08_110000`, `2026_12_08_120000`, `2026_12_09_000000`) dan `KemenparPreReleaseSeeder` telah dijalankan 2× secara idempoten (promosi `super_admin`, 11 akun aktif sesuai slot poli, `DEPO-PU` & `DEPO-PG`, 9 master `layanan_poli` aktif, serta kunjungan sampel terhubung `layanan_poli_id`).
- **Verifikasi migrasi lintas engine database:**
  - **SQLite:** 802/802 tes PHPUnit (14.196 assertion) lulus termasuk upgrade/rollback dan ketahanan trigger retensi `BEFORE DELETE` pada `kunjungan` & `farmasi_mandiris`.
  - **PostgreSQL 17:** Suite integrasi `Postgres` (`1/1` tes, `147` assertion), partial unique indexes (`users_active_super_admin_unique`, `users_active_poli_slot_unique`), guard konflik rollback, dan siklus `down()`/`up()` penuh lulus.
  - **MariaDB 11.4 (`11.4.14-MariaDB`):** Eksekusi nyata 4 migrasi Desember 2026 membuktikan virtual generated columns (`active_super_admin_slot`, `active_poli_role_slot`), penolakan duplikasi slot aktif di level DB, guard konflik rollback, serta siklus `down()`/`up()` bersih setelah penyelarasan urutan `dropForeign` sebelum `dropIndex` pada migrasi `110000` & `120000`. *(Catatan historis di luar cakupan task ini: migrasi lama `2026_10_09_082617_add_effective_dates_to_jadwal_dokters_table` memerlukan index `dokter_id` tersendiri bila `migrate:fresh` dari nol dijalankan pada MariaDB; SQL Server belum dieksekusi karena runtime tidak tersedia di mesin lokal.)*
- **Verifikasi visual browser & penerimaan operasional klinik:** Diuji langsung pada `http://localhost:8000` (`1440×900`) lintas 5 alur:
  1. **Super Admin:** Dashboard lintas poli, manajemen `/users` (12 akun dengan badge role/poli), master `/master/poliklinik/1` (`PU-UMUM`, `PU-TIND`, `PU-KONTROL`, `PU-SURAT`), dan laporan agregat `/admin/laporan/obat-langsung` bebas identitas pasien.
  2. **Admin Poli (`Poli Umum`):** Navigasi terbatasi ke *Poliklinik saya* (`/master/poliklinik/1`), akses `/master/poliklinik/2` ditolak HTTP 403, katalog `/master/obat` baca-saja, dan tombol/URL RME pasien (`/pelayanan/pasien/1?bagian=obat-langsung`) ditolak HTTP 403.
  3. **Pendaftaran Poli (`Poli Umum`):** Poliklinik terkunci ke *Poli Umum*, dropdown *Jenis layanan* wajib dipilih, pembuatan kunjungan baru dan `/pendaftaran/kunjungan/{id}/cetak-antrian` menampilkan layanan poli secara konsisten.
  4. **Obat Langsung 2 Arah (Alur A Apoteker → Dokter & Alur B Dokter → Apoteker):** Pengajuan apoteker berstatus `Menunggu Verifikasi` tanpa memotong stok; verifikasi dokter memerlukan 2 checkbox wajib tanpa Signing PIN menjadi `Siap diserahkan`; rekomendasi langsung dokter langsung berstatus `Siap diserahkan` dan tampil pada RME dokter `?bagian=obat-langsung`.
  5. **Penyerahan FEFO, Anti-Polusi Laporan & UX:** Penyerahan apoteker (5 checkbox + catatan konseling) memotong stok FEFO secara akurat, hanya transaksi `diserahkan` yang dihitung pada *Pemakaian obat* di `/admin/laporan/obat-langsung`, tata letak 4 kartu statistik & tombol aksi tabel `/farmasi/pemberian-obat` tampil utuh tanpa terpotong, dan tombol `Kembali` dari halaman `/cetak` kembali bersih ke daftar dengan HTTP 200.

## Keputusan implementasi

- SQLite memakai ALTER native pada kolom users agar indeks ekspresi email tetap utuh.
- Rollback role menolak data dengan beberapa slot aktif yang tidak kompatibel dengan aturan lama, tanpa menonaktifkan akun secara diam-diam.
