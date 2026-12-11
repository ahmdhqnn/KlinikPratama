# Audit navigasi pekerjaan layanan — 11 Desember 2026

## Aturan alur yang dipakai

- Formulir yang masih berupa draf atau memerlukan tindakan lanjutan kembali ke detail tugas melalui redirect GET setelah POST.
- Setelah tugas selesai, petugas kembali ke daftar kerja perannya. Dokumen cetak dibuka lewat aksi terpisah pada daftar atau detail.
- Jika satu kunjungan memiliki beberapa tindakan, penyelesaian satu tindakan tetap membuka detail sampai tidak ada tindakan perawat yang menunggu.

## Penelusuran dan hasil

| Layanan | Alur yang diperiksa | Hasil |
| --- | --- | --- |
| Pendaftaran | Pendaftaran pasien baru/lama dan rujukan internal | POST memakai redirect GET. Pendaftaran biasa kembali ke daftar kunjungan per poli pada tanggal hari ini; rujukan internal membuka detail kunjungan tujuan untuk tindak lanjut. |
| Pengkajian perawat | Mulai, simpan draf, kirim, revisi, cetak | Draf dan revisi membuka detail; pengkajian baru yang dikirim kembali ke antrean pengkajian. Cetak tetap aksi tersendiri. |
| Pemeriksaan dokter | Mulai, simpan bagian, tanda tangan/finalisasi | Simpan bagian memakai redirect GET ke detail; finalisasi kembali ke daftar pemeriksaan. Aksi draf dan finalisasi tersedia pada bar tetap. |
| Tindakan perawat | Mulai, simpan, selesaikan tiap tindakan | Mulai dan simpan membuka detail. Selesai membuka detail jika status masih `tindakan`, lalu kembali ke daftar ketika alur maju ke farmasi atau selesai. |
| Farmasi resep kunjungan | Simpan telaah dan penyerahan, selesai | Draf/telaah tetap pada detail. Selesai kembali ke daftar penyerahan. Resep luar dan dokumen cetak tersedia sebagai aksi terpisah. |
| Farmasi obat langsung | Minta/verifikasi, serahkan, bukti cetak | Setelah serah terima kembali ke daftar pemberian obat langsung. Bukti cetak tetap tersedia pada daftar dan riwayat. |
| Persetujuan umum dan tindakan | Simpan keputusan dan sesi tanda tangan | Keputusan biasa memakai redirect GET ke konteks asal. Sesi tanda tangan membuka halaman tanda tangan khusus saat dibutuhkan. |
| Persuratan | Terbitkan surat dari profil atau daftar persuratan | Setelah terbit, kembali ke bagian Surat medis profil bila berasal dari profil, atau ke daftar Persuratan bila berasal dari modul itu. Cetak adalah aksi lanjutan. |
| Pelepasan informasi | Catat permintaan, keputusan, dan penyerahan | POST kembali ke detail register kunjungan melalui redirect GET agar petugas dapat melanjutkan tahapan berikutnya. |
| Profil pasien | Menu klinis, administratif, dokumen | Riwayat kunjungan memakai kolom kunjungan; bagian layanan menampilkan ringkasan catatan terkait. Persetujuan dan pelepasan dibatasi ke kunjungan terbaru untuk memulai pekerjaan serta kunjungan dengan catatan terkait. Dokumen pasien tetap daftar dokumen tersendiri. |

Pemeriksaan ini berasal dari rute, controller, dan komponen React lokal. Pengujian otomatis tidak menggantikan UAT navigasi dengan akun nyata dan data klinik pada server sasaran.

## Penyelarasan profil pasien

Menu **Rekam medis lengkap** tersedia bagi dokter/perawat yang memiliki akses. Menu spesifik memakai tabel catatan tersendiri; nomor kunjungan menjadi konteks sumber, bukan isi utama tabel. Halaman tetap dikelompokkan per kunjungan (maksimal 10 kunjungan per halaman), dengan setiap item catatan tampil sebagai baris tersendiri.

| Menu | Isi utama dan aksi |
| --- | --- |
| Informasi / Riwayat kunjungan / Kontrol | Identitas dan konteks kunjungan, jadwal, jenis layanan, status, serta detail kunjungan sesuai peran. |
| Catatan medis | Catatan pemeriksaan, status final/draf, anamnesis, tanggal/dokter; buka bagian catatan atau rekam medis lengkap. |
| Pengkajian awal | Dokumen pengkajian, status, keluhan, tanggal/perawat; buka dokumen pengkajian dengan fasilitas cetak atau RME lengkap. Dokter memperoleh akses baca dokumen tanpa akses formulir kerja perawat. |
| Odontogram | Baris per gigi/permukaan, temuan, catatan dan pencatat; buka bagian odontogram atau RME lengkap. |
| Penunjang dan lampiran | Baris hasil laboratorium/radiologi/pemeriksaan cepat atau berkas lampiran; buka hasil, lihat/unduh lampiran, atau RME lengkap. |
| Tindakan | Nama tindakan, status pelaksanaan, kode, gigi, hasil/catatan dan pelaksana; buka bagian tindakan atau RME lengkap. |
| Resep dan penyerahan obat | Nama obat, jenis resep, jumlah/aturan pakai dan konteks penyelesaian farmasi; dokter/perawat membuka bagian resep, farmasi membuka layanan/penyerahan sesuai status. |
| Pemberian obat langsung | Tetap menggunakan tabel khusus obat, jumlah, aturan pakai, verifikasi, petugas dan bukti penyerahan yang tersedia sebelumnya. |
| Persetujuan dan penolakan | Persetujuan umum atau tindakan, keputusan terbaru dan bukti yang dapat dibuka sesuai peran. |
| Surat medis | Nomor, jenis dan tanggal surat; aksi lihat/cetak per surat. Penerbitan tersedia hanya pada kunjungan final yang memenuhi syarat. |
| Rujukan | Tujuan/nomor surat, jenis internal/eksternal, status tindak lanjut; cetak atau penjadwalan sesuai peran dan poli. |
| Pelepasan informasi | Satu baris per permintaan dengan status versi terakhir, tujuan, tanggal dan petugas; buka register untuk riwayat serta tindak lanjut. |
| Dokumen pasien | Tabel dokumen, kategori, penerbit, pengunggah serta pratinjau/unduh/arsip sesuai izin. |

Audit izin mencakup middleware layanan, daftar rute dokter, pembatasan poli perawat, hubungan kunjungan dokter/rujukan, serta akses register pelepasan. Register dokter dibatasi pada kunjungan yang ditanganinya; pendaftaran dibatasi pada poli penugasannya, termasuk akses langsung GET dan POST. Tautan pengkajian dari profil kembali ke bagian Pengkajian awal pada profil yang sama.

## Pendalaman profil: layar detail spesifik

Tautan bagian RME pada lima menu klinis di atas telah diganti dengan layar detail tersendiri pada `pasien/{pasien}/catatan/{section}/{visit}`. Rekam medis lengkap tetap tersedia sebagai akses menyeluruh. Tiap detail mempunyai identitas kunjungan, status verifikasi, tombol kembali ke menu asal, dan cetak bagian catatan setelah pemeriksaan final terverifikasi.

| Menu | Sumber dan isi detail |
| --- | --- |
| Catatan medis | Pemeriksaan dokter, narasi klinis, diagnosis, rencana, tanda tangan dan riwayat perubahan catatan. |
| Odontogram | Temuan per gigi/permukaan, rincian, catatan dan ringkasan odontogram. Riwayat versi dan entri dibatalkan dapat dibuka tersendiri. |
| Penunjang dan lampiran | Hasil pemeriksaan penunjang, lampiran klinis dan arsipnya, serta dokumen pendukung yang ditautkan ke kunjungan. Tambah dokumen memakai modal yang sudah ada dengan kunjungan terpilih otomatis. Dokumen identitas tetap di Dokumen pasien. |
| Tindakan | Rencana tindakan, status/hasil pelaksanaan perawat, bahan medis yang digunakan, riwayat versi dan pembatalan. |
| Resep dan penyerahan obat | Resep klinik/luar, jumlah diresepkan, aturan pakai, catatan; penyerahan aktual, jumlah diberikan, penerima/verifikasi, petugas, waktu dan konseling; riwayat versi dan pembatalan. |

Menu pengkajian awal tetap membuka dokumen pengkajian yang spesifik. Surat, persetujuan, rujukan, pemberian obat langsung, pelepasan informasi dan dokumen pasien memakai dokumen/detail modul masing-masing sesuai izin. Profil tidak memberikan akses klinis baru kepada peran administratif.

Catatan final memakai snapshot versi terverifikasi, termasuk daftar ringkas pada profil, sehingga perubahan pada tabel proyeksi tidak mengganti isi final. Kegagalan verifikasi memblokir penyajian isi klinis final dan cetak. Data penyerahan farmasi tetap dibaca dari sumber penyerahan aktual, terpisah dari jumlah pada resep. Entri yang seluruhnya dibatalkan tetap dapat ditemukan melalui menu spesifik. Dokumen yang belum ditautkan ke kunjungan tetap tersedia melalui arsip Dokumen pasien; hasil pemeriksaan yang belum dicatat tidak dibuat otomatis.

Pembatasan akses diperiksa kembali di server: kecocokan pasien dan kunjungan, lingkup poli/peran, bagian yang diizinkan, serta izin pratinjau/unduh dokumen. Pengujian memakai data sintetis terisolasi; perubahan ini tidak memerlukan migrasi atau koreksi rekam pasien.

### Bukti verifikasi lokal

- Regresi penuh suite Feature: 833 tes lulus, 14.927 assertions (SQLite in-memory, sekitar 10 menit 16 detik). Suite integrasi PostgreSQL terpisah tidak dijalankan pada verifikasi ini.
- 354 tes frontend/session lulus, termasuk render kelima detail dengan konten khusus serta navigasi kembali ke profil.
- 41 tes backend terkait lulus (1.006 assertions): profil, dokumen pasien, RME admin, versi catatan, batas akses dua poli/peran, dan verifikasi dokumen medis.
- Pengujian ulang setelah pemisahan kategori dokumen: 17 tes profil/dokumen lulus (535 assertions), termasuk memastikan dokumen identitas tidak muncul sebagai hasil penunjang.
- Pemeriksaan TypeScript, build produksi Vite, dan `git diff --check` lulus. Build dijalankan ulang dengan izin setelah sandbox menolak file sementara Vite. Peringatan normalisasi CRLF Git tidak menunjukkan kesalahan whitespace.
- Browser lokal: alur profil → daftar resep → layar detail resep → kembali ke daftar resep berhasil. Catatan belum final menonaktifkan cetak. Pada pemeriksaan lanjutan, catatan medis final dan detail tindakan berhasil dibuka; kembali dari catatan medis mengarah ke menu yang sama. Menu penunjang tanpa hasil menampilkan keadaan kosong yang spesifik.
- Dokter berhasil membuka dokumen pengkajian dari tabel Pengkajian awal, lalu kembali ke menu Pengkajian awal. Pengujian ini baca-saja pada sesi dokter yang tersedia.
- Preview cetak native Edge untuk catatan medis final berhasil menampilkan dua halaman; halaman awal dan lanjutan diperiksa tanpa menyimpan PDF atau mengirim pekerjaan ke printer. Pengujian ini hanya membuktikan contoh dokumen tersebut, bukan seluruh variasi isi klinis.
- Pada jendela Edge berukuran 502 × 506 piksel, tombol detail catatan membungkus ke baris berikutnya dan aksi kembali dapat digunakan. Ini pemeriksaan jendela sempit, bukan emulasi perangkat seluler.
- UAT seluruh peran pada browser serta deployment server belum dilakukan. Pengujian render otomatis tetap dibedakan dari hasil browser dan preview cetak native.

## Revisi format dokumen profil setelah tinjauan pengguna

Tinjauan pengguna menemukan bahwa lima layar detail masih menggunakan tata letak komponen RME umum: kertas melebar, kop disembunyikan pada layar, dan keadaan kosong berbentuk komponen aplikasi ikut berada pada isi dokumen. Implementasi tersebut telah diganti dengan templat dokumen klinis tersendiri. Sumber data final tetap versi terverifikasi; istilah snapshot pada sumber data tidak berarti tangkapan layar.

- Kelima dokumen memakai kop `ClinicalDocumentHeader` yang sama dengan pengkajian/surat lain, lebar pratinjau A4 210 mm, judul spesifik, identitas pasien dan pelayanan, SIP dokter jika tersedia, status draf/verifikasi, pengesahan pemeriksaan dan catatan kerahasiaan.
- Resep memakai susunan R/ per obat dan S. aturan pakai. Jumlah resep tetap dipisahkan dari realisasi farmasi. Penyerahan, penerima, waktu, apoteker dan konseling tampil sebagai tabel catatan pelayanan, bukan pengesahan baru oleh dokter.
- Pemeriksaan memakai tabel anamnesis, pemeriksaan, diagnosis dan rencana. Peta/anotasi menjadi figur dokumen dengan tabel temuan; kontrol pemilihan lokasi dan tab aplikasi tidak dicetak. Kolom pemeriksaan gigi khusus hanya muncul pada konteks Poli Gigi.
- Odontogram memakai peta FDI dan tabel temuan per gigi. Tindakan memakai tabel rencana, realisasi pelaksana/hasil, serta bahan medis. Penunjang memakai tabel hasil dan register lampiran/dokumen terkait.
- Riwayat versi, pembatalan dan aksi berkas ditempatkan di luar kertas dokumen. Pratinjau/unduh lampiran tetap tersedia. Register dokumen pendukung yang tercetak merupakan daftar berkas, bukan penggabungan isi PDF/gambar ke dokumen klinis.
- Audit ulang menu memastikan informasi/kunjungan/kontrol mengikuti data operasional; pengkajian, catatan, odontogram, penunjang, tindakan, resep, obat langsung, persetujuan, surat, rujukan, pelepasan dan arsip tetap memakai isi serta aksi sesuai menu. Ikon dokumen spesifik dibedakan dari ikon RME lengkap.

Verifikasi revisi: 13 tes backend profil lulus (419 assertions), Pint dan pemeriksaan whitespace lulus. Browser lokal memperlihatkan kop dan format R/ pada resep draf, tombol cetak nonaktif, serta dokumen pemeriksaan final dengan tabel identitas dan kop. Pratinjau native Edge telah dibuka dan dibatalkan tanpa menyimpan PDF/mengirim ke printer; pemeriksaan itu juga dipakai menemukan dan memperbaiki komponen peta tubuh yang sebelumnya masih membawa antarmuka aplikasi. Bukti ini menggantikan desain layar detail pada tahap audit sebelumnya.

Verifikasi akhir revisi: **355 tes frontend/session lulus, 0 gagal**; lima tes terfokus profil/dokumen juga lulus. Pemeriksaan TypeScript, build produksi terakhir (Vite, 7,85 detik), Pint dan `git diff --check` lulus. Setelah koreksi peta, figur anotasi dan tabel temuannya diperiksa kembali pada layar browser; pratinjau cetak native sebelumnya tetap dibedakan dari verifikasi layar versi akhir. Regresi backend penuh 833 tes pada tahap sebelumnya tidak dijalankan ulang; perubahan backend revisi ini hanya meneruskan SIP/STR dokter yang sudah tersedia pada sumber terotorisasi, dengan 13 tes profil dijalankan ulang. UAT semua variasi cetak/peran dan deployment server belum dilakukan.

## Penyelarasan pemeriksaan dokter dan layar cetak

- Aksi `Simpan draf` dan `Selesai pemeriksaan` di halaman dokter mendapat ruang bawah dan pemisah visual seperti pola perawat. Tombol draf memakai ikon simpan yang sama; alur simpan dan pengesahan tidak berubah.
- Isian temuan fisik tidak menampilkan galat merah saat dokter baru memilih lokasi atau mulai mengisi. Validasi muncul setelah mencoba menambahkan temuan yang belum lengkap. Status temuan tertunda tetap terlihat agar draf tidak terlewat.
- Kontrol mata login memakai komponen kata sandi bersama, satu tombol berlabel aksesibel. Tombol tetap ada saat tipe input berganti dan native reveal Edge disembunyikan untuk seluruh input password.
- Kop seluruh dokumen klinis memakai `ClinicalDocumentHeader` tanpa alamat situs. Footer bersama dipakai pengkajian, detail klinis profil, RME, persuratan, persetujuan umum, bukti obat langsung, serta laporan dan log dengan teks yang sesuai jenisnya. Tidak semua dokumen diberi tanda tangan: hanya catatan yang punya pengesahan memakai blok tanda tangan; surat tetap mengikuti dokter penerbit, RME menampilkan perawat dan dokter sesuai catatan yang ada.
- Tabel RME dan pengkajian memakai ketebalan garis bagian yang sama dengan isi tabel. Tanda tangan RME ditempatkan setelah seluruh bagian klinis, dua kolom seperti pengkajian awal, dipisahkan dari konten. Footer RME memuat nomor kunjungan dan waktu cetak lokal saat tombol cetak ditekan.
- Pratinjau tiket antrean menggunakan kertas dokumen berlebar A4 dengan tiket 80 mm di tengah; ukuran konten cetak tetap 80 mm. Pratinjau etiket farmasi memakai kertas putih proporsional dalam dialog dan label 80 mm di tengah. Format fisik etiket saat dicetak tetap kecil sesuai fungsi etiket.

Pemeriksaan lokal revisi ini mencakup render lima jenis dokumen klinis, surat/resep luar, bukti farmasi, tiket, dokumen pengkajian, RME, serta validasi form dan login. Pratinjau native Edge untuk RME final satu kunjungan memperlihatkan kop tanpa URL situs, dua tanda tangan, dan footer kunjungan pada halaman akhir; pratinjau dibatalkan tanpa mencetak atau menyimpan PDF. Semua variasi dokumen dan perangkat cetak fisik belum diuji melalui browser.

Verifikasi terakhir: **356 tes frontend/session lulus, 0 gagal**; pemeriksaan TypeScript, build Vite, dan `git diff --check` lulus. Perubahan ini hanya frontend/CSS dan dokumentasi; suite backend tidak dijalankan ulang setelah revisi ini.

## Koreksi jarak pemeriksaan dan arsip surat profil

- Panel aksi `Simpan draf` dan `Selesai pemeriksaan` kini mengikuti `space-y-6` milik halaman pemeriksaan, sama dengan sela antar kartu seperti ringkasan pengkajian perawat. Margin tambahan 32 piksel pada panel aksi dihapus.
- Menu `Surat medis` pada profil dokter kini hanya memuat kunjungan dengan surat medis yang benar-benar diterbitkan. Baris menampilkan nomor, jenis, isi ringkas, tanggal, dokter penerbit, dan tautan dokumen cetak; kunjungan tanpa surat serta aksi penerbitan tidak muncul. Surat jenis `rujukan` tetap berada di menu `Rujukan`.
- Audit pembanding menemukan dua ketidaktepatan lain: menu resep farmasi sebelumnya memuat kunjungan tanpa item resep, dan ringkasan `Rujukan` sebelumnya menghitung rujukan internal saja. Daftar resep kini memerlukan item resep; ringkasan rujukan menghitung internal dan eksternal yang dapat dilihat peran tersebut.
- Menu informasi, riwayat kunjungan, dan kontrol memang menampilkan kunjungan. Menu persetujuan dan pelepasan menyajikan status/register layanan, sehingga kunjungan terbaru tetap dapat dibuka untuk melengkapi proses tersebut. Menu klinis/dokumen lain dibatasi ke sumber data yang sesuai dan memiliki layar atau dokumen khusus.

Verifikasi koreksi: 14 tes `PatientProfileTest` lulus (482 assertions), termasuk kasus kunjungan tanpa surat, pemisahan rujukan, dan farmasi tanpa resep. Pint, pemeriksaan TypeScript, dan `git diff --check` lulus. Jarak akhir belum ditinjau ulang melalui browser pada resolusi layar pengguna; perubahan kelas mengikuti ukuran sela yang sudah dipakai halaman.

## Riwayat versi pada layar cetak pengkajian

Riwayat versi pengkajian perawat dipindahkan dari atas pratinjau kertas ke tombol `Riwayat versi pengkajian (n)` di samping `Cetak dokumen`. Tombol hanya muncul jika ada versi. Dialog memuat waktu, petugas, alasan koreksi dan isi versi; dialog serta overlay tidak ikut tercetak. Komponen riwayat yang sama tetap digunakan pada layar pengkajian perawat agar tidak ada dua format isi. Layar detail klinis lain sudah menaruh riwayat di luar kertas dan menyembunyikannya saat cetak.

Akses dokumen tetap mengikuti rute `screening.print`: admin/super admin, perawat pada poli yang ditugaskan, serta dokter pada kunjungan yang menjadi kewenangannya. Perubahan ini tidak membuka akses riwayat bagi peran lain. Verifikasi: 357 tes frontend/session lulus, pemeriksaan TypeScript dan build Vite lulus. Interaksi dialog dan pratinjau cetak native untuk perubahan ini belum diperiksa di browser.
