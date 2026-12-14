# Audit revisi pendaftaran, audit aktivitas, dan laporan — 14 Desember 2026

Status: perbaikan dan migrasi diterapkan pada PostgreSQL lokal setelah backup; belum diterapkan ke server produksi. Dokumen ini membedakan hasil pemeriksaan kode, pengujian otomatis, dan verifikasi yang masih terhalang lingkungan.

## Keputusan operasional pengguna

- Satu pasien hanya memiliki satu kunjungan aktif pada tanggal yang sama, termasuk lintas poli. Setelah selesai atau dibatalkan boleh mendaftar kembali. Rujukan internal tidak wajib untuk pendaftaran biasa.
- Pendaftaran hari ini berarti pasien telah hadir. Tanggal kunjungan dan waktu pembuatan terisi otomatis; kedatangan hari ini tercatat otomatis tanpa input tambahan.
- Poli Umum menggunakan antrean walk-in. Poli Gigi mendukung reservasi tanggal dengan perkiraan jam kedatangan opsional. Jam tersebut tidak menjamin slot dan tidak membatasi kapasitas.
- Form utama tidak meminta waktu kedatangan aktual. Koreksi waktu hanya digunakan untuk kasus khusus, melalui bagian tertutup di detail kunjungan, dengan alasan dan rekam perubahan.
- Waktu mulai pemeriksaan, penyelesaian, serta pengesahan mengikuti aksi klinisi. Koreksi administratif kedatangan tidak mengubah waktu tersebut.

## Temuan dan perbaikan

| Area | Temuan | Perbaikan dan batas |
| --- | --- | --- |
| Deduplikasi | Pemeriksaan awal membatasi poli, sehingga pasien dapat memiliki kunjungan aktif bersamaan lintas poli pada tanggal sama. | Pemeriksaan mencakup semua poli. Jalur pasien baru/lama, pelayanan, pembaruan, dan kontrol menggunakan layanan penjadwalan bersama. Transaksi mengambil lock pasien. Tidak mengubah kunjungan historis. |
| Jejak pendaftaran | Pembuatan dan perubahan kunjungan belum mempunyai event khusus yang konsisten. | `visit.registered` dan `visit.updated` dicatat dalam transaksi perubahan. Metadata perubahan mencatat identitas jadwal sebelum/sesudah, bukan seluruh isi formulir pasien. |
| Kedatangan | Konfirmasi kontrol mendatang bisa mengisi kedatangan sebelum hari kunjungan. Pembuatan historis juga dapat memperoleh waktu sekarang. | Pengisian otomatis hanya untuk kunjungan hari ini yang terkonfirmasi. Penjadwalan ulang menghapus cap kedatangan yang tidak sesuai tanggal. Data lama tidak diisi ulang atau diperbaiki secara massal. |
| Reservasi yang sudah dibuat sebelumnya | Belum ada aksi kedatangan eksplisit ketika hari reservasi tiba. | Tombol hanya muncul untuk kunjungan hari ini, menunggu, terkonfirmasi, dan belum mempunyai kedatangan. Klik ulang tidak menimpa waktu atau menggandakan audit. Ini bukan langkah tambahan untuk pendaftaran walk-in hari ini. |
| Koreksi khusus | Tidak ada jalur koreksi kedatangan beralasan. | Detail kunjungan menyediakan bagian tertutup. Petugas berwenang hanya mengubah jam pada tanggal kunjungan tersebut. Masa depan, reservasi belum dikonfirmasi, dan kunjungan batal ditolak. Jam tidak boleh melewati sekarang, mulai pemeriksaan, atau akhir kunjungan. Nilai lama/baru dan alasan dicatat atomik. Waktu pembuatan sistem tetap dipertahankan sebagai fakta kapan data dimasukkan. |
| Data contoh | Seeder menempatkan kedatangan 45 menit sebelum pembuatan, padahal beberapa aktivitas klinis contoh dimulai 50 sampai 90 menit sebelumnya. | Generator memakai satu acuan waktu, kedatangan sebelum aktivitas klinis, persetujuan umum sebelum pengkajian, dan batas awal hari agar contoh setelah tengah malam tidak berpindah tanggal. Riwayat lama tidak ditimpa ketika seeder dijalankan ulang. |
| Reservasi gigi | Belum menyimpan perkiraan jam. | Kolom nullable `estimated_arrival_time`, validasi HH:mm untuk poli gigi, formulir baru/edit, daftar/antrean, detail, tiket, dan ekspor. Jam kosong tetap sah. Perubahan jadwal kontrol dokter mengosongkan perkiraan lama agar tidak terbawa tanpa konfirmasi. |
| Penolakan bantuan admin | Larangan klinis di middleware awal dapat melewati middleware audit bantuan. | Penolakan akses dan percobaan bantuan dicatat dengan kunjungan/pasien, hasil ditolak, dan ID permintaan bersama. Penanda request mencegah pencatatan ganda. Hak admin melakukan tindakan klinis tidak diperluas. |
| Jadwal praktik dan kalender | Perubahan jadwal, template ASN, libur, dan pengecualian dokter belum mempunyai event khusus. | Delapan event khusus ditambahkan pada transaksi perubahan, termasuk penghapusan dan scope ulang baris terkunci. Kegagalan pencatatan audit membatalkan perubahan. |
| Kredensial di log | Recorder belum menyaring kunci sensitif secara terpusat. | Penyaringan rekursif password, token, secret, PIN, authorization, cookie, signature, dan payload; fingerprint `signature_sha256` yang valid tetap dipertahankan untuk penelusuran bukti; user agent dibatasi dan dibersihkan dari karakter kontrol. Ini bukan izin memasukkan narasi klinis atau seluruh request ke metadata. |
| Tampilan dan pencarian audit | Nama operator yang sama dapat dihitung sebagai satu orang; waktu tanpa offset bergantung browser; event baru tidak dikenal tampil ambigu. UAT PostgreSQL kemudian menemukan pencarian nomor kunjungan membandingkan teks langsung dengan kolom UUID `request_id`, sehingga menghasilkan 500. | Hitung berdasarkan ID akun, sertakan ID permintaan, keluarkan timestamp ISO ber-offset dan tampilkan WIB. Event tidak dikenal tetap menampilkan kode; hasil kosong tidak diklaim berhasil. Filter aksi mengikuti periode yang dipilih. Query hanya membandingkan `request_id` bila input lolos validasi UUID sehingga indeks kolom tetap dapat digunakan; tes fitur dan query PostgreSQL mengembalikan satu hasil untuk nomor kunjungan maupun UUID. |
| Ekspor audit/laporan | Sebagian event ekspor dicatat sebelum validasi/query selesai. | Ekspor audit, agregat klinis, agregat obat langsung, dan diagnosis mencatat sukses setelah berkas berhasil dibuat. Ini membuktikan pembuatan respons, bukan bahwa pengguna selesai mengunduh/mencetak. |
| Laporan poli | Agregasi berdasarkan nama dapat mencampur poli berbeda dengan nama sama. | Group by ID dan nama poli; identitas baris dan jumlah poli frontend juga memakai ID. |
| Laporan diagnosis | Diagnosis draf/kunjungan batal dapat ikut rekap. | Halaman dan ekspor pendaftaran serta halaman dokter memakai kunjungan nonbatal/nonpending dengan pemeriksaan final atau historis berstatus selesai. Catatan bertanda tangan tetap memakai versi efektif yang diverifikasi. Ambang privasi lima pasien administratif tetap dipertahankan. |
| Arti angka | Ringkasan bulan mencakup semua pendaftaran, tetapi keterangannya menyebut layanan. | Keterangan diperjelas termasuk batal/reservasi; tidak mengubah angka historis diam-diam. |

## Pemeriksaan terkait

- Otorisasi admin tetap berlingkup poli; superadmin lintas poli. Riwayat klinis dan penandatanganan tetap mengikuti kewenangan klinisi.
- Laporan pengkajian menggunakan data dikirim, pemeriksaan menggunakan pengesahan, tindakan menggunakan pelaksanaan, obat menggunakan penyerahan positif, dan rujukan menggunakan surat keluar sesuai periode surat. Rekap status sengaja mencakup status batal/pending; kelompok pelayanan mengecualikannya.
- Ekspor tetap memakai binder spreadsheet aman dan mempertahankan angka nol. Kolom jam gigi ditambahkan di akhir ekspor pendaftaran agar urutan kolom lama tetap.
- Audit append-only dan trigger retensi telah ada sebelum revisi ini. Tidak membuat klaim bahwa event historis yang tidak pernah tercatat dapat dipulihkan.
- Zona waktu aplikasi default `Asia/Jakarta`; tanggal kunjungan tetap identitas utama. Detail memperlihatkan pendaftaran dan kedatangan ringkas dalam WIB; profil pasien menandai waktu kedatangan WIB. Jam perkiraan tidak digunakan sebagai waktu mulai/selesai pemeriksaan.
- Koreksi waktu kedatangan yang ditawarkan di sini tidak memindahkan tanggal kunjungan final dan tidak memundurkan waktu tanda tangan. Pembuatan kunjungan bertanggal lampau tetap mengikuti batas pendaftaran yang telah ada; pencatatan susulan waktu pada kunjungan yang sudah ada dapat dilakukan melalui koreksi beralasan.

## Bukti pengujian

- **Feature sebelum UAT filter log: 890 tes lulus, 15.766 assertions, tanpa kegagalan.** Semua 100 kelas dibagi tanpa duplikasi ke empat proses: 211/234/176/269 tes. Manifest ada di `storage/logs/revision-feature-shard-*-classes.txt`; hasil akhir ada di `storage/logs/revision-feature-final-*.log`. Setelah temuan pencarian UUID, dua kelas log/audit dijalankan ulang: 14 tes lulus dengan 172 assertions; mencakup pencarian nomor kunjungan/UUID, hasil cetak, ekspor, dan audit bantuan.
- **Frontend: seluruh 370 tes lulus.** Termasuk render koreksi kedatangan yang tertutup di detail dan jam gigi opsional tanpa input kedatangan manual pada form utama.
- **PostgreSQL wajib: 2 tes lulus, 159 assertions**, fallback dinonaktifkan, pada database sintetis `klinik_revision_20261214_test`. Mencakup CRUD/upload/dashboard dan dua proses pendaftaran lintas poli bersamaan. Hanya schema database pengujian khusus tersebut yang direset.
- TypeScript, build produksi, Pint, dan `git diff --check` lulus. Build tidak berarti aplikasi sudah diterapkan ke server.
- Cakupan regresi meliputi kedua jalur pendaftaran/edit, lintas poli aktif/selesai/batal, reservasi mendatang, kedatangan idempotent dan pembatasan poli, koreksi beralasan tanpa mengubah waktu dokter, audit bantuan berkorelasi, penyamaran kredensial dengan fingerprint bukti tetap utuh, agregasi poli bernama sama, ekspor tidak valid, serta pengecualian diagnosis draf/batal.
- Jadwal/kalender diuji untuk delapan event perubahan dan rollback jika recorder gagal. Generator data contoh diuji tepat setelah tengah malam dengan 35 assertions tentang tanggal dan urutan waktu.
- Kegagalan pada putaran sebelumnya ditelusuri dan diperbaiki: ekspektasi lama tentang rujukan lintas poli dan diagnosis draf; tampilan ID audit yang memakai font di luar konvensi; serta direktori Storage::fake bersama antarproses pengujian. Direktori storage dan cache tampilan kini dipisahkan per PID untuk PHPUnit independen, dengan token native ParaTest tetap dipertahankan. Verifikasi bukti klinis tidak dilonggarkan. Seluruh Feature dan frontend dijalankan ulang setelah perbaikan dan hasil akhirnya lulus seperti di atas.

## Batas verifikasi dan penerapan

1. Hambatan awal PostgreSQL diselesaikan dengan mengaktifkan Docker Desktop lokal. Container PostgreSQL pada `127.0.0.1:5433` sehat. `clinic:security-check --json`: semua 14 kontrol yang diperiksa bernilai true; `clinic:audit-database`: tidak ada pelanggaran foreign key. Ini pemeriksaan lokal, bukan verifikasi konfigurasi server produksi.
2. Satu migrasi nullable tanpa backfill sudah diterapkan lokal (batch 19). Jumlah baris pasien, kunjungan, pemeriksaan, dan audit diperiksa sebelum/sesudah dan tidak berubah. Backup sebelum migrasi: `storage/app/private/backups/revision-20261214-before-estimated-arrival.dump` (diabaikan Git), SHA256 `f0328e94449cc7c330fccc1d6fa685834bd0ce4873063fc2f109fe3027fc50c5`. Daftar isi pg_restore terbaca (735 baris), checksum container/salinan lokal sama; ini bukan uji restore penuh. Untuk server, ikuti runbook backup dan migrasi terpisah. Rollback menghapus kolom akan menghilangkan perkiraan jam yang sudah tersimpan; utamakan perbaikan maju jika sudah digunakan.
3. Deduplikasi tetap aturan aplikasi dengan lock pasien, bukan unique constraint basis data. Dua proses PHP terpisah sudah diuji bersamaan pada PostgreSQL; keduanya terbukti menunggu lock pasien melalui pg_stat_activity sebelum lock dilepas: satu created, satu blocked; selesai/batal mengizinkan pendaftaran ulang. Penulisan SQL langsung di luar layanan tetap dapat melewatinya. Jangan menambahkan constraint ke data historis tanpa inventaris konflik dan keputusan pemulihan.
4. UAT browser lokal sekarang telah dilakukan pada alur pendaftaran lintas poli, pendaftaran ulang setelah selesai, reservasi Gigi, laporan berfilter, log aktivitas, pencarian dan tampilan cetak. Native print preview/fisik, ekspor unduhan melalui browser, penerapan server, dan persetujuan operasional klinik belum diverifikasi. Render otomatis tidak menggantikan pemeriksaan tersebut.
5. Audit ini memperbaiki area di atas dan menguji regresinya; bukan jaminan seluruh kemungkinan cacat aplikasi atau kepatuhan operasional sudah tertutup. Retensi, akses log di infrastruktur, pemulihan backup, peninjauan berkala, dan penerapan SOP perlu bukti lingkungan operasional.

## Koreksi data simulasi lokal yang disetujui pengguna

Pengguna mengonfirmasi data simulasi boleh diselaraskan. Penelusuran sumber yang sama menemukan enam kunjungan seeder: ID 4, 5, 6, 19, 20, 21 (`KNJ-KP-20261126-0103/0104/0105` dan `KNJ-KP-20261209-0103/0104/0105`). Hanya `arrived_at` disesuaikan menjadi lima menit sebelum aktivitas klinis pertama pada tanggal yang sama, serta waktu pembaruan model. Waktu selesai, pengesahan, dan hash catatan klinis dibandingkan sebelum/sesudah dan tetap sama. Seeder tidak dijalankan ulang pada basis data aplikasi.

- Salinan nilai sebelum koreksi: `storage/app/private/backups/demo-arrival-before-20261214-151438.json`.
- Enam event `visit.arrival_corrected`, sumber `authorized_demo_timeline_repair`, menyimpan nilai sebelum/sesudah dan alasan. Operasi pemeliharaan tidak mengatasnamakan akun manusia; operator Codex dicatat di metadata.
- Inventaris ulang: 0 kelompok kunjungan aktif ganda; 0 kedatangan setelah pengkajian/pemeriksaan/selesai; 0 tanggal kedatangan berbeda dari tanggal kunjungan; 0 kedatangan untuk tanggal mendatang.
- Pemeriksaan integritas/cakupan ini tidak mengubah bukti klinis atau tanda tangan historis.

## Referensi pemeriksaan

- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html): konteks operator/aksi/hasil, korelasi, perlindungan kredensial, integritas, dan pengujian log.
- [Permenkes 24 Tahun 2022 — JDIH Kemenkes](https://jdih.kemkes.go.id/documents/peraturan-menteri-kesehatan-nomor-24-tahun-2022): rujukan pengelolaan rekam medis, keamanan dan pengaturan akses/SOP. Pemeriksaan kode tidak dianggap sertifikasi kepatuhan.
- [Runbook backup proyek](rme-backup-runbook.md).

## Catatan UAT browser lanjutan

Pada 14 Desember 2026, UAT interaktif berjalan pada server sementara `127.0.0.1:8016` dengan database PostgreSQL sintetis `klinik_revision_20261214_test`. Semua pengujian browser dilakukan pada basis data tersebut; tidak ada data yang dimasukkan ke situs produksi.

- Pendaftaran lintas poli ditolak selama kunjungan hari yang sama masih aktif; pesan mengarahkan petugas menyelesaikan atau membatalkan kunjungan sebelumnya. Pendaftaran ulang pasien dengan kunjungan sebelumnya berstatus selesai berhasil dan memperoleh nomor baru.
- Reservasi Poli Gigi pada 15 Desember dengan perkiraan kedatangan 10:30 berhasil. Antrean tetap menyatakan status reservasi dan menampilkan jam sebagai perkiraan; tidak ada slot/capacity promise. Laporan tanggal 15 Desember menunjukkan tepat satu kunjungan Gigi sesuai data sintetis.
- Koreksi kedatangan diperiksa di detail kunjungan: bagian koreksi tertutup pada awalnya, meminta alasan, membedakan waktu tidak berubah dari waktu berhasil disesuaikan, dan menampilkan waktu lokal WIB. Waktu pemeriksaan/pengesahan tidak diedit.
- Log aktivitas mencatat login/logout dan pendaftaran dengan operator, hasil, nomor kunjungan, poli, ID permintaan, serta waktu WIB. Pencarian berdasarkan nomor kunjungan dan UUID masing-masing menghasilkan satu entri. Permintaan cetak terfilter menampilkan satu entri yang sama dan menyatakan hasil printer tidak dapat diverifikasi aplikasi.
- Pemeriksaan audit bantuan layanan menampilkan keadaan kosong yang benar pada akun/filter tersebut; tidak ada tindakan bantuan klinis yang dibuat hanya demi mengisi log. Alur yang menghasilkan event bantuan tetap bergantung pada peninjauan klinis dan tes fitur terisolasi.
- UAT awal mengungkap 500 pada pencarian nomor kunjungan karena UUID PostgreSQL dibandingkan dengan teks. Perbaikan kompatibilitas pertama membuat browser mengembalikan satu hasil untuk nomor kunjungan dan UUID. Query akhir kemudian dioptimalkan agar perbandingan UUID hanya masuk untuk input UUID valid, sehingga indeks UUID tetap dapat digunakan; versi akhir diverifikasi langsung pada PostgreSQL sintetis dan diulang di browser untuk pencarian nomor kunjungan serta UUID—masing-masing menampilkan satu entri. Tampilan cetak dengan filter nomor kunjungan juga menampilkan satu entri yang sama. Ekspor berbagi query yang sama dan diuji pada tes fitur; file unduhan browser tidak dibuat.

Status saat catatan ini diperbarui: UAT khusus selesai. Pencetakan fisik/native PDF, penerapan server, dan alur bantuan klinis end-to-end belum diuji; hasil lokal tidak menyatakan bahwa server produksi telah diperbarui.
