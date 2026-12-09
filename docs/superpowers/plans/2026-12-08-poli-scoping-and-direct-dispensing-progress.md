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
| 11. Regresi dan verifikasi menyeluruh | Disetujui reviewer independen; selesai lokal | `composer run test`: 801 tes, 14.193 assertion, lulus; frontend 339/339, TypeScript, build Vite, Pint dan diff-check lulus. Tes PostgreSQL opt-in 1 tes/147 assertion lulus. Fixture lama diselaraskan untuk scope poli, peran Super Admin, layanan poli, dan alur obat dua tahap; cakupan farmasi obat/BHP dipertahankan. Review menyeluruh akhir tidak menemukan penghambat tinggi/sedang yang dapat dijangkau. |

## Batas verifikasi

- Pengujian dilakukan pada database terisolasi; migrasi dan seeder belum dijalankan pada database aplikasi.
- Dukungan migrasi PostgreSQL/MySQL/MariaDB/SQL Server belum dibuktikan dengan eksekusi pada masing-masing engine.
- Review kode akhir telah dilakukan; pemeriksaan visual browser dan penerimaan operasional klinik belum dilakukan.

## Keputusan implementasi

- SQLite memakai ALTER native pada kolom users agar indeks ekspresi email tetap utuh.
- Rollback role menolak data dengan beberapa slot aktif yang tidak kompatibel dengan aturan lama, tanpa menonaktifkan akun secara diam-diam.
