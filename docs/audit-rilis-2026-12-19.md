# Audit pra-tarik server — 19 Desember 2026

## Acuan dan bukti

Pembanding kode adalah `origin/main` pada `9623db910726cc997fb737e33e415039d9a09948`. Checkout audit berada di `stagingdeploy` pada `3d86be10e0ab973cfae119ed2679791b35e107b5` sebelum perbaikan audit. Pemeriksaan server produksi belum dilakukan. Semua transaksi UAT menggunakan basis data PostgreSQL lokal khusus berakhiran `_test` dan pasien sintetis. Basis data klinik lokal hanya dibaca untuk status migrasi, pemeriksaan skema, dan laporan yang sudah dicatat dalam [audit tarikan data](audit-tarikan-data-2026-12-19.md).

Migrasi dari skema `origin/main` diuji pada basis data PostgreSQL terpisah. Sebanyak 162 migrasi lama dan 13 migrasi tambahan berhasil dijalankan hingga 175. Baris pasien, kunjungan, poli, dan layanan sintetis tetap utuh. Migrasi ulang tidak memiliki pekerjaan tersisa. Audit foreign key dan 15 pemeriksaan perlindungan skema lulus. Simulasi ini tidak membuktikan seluruh kombinasi data historis atau kondisi server.

## Temuan yang diperbaiki

| Alur | Temuan | Koreksi dan bukti |
| --- | --- | --- |
| Rekap pasien dokter | Rekap pasien unik memilih ID kunjungan tertinggi, sehingga kunjungan lama yang dimasukkan belakangan mengalahkan kunjungan terbaru. | Pemilihan sekarang berdasarkan tanggal kunjungan dan ID sebagai pemutus seri. Regresi mencakup tampilan, lingkup unit, dan Excel. |
| Pengkajian dan serah terima | Draf alergi negatif dibandingkan dengan dirinya sendiri dan memunculkan konflik palsu. | Perbandingan menggunakan riwayat sebelum kunjungan. Regresi mencakup tanpa riwayat, riwayat negatif, dan alergi positif yang tetap dipertahankan. |
| Ringkasan tanda vital | Tekanan darah dan suhu yang sudah tercatat di Poli Umum masih disebut belum lengkap ketika nadi dan respirasi opsional kosong. | Ringkasan menyebut pengukuran yang benar-benar tercatat. Regresi pengkajian kedua poli lulus. |
| Riwayat penyakit | Rincian tanpa pilihan terstruktur mendapat awalan `Rincian:` yang tidak diharapkan pada pengisian kunjungan berikutnya. | Narasi tunggal dipertahankan apa adanya. Regresi riwayat lama dan format pilihan terstruktur lulus. |
| Pencarian diagnosis | Kode dari daftar lama muncul dalam hasil saat katalog WHO aktif sudah ada, lalu ditolak saat disimpan. | Hasil pencarian mengikuti sumber katalog yang sama dengan validasi penyimpanan. Regresi mencakup katalog aktif dan tidak aktif. |
| Login lintas akun | Alamat yang dituju akun sebelumnya membawa apoteker ke halaman dokter dan menghasilkan 403 setelah login. | Tujuan lama dihapus saat login, lalu akun diarahkan ke dasbor perannya. Regresi mencakup enam peran. |
| Tampilan farmasi | Kartu konteks menyatakan alergi belum dilaporkan meski rincian resep menyatakan tidak ada riwayat alergi. | Keduanya sekarang memakai status alergi yang sama. Tes render frontend dan build ulang lulus. |
| Identitas dokumen | Regresi PostgreSQL mengharapkan logo lama dihapus ketika logo diganti, padahal dokumen terbit masih memakai aset lama. | Pengujian disesuaikan agar membuktikan aset lama tetap tersedia dan logo aktif berubah. |
| Cetak rekam medis | Pratinjau RME menampilkan nama sumber katalog internal seperti `icd10_who` dan `icd9cm_procedure` serta rilis katalog pada diagnosis atau tindakan. | Label diagnosis dan tindakan sekarang memakai nama katalog yang terbaca pada layar, cetak RME, dan dokumen rincian klinis. Dua regresi render ditambahkan. Pratinjau Edge empat halaman setelah build ulang menunjukkan `ICD-10 WHO K02.1` dan `ICD-9-CM 23.2` tanpa penanda internal. |
| Dependensi | Audit awal mendeteksi advisori PHP dan Vite. | Lockfile PHP dan paket Vite diperbarui. `composer audit` dan `npm audit` akhir masing-masing melaporkan nol advisori. Instalasi Composer final dijalankan secara serial setelah instalasi paralel dengan tes sempat merusak vendor lokal; tes saat vendor rusak tidak dipakai sebagai bukti. |

## UAT browser yang sudah dilakukan

Pendaftaran membuat pasien dan kunjungan sintetis Poli Umum, lalu perawat memulai pengkajian, menyimpan draf, dan mengirimkannya ke dokter. Dokter menyimpan anamnesis, diagnosis ICD-10 WHO, temuan fisik yang terikat lokasi, resep klinik, edukasi, dan menandatangani pemeriksaan. Kunjungan berpindah ke status pelayanan farmasi dan tampil di dasbor apoteker Poli Umum. Apoteker menyimpan rencana, menyetujui telaah administratif, farmasetik, dan klinis dengan PIN sintetis, memverifikasi penerima dan konseling, lalu menyerahkan 6 tablet dari stok uji. Daftar akhir menampilkan status `Penyerahan obat selesai`. Login ulang apoteker setelah koreksi tujuan masuk membuka dasbor farmasi.

Pendaftaran Poli Gigi membuat pasien dan kunjungan sintetis lain. Perawat Gigi menyimpan draf pengkajian, mencatat keluhan, riwayat, tanda vital, lokasi gigi 46, lalu mengirimkannya. Dokter Gigi mencatat SOAP, diagnosis WHO K02.1, karies permukaan oklusal gigi 46, dan rencana restorasi dengan ICD-9-CM 23.2. Finalisasi tertahan sebelum persetujuan. Dokter membuka sesi QR dari SOP terbit, pasien sintetis meninjau rincian dan menandatangani, perawat Gigi menyaksikan dan mengarsipkan PDF, lalu dokter memulai tindakan dan menandatangani pemeriksaan. Daftar akhir menunjukkan `Kunjungan selesai`. Sesi QR pertama kedaluwarsa ketika alat browser tertahan; sesi baru berhasil tanpa mengubah batas waktu aplikasi. Basis data UAT menunjukkan `signed_at`, `witness_id`, dan `consent_id` pada sesi baru, pemeriksaan serta kunjungan berstatus `selesai`. PDF privat 725.160 byte ada di penyimpanan UAT dan SHA-256 cocok dengan catatan basis data.

Admin Poli Gigi masuk pada basis data UAT dan dasbornya menampilkan dua kunjungan dalam polinya, satu antrean aktif, dan satu selesai. Pusat laporan terbuka dengan 14 laporan; rekap pasien dokter menampilkan hanya pasien Gigi sintetis yang pemeriksaannya sudah ditandatangani. Tata letak desktop halaman tersebut diperiksa langsung.

Super admin masuk pada basis data UAT dan dasbornya menghitung delapan kunjungan lintas poli. Menu `Pengguna & hak akses` terbuka, menampilkan 11 akun dari enam jenis peran; akun yang sedang dipakai tidak menawarkan tindakan nonaktif. Admin Poli Gigi tidak menampilkan menu pengguna tersebut.

Pada tampilan 393 × 852 piksel, halaman pengguna super admin menumpuk kartu secara terbaca; menu samping bergerak lewat tombol menu dan tabel lebar dapat digulir mendatar. Pratinjau cetak native Edge untuk RME final Poli Gigi menghasilkan empat halaman: identitas/pengkajian, SOAP/diagnosis, odontogram/tindakan, dan tanda tangan. Temuan label katalog internal pada cetakan telah dikoreksi dan pratinjau diulang setelah build final. Perangkat tanda tangan fisik dan seluruh variasi printer belum diuji. Tes otomatis mencakup lebih banyak variasi peran dan aturan, tetapi tidak menggantikan pemeriksaan klinis pengguna atau perangkat produksi. Klaim siap produksi harus menunggu pemeriksaan server dan telaah klinis di bawah.

## Hasil gerbang kode lokal

| Gerbang | Hasil |
| --- | --- |
| Backend | `php artisan test --compact`: 999/999 lulus, 17.720 asersi. |
| PostgreSQL | 2/2 tes integrasi lulus, 160 asersi; simulasi upgrade 162 ke 175 migrasi lulus dan tidak pending. |
| Frontend | 410/410 tes lulus setelah koreksi cetak; TypeScript, build produksi, dan Pint lulus. Build memberi peringatan ukuran chunk lebih dari 500 kB, tanpa gagal build. |
| Dependensi | `composer audit` dan `npm audit`: nol advisori. |
| Basis data lokal | 175 migrasi tercatat, tidak pending; audit foreign key bersih; 15/15 pemeriksaan keamanan konfigurasi lulus. |

`composer validate` menerima `composer.json` dengan satu peringatan lama: batas versi `inertiajs/inertia-laravel` ditetapkan tepat `3.0` sejak `origin/main`. Lockfile memakai `v3.0.0`; batas ini dipertahankan agar versi paket produksi tidak melebar tanpa pengujian. Mode `--strict` menjadikan peringatan kebijakan versi tersebut sebagai kode keluar 1, bukan kegagalan instalasi atau tes.

## Gerbang sebelum server ditarik

1. Tinjau perubahan Git dan migrasi tambahan terhadap `origin/main`. Pastikan tidak ada berkas UAT yang masuk paket.
2. Tarik commit rilis dari `stagingdeploy` pada server yang memang memakai cabang tersebut; pastikan commit yang diterapkan sama dengan commit rilis yang diuji.
3. Sebelum penerapan server, ambil serta uji pemulihan cadangan basis data PostgreSQL dan berkas private. Jalankan migrasi bertahap pada server, tanpa mengosongkan atau menyemai ulang data klinis. Periksa ulang `migrate:status --pending`, `clinic:verify-database`, `clinic:audit-database`, dan `clinic:security-check --json` di server.
4. Validasi bersama klinisi aturan SOP dan kasus historis yang belum terklasifikasi. Kode tidak dapat menyatakan persetujuan klinis atau kondisi infrastruktur produksi.
