# Eksekusi audit Klinik Pratama — 6 Desember 2026

Sumber: [audit_report.md](audit_report.md) dan `UC_PER018_Laporan_Rincian_Persediaan (2).xlsx` yang diberikan pengguna. Perubahan masih lokal dan belum di-commit/deploy. Status di bawah membedakan implementasi kode, pengujian, dan penerapan database.

## Katalog klinis 190 item

- Data sumber telah disalin apa adanya ke `database/data/katalog-klinis-190.json`, disertai SHA-256 berkas sumber: 164 Obat dan 26 BHP. Nama/varian yang dicurigai mirip tetap terpisah; termasuk TENSOCREPE dan ZEGREN/ZERGEN.
- `ClinicalMedicineCatalogSeeder` bersifat idempoten. Nama yang sudah ada, termasuk arsip, digunakan kembali tanpa menimpa metadata/stok. Benturan kode dengan nama berbeda membatalkan seluruh transaksi. Perubahan dicatat dengan hash sumber pada audit CLI.
- Lampiran hanya berisi nomor dan nama. Item baru dimasukkan **nonaktif**, stok/minimum nol, satuan dan kandungan kosong; konversi 1 merupakan placeholder struktur, bukan hasil verifikasi kemasan. Farmasi perlu memverifikasi satuan, konversi, kandungan, kekuatan/rute serta varian meragukan sebelum mengaktifkannya.
- Katalog demo dalam seeder lokal/testing dan `KemenparPreReleaseSeeder` tetap terpisah. Menjalankan seeder demo bukan cara memasukkan katalog klinis ke database layanan.
- Pilihan resep dan stok dokter menyaring penanda poli eksplisit pada nama (`(gigi)`, akhiran `GIGI`, `(umum)`, akhiran `umum`); item tanpa penanda tetap bersama. Backend juga menolak pemilihan ID obat bertanda poli lain.
- Nama dinormalisasi terhadap kapitalisasi dan spasi. Form, impor, dan indeks unik database melindungi keunikan; kode/nama dalam arsip tetap diperhitungkan. Penghapusan ditolak bila ada stok, resep termasuk entri dibatalkan, atau riwayat persediaan/BHP. Nonaktifkan item yang sudah digunakan.

## Pengaturan akses dan tanda tangan

Semua pengaturan tersimpan di konfigurasi `clinical_workflow` yang sudah ada. Perubahan oleh Admin memakai pencatatan audit pengaturan yang sudah tersedia. Default mempertahankan pembatasan lama.

| Pengaturan | Pilihan dan batas akses |
| --- | --- |
| Master Obat & BHP | Hanya Admin; apoteker dengan kredensial SIP/STR terverifikasi dan masih berlaku; atau semua akun Farmasi aktif. Sidebar mengikuti izin backend. |
| Tanda tangan tindakan | `patient_qr`, `nurse_device`, `keduanya`. Dua pilihan terakhir mengaktifkan kanvas pada perangkat Perawat. Alur QR dan tombol dokter tetap tersedia sesuai ketentuan eksplisit dalam audit. |
| Kepesertaan | Pendaftaran dapat tambah/perbarui/impor bila diaktifkan. `verified_by` dan audit mengikuti mekanisme registry yang sudah ada. Hapus tetap Admin. |
| Jadwal praktik | Admin saja; ditambah Pendaftaran; ditambah Perawat sesuai poli; atau keduanya. Pengecualian dokter mengikuti pembatasan poli. Hari libur global tetap Admin karena berdampak pada seluruh poli. |
| General Consent | Perawat sesuai poli dapat melengkapi persetujuan tatap muka yang belum tercatat bila diaktifkan; perubahan keputusan yang sudah ada tetap melalui Pendaftaran/Admin. Unggah bukti melalui akun Perawat tetap ditolak. |

Pasien dapat membaca tujuh poin penjelasan dokter dan menandatangani pada kanvas perangkat Perawat tanpa QR/kode. Perawat wajib mengonfirmasi saksi dan identitas. Validasi sesi/rencana, status, kedaluwarsa, pembatasan poli, pengambilan tanda tangan, pencatatan saksi, dan arsip PDF dengan SHA-256 memakai alur yang sama dalam satu transaksi. Pengulangan submit tidak membuat bukti ganda. Tautan sesi tersedia dari antrean/halaman tindakan Perawat.

Usulan **opsional** Dokter mengelola master tindakan dan template surat belum diaktifkan/diimplementasikan; kewenangan tersebut tetap Admin.

## Perbaikan temuan bug

| Bagian audit | Implementasi |
| --- | --- |
| A1–A2: pencarian dan stok | Kolom `kandungan`; stok habis memakai scope batch layak pakai yang sama dengan FEFO (`tersedia`, stok positif, ED setelah hari ini, sesuai depo). |
| A3: keputusan telaah | Dropdown dihapus. Server menentukan `follow_up` setelah penyerahan, `hold` jika klarifikasi menunggu, dan `approved` setelah ketiga telaah wajib terpenuhi. Catatan tetap wajib untuk hold/follow-up. |
| A4: stok rendah | Filter dan statistik Master Obat memakai `lowUsableStock()`. |
| B1–B2: pratinjau | Komponen pratinjau dipakai pada dokumen pasien, lampiran kunjungan, dan bukti consent. Berkas diverifikasi sebelum dikirim. Respons inline PDF/gambar dibatasi SAMEORIGIN dan `frame-ancestors 'self'`; respons lain tetap DENY. Unduh tetap tersedia. |
| B3: akses dan navigasi | Pembukaan lampiran/surat mengikuti policy klinis untuk dokter penerima rujukan. Cetak resep luar Admin diberi pengecualian hanya pada rute proyeksi farmasi; penerbitan surat tetap dokter penanggung jawab. Kembali dari cetak surat dengan `asal=pemeriksaan` menuju pemeriksaan. Policy dokumen pasien yang sudah menggunakan lingkup pasien tetap dipertahankan. |
| B4: error unggah/pratinjau | Pratinjau menampilkan pesan kegagalan integritas 409 serta kegagalan akses/pemuatan. Batas panjang penerbit disamakan 150 karakter. |
| C1–C2: RME dokter | TTV ulang muncul dalam ringkasan dokter/versi/cetak dan form Addendum. Ringkasan dokter Poli Gigi beserta klarifikasi Perawat tampil. Rincian keluhan/nyeri dicetak di Subjektif; observasi/pengukuran di Objektif. |
| C3: kelengkapan cetak | Permukaan tindakan, pemakaian BHP dari mutasi aktual, catatan/resep luar dan override alergi, daftar surat/rujukan/dokumen kunjungan, lingkar perut, kategori IMT, konfirmasi riwayat, SIP/STR dan tanda tangan Perawat ditambahkan. Snapshot final baru menyimpan metadata dokter, permukaan tindakan, serta catatan resep/override. |
| C4: duplikasi dan tombol | Baris kebiasaan gigi yang berulang dihapus, label dampak nyeri disamakan, risiko jatuh ditampilkan manusiawi. Cetak halaman memilih kunjungan final terverifikasi meski ada draf/batal. Tautan RME pada bantuan Admin disembunyikan. Kota tidak di-hardcode pada tanggal surat, nama klinik mengikuti profil, resep luar memakai arsip tanda tangan pemeriksaan. |
| D1–D2: popup | Pembatalan kunjungan mengirim alasan. Panjang alasan dapat mengikuti endpoint; pembatalan sesi tanda tangan meminta minimal 10 karakter, aksi lain mempertahankan batasnya. |
| D3: duplikasi transaksi | Penambahan obat klinik yang sama dalam resep dan tindakan yang sama pada lokasi gigi yang sama ditolak di dalam transaksi terkunci. Registrasi manual tanpa NIK memeriksa kombinasi nama ternormalisasi, tanggal lahir, dan jenis kelamin, termasuk arsip. |

Data yang tidak pernah masuk snapshot final lama tidak direkayasa atau dimasukkan ulang ke hash historis. Misalnya catatan resep lama yang tidak tersimpan dalam snapshot perlu ditangani melalui proses koreksi yang sah. Tanda tangan historis yang tidak mempunyai arsip tidak diganti diam-diam dengan tanda tangan profil saat ini.

## Verifikasi

- Suite backend lengkap dijalankan: 684 kasus, 680 lulus pada putaran pertama. Empat kasus yang tersisa ditangani melalui pembaruan akses jadwal dan fixture policy, bukti tanda tangan final, serta ekspektasi antrean yang sudah memasukkan draf hari sebelumnya. Logika hitungan antrean tidak diubah.
- Pemeriksaan ulang setelah koreksi: **88/88 kasus, 1.971 assertion lulus**, mencakup seluruh empat kasus tersebut dan alur consent, tanda tangan, lampiran, surat, role, jadwal, serta katalog.
- Regresi katalog/DB/duplikasi: **17/17 lulus**. Pemeriksaan tambahan terakhir setelah penambahan metadata dokumen RME Perawat: **7/7 lulus, 107 assertion**. Metadata surat/rujukan dapat tercetak pada RME Perawat tanpa memberikan tautan cetak surat yang tidak berwenang.
- Frontend: **328/328 lulus** pada suite lengkap; **39/39 kasus terkait lulus** pada pemeriksaan ulang; dua kasus render RME (termasuk regresi baru) juga lulus. Rincian nyeri dicetak pada Subjektif, TTV ulang/mukosa pada Objektif, dan catatan resep/override/BHP/permukaan/dokumen muncul pada cetak.
- TypeScript dan build produksi terakhir lulus. Pint serta `git diff --check` lulus.
- PostgreSQL: backup native berhasil dipulihkan ke database audit terpisah. Migrasi, seeder dan penolakan nama duplikat oleh indeks unik berhasil pada salinan tersebut, sebelum diterapkan ke database lokal.
- Sesudah penerapan: tidak ada migrasi Pending dan **14/14 kontrol `clinic:security-check --json` lulus**.
- Pengujian browser: aplikasi build produksi dan layar login sintetis sempat terlihat. Koneksi kontrol browser terputus sebelum alur sesudah login terverifikasi; tampilan pengaturan, kanvas, responsif, dan cetak fisik belum dinyatakan lulus.

Suite backend lengkap tidak diulang lagi setelah koreksi terakhir; seluruh kasus yang gagal dan bagian yang berubah sudah diperiksa ulang melalui pengujian terarah di atas. Log teknis lokal berada dalam `tmp/audit-*.log` (diabaikan Git).

## Penerapan PostgreSQL lokal

Pada pemeriksaan awal, PostgreSQL `127.0.0.1:5433` belum aktif. Pemeriksaan ulang menemukan layanan sudah tersedia pada container `klinikpratama-postgres-1`; pekerjaan database kemudian dilanjutkan.

Checkpoint native dibuat sebelum perubahan:

- Backup: `storage/app/private/audit-backups/pre-catalog-20261206-7658f0c4.dump`.
- SHA-256: `B3382303A45D60A20FEF5A3A5B07984D64EFBA5DC0941A4D4A4C48459B044C4B`.
- Backup berhasil dipulihkan ke database audit terpisah. Migrasi dan impor diuji pada salinan berisi data; database audit dan dump sementara di container sudah dibersihkan setelah berhasil. Backup lokal tetap disimpan.
- `clinic:backup --local-only` belum berhasil pada konfigurasi CLI saat ini; checkpoint ini adalah dump native PostgreSQL, bukan bukti backup terenkripsi/off-site atau kesiapan backup operasional.

Migrasi `2026_12_06_141000_add_normalized_name_to_obat_table.php` dan `ClinicalMedicineCatalogSeeder` kemudian diterapkan ke `klinik_pratama` dalam transaksi dengan pemeriksaan pelestarian data:

| Pemeriksaan | Hasil |
| --- | --- |
| Item katalog sebelum | 12; seluruh atribut selain kunci normalisasi baru tetap utuh |
| Item baru | 190, terdiri atas 164 Obat dan 26 BHP |
| Total katalog sesudah | 202 |
| Status item baru | Nonaktif, stok nol, metadata kemasan belum diverifikasi |
| Jumlah stok lama | Tetap |
| Pasien/kunjungan/akun | Tetap; tidak ada transaksi pelayanan yang diubah |
| Migrasi tertunda | Tidak ada |

`.env` layanan tidak diubah dan pilihan akses tambahan tidak diaktifkan otomatis. Dua seeder demo tidak dijalankan ulang. Migrasi menolak nama lama yang duplikat dan menyebut ID yang perlu ditinjau; tidak ada penggabungan item klinis otomatis.

Farmasi masih perlu memverifikasi metadata katalog dan varian meragukan sebelum aktivasi. Perubahan belum di-commit atau di-deploy ke server. Penerimaan SOP, backup operasional, perangkat pasien/Perawat, dan cetak fisik memerlukan pemeriksaan di lingkungan penggunaan.

## Pemeriksaan menu Farmasi sebelum push

Bug terkonfirmasi: ketika `canManageMedicines` aktif, grup katalog disisipkan sebelum seluruh menu sehingga Dasbor tidak lagi paling atas. Katalog sekarang berada di grup **Pengelolaan obat**, menggunakan label **Master obat & BHP** yang sama dengan Admin. Akses katalog tetap mengikuti izin dari backend; nilai `false` atau izin yang tidak tersedia menyembunyikan tautan tersebut. Sidebar desktop, sidebar mobile, breadcrumb, dan pencarian menu menggunakan daftar grup bersama.

Pemeriksaan terkait mencakup lima role aktif, Dokter/Perawat pada Umum dan Gigi, urutan Dasbor, tujuan duplikat, penanda halaman aktif, URL dengan query/trailing slash, breadcrumb, profil, dan pembatasan akses langsung. Tidak ditemukan bug navigasi serupa tambahan pada lingkup ini.

- Render navigasi: 45 tes lulus; setiap tujuan menu diperiksa penanda aktifnya, termasuk tiga kondisi izin katalog Farmasi.
- Suite frontend lengkap (`npm run test:frontend`): 332/332 tes lulus.
- Smoke HTTP pada SQLite terpisah: 63 pasangan role/tujuan menu, diperluas menjadi 86 permintaan dengan kedua poli; seluruhnya HTTP 200 menggunakan akun sintetis dengan penugasan aktif. Katalog diaktifkan hanya pada fixture pengujian. Tidak ada perubahan pengaturan database operasional.
- Backend akses/profil/laporan/jadwal/regresi audit: 30 tes, 545 assertion lulus.
- Backend akses klinis dua poli dan Pendaftaran: 24 tes, 599 assertion lulus.
- TypeScript, build produksi, dan `git diff --check`: lulus.

Pemeriksaan ini tidak menjalankan ulang seluruh suite backend dan tidak membuktikan interaksi browser/perangkat atau konfigurasi server tujuan. Belum dilakukan commit, push, atau deploy.
