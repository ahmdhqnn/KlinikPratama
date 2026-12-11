# Audit awal dan rencana penyesuaian klinis — 10 Desember 2026

Status: **implementasi dan migrasi database utama lokal selesai; revisi konseling tercatat pada bagian 13; penerimaan klinik/produksi belum dilakukan**. Bagian temuan/rencana mencatat baseline sebelum perubahan; keputusan final dan hasil implementasi tercatat di bagian 9, 12, dan 13. Hasil pengujian tidak berarti seluruh kemungkinan bug telah dihilangkan.

## 1. Batas pekerjaan dan kondisi awal

- Cakupan: obat/BHP, resep, akun dan profil, hak akses, unit kerja pasien, jadwal dokter, pemeriksaan umum, serta konteks jenis layanan dari pendaftaran sampai farmasi dan keluaran dokumen.
- Pertahankan satu fondasi pemeriksaan dokter beserta tab dan penyimpanannya. Jenis layanan memberi konteks dan prioritas perhatian, bukan membuat formulir pemeriksaan terpisah.
- Checkout sudah memiliki perubahan lokal pada akun, Nakes, pengaturan alur, pengkajian umum/gigi, pemeriksaan, pengujian, dan migrasi pengkajian gigi. Tinjau diff tersebut sebelum perubahan berikutnya; jangan menimpa atau membatalkannya.
- Pada baseline perencanaan belum ada perubahan kode aplikasi, migrasi yang dijalankan, atau pembaruan data pasien/stok/akun nyata. Hasil tahap implementasi dijelaskan pada bagian 12.
- Bukti pengujian otomatis, inspeksi kode, UAT browser, cetak, dan verifikasi server akan dilaporkan terpisah.

## 2. Audit obat, resep, dan BHP

### Temuan yang sudah terkonfirmasi dari kode

- `resources/js/pages/pelayanan/pemeriksaan/show.tsx`: pemilih obat memakai `Select`; filter nama/zat aktif terpisah hanya muncul jika ada lebih dari delapan obat. Belum ada pilihan jumlah per obat.
- Pemilihan obat mengisi satuan master, tetapi satuan masih berupa input yang bisa diedit.
- `PemeriksaanController::storeResep()` selalu menyimpan `satuan_kecil` master untuk resep klinik. Akibatnya, perubahan satuan pada layar tidak menjadi satuan yang tersimpan. Ini ketidaksesuaian UI dengan kontrak server.
- Jumlah resep klinik saat ini bilangan bulat positif; resep luar menerima angka mulai 0,01. Jangan menyamakan jumlah diserahkan dengan dosis sekali pakai atau mengubah aturan pecahan tanpa menelusuri stok dan satuan.
- Server sudah memeriksa obat aktif, jenis obat, duplikasi item, alergi, serta status resep. Model obat mempunyai satuan besar/kecil, konversi, dan penanda keselamatan, tetapi belum mempunyai konfigurasi pintasan jumlah.

### Rencana

1. Sediakan pencarian di dalam pemilih obat dengan nama, kode, dan kandungan yang tersedia. Hasil menampilkan identitas obat, satuan, serta stok layak pakai di depo yang sesuai. Seleksi harus eksplisit, bisa memakai keyboard, dan mempunyai keadaan kosong/loading yang jelas.
2. Usulan: pintasan jumlah per obat, misalnya `5 tablet` dan `10 tablet`, dengan jumlah manual tetap tersedia. Nilai diatur melalui master oleh peran yang sudah berhak mengelola obat. Jangan menambahkan angka klinis secara massal berdasarkan tebakan nama obat.
3. Satuan resep klinik ditampilkan otomatis dan tidak bisa diedit; sumber kebenaran tetap master pada server. Obat tanpa satuan yang memadai diberi pesan untuk memperbaiki master, bukan ditebak satuannya.
4. Saat obat diganti, cegah jumlah, satuan, atau catatan khusus obat sebelumnya diterapkan diam-diam. Pisahkan jumlah yang diresepkan dari signa/dosis.
5. Integrasikan metadata jumlah dengan master, validasi, tipe frontend, ekspor/impor dan template jika dipakai untuk mengelola master. File impor lama tetap dapat dibaca tanpa kolom baru.
6. Audit penerimaan stok, batch, FEFO, kedaluwarsa/karantina, konversi satuan, depo, dispensing sebagian, resep luar, pengembalian/pembatalan, dan pengiriman ulang permintaan. Pastikan stok tidak berkurang ganda.
7. Audit BHP melalui tindakan dokter/perawat dan pencatatan pemakaiannya; BHP tidak masuk ke pilihan obat resep. Pastikan pengulangan, pembatalan, dan perubahan tindakan tidak menghasilkan mutasi ganda atau hilangnya jejak pemakaian.
8. Terapkan pola pencarian/jumlah/satuan yang relevan pada pemberian obat langsung. Resep luar yang tidak terhubung master tetap memerlukan satuan eksplisit.

Penerimaan: jumlah/satuan konsisten pada dokter, farmasi, penyerahan, resep cetak, riwayat, laporan dan ekspor; stok serta pembatasan poli/depo tetap benar.

## 3. Audit akun, role, RBAC, dan profil

### Temuan awal

- Login sudah mempunyai tombol tampil/sembunyikan kata sandi. `Input` bersama belum menyediakan kontrol tersebut; profil, pembuatan/reset akun dan beberapa pengesahan masih menggunakan input password biasa.
- Middleware role memeriksa akun aktif. Login juga memeriksa keterkaitan profil. Perubahan kata sandi profil menaikkan versi sesi, membersihkan remember token, dan membatalkan sesi lain untuk driver database.
- Perubahan akun dan aturan slot role sedang mempunyai diff lokal. Keberadaan kontrol ini belum membuktikan semua jalur aman; perlu pengujian endpoint dan lintas poli.

### Rencana

1. Susun matriks aksi untuk Super Admin, Admin, Pendaftaran, Perawat Umum/Gigi, Dokter Umum/Gigi, dan Farmasi Umum/Gigi berdasarkan kebijakan aktual. Cakup baca, tambah, ubah, nonaktifkan, ekspor, cetak, unduh berkas, dan pengesahan.
2. Uji URL langsung dan manipulasi ID/payload, bukan hanya visibilitas menu. Periksa batas pasien, dokter, poli/depo, status kunjungan dan kepemilikan laporan.
3. Telusuri buat/edit/nonaktif/aktif akun, perubahan role/poli, relasi Nakes, email duplikat, pencegahan terkuncinya pengelola, status profil, dan sesi lama setelah perubahan akses.
4. Audit login gagal, pembatasan percobaan, logout, timeout, pergantian/reset password, kewajiban ganti password sementara, dan PIN pengesahan. Password/PIN tidak boleh bocor lewat props, flash, URL atau log.
5. Gunakan kontrol password bersama pada form yang terkait. Tombol bertipe `button`, berlabel aksesibel, mempertahankan nilai/fokus, tidak mengirim form, dan kembali tersembunyi setelah dialog ditutup atau proses selesai. Uji field konfirmasi secara independen serta autofill.
6. Audit profil: pemisahan data akun dan data profesional, sinkronisasi yang memang dibutuhkan, foto/tanda tangan, validasi unggahan, akses berkas, serta larangan menaikkan hak melalui update profil.

Penerimaan: akses sah tetap bekerja; permintaan tanpa izin ditolak server tanpa efek samping; perubahan akun/poli tidak meninggalkan sesi atau akses lama yang masih berlaku.

## 4. Unit kerja pasien

### Temuan awal

- Unit kerja digunakan oleh kepesertaan, identitas pasien, registrasi, snapshot hak layanan kunjungan, ekspor dan impor.
- Form kepesertaan masih memakai teks bebas dengan daftar saran nama panjang; template impor masih memberi contoh `Bagian Umum`.

### Rencana

1. Gunakan daftar bersama: `SETMEN`, `D1`, `D2`, `D3`, `D4`, `D5`, `PT`, `Magang`, setelah arti PT dan cakupan pasien dikonfirmasi.
2. Samakan kontrol pencarian/pilihan, label, validasi server, filter, profil pasien, daftar kunjungan, ringkasan klinis, laporan, cetak dan template impor.
3. Tentukan pemetaan nama panjang ke kode secara eksplisit. Inventarisasi nilai lama beserta jumlah kemunculannya pada salinan data terlebih dahulu; nilai yang tidak cocok masuk daftar tinjauan, tidak dipaksa menjadi salah satu kode.
4. Pertahankan snapshot kunjungan dan dokumen klinis historis. Pembakuan identitas terkini tidak boleh menulis ulang bukti kunjungan lama.
5. Pisahkan kategori kepesertaan/hak layanan dari kode unit kerja; pemilihan `Magang` atau `PT` tidak otomatis mengganti hak pelayanan tanpa aturan yang dikonfirmasi.

Penerimaan: input baru konsisten; data lama tetap terbaca; pembaruan unit tidak mengubah NIK, kepesertaan, hak layanan, atau identitas lain di luar cakupan.

## 5. Jadwal dokter Senin–Kamis tanpa jam tetap

### Temuan yang terkonfirmasi

- `JadwalPraktikResolver::applyAsnTemplate()` masih membuat Senin–Jumat pukul 08.00–16.00.
- Pembuatan Nakes dokter memanggil template tersebut.
- `VisitSchedulingService` memvalidasi dokter berdasarkan jadwal; `DoctorAccessService` memakai jadwal untuk cakupan pengambilan kunjungan yang belum mempunyai dokter.
- Jadwal juga memengaruhi dashboard, pengecualian/libur, pendaftaran, perubahan kunjungan dan konfirmasi kontrol. Mengubah teks hari saja tidak cukup.

### Rencana setelah klarifikasi

1. Jika semua dokter aktif tersedia Senin–Kamis: sumber ketersediaan berasal dari penugasan poli aktif dan kalender hari layanan, tanpa membuat jam praktik fiktif.
2. Jika kehadiran per tanggal ditentukan: gunakan mekanisme pengecualian/kehadiran yang sudah ada sejauh sesuai; hindari membangun kalender kedua.
3. Selaraskan resolver, validasi registrasi, pilihan dokter, akun/Nakes, dashboard, akses pengambilan antrean, reservasi kontrol, label dan pengujian.
4. Dokter tetap dibatasi pada penugasan polinya; penghilangan jam tetap tidak membuka akses lintas poli.
5. Hentikan pembuatan otomatis pola Senin–Jumat. Data jadwal lama dipertahankan untuk audit; kebijakan baru tidak membatalkan atau memindahkan reservasi yang sudah ada secara diam-diam.
6. Tampilkan reservasi di luar hari layanan sebagai perlu penyesuaian menurut keputusan klinik. Pertahankan dokter dan tanggal yang direncanakan sampai petugas melakukan perubahan eksplisit.

Penerimaan: Senin–Kamis dapat digunakan sesuai kebijakan tanpa jam fiktif; Jumat/libur dan ketidakhadiran ditangani konsisten; riwayat dan reservasi lama aman.

## 6. Pemeriksaan dokter umum

### Temuan yang terkonfirmasi

- `PhysicalExaminationWorkspace` menempatkan keluhan lokal dan metode pemeriksaan pada input temuan fisik.
- Keluhan lokal dan metode merupakan bagian data peta tubuh, narasi, tampilan rekam medis serta pengujian. Keluhan lokal bukan hanya satu kolom visual yang dapat dipindahkan tanpa meninjau kontrak penyimpanannya.

### Rencana

1. Pindahkan input keluhan lokal ke Anamnesis, tepat setelah Keluhan utama dan Riwayat penyakit sekarang. Keluhan perlu dapat disimpan walau temuan objektif fisik belum diisi.
2. Pertahankan hubungan keluhan dengan lokasi bila ada beberapa keluhan/lokasi. Pilih perubahan skema/payload terkecil yang memisahkan data subjektif dari temuan objektif tanpa dua sumber yang dapat berbeda.
3. Hapus kontrol metode pemeriksaan dari input baru dokter umum. Nilai metode lama tetap bisa dibaca pada rekam medis/versi/cetak historis, tanpa dihapus massal.
4. Selaraskan simpan per tab, pemeriksaan perubahan belum tersimpan, ringkasan SOAP bila aktif, koreksi/addendum, usulan diagnosis, rekam medis pasien dan cetak.
5. Uji penambahan, edit, hapus, perpindahan tab dan reload; jangan sampai keluhan hilang karena reset draft peta tubuh atau tertimpa saat menyimpan pemeriksaan fisik.

Penerimaan: keluhan tersimpan sebagai anamnesis; pemeriksaan fisik fokus pada temuan; catatan lama dan tanda tangan tetap utuh; pemeriksaan gigi tidak berubah akibat komponen bersama.

## 7. Jenis layanan: konteks, fokus awal, dan kelengkapan

### Temuan awal

- `layanan_poli_id` sudah tersimpan pada kunjungan; nama layanan diteruskan ke antrean/halaman perawat, dokter dan farmasi.
- Tab awal dokter saat ini mengikuti tautan `initialTab`, lalu fallback ke Anamnesis. Belum ditemukan pemetaan fokus berbasis kode layanan pada inisialisasi tersebut.
- Kode layanan baku sudah tersedia di `LayananPoli`, sehingga pemetaan tidak perlu menebak dari teks nama yang dapat berubah.

### Rancangan yang diusulkan

| Jenis layanan | Konteks/fokus perawat | Konteks/fokus dokter | Pengingat sebelum selesai |
| --- | --- | --- | --- |
| Pemeriksaan/konsultasi | Keluhan, prioritas, tanda vital, alergi dan riwayat relevan | Anamnesis dengan alur pemeriksaan yang sama | Kelengkapan klinis yang sudah berlaku |
| Kontrol | Perubahan keluhan, terapi yang sedang digunakan, respons/efek samping | Ringkasan kunjungan/terapi sebelumnya bila tersedia, lalu evaluasi dan rencana | Perkembangan pasien dan tindak lanjut bila relevan |
| Tindakan umum, scaling, tambal, cabut | Keluhan, kondisi saat ini dan kesiapan terkait tindakan | Tautan/fokus bagian Tindakan setelah konteks klinis dibaca | Tindakan/persetujuan bila benar dilakukan; keputusan alternatif bila dibatalkan/tidak diindikasikan |
| Pemeriksaan/persuratan | Keluhan dan pengkajian yang relevan | Pemeriksaan tetap lengkap sesuai kebutuhan; arahkan perhatian ke Persuratan | Surat terbit atau catatan keputusan tidak menerbitkan |

1. Tambahkan konteks ringkas pada header menggunakan komponen identitas kunjungan yang ada; hindari banner berulang.
2. Kirim kode layanan beserta nama dari server. Gunakan satu pemetaan semantik untuk hint, tujuan fokus, dan pengingat. Layanan lama/tambahan yang tidak dikenali memakai alur umum.
3. Fokus otomatis hanya pada pembukaan awal yang sesuai kondisi kunjungan. Tautan tab eksplisit, input yang belum disimpan, kesalahan validasi, dan perhatian klinis mendesak harus didahulukan. Jangan memindahkan fokus lagi setiap reload atau simpan.
4. Hint perawat disesuaikan dengan kewenangannya; tidak mengisi temuan normal otomatis dan tidak melewati skrining keselamatan.
5. Sebelum penyelesaian, tampilkan pengingat kontekstual untuk layanan tindakan/persuratan yang hasilnya belum tercatat. Dokter dapat memakai catatan/rencana yang ada untuk menjelaskan keputusan alternatif; hindari formulir baru atau kewajiban melakukan tindakan hanya karena pilihan pendaftaran.
6. Persyaratan keselamatan yang memang berlaku tetap tegas, misalnya izin akses, pengesahan, dan persetujuan untuk tindakan yang benar-benar dilakukan. Bedakan dari pengingat administratif jenis layanan.
7. Farmasi melihat konteks kunjungan dan resep aktual; jenis layanan tidak otomatis membuat resep, mengubah obat/dosis, atau mengurangi stok.

Penerimaan: semua jenis layanan memakai halaman dan pola simpan yang sama; perubahan penilaian dokter diperbolehkan dan tercatat; pengingat tidak menghalangi alur yang sah.

## 8. Urutan implementasi dan verifikasi

1. Klarifikasi tiga keputusan pada bagian 9; catat kebijakan final di dokumen ini.
2. Rekam baseline diff dan pengujian. Buat matriks akses, titik integrasi, dan skenario penerimaan untuk Umum/Gigi.
3. Perbaiki temuan akun/RBAC yang terbukti, lalu konsistensi kontrol password. Jangan mengubah kebijakan hak akses hanya berdasarkan dugaan.
4. Implementasikan master/pemilih/jumlah/satuan resep dan audit transaksi BHP/farmasi; tes jalur normal, invalid, duplikat dan lintas poli.
5. Terapkan unit kerja dan jadwal setelah pemetaan data serta kebijakan operasional jelas. Uji migrasi pada database terpisah sebelum data nyata.
6. Pindahkan keluhan lokal/hapus input metode, lalu integrasikan konteks layanan pada fondasi pemeriksaan yang sama.
7. Jalankan tes terarah tiap perubahan, suite regresi backend/frontend, pemeriksaan TypeScript, format dan build. Uji integrasi PostgreSQL hanya pada database uji terpisah.
8. UAT browser memakai data sintetis: pendaftaran → perawat → dokter → tindakan/persuratan → farmasi → riwayat/cetak. Cakup masing-masing jenis layanan dan kedua poli, akun tanpa izin, tema terang/gelap, mobile, keyboard, dialog, refresh dan perpindahan tab.
9. Periksa dokumen resep/RME/surat yang benar-benar dirender; uji pratinjau cetak terpisah. Cocokkan ekspor/template impor dengan data yang tersimpan.
10. Tinjau diff akhir, catat bukti lulus/gagal dan batas yang belum diuji, lalu siapkan instruksi migrasi/deployment serta pemulihan tanpa menghilangkan transaksi baru. Hasil lokal tidak dinyatakan sebagai hasil server produksi.

## 9. Keputusan setelah konfirmasi pengguna

1. **Jumlah resep:** tersedia konfigurasi pintasan per obat dan input manual. Nilai bawaan hanya bantuan jumlah kemasan berdasarkan satuan yang tercatat: tablet/kapsul 5/10, botol/tube 1/2; tidak dipilih otomatis, tidak menentukan dosis atau lama terapi. Satuan lain tanpa pintasan. Admin/farmasi yang berwenang dapat mengatur angka per obat melalui master.
2. **Jadwal:** bedakan hari kerja ASN dan hari layanan klinik. Hari kerja ASN pada rujukan Perpres 21/2023 adalah Senin–Jumat; permintaan klinik tetap Senin–Kamis tanpa jam tetap. Penugasan poli dan periode aktif tetap berlaku. Libur/ketidakhadiran memakai mekanisme pengecualian yang ada; layanan di luar hari baku memerlukan pengecualian tanggal eksplisit oleh admin. Reservasi lama tidak dipindahkan/dibatalkan otomatis.
3. **Unit kerja:** pilihan aktif `SETMEN`, `D1`–`D5`, `PT`, `Magang`. `PT` tetap ditampilkan sebagai kode karena kepanjangannya belum dipastikan. Pasien nonpegawai dapat memilih `Umum / Non-Pegawai` atau mengosongkan unit; hak layanan tidak ditentukan oleh pilihan ini. Nilai lama tetap terbaca dan dapat dipertahankan pada pasien/peserta yang sama. Perubahan unit terkini tidak mengubah snapshot kunjungan. Tidak ada pemetaan massal biro/deputi berdasarkan dugaan.
4. **Persuratan:** fondasi pemeriksaan yang sama tetap dipakai. Fokus diarahkan ke rencana/keputusan persuratan karena surat resmi baru dapat diterbitkan setelah pengesahan pemeriksaan. Setelah disahkan tersedia tautan ke halaman Persuratan dengan kunjungan terpilih.

## 10. Dasar riset

- [ONC SAFER 2025 — CPOE with Decision Support](https://www.healthit.gov/wp-content/uploads/2025/06/SAFER-Guide-3.-CPOE-Final.pdf): rujukan desain order klinis dan peninjauan pengingat agar interupsi difokuskan pada hal yang bermakna. Rekomendasi alur di atas tetap disesuaikan dengan aplikasi dan kebijakan klinik.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): verifikasi izin setiap permintaan, penolakan bawaan dan pengujian akses objek; dasar cakupan audit backend di luar tampilan menu.
- [W3C WAI-ARIA Combobox Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/): rujukan pemilih dengan pencarian, navigasi keyboard dan pengelolaan fokus.
- [Sekretariat Kabinet — Perpres 21/2023](https://setkab.go.id/inilah-perpres-21-2023-tentang-hari-dan-jam-kerja-instansi-pemerintah-dan-asn/): membedakan aturan hari kerja ASN dari kebijakan hari pelayanan klinik yang diminta pengguna.

Referensi tersebut dipakai sebagai panduan desain dan pengujian; bukan klaim sertifikasi atau kepatuhan regulasi aplikasi.

## 11. Bukti baseline tahap perencanaan

- Inspeksi kode: dilakukan pada bagian yang disebutkan di atas.
- Backend terarah: **105 tes lulus, 1.109 assertion** (PHPUnit melaporkan 67,77 detik), mencakup `RoleBoundaryTest`, `ClinicScopeAndRoleSlotsTest`, `ProfileControllerTest`, `RmeAuthFlowTest`, `UserSettingsInertiaTest`, `PharmacyPoliSeparationTest`, `InventoryTraceabilityTest`, `ClinicalProcedureFlowTest`, dan `DentalScheduleAccessTest`. Ini bukti baseline skenario yang tersedia, bukan validasi fitur baru yang masih direncanakan.
- `npm run types:check`: **lulus** (exit code 0).
- Tes memakai konfigurasi SQLite `:memory:` dengan pemeriksaan pengaman database pada `tests/TestCase.php`; tidak menjalankan migrasi terhadap database klinis nyata.
- UAT browser, pemeriksaan cetak, audit seluruh endpoint, dan verifikasi server: belum dilakukan pada tahap ini.

## 12. Implementasi lokal dan hasil audit — 11 Desember 2026

### Obat, resep, dan BHP

- Pemilih obat menggunakan pencarian nama/kode/kandungan dan keyboard, menampilkan stok layak pakai serta satuan. Resep klinik dan pemberian langsung menggunakan satuan master; satuan kosong ditolak server. Pilihan jumlah per obat tersimpan dalam master, tersedia pada impor/ekspor/template, dan input manual tetap tersedia.
- Mengganti obat mengosongkan jumlah serta isian khusus obat sebelumnya. BHP tetap terpisah dari obat resep. Pintasan pemberian langsung dinonaktifkan jika melebihi stok yang tersedia.
- Jalur stok yang ditinjau tetap menggunakan transaksi dan penguncian obat/batch, FEFO, depo, status batch, pengembalian dan jejak mutasi. Penyerahan resep memeriksa status kunjungan/item untuk mencegah pengurangan ulang. Perubahan jumlah pada formulir tidak langsung mengurangi stok.

### Akun, RBAC, dan profil

- Kontrol bersama kata sandi/PIN mempunyai tombol tampil/sembunyi, label aksesibel, dan status terpisah untuk setiap input; menyembunyikan kembali saat fokus meninggalkan kontrol. Tombol tidak mengirim formulir. Login mempertahankan kontrolnya sendiri.
- Peninjauan mencakup middleware akun aktif, relasi Nakes, pembatasan poli/depo, perubahan role, profil, pergantian kata sandi dan versi sesi. Uji server mencakup akses langsung dan manipulasi objek; bukan hanya menu.
- Temuan baru: pengecualian jadwal sebelumnya belum mengunci dan memeriksa penugasan poli dokter. Jalur tersebut kini memeriksa dokter aktif/penugasan di dalam transaksi. Resolver juga menolak jadwal lama yang tidak sesuai penugasan dokter terkini.

| Peran | Batas yang dipertahankan dan diuji |
| --- | --- |
| Super Admin/Admin | Pengelolaan sesuai kebijakan role aktual; perubahan jadwal hanya jalur pengelola yang diizinkan |
| Pendaftaran | Identitas, kunjungan dan pembacaan jadwal; tidak memperoleh akses tulis klinis |
| Perawat Umum/Gigi | Pengkajian dan tindakan sesuai penugasan poli/status; pengkajian terkunci setelah dokter mulai memeriksa |
| Dokter Umum/Gigi | Pemeriksaan kunjungan yang diizinkan, resep dan pengesahan; tidak boleh mengubah master obat atau pengecualian jadwal |
| Farmasi Umum/Gigi | Resep, penyerahan dan stok sesuai poli/depo serta kredensial; tidak memperoleh akses RME dokter penuh |

### Identitas, jadwal, dan pemeriksaan

- Pilihan unit ringkas diterapkan pada kepesertaan, pasien manual dan verifikasi identitas. Nilai legacy tetap dapat dipertahankan pada identitas yang sama, dengan petunjuk untuk memperbarui. Pembaruan unit kepesertaan menyelaraskan identitas pasien terkini tanpa mengubah snapshot kunjungan.
- Jadwal baku Senin–Kamis tidak membutuhkan jam. Jumat/libur memerlukan pengecualian tanggal eksplisit; pembatasan penugasan poli tetap berlaku. Jadwal lama dan reservasi tidak dimigrasikan atau dipindahkan massal.
- Seeder instalasi/demo diselaraskan ke empat hari tanpa jam tetap. Seeder tidak dijalankan pada database utama; pengujian idempotensi memakai database terpisah dan tanggal tetap agar tidak bergantung pada hari pengujian.
- Keluhan lokal tersimpan sebagai anamnesis terpisah, termasuk snapshot, koreksi, riwayat dan tampilan cetak RME. Input metode pemeriksaan umum dihapus. Penyuntingan temuan lama, termasuk mode ringkas, mempertahankan metode dan keluhan lokal historis yang sudah tercatat.
- Jenis layanan memberi petunjuk dan fokus awal pada fondasi pemeriksaan yang sama. Tautan tab eksplisit dan keselamatan klinis tetap didahulukan. Pengingat tindakan/persuratan tidak mewajibkan tindakan yang tidak diindikasikan; surat resmi mengikuti pengesahan pemeriksaan.

### Bukti verifikasi

- Suite backend penuh awal implementasi: 817 tes dijalankan, 796 lulus, 19 gagal dan 2 error. Kegagalan ditelusuri ke fixture lama berupa Jumat, jumlah hari/jam tetap, unit bebas, serta obat tanpa satuan. Fixture diperbarui mengikuti kontrak baru; seluruh 10 kelas terdampak diuji ulang: **107 tes lulus, 1.925 assertion**. Ini bukan klaim bahwa suite penuh dijalankan ulang seluruhnya setelah koreksi.
- Uji integrasi tambahan setelah perbaikan resolver dan sinkronisasi unit: **29 tes lulus, 360 assertion**, termasuk tujuh skenario baru dalam `ClinicalRequestedChangesTest`.
- Audit terarah terakhir pada akun/RBAC/profil, inventori/BHP, batas poli farmasi, inventaris akses route dan perubahan baru: **104 tes lulus, 1.106 assertion**. Angka kelompok pengujian tidak dijumlahkan karena sebagian skenario berulang.
- Seeder/rilis setelah koreksi jadwal: **3 tes lulus, 61 assertion**. Frontend terakhir: **347 tes lulus, 0 gagal**; termasuk perlindungan metode/keluhan lama ketika mengedit temuan ringkas. **TypeScript, build, Pint terarah, dan `git diff --check` lulus**.
- PostgreSQL terpisah dengan kewajiban koneksi nyata: **1 tes lulus, 147 assertion**. Migrasi dan CRUD diuji pada database uji, bukan database klinis.
- UAT browser sintetis: login dan kontrol password; pencarian obat dengan keyboard, pemilihan 10 tablet dan penyimpanan resep; satuan otomatis; penyimpanan keluhan lokal dan perpindahan tab; hasil keluhan/resep pada RME lewat akun perawat; batas perubahan pengkajian setelah dokter mulai; pemisahan akses farmasi. Pemeriksaan tampilan mencakup layar sempit dan tema terang/gelap pada bagian yang diubah.
- UAT farmasi juga memeriksa pencarian keyboard, pintasan 5 tablet, satuan readonly, perubahan ke botol yang mengosongkan jumlah/aturan pakai, serta tampilan desktop. Permintaan tersebut tidak dikirim untuk penyerahan. Server UAT sintetis sudah dihentikan.
- Rincian hasil pengujian tersedia pada log lokal `storage/logs/clinical-update-*.log`; hasil frontend lengkap terakhir pada `clinical-update-frontend-confirmed.log`, audit terarah pada `clinical-update-audit-final.log`, regresi kelas terdampak pada `clinical-update-regression-recheck.log`, serta seeder pada `clinical-update-seeder-final.log`.

### Migrasi dan penerapan

1. Cadangkan database dan berkas klinis pada target, simpan versi aplikasi sebelumnya, lalu periksa daftar migrasi tertunda. Checkout ini juga memuat perubahan lama di luar tiga migrasi berikut; jangan menjalankan migrasi lain tanpa meninjau cakupan rilis.
2. Tiga migrasi pekerjaan ini: `2026_12_10_000002_add_prescription_quantities_to_obat.php`, `2026_12_10_000003_add_local_complaint_to_pemeriksaan.php`, dan `2026_12_10_000004_allow_doctor_schedules_without_fixed_hours.php`. Dua pertama menambah kolom nullable; yang terakhir mengizinkan jam nullable. Tidak ada pembaruan massal unit kerja, jadwal lama atau catatan klinis.
3. Terapkan migrasi yang ditinjau pada target sebelum kode baru menerima transaksi, lalu pasang aset hasil build. Verifikasi login setiap peran, pilihan dokter, satu resep, dan tampilan RME pada lingkungan penerimaan dengan data uji yang disetujui.
4. Jika aplikasi perlu dipulihkan, pertahankan kolom baru beserta transaksi baru dan pulihkan kode/aset versi sebelumnya. Jangan menjalankan rollback yang menghapus kolom keluhan lokal atau pilihan jumlah setelah digunakan. Migrasi jam tidak memaksakan kembali NOT NULL karena akan membutuhkan jam fiktif. Pemulihan database dari cadangan harus memperhitungkan transaksi setelah waktu cadangan.

### Batas verifikasi

Pada akhir tahap pertama, database utama lokal dan server produksi belum dimigrasikan. Migrasi lokal kemudian diotorisasi dan dilaksanakan pada bagian 13. UAT browser belum mencakup setiap kombinasi jenis layanan/peran/poli sampai penyerahan; jalur tersebut tercakup sebagian oleh tes otomatis. Cetak yang dirender otomatis tidak sama dengan pemeriksaan dialog cetak native atau printer nyata; keduanya belum diverifikasi. Belum dilakukan uji beban serentak atau penerimaan langsung oleh klinisi. Tidak ada klaim bebas bug atau sertifikasi kepatuhan.

## 13. Migrasi lokal dan revisi konseling/non-fisik — 11 Desember 2026

- Sesuai otorisasi pengguna, tiga migrasi `000002`–`000004` telah berhasil diterapkan pada PostgreSQL lokal `127.0.0.1`, database `klinik_pratama`. Migrasi pengkajian gigi `000001` sudah berstatus Ran sebelum langkah ini. Tidak dilakukan deploy/migrasi VPS.
- Cadangan terenkripsi dan verifikasi melalui `ClinicalBackup::create(true)` berhasil sebelum migrasi: `clinical-20261211-080128-b928c4c7-efc0-49c3-b982-95df7f425bff.zip`, pada disk `clinical_backups`. Kunci checkpoint disimpan terpisah di `C:/Users/Lenovo/.codex/clinic-backup-20261211.key`; jangan menghapus kunci selama arsip dibutuhkan. Ini checkpoint lokal, bukan bukti backup off-site. Perintah backup standar sebelumnya gagal karena konfigurasi kunci belum tersedia; migrasi baru dijalankan setelah checkpoint berhasil diverifikasi.
- Pemeriksaan Umum/Gigi menyediakan cakupan **selektif sesuai indikasi** atau **konseling/non-fisik**. Pilihan kedua ditetapkan dokter secara eksplisit, mencatat alasan dan observasi kondisi umum/komunikasi/psikologis yang benar-benar teramati. Tidak mengisi status normal otomatis. Kolom organ tetap tersedia dan diberi konteks tidak dilakukan; jika diperlukan, dokter mengubah kembali cakupan ke selektif.
- Pengesahan konseling tidak mewajibkan temuan organ, intraoral/ekstraoral maupun odontogram. Anamnesis, diagnosis utama dan verifikasi kode tetap mengikuti pengamanan yang ada; alasan, observasi non-fisik, serta edukasi atau rencana konseling wajib tercatat. Tinjauan pengkajian perawat, tanda bahaya, kredensial pengesahan dan aturan tindakan tetap berlaku.
- Temuan fisik yang sudah ada tidak dihapus ketika cakupan diganti. Pengesahan ditolak jika pilihan “tidak dilakukan” bertentangan dengan temuan fisik tersimpan. Kelengkapan frontend juga mengarahkan dokter memperbaiki cakupan tersebut.
- Cakupan disimpan pada `clinical_assessment.encounter_scope`, sehingga memakai penyimpanan per tab, snapshot bertanda tangan, ringkasan RME/cetak dan versi addendum yang sama. Koreksi menyediakan kontrol cakupan yang sama dan tidak menulis ulang versi sebelumnya. Tidak membutuhkan migrasi tambahan atau perubahan data klinis massal.
- Kode layanan `PU-UMUM` dan `PG-PERIKSA` memberi petunjuk konsultasi dan fokus anamnesis; tidak otomatis menyatakan pasien sebagai konseling non-fisik karena kedua layanan juga mencakup pemeriksaan. Pemeriksaan umum mulai dengan isian fisik ringkas yang dapat diperluas.
- Rujukan terminologi: [WHO ICD-10, kelompok Z71](https://icd.who.int/browse10/2019/en/GetConcept?ConceptId=Z71.3). Kelompok ini mencakup konseling/nasihat medis; pemilihan kode yang sesuai tetap keputusan dokter, bukan isian otomatis dari jenis layanan. Perubahan ini tidak dinyatakan sebagai sertifikasi kepatuhan regulasi.
- Backend terarah: **48 tes lulus, 758 assertion** pada `counseling-backend-final.log`. Skenario baru mencakup kedua poli, penyimpanan cakupan, penolakan temuan yang bertentangan, observasi placeholder, rencana kosong, pengesahan tanpa temuan fiktif, dan addendum yang mempertahankan versi lama.
- Uji pengesahan terakhir setelah penyesuaian cakupan dental: **2 tes lulus, 34 assertion** (`counseling-sign-final.log`). Suite frontend: **347 lulus dari 348**, satu assertion teks pada tes baru diperbaiki agar cocok dengan keterangan yang tampil; uji ulang empat skenario render terkait **4/4 lulus** (`counseling-render-recheck.log`). Suite frontend penuh tidak diulang setelah koreksi assertion tersebut.
- **TypeScript, build dan pemeriksaan diff lulus**. Pint diterapkan pada berkas PHP terkait. UAT browser/printer nyata khusus revisi konseling belum dilakukan; hasil otomatis tidak disamakan dengan penerimaan langsung klinisi.


## 14. Revisi narasi dan tampilan cakupan pemeriksaan — 11 Desember 2026

- Pilihan cakupan diringkas menjadi **Pemeriksaan fisik sesuai indikasi** dan **Konsultasi / konseling non-fisik**. Alasan dan observasi disusun dua kolom pada layar lebar, satu kolom pada layar kecil, menggunakan komponen yang sama pada pemeriksaan, SOAP, dan koreksi.
- Mode non-fisik dokter umum menyembunyikan diagram anatomi, ringkasan/temuan fisik, keluhan lokal, dan rincian lokasi keluhan. Data serta draft tidak dihapus saat berganti mode. Isian temuan yang belum ditambahkan tetap diberi pengingat untuk ditinjau kembali sebelum menyimpan.
- Label formulir tidak lagi memuat teks `(opsional)`; badge status tetap dipertahankan. Petunjuk jenis layanan diringkas agar konsisten dengan pilihan cakupan.
- Perubahan hanya antarmuka; tidak ada migrasi tambahan atau perubahan data klinis. Validasi server terhadap konflik cakupan dan temuan tetap berlaku.
- TypeScript, build produksi lokal, dan pemeriksaan diff lulus. Suite frontend: 349 tes, 348 lulus dan 1 gagal karena masih mengharapkan label lama `(opsional)`. Ekspektasi label diperbarui; uji ulang 5 skenario terkait (label, non-fisik, cakupan, keluhan lokal, SOAP) seluruhnya lulus. Suite penuh tidak diulang setelah koreksi ekspektasi tersebut. UAT browser interaktif dan cetak belum diulang untuk revisi ini.

## 15. Penyelarasan akhir cakupan, persetujuan tindakan, dan triase — 11 Desember 2026

- Pemilih cakupan memenuhi lebar kartu. Penjelasan tiap pilihan berada langsung di bawahnya. Nama pilihan umum menjadi **Pemeriksaan sesuai indikasi**, dan tab serta tombol simpan dokter umum memakai **Pemeriksaan** agar juga sesuai untuk konseling non-fisik. Label temuan fisik yang memang khusus pemeriksaan fisik tetap spesifik.
- Alasan keputusan/klasifikasi persetujuan tindakan menerima jawaban singkat, termasuk `-`; isian kosong tetap ditolak. Persyaratan lain seperti bukti persetujuan tertulis, identitas penanda tangan, penjelasan tindakan, dan pengecualian darurat tidak diubah.
- Kesimpulan triase pada pengkajian baru hanya berasal dari pilihan perawat (hijau, kuning, merah); awalnya kosong. Pilihan tersedia pada mode Ringkas dan Lengkap kedua poli. Prioritas layanan, handover dokter, antrean dan cetak memakai pilihan tersimpan. Peringatan tanda vital dan tanda bahaya tetap muncul; pengiriman dengan tanda bahaya darurat serta pilihan di bawah merah ditolak agar petugas meninjau ulang, tanpa menaikkan triase secara otomatis.
- Revisi catatan historis yang belum memiliki `triase_perawat` tidak menghapus kesimpulan triase lama. Waktu triase untuk catatan baru mengikuti perubahan pilihan perawat, bukan perubahan tanda vital atau riwayat yang tidak terkait. Tidak ada migrasi atau pengubahan massal data pasien pada revisi ini.
- Backend terarah untuk pengkajian, persetujuan dan keselamatan: **56/56 tes, 1.123 assertion lulus**. Suite backend penuh: **813/823 tes lulus**, dengan 8 kegagalan assertion dan 2 error dari ekspektasi triase otomatis serta tanggal `today()` pada hari Jumat. Setelah fixture/ekspektasi diselaraskan, enam berkas yang mencakup seluruh kegagalan itu diuji ulang: **58/58 tes, 1.199 assertion lulus**. Suite penuh tidak diulang lagi setelah koreksi tes.
- Suite frontend penuh: **346/349 tes lulus**; tiga kegagalan berada pada ekspektasi lama untuk triase gigi dan teks keadaan kosong. Setelah UI serta ekspektasi diperbaiki, tujuh skenario terkait diuji ulang dan **7/7 lulus**. TypeScript, build produksi lokal, Pint pada berkas PHP terkait, dan pemeriksaan diff lulus.
- Uji otomatis tidak menggantikan UAT klinisi atau pratinjau cetak fisik. Revisi ini tidak dideploy ke VPS dan tidak menerapkan migrasi tambahan.

## 16. Sumber usulan diagnosis dan jadwal uji manual — 11 Desember 2026

- Usulan kode dokter umum mengikuti **cakupan pemeriksaan yang tersimpan**. Cakupan pemeriksaan sesuai indikasi memakai temuan peta tubuh, per sistem, dan ringkasan fisik. Cakupan konseling/non-fisik memakai anamnesis, tujuan konsultasi, dan kondisi yang teramati; temuan fisik historis tidak menjadi sumber usulan pada mode ini. Kedua mode tetap mengharuskan dokter meninjau hasil katalog dan menetapkan kode sendiri. Pintasan pemeriksaan kesehatan rutin dewasa tidak ditampilkan pada mode non-fisik.
- Dialog ringkasan dan narasi Diagnosis memakai istilah pemeriksaan yang berlaku untuk kedua cakupan. Data sumber yang belum disimpan tidak disajikan sebagai temuan tersimpan; dokter dapat kembali ke Anamnesis atau Pemeriksaan untuk menyimpannya.
- Untuk uji manual **hanya pada PostgreSQL lokal `klinik_pratama`**, pengecualian aktif tanggal **11 Desember 2026** ditambahkan bagi dokter aktif Poli Umum (ID 1) dan Poli Gigi (ID 2), tanpa jam fiktif. Resolver mengembalikan keduanya tersedia pada tanggal tersebut. Ini tidak mengubah aturan baku Senin–Kamis, tanggal lain, atau VPS.
- Setelah uji manual, Admin dapat menghapus dua pengecualian tanggal 11 Desember melalui **Pendaftaran → Jadwal praktik → Pengecualian**. Jangan menghapus jadwal Senin–Kamis atau riwayat kunjungan.
- Verifikasi revisi: suite frontend **349/349 lulus**, pemeriksaan TypeScript, build produksi lokal, dan `git diff --check` lulus. Resolver jadwal dan dua baris pengecualian lokal diperiksa langsung setelah perubahan. UAT browser dan cetak belum dijalankan ulang untuk revisi ini; tidak ada perubahan backend atau migrasi VPS.

## 17. Pengaturan pengkajian per poli dan riwayat perawat — 11 Desember 2026

- Admin dapat mengaktifkan atau menonaktifkan **Gejala penyerta** dan **Kondisi kedatangan** secara terpisah untuk Poli Umum dan Poli Gigi pada Pengaturan Alur Klinis. Nilai yang sudah tercatat tetap tampil ketika pengaturan dimatikan. Kondisi kedatangan Poli Gigi memakai kontrak pengkajian yang sama dengan Poli Umum.
- Tabel kunjungan harian di dashboard perawat menempatkan yang menunggu pengkajian terlebih dahulu, lalu mengurutkannya menurut waktu pendaftaran paling awal dengan ID sebagai pemecah seri. Kunjungan lain tetap tampil dari yang terbaru. Antrean pengkajian perawat dan kartu antrean operasional sebelumnya sudah memakai urutan pendaftaran tersebut.
- Tombol salin riwayat dipindah ke kanan atas kartu. Konfirmasi peninjauan riwayat bertahan saat isian riwayat lain diperbarui, tab Ringkas/Lengkap diganti, dan riwayat kunjungan terakhir disalin; pengguna tetap dapat melepas centang secara eksplisit.
- Rincian kondisi khusus hanya ditampilkan bila riwayat rawat inap atau operasi berstatus **Ada**; kolom tersebut tidak wajib. Nilai lama tetap terlihat pada kartu riwayat.
- Kartu riwayat menampilkan BB, TB, dan lingkar perut pada satu baris. BB dan lingkar perut dari pengkajian terdahulu hanya menjadi referensi; tidak disalin sebagai pengukuran kunjungan baru atau dipakai untuk IMT/triase kunjungan ini.
- Bagian Ringkasan dan serah terima memiliki tombol Buka/Tutup. Jika ditutup, isian baru bagian ini tidak dikirim; catatan tersimpan tetap dipertahankan oleh server. Membuka kembali bagian memungkinkan perawat melengkapi serah terima tanpa mengubah alur pengkajian inti.
- Tidak ada migrasi skema atau perubahan massal data klinis pada revisi ini. Suite frontend penuh **350/350 lulus**. Suite backend penuh mencatat **823/824 lulus, 14.584 assertion**; satu kegagalan adalah ekspektasi lama yang mengharuskan kunjungan selesai tampil paling atas. Setelah urutan final mempertahankan kunjungan selesai dari yang terbaru dan mengutamakan pengkajian FIFO, dua berkas tes antrean terdampak diuji ulang **10/10 lulus, 721 assertion**. Regresi pengkajian, alur klinis, dan antrean operasional terarah **65/65 lulus, 1.176 assertion**; pengaturan, riwayat, dan antrean tambahan **20/20 lulus, 954 assertion**. Suite backend penuh tidak diulang setelah koreksi terakhir. TypeScript, build, Pint, dan pemeriksaan diff lulus. UAT browser interaktif dan pratinjau cetak belum dijalankan pada revisi ini.
