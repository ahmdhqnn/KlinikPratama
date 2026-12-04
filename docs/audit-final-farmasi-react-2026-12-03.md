# Audit lanjutan Farmasi dan migrasi React — 3 Desember 2026

## Lingkup

Checkout lokal `stagingdeploy`, termasuk pembaruan pengguna untuk draf penyerahan, halaman React/Inertia pengganti Blade, layar cetak, kop surat, dan seluruh regresi Feature. Perubahan pengguna yang sudah ada dipertahankan. Tidak ada penerapan ke server online.

## Penyebab error server lokal

Log lokal pada 3 Desember menunjukkan PostgreSQL menolak pembaruan tabel `farmasi` karena kolom `recipient_name` belum ada. Pemeriksaan `migrate:status` membuktikan `2026_12_03_150000_add_handover_draft_fields_to_farmasi_table` masih **Pending**. Pengujian SQLite yang membuat skema baru tidak membuktikan migrasi telah diterapkan ke database aplikasi yang sedang digunakan.

Cadangan PostgreSQL format custom dibuat sebelum perubahan lokal, pada `storage/app/private/audit-backups/pre-handover-audit-20261203.dump`. Cadangan dipulihkan ke database terpisah `klinik_pratama_audit_restore_20261203_test`; migrasi tersebut berhasil pada salinan terisi dan pemeriksaan keamanan/skema lolos. Migrasi lokal kerja juga sudah diterapkan. Tidak ada penyelesaian penyerahan atau perubahan stok pasien kerja yang dilakukan untuk pengujian.

Pemeriksaan seluruh status migrasi juga menemukan empat migrasi tertinggal: `2026_11_29_090000_prevent_duplicate_active_clinic_names`, `2026_11_29_100000_make_dasar_pemberian_nullable_on_farmasi_mandiris`, `2026_12_01_090000_restore_farmasi_mandiris_retention_trigger`, dan `2026_12_01_091000_widen_obat_stok_to_numeric`. Seluruhnya diuji pada salinan PostgreSQL terisi sebelum diterapkan lokal. Tidak ada migrasi Pending yang tersisa pada database lokal setelahnya; seluruh 14 pemeriksaan keamanan/skema tetap lolos. Migrasi tersebut penting untuk kesesuaian obat langsung, stok pecahan, constraint master poli, dan retensi.

## Error metode tidak didukung (405)

Route penyimpanan dan finalisasi farmasi memakai POST sebagaimana mestinya. Log yang ditemukan membuktikan error skema 500, tetapi tidak membuktikan kejadian 405 pengguna secara langsung. Muat ulang pada alamat aksi POST saja menghasilkan GET yang tidak didukung.

Dua perbaikan dilakukan:

1. Halaman error dari mutasi farmasi tetap mempertahankan status error dan tidak mengulang penyimpanan, tetapi URL halaman Inertia diarahkan ke halaman GET detail farmasi. Dengan demikian refresh tidak mengarah ke aksi `/selesai` yang hanya menerima POST.
2. Setelah tanda tangan pasien sukses, endpoint POST sekarang mengembalikan redirect 303 ke halaman GET selesai yang tidak mengandung token, identitas pasien, atau sesi staf. Halaman sukses dapat dimuat ulang tanpa 405 atau pengiriman ulang tanda tangan. Replay POST tetap ditolak.

Tes inventaris route mengakui halaman selesai ini sebagai halaman publik tanpa data klinis. Endpoint sesi staf, saksi, dan pembatalan tetap memiliki batas peran.

## Persistensi dan keamanan draf browser

Penyimpanan server sebelum membuka telaah dan field catatan terpadu dipertahankan. Audit menemukan kunci sessionStorage sebelumnya hanya menggunakan ID kunjungan. Kunci sekarang juga memakai ID akun, sehingga akun lain pada browser yang sama tidak memulihkan draf tersebut. Salinan draf memiliki batas umur 15 menit dan harus cocok dengan keadaan data server; salinan yang kedaluwarsa atau tertinggal dari server ditolak. Tanda pengenal resep mencakup ID obat dan aturan pakai, selain jumlah dan penanda resep luar.

Perubahan ini tidak memberi hak klinis melalui storage browser. Semua mutasi tetap divalidasi oleh server, termasuk poli, kualifikasi apoteker, telaah terbaru, jumlah resep, batch/stok, dan finalisasi yang idempotent.

## Pemeriksaan sebelum pembaruan server

`clinic:security-check` kini juga menguji lima kolom draf farmasi. Sebelumnya 13 guard dapat lolos walaupun migrasi draf belum diterapkan. Kini ada 14 pemeriksaan dasar dan perintah gagal bila skema draf belum lengkap.

PHPUnit disetel dengan `defaultTestSuite="Feature"`, sesuai maksud konfigurasi sebelumnya. Integrasi PostgreSQL tetap dijalankan secara eksplisit dan hanya pada database dengan akhiran `_test`. Mode audit `DB_TEST_REQUIRE_POSTGRES=true` menolak fallback SQLite sehingga hasil integrasi tidak dapat disalahartikan sebagai pengujian PostgreSQL.

Sebelum membuka kembali layanan pada server, sertakan seluruh file baru dalam commit, terutama migrasi dan halaman React/PDF baru. Terapkan migrasi terkontrol dengan cadangan database server, bangun aset, bersihkan cache aplikasi sesuai prosedur deployment, lalu jalankan `php artisan migrate:status` dan `php artisan clinic:security-check --json`. File migrasi di checkout lokal masih harus ikut dikirim; menarik kode PHP tanpa migrasi skema dapat mengulang error yang sama.

## Pengujian browser

Browser Edge diuji pada aplikasi localhost terpisah dengan SQLite audit, akun apoteker sintetis, dan pasien sintetis. Database kerja tidak dipakai untuk transaksi uji. Skenario berhasil:

- Masuk sebagai apoteker terverifikasi dan membuka resep luar sintetis.
- Mengubah nama penerima dan hubungan, mencentang verifikasi serta konseling, lalu mengisi catatan terpadu.
- Menyimpan rencana dan berpindah ke Telaah Resep.
- Menyimpan telaah administratif, farmasetik, dan klinis, lalu kembali ke penyerahan.
- Memastikan semua field sebelumnya tetap utuh dan telaah disetujui masih berlaku.
- Menyelesaikan layanan, kembali ke daftar, membuka riwayat final, dan memuat ulang halaman tanpa 405.
- Catatan riwayat sama dengan input; konsol browser tidak mencatat error selama skenario.
- Membuka cetak resep luar, memeriksa kop dan informasi kunjungan/poli, lalu kembali ke detail layanan. Pada tema gelap, computed background kertas tetap `rgb(255, 255, 255)` dan teks `rgb(0, 0, 0)`; tampilan juga diperiksa melalui screenshot. Tidak ada pencetakan fisik yang dilakukan.

## Hasil pemeriksaan otomatis

- TypeScript dan build produksi terbaru: lulus.
- Frontend render dan keamanan sesi terbaru: **328/328 lulus**.
- Backend terarah untuk Farmasi, error page, tanda tangan, keamanan, dan inventaris akses: **56/56 lulus**, 783 assertion.
- Putaran awal seluruh Feature: 668/670 lulus; dua ekspektasi lama terkait respons tanda tangan dan inventaris route baru sudah disesuaikan dan tercakup uji ulang terarah.
- Restore cadangan PostgreSQL dan migrasi salinan terisi: berhasil; seluruh 14 pemeriksaan dasar keamanan/skema lolos.
- Integrasi PostgreSQL sungguhan pada `klinik_pratama_audit_20261203_test`, dengan fallback SQLite dilarang: **1/1 lulus**, 118 assertion.
- Putaran backend lengkap terakhir melalui `php artisan test --compact`: **672/672 lulus**, **11.843 assertion**, sekitar 7 menit 27 detik. Seluruh kegagalan dari putaran awal sudah terselesaikan.
- `vendor/bin/pint --dirty --test` dan `git diff --check`: lulus. Peringatan normalisasi CRLF dari Git bukan kegagalan whitespace diff.
- Health check dan halaman GET selesai tanda tangan pada aplikasi lokal kerja: HTTP 200. Pemeriksaan akhir database lokal: tidak ada migrasi Pending dan seluruh 14 guard/skema lolos.

Hasil lokal tidak merupakan jaminan nihil bug pada setiap kondisi atau bukti deployment server. Cetak fisik, QR ponsel/jaringan klinik, konfigurasi produksi, dan penerimaan SOP operasional tetap memiliki lingkungan verifikasi tersendiri.
