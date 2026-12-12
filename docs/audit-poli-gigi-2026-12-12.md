# Audit dan penyesuaian Poli Gigi — 12 Desember 2026

Kajian menggunakan versi `1152f9e` sebelum rangkaian revisi Poli Gigi. Perubahan dikerjakan di atas `9339c2b`. Migrasi penambahan kolom draf odontogram sudah berjalan di PostgreSQL lokal. Belum ada deployment ke server.

## Keputusan sesuai arahan klinik

- Setelah dokter menekan **Mulai pemeriksaan**, kartu profil disembunyikan. Lebar konten, judul, deskripsi identitas dan tombol Kembali mengikuti halaman pemeriksaan lain. Stepper horizontal menampilkan satu langkah aktif. Urutannya **Catatan Klinis (SOAP)** → **Odontogram** → **Tindakan & Obat** → **Konfirmasi & Simpan**. Dokter bisa langsung memilih langkah mana pun atau memakai tombol Lanjut dan Sebelumnya.
- Acuan perawat, profil, lampiran dan akses riwayat tersedia melalui tombol Ringkasan pengkajian di header yang membuka dialog. Peringatan klinis penting tetap terlihat. Langkah konfirmasi memuat catatan, lokasi gigi, pelaksana, obat, dan tujuan pasien berikutnya.
- Catatan SOAP, ringkasan odontogram dan satu temuan yang sedang diedit disimpan otomatis setelah jeda 1,2 detik atau saat pindah langkah. Dokter bisa mencoba ulang jika penyimpanan gagal. Temuan yang belum dikonfirmasi disimpan terenkripsi di kolom `pemeriksaan.dental_finding_draft`. Saat dibuka kembali, kunjungan dengan draf temuan langsung menampilkan odontogram. Dokter harus menyimpan temuan atau membatalkannya sebelum menandatangani.
- Isian diagnosis, tindakan dan resep yang belum ditambahkan tetap ada selama perpindahan langkah. Agar tersimpan di server, entri tersebut perlu ditambahkan. Form mengingatkan dokter jika ada entri yang belum ditambahkan saat finalisasi.
- Peta empat baris menampilkan 32 gigi tetap dan 20 gigi sulung. Klik nomor memilih seluruh gigi, klik poligon memilih permukaan dan membuka dialog kondisi. Diagnosis baru tidak meminta lokasi atau keterangan tambahan. Mode Catat kondisi terpisah dari Pilih elemen tindakan. Pilihan beberapa FDI dibawa ke form tindakan per gigi dan dapat dikoreksi di sana tanpa mengubah temuan. Scaling memakai cakupan RA, RB, atau keduanya dan tidak menyisipkan gigi terakhir yang diklik. Lokasi tersimpan pada tindakan, persetujuan dan RME.
- SOAP hanya memuat S dan O berdampingan, diikuti A dan P berdampingan pada desktop serta Diagnosis di bawahnya. Objektif diisi dokter tanpa menyalin observasi perawat. Catatan ekstraoral dan intraoral dokter yang telah tersimpan digabungkan ke objektif saat draf disimpan kembali. Kolom edukasi dan kontrol dihilangkan dari SOAP. Pilihan tindak lanjut Selesai, Kontrol/Lanjutan dan Rujuk Foto tampil langsung pada konfirmasi. Tanggal kontrol dan catatan lanjutan mengikuti pilihan tersebut. Pada layar sempit susunan menjadi satu kolom. Diagnosis dan rencana tidak menjadi tahap terpisah di luar SOAP.
- Daftar diagnosis dapat dicari melalui satu kolom. Pilihan manual hanya meminta teks diagnosis. IP berarti Pulpitis Ireversibel dan HP berarti Hiperemia Pulpa.
- Sembilan diagnosis kebutuhan kesehatan gigi dan mulut merupakan diagnosis asuhan perawat/TGM. Diagnosis medis ditetapkan dokter.
- Perawat mengisi pengkajian gigi, risiko penyakit, alergi, obat, nyeri, observasi oral, asuhan dan DHE sesuai konfigurasi klinik. Pengkajian sistem tubuh Poli Umum tidak disalin menjadi form gigi.
- Tekanan darah dan suhu menjadi pengukuran inti gigi. Input tambahan tetap tersedia; pengukuran yang belum dilakukan tidak dibuat normal secara otomatis.
- Kehamilan, menyusui dan obat rutin merupakan informasi terpisah. Mengubah status kehamilan tidak menghapus informasi obat.
- Lokasi tindakan mengikuti cakupannya: umum, rahang, atau satu/beberapa elemen. Seluruh 16 layanan acuan klinis tersedia melalui master tindakan, ICD-9-CM dan input manual. Default master merupakan saran awal yang dapat dikoreksi sesuai tindakan; layanan umum tidak dipaksa memiliki elemen gigi.
- Nama pemeriksa menggunakan petugas yang ditugaskan pada kunjungan; tidak dikunci pada daftar nama contoh.

- Tindakan dan obat menggunakan dua kolom seimbang pada layar lebar dan satu kolom pada layar sempit. Tindakan tersedia dicari dari satu pemilih, dilengkapi pencarian ICD-9-CM atau input manual. Entri tercatat menggunakan kartu ringkas agar tidak memerlukan tabel lebar di dalam kolom.
- Legenda dan dialog kondisi mendukung kalkulus, gigi sensitif dan gigi yang sudah dicabut. Rincian klinis dan tes menjadi pilihan tambahan. Bila konfigurasi klinik mewajibkan rincian karies, kolomnya tersedia sebelum finalisasi. Peta serta istilah Objektif, Asesmen dan Rencana diselaraskan pada RME layar dan cetak. Validasi addendum menerima satu catatan objektif dan tetap menolak pengosongannya.

## Perbaikan fungsional

1. Lokasi tindakan beberapa gigi dibandingkan sebagai himpunan saat memeriksa duplikasi. Urutan pilihan pengguna tetap dipertahankan pada penyimpanan.
2. Permukaan tindakan divalidasi: harus memiliki lokasi gigi, hanya menggunakan kode sah, dan pilihan seluruh gigi tidak dicampur dengan permukaan tertentu.
3. Pergantian rencana dari kontrol ke selesai/rujuk foto membersihkan tanggal kontrol lama serta menyelaraskan reservasi tindak lanjut. Rujuk foto membutuhkan catatan tujuan; kontrol membutuhkan tanggal atau rencana.
4. Entri diagnosis, temuan, tindakan dan obat yang belum ditambahkan menghalangi penandatanganan agar tidak terlewat. Draf pemeriksaan disimpan sebelum dialog pengesahan.
5. Pembatalan diagnosis, tindakan, temuan dan resep meminta alasan. Riwayat pembatalan tersedia pada bagian konfirmasi.
6. Rekam medis yang sudah ditandatangani tetap memakai tampilan detail yang menyediakan versi, koreksi/addendum dan dokumen. Form baru tidak menggantikan tampilan arsip tersebut.
7. Lokasi RA/RB dan beberapa gigi diteruskan ke riwayat rekam medis pasien, termasuk tampilan tindakan dan ringkasan teks. Data diambil dari catatan efektif, termasuk versi yang telah ditandatangani.
8. Kode preset yang mencakup beberapa kemungkinan tindakan/diagnosis tidak dipaksakan menjadi satu kode. Kode dipilih sesuai tindakan nyata; jalur manual tetap tersedia.
9. Migrasi koreksi hanya membersihkan empat kode master tindakan yang masih sama persis dengan preset awal, pada Poli Gigi. Nama/kode yang telah disesuaikan admin, unit lain dan tindakan historis tidak ditulis ulang.

## Bukti dan batas verifikasi

Revisi penyederhanaan terakhir telah lulus **83 tes backend dengan 1.374 assertion** (50 tes inti/700 assertion dan 33 tes regresi/674 assertion), **6 tes render terfokus**, dan uji interaksi React dengan DOM serta respons jaringan tiruan. Cakupan tambahan meliputi objektif tunggal sampai penandatanganan dan addendum, penolakan pengosongan objektif, persistensi kalkulus/sensitivitas/pencabutan, pemilihan beberapa elemen, koreksi cakupan tindakan, pencegahan duplikasi scaling, navigasi bebas, pemulihan draf dan percobaan ulang penyimpanan. TypeScript, build Vite, pemeriksaan format PHP terfokus dan pemeriksaan diff juga selesai tanpa error. Log revisi terbaru tersedia pada `storage/logs/dental-location-audit-*.log`. Bukti ini tidak mencakup UAT penuh pendaftaran sampai farmasi pada layout terakhir.


- Regresi tambahan terakhir lulus 33 tes/674 assertion untuk RME dan ekspor, persetujuan tindakan, kepatuhan tindakan perawat, riwayat versi klinis dan reservasi kontrol. Hasil dicatat pada `dental-location-audit-handoff.log`. Ini pengujian otomatis terisolasi, bukan UAT visual penuh.
- Pada revisi stepper, 38 tes backend pemeriksaan dokter gigi dan odontogram lulus dengan 506 assertion. Tujuh tes render terfokus, TypeScript, build dan pemeriksaan whitespace juga lulus. Status migrasi kolom draf terkonfirmasi di PostgreSQL lokal.
- Uji interaksi React dengan DOM simulasi dan respons jaringan tiruan memeriksa navigasi bebas, tombol maju dan kembali, satu panel aktif, isian tetap ada, muatan penyimpanan lokasi FDI 46 permukaan O, jeda simpan otomatis, kegagalan penyimpanan dan percobaan ulang. Pengujian server terpisah memeriksa enkripsi, pemulihan, pembatalan, penyimpanan beberapa permukaan dan penolakan finalisasi saat ada draf temuan.
- Pengujian backend terfokus mencakup katalog, pengkajian perawat, pemeriksaan dokter, odontogram, lokasi tindakan, penandatanganan, riwayat versi, dan koreksi kode master. Beberapa test lama disesuaikan karena masih mengharuskan temuan satu gigi pada scaling atau menganggap tindakan beberapa gigi harus dipecah menjadi beberapa baris.
- Test alur versi akhir berhasil: **78 assertion**, termasuk lokasi beberapa gigi pada snapshot dan rekam medis pasien.
- Test migrasi berhasil, termasuk idempotensi dan perlindungan master yang telah disesuaikan serta unit lain.
- Render baru dokter dan perawat telah lulus. Pemeriksaan tambahan mencakup empat bagian, urutan SOAP, tidak adanya tab, ID unik, pemisahan status maternal/obat dan lokasi/nyeri gigi.
- Pemeriksaan frontend lama belum seluruhnya hijau. Sebanyak 33 kegagalan yang teramati dalam pemeriksaan luas juga dapat direproduksi pada sumber `9339c2b` melalui loader baseline terisolasi. Banyak assertion masih mengharuskan tab, bridge diagnosis dan susunan lama; jangan menganggap seluruh suite telah lulus. Tiga kelompok assertion yang langsung berubah karena susunan baru sudah diselaraskan.
- Pengujian browser sebelumnya memakai pasien dan petugas sintetis pada database SQLite terisolasi, bukan database operasional PostgreSQL. Telah dilalui: kirim pengkajian perawat, mulai pemeriksaan, tinjau handover, diagnosis calculus, scaling RA, delegasi ke TGM, persetujuan lisan dan tanda tangan dokter, sampai antrean tindakan perawat.
- Penyelesaian tindakan TGM, farmasi dan pendaftaran belum diverifikasi ulang seluruhnya melalui browser pada layout terakhir. Pada revisi terbaru, tampilan peta gigi serta dua kolom tindakan dan obat telah diperiksa langsung secara baca saja melalui browser lokal. Data pasien operasional tidak dipakai untuk pengisian atau finalisasi uji. Uji backend lintas tahap tersedia, tetapi tidak menggantikan UAT visual.
- Windows sempat kehabisan memori virtual pada pengujian luas. Hasil proses yang berhenti karena memori tidak dihitung sebagai lulus. Log pemeriksaan berada di `storage/logs/dental-*.log`.

## Koreksi anatomi dan interaksi odontogram

- Anterior (FDI posisi 1–3, tetap maupun sulung) menggunakan empat bidang berbentuk silang dan target tipis untuk tepi insisal. Posterior menggunakan empat bidang keliling dan bidang oklusal di tengah. Mesial/distal mengikuti kuadran, labial/bukal mengikuti jenis gigi, palatal/lingual mengikuti rahang.
- Kode internal `O` dipertahankan untuk bidang oklusal/insisal agar data historis tidak dipindahkan secara spekulatif. Label interaktif menyebut Insisal pada anterior dan Oklusal pada posterior. Label pada tabel RME dan cetak mengikuti nomor gigi yang dicatat, sehingga anterior disebut Insisal dan posterior disebut Oklusal.
- Legenda menerangkan warna yang digunakan aplikasi, simbol yang benar-benar digambar, singkatan permukaan, dan perbedaan putih belum dinilai dengan pilihan Sehat. Warna aplikasi tidak diklaim sebagai satu standar warna nasional.
- Border kotak di tiap gigi, pilihan kondisi, bidang peta dan pembungkus berulang dialog dikurangi; garis pembagi anatomi SVG dipertahankan. Disclosure memakai chevron yang sama dengan pengkajian, tanpa segitiga bawaan browser. Footer memakai pola permukaan/sticky dan tombol standar aplikasi.
- Tes klinis merupakan bagian temuan per gigi, disimpan pada `odontogram_findings.details`, bukan tindakan. Hasil termal, perkusi, palpasi dan mobilitas tersedia dalam draf terenkripsi, temuan tersimpan, snapshot final, tabel dokter dan RME/cetak. Ringkasan server kini membaca nilai terstruktur sekalipun teks ringkasan dari klien tidak ada. Tes gigi alami tidak ditawarkan untuk gigi hilang, dicabut, belum erupsi, pontik, implan dan gigi tiruan lepasan.
- Uji baru memeriksa tes klinis melalui draf → konfirmasi → tanda tangan → RME, perbedaan bentuk/label anterior–posterior, orientasi permukaan, serta pemilihan elemen tindakan tanpa mengubah temuan. Uji DOM memeriksa pemindahan beberapa FDI ke tindakan, koreksi elemen, penolakan FDI tidak valid, scaling RA/kedua rahang tanpa nomor gigi tambahan, dan hasil tes klinis di draf.

Referensi anatomi yang dibaca: [Scheid, Basic Terminology for Understanding Tooth Morphology](https://samples.jblearning.com/9781284218244/9781284218251_CH01_Scheid_Secured.pdf) dan [contoh formulir RSGMP Universitas Hasanuddin](https://repository.unhas.ac.id/id/eprint/38280/3/J015211009_tesis_27-08-2024%20dp.pdf). Referensi membedakan tepi insisal anterior dan bidang oklusal posterior; contoh formulir memakai empat baris FDI dengan bentuk anterior dan posterior berbeda.

## Pemetaan formulir klinis dan tindakan berdasarkan lokasi

Pemetaan ini dikonfirmasi kembali oleh pengguna: revisi khusus Poli Gigi, lokasi mengikuti tindakan dan boleh dikoreksi pada form tindakan. Empat langkah utama dipertahankan.

| Isian acuan | Implementasi |
| --- | --- |
| Elemen gigi | Mode pilih elemen pada odontogram, klik satu atau beberapa gigi pada diagram. Pilihan ini konteks untuk tindakan, bukan temuan sehat/penyakit. |
| Diagnosis kedokteran gigi | Langkah Catatan Klinis bagian Diagnosis; beberapa diagnosis dapat ditambahkan, nama lengkap/singkatan dan saran ICD-10 ditampilkan. Manual tetap tersedia dan kode tidak dipaksakan untuk label gabungan yang ambigu. |
| Daftar konsultasi, medikasi, scaling, tambalan, PSA dan pencabutan | Langkah Tindakan & Obat, dengan master layanan/ICD-9-CM/manual, lokasi per item dan pelaksana dokter/perawat. |
| Sembilan masalah kebutuhan asuhan gigi | Pengkajian perawat/TGM; hasil tersedia pada ringkasan pengkajian, tidak dimasukkan sebagai diagnosis penyakit dokter. |
| Tindakan perawatan selanjutnya | Pilihan tunggal yang terlihat pada Konfirmasi & Simpan; kontrol membuat rencana kunjungan, Rujuk Foto mencatat jenis foto dan catatan. |
| Terapi obat minum | Daftar resep di kolom obat; beberapa obat dapat ditambahkan dengan jumlah dan aturan pakai, mengikuti alur resep klinik/farmasi yang ada. |

- Scaling RA/RB/kedua rahang menggunakan pilihan cakupan rahang. Perubahan cakupan pada preset scaling standar menyesuaikan nama tindakan kunjungan tanpa mengubah master. Duplikasi scaling yang sama di lokasi sama dicegah meskipun dipilih dari preset RA dan RB berbeda.
- Tindakan per gigi membawa beberapa elemen dari odontogram. Koreksi pada form tindakan membuka diagram, tanpa input nomor FDI. Permukaan dicatat per gigi di odontogram, tidak dibagikan ke beberapa sasaran tindakan. API menolak permukaan bersama untuk lebih dari satu gigi; data historis tidak diubah.
- API memvalidasi konsistensi cakupan yang dikirim wizard. Cakupan per gigi memerlukan elemen dan tidak digabung rahang; cakupan rahang memerlukan rahang tanpa daftar elemen. Permintaan lama tanpa field cakupan tetap kompatibel. Pilihan UI tidak menjadi catatan tindakan sampai Tambah tindakan berhasil; temuan klinis tetap disimpan terpisah.
- Pilihan elemen UI diingat melalui riwayat halaman Inertia per kunjungan. Ini bukan penyimpanan draf tindakan di server. Tindakan terkonfirmasi tersimpan pada database, sedangkan SOAP dan temuan yang sedang diedit memiliki autosave server tersendiri.
- Rujuk Foto pada tindak lanjut merupakan rencana klinis, bukan bukti foto sudah dikerjakan atau surat rujukan sudah dikirim.

Rujukan pembanding: [SATUSEHAT use case Gigi](https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-jalan-gigi/) memisahkan pemeriksaan/odontogram, diagnosis dan tindakan; [terminologi SATUSEHAT](https://satusehat.kemkes.go.id/platform/docs/id/terminology/) membedakan kode diagnosis dan prosedur. Implementasi lokal ini tidak menyatakan integrasi SATUSEHAT sudah tersertifikasi atau aktif.

## Penerimaan berikutnya

Untuk penerapan di lingkungan lain, jalankan migrasi kolom draf `2026_12_12_180000_add_dental_finding_draft_to_pemeriksaan` bersama rilis aplikasi. Tinjau layout terakhir bersama dokter gigi/TGM pada perangkat klinik, lakukan penerimaan pengguna klinis pada perangkat klinik, kemudian jalankan regresi penuh dan migrasi pada lingkungan PostgreSQL uji sebelum penerapan operasional. Dokumen ini tidak menyatakan sistem bebas seluruh cacat atau sudah diterapkan di server.

Referensi penelaahan kode: [ICD-10 K00–K14](https://classbrowser.nhs.uk/ICD-10-5TH-Edition/vol1/block-k00-k14.htm), [WHO ICD-DA](https://iris.who.int/bitstream/10665/40919/1/9241544678_eng.pdf?ua=1), [ICD-9-CM prosedur oral](https://eciemaps.sanidad.go.id/assets/statics/es/accessible/cie9mc/tabular_list/tl_pro_05.html). Penetapan diagnosis dan kode akhir tetap berdasarkan penilaian pemeriksa.

## Tindak lanjut audit — 13 Desember 2026

- Riwayat tersimpan perawat: garis pemisah header dan konfirmasi riwayat melintasi lebar kartu; garis per nilai dihapus. Riwayat infeksi lama tidak lagi ditampilkan sebagai isian riwayat terkini. Nilai lama tetap berada di penyimpanan dan tidak dihapus.
- Label riwayat gigi diperjelas di pengkajian perawat, ringkasan dokter, addendum, dokumen dan rekam medis menjadi “Riwayat perawatan gigi di luar klinik ini”. Instruksi meminta jenis perawatan, fasilitas/waktu bila diketahui, serta keluhan atau komplikasi.
- “Keterangan penunjang” kini tersedia untuk seluruh pasien gigi, dengan obat saat ini sebagai bagian utama. Isian kehamilan/menyusui hanya ditampilkan untuk pasien berjenis kelamin perempuan. Bagian nutrisi/kebutuhan tetap mengikuti pengaturan `gigi_additional_assessment`; nilai atau error lama tetap membuka bagian untuk peninjauan.
- Ringkasan pengkajian awal dokter memakai disclosure dan tombol Buka/Tutup bersama yang sama, dengan perataan vertikal konsisten. Seleksi elemen gigi dan pilihan temuan memakai palet netral; fokus keyboard tetap terlihat. Baris aksi profil pasien memakai tombol teks ketika dua aksi akan memakai ikon yang sama. Login memakai kontrol kata sandi bersama yang sudah mendukung tampil/sembunyikan, tanpa kontrol tumpang tindih.
- Autosave SOAP dan bagian pemeriksaan memakai JSON fetch dan tidak memicu navigasi Inertia. Status simpan dan kegagalan tetap muncul di formulir; toast hanya digunakan untuk kegagalan yang menggagalkan aksi lanjutan.
- Log PostgreSQL lokal pada 12 Desember menunjukkan SQLSTATE `42703`: kolom `tindakan_kunjungan.dental_region` tidak ada saat memeriksa duplikasi tindakan, serta `pemeriksaan.dental_follow_up` tidak ada saat menyimpan catatan. Migrasi `2026_12_12_100000_add_dental_revamp_columns` tertunda pada database `klinik_pratama`; migrasi tersebut dan koreksi katalog terkait sekarang sudah diterapkan lokal (batch 17). `migrate:status` tidak menunjukkan migrasi pending. Tidak ada deployment server.
- Setelah migrasi, 29 tes backend untuk pengkajian, penyimpanan JSON tanpa navigasi, tindakan, odontogram, tindak lanjut dan alur end-to-end lulus (586 assertion). Tes frontend riwayat tersimpan dan kontrol kata sandi lulus; TypeScript, build produksi, Pint, dan `git diff --check` juga lulus.
- Log yang sama memuat satu error historis berbeda pada farmasi (`obat_batch.tanggal_kadaluarsa`, 22:08). Kode saat ini memakai kolom `expired_at` dan tidak merujuk `tanggal_kadaluarsa`; error tersebut bukan query tindakan gigi dan tidak termasuk masalah yang telah direproduksi atau diperbaiki dalam tindak lanjut ini.
- Uji browser operasional tidak dijalankan ulang karena pengguna memilih melakukan UAT mandiri nanti. Tes HTTP backend tidak menggantikan verifikasi browser pada lingkungan klinik.


## Penutupan audit fungsional lanjutan

- Pemilih elemen hanya diagram. Kolom pencarian/pengetikan nomor FDI dihapus dari odontogram dan koreksi tindakan. Cakupan RA/RB/kedua rahang tetap di tindakan yang membutuhkannya.
- Permukaan klinis disimpan per gigi. Form tindakan tidak lagi menampilkan kumpulan permukaan untuk banyak gigi. Server menolak permukaan bersama untuk beberapa FDI. Tidak ada migrasi atau penghapusan catatan lama.
- Penanda “opsional” dan heading/deskripsi tambahan di atas pasangan kolom Tindakan & Obat dihapus.
- Alasan pembatalan diagnosis, resep, tindakan dan temuan gigi menerima satu karakter termasuk `-`; kosong/spasi tetap ditolak. Koreksi SOAP/odontogram final mengikuti aturan yang sama. Catatan asli, penulis dan jejak versi tetap disimpan. Kebijakan Poli Umum tetap berlaku. Alasan pertimbangan klinis alergi obat mengikuti pemeriksaan keselamatan resep, bukan konfirmasi pembatalan.
- Mode manual membersihkan pilihan master/terminologi lama. Penanda gigi terpilih menggunakan warna/ring yang tersedia pada tema, menggantikan token `primary` yang tidak didefinisikan sehingga seleksi sebelumnya tidak tampak jelas.
- Ditemukan dan diperbaiki jalan buntu resep saat alergi cocok: form gigi memakai pencocokan alergi bersama, menyediakan pertimbangan klinis, menampilkan kegagalan server, dan membersihkan pertimbangan saat obat berganti. Resep luar menerima jumlah pecahan sesuai kontrak server; signa tetap wajib.
- Referensi klinis dicocokkan: 22 kelompok diagnosis, 16 prosedur, 9 kebutuhan asuhan, kebiasaan, riwayat penyakit, kehamilan/menyusui/pengencer darah, tindak lanjut dan resep tersedia. Nama dokter contoh tidak dijadikan data tetap. Kategori pendaftaran adalah konteks/prioritas pencarian layanan, bukan pengunci tindakan yang boleh dicatat.

Bukti terbaru (`storage/logs/dental-final-audit-*.log`):

- 96 pengujian backend unik lulus setelah penyesuaian satu ekspektasi lama tentang panjang alasan: 19 pemeriksaan/keselamatan, 14 pendaftaran/perawat/katalog/end-to-end, 29 odontogram, dan 34 regresi RME/consent/perawat/versi/reservasi/alur umum. Suite regresi awal berisi 63 kasus (62 lulus, satu ekspektasi lama gagal); seluruh 29 kasus odontogram diulang dan lulus setelah ekspektasi diperbarui.
- Pengujian baru `DentalEncounterEndToEndTest` benar-benar melakukan request pendaftaran kategori scaling → pengkajian perawat → dokter → TGM → farmasi → selesai. Memverifikasi cakupan RA+RB, stok BHP dan obat sekali potong, larangan finalisasi ulang, diagnosis asuhan serta isi RME.
- 7 tes render terarah lulus. Uji DOM interaktif memeriksa pilihan diagram, koreksi elemen, ketiadaan permukaan bersama, payload scaling, alergi dan pertimbangannya, perpindahan langkah, autosave, gagal simpan dan retry.
- Render statis dari komponen aktual dengan data sintetis diperiksa pada Edge untuk odontogram dan dua kolom tindakan/resep. Ini pemeriksaan visual komponen, bukan UAT interaktif seluruh peran melalui browser.
- Seluruh pengujian backend di atas menggunakan SQLite terisolasi. Database aplikasi lokal tetap PostgreSQL. Tidak ada perubahan data pasien operasional atau deployment server pada audit ini.

- Pemeriksaan TypeScript (`npm run types:check`), build produksi (`npm run build`), Pint pada PHP yang diubah, dan `git diff --check` lulus. Pemeriksaan ini terarah; bukan klaim seluruh suite proyek bebas kegagalan.


## Audit setelah checkpoint odontogram

Ketentuan terbaru menggantikan catatan sebelumnya yang membatasi permukaan hanya di odontogram. Permukaan tindakan sekarang opsional per FDI melalui `tooth_surfaces`, dengan referensi/prefill temuan yang dapat dikoreksi atau dikosongkan. Sinkronisasi mengganti seluruh chip sesuai pilihan terkini tanpa mengubah temuan. Default master tetap dapat diganti ke umum, rahang, kuadran atau per gigi.

Snapshot awal: `checkpoint/odontogram-20261212`, commit `b0e890eeb437bec897d923071b69a20d0bcc592a`. Migrasi kolom JSON nullable berhasil pada PostgreSQL lokal (batch 16); bukan deployment server. RME, ekspor, riwayat dokter dan rencana persetujuan mempertahankan lokasi per gigi.

Verifikasi: 104 tes backend unik lulus pada SQLite terisolasi, 10 tes frontend terarah unik lulus, TypeScript/build/Pint/diff check lulus. Uji handler frontend bukan UAT browser penuh. Laporan sesi: `C:/Users/Lenovo/Documents/Codex/2026-12-12/bu/outputs/audit-odontogram.md`.

## Konsistensi tampilan dan narasi — revisi lanjutan

- Riwayat tersimpan kedua perawat memakai pemisah header dan pemisah antarisi. Judul section perawat gigi tidak bernomor. Lokasi keluhan, skala nyeri, dan sumber informasi sejajar tiga kolom pada layar lebar dan bertumpuk penuh pada layar kecil.
- Observasi mukosa menggunakan tombol catatan dengan pola tombol aplikasi. Temuan abnormal membuka rincian lokasi/uraian; wajah memiliki rincian sisi dan lokasi. Isian tetap dicatat petugas, tidak dibuat otomatis sebagai fakta klinis.
- Input lingkar perut dan section kondisi awal/triase disembunyikan pada pengkajian gigi. Peringatan tanda bahaya tetap tersedia. DHE berada sebelum ringkasan/serah terima dan terbuka sejak awal.
- Isian tambahan pengkajian gigi dikendalikan pengaturan `gigi_extra_fields`; tombol pengalih di layar perawat dihapus. Data terdahulu dan error validasi tetap dapat ditinjau.
- Indikator langkah dan seleksi temuan dokter menggunakan palet netral aplikasi. Dropdown pencarian menggunakan portal Radix, menyesuaikan ruang viewport dan dapat digulir. Pilihan tindak lanjut menggunakan komponen Button bersama, dengan detail yang mengisi lebar tersedia.
- Resep tercatat dipisahkan dari formulir input, memiliki label jumlah/aturan pakai dan aksi cetak. Cetak resep gigi mencakup resep klinik dan luar melalui `cakupan=semua`; aksi resep luar tetap hanya mencetak obat luar. Otorisasi kunjungan tetap berlaku, termasuk penolakan dokter lain. Tautan kembali mengarah ke tab resep.
- Narasi Peta Gigi menjelaskan cakupan umum, rahang, kuadran, atau elemen gigi pada langkah Tindakan & Obat. Label opsional yang tidak perlu dan istilah keluwesan finalisasi dihapus. Perbaikan pengetikan narasi mempertahankan teks manual ketika pengguna mengganti seluruh isi.

### Bukti verifikasi revisi ini

- 42 tes backend lulus, 1.003 assertion: pengaturan klinis, dokumen resep/otorisasi, pengkajian gigi, pemeriksaan dokter gigi, dan alur end-to-end. Log: `storage/logs/dental-ui-backend-final.log`. Tes HTTP memakai SQLite terisolasi.
- 9 tes frontend terarah lulus; pemeriksaan urutan DHE dan kondisi awal tersembunyi ditambahkan lalu tes perawat diulang. Log: `storage/logs/dental-ui-frontend-final.log` dan `storage/logs/dental-ui-nurse-final.log`.
- TypeScript dan build produksi lulus. Pint memperbaiki format PHP terkait. Pemeriksaan diff tidak menemukan whitespace error. Ini bukan klaim seluruh suite lama telah dijalankan atau bebas kegagalan.
- UAT browser interaktif menggunakan PostgreSQL terpisah `klinik_dental_ui_uat_20261212` dan pasien/akun sintetis. Pengkajian perawat disimpan; SOAP/diagnosis K03.6, temuan gigi 26, scaling rahang atas, resep klinik, persetujuan lisan, serta finalisasi dokter berhasil. Antrean diteruskan ke TGM, pelaksanaan TGM disimpan, lalu resep masuk farmasi. Rencana penyerahan dan telaah apoteker tersimpan dengan status layak dilanjutkan.
- Dropdown diagnosis yang dibuka dekat batas layar dapat beralih ke atas dan digulir. Seleksi temuan pada tema gelap terlihat setelah transisi. Pilihan kontrol/rujukan menampilkan kolom terkait. Dokumen resep klinik memuat obat, jumlah, dan aturan pakai.
- Batas UAT: sesi browser berakhir sebelum klik penyerahan obat terakhir. Pendaftaran melalui browser, seluruh variasi klinis, native print preview, dan pengecekan visual ulang perubahan kecil terakhir belum diverifikasi. Alur lengkap pendaftaran sampai penyerahan/selesai dan pemotongan stok tercakup tes HTTP end-to-end, bukan bukti browser untuk langkah yang belum dijalankan. Pengguna memilih melakukan pengujian mandiri nanti.

### Kesiapan pengujian mandiri

Dokter `drg. Hendra Wijaya, Sp.KG` tersedia pada aplikasi lokal `http://localhost:8000` tanggal **12 Desember 2026** melalui jadwal khusus aktif 00.00–23.59. Resolver jadwal telah memverifikasi ketersediaannya. Jadwal rutin tidak diubah; tidak ada perubahan pasien operasional. Database UAT juga memiliki dokter sintetis tersedia pada tanggal yang sama dan kunjungan `UJI-GIGI-2` masih berupa draf pemeriksaan. Tidak dilakukan deployment server.
