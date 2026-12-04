# Audit temuan staging — 3 Desember 2026

## Koreksi lanjutan sesuai arahan pengguna

Bagian ini menggantikan keputusan awal tentang tujuan finalisasi dan tab Surat medis di bawah. Finalisasi kembali menuju daftar pemeriksaan. Tab Surat medis disembunyikan dari pemeriksaan kedua poli. Penerbitan surat memakai halaman Persuratan yang sudah memiliki validasi dan layanan penerbitan lengkap.

Profil pasien bagian Surat medis kini juga menampilkan kunjungan dengan pemeriksaan final meskipun belum memiliki surat. Tombol Terbitkan surat medis hanya tersedia untuk dokter penanggung jawab, pada status pascapemeriksaan, dengan versi catatan bertanda tangan yang integritasnya valid. Endpoint penerbitan tetap memeriksa kewenangan tersebut. Kunjungan yang hanya terlihat karena relasi rujukan tidak memberi hak menerbitkan surat atas nama dokter lain. Tautan arsip surat tetap tersedia. Halaman penerbitan yang dibuka dari profil kembali ke bagian Surat medis pasien saat batal, kembali, atau berhasil menerbitkan; asal lain tetap kembali ke Persuratan. Tautan cetak lama tidak mengarah ke tab Surat medis yang disembunyikan.

Pada pengkajian gigi, validasi ekstraoral sebelumnya menghapus seluruh baris ringkasan otomatis sebelum mengecek kelengkapan. Validasi kini menerima rincian otomatis yang terisi sehingga catatan manual tambahan tidak wajib. Validasi catatan kosong pada temuan yang memerlukan rincian dan rincian mukosa abnormal tetap berlaku. Tidak ada lokasi, sisi, atau tindakan komunikasi kepada dokter yang dikarang oleh sistem.

Verifikasi koreksi lanjutan: TypeScript dan build lulus. Batch backend 54 kasus menghasilkan 52 lulus dan 2 ekspektasi navigasi/letak prop yang perlu diperbarui; uji ulang kedua berkas terkait lulus 15/15 dengan 619 assertion. Suite frontend menghasilkan 323/325 lulus, dengan dua ekspektasi tab Surat medis lama yang sudah diperbarui; uji ulang navigasi kedua poli lulus 4/4. Pemeriksaan ini lokal, belum merupakan uji perangkat atau penerapan server.

## Lingkup dan status

Audit dan perbaikan dilakukan pada checkout lokal branch `stagingdeploy`. Domain `https://rmeklinikpratama.web.id` merespons HTTPS dan mengarahkan pengunjung tanpa autentikasi ke `/login` pada pemeriksaan baca saja. Perubahan ini belum dikirim atau diterapkan ke server. Tidak ada migrasi atau perubahan data server dalam pekerjaan ini.

## Penandatanganan tindakan di perangkat

**Penyebab:** halaman sesi memasukkan formulir pasien dalam iframe, tetapi `ProcedureSignatureController::patientView()` dan middleware proteksi klinis mengirim `X-Frame-Options: DENY`. Kombinasi ini menyebabkan browser menolak formulir di perangkat meskipun URL yang sama bisa dibuka melalui QR.

**Perbaikan:** tombol membuka formulir pasien di tab baru dengan `noopener noreferrer`. Instruksi menjelaskan penggunaan kode pendamping dan cara kembali. Halaman setelah tanda tangan menjelaskan bahwa tab dapat ditutup. Proteksi iframe, token sesi, pairing, kedaluwarsa, verifikasi identitas, dan konfirmasi saksi tetap berlaku.

## Navigasi dokter dan perawat pada kedua poli

- Tab pemeriksaan disimpan pada URL `?tab=...` melalui navigasi Inertia yang mempertahankan keadaan formulir dan posisi halaman. Prop tab dari redirect server disinkronkan kembali dengan tab aktif.
- Tombol kembali dari persetujuan dan sesi tanda tangan memakai tujuan alur yang eksplisit. Riwayat umum browser tidak lagi mengganti tujuan tersebut.
- Dokter kembali ke pemeriksaan tab **Tindakan**. Perawat kembali ke bagian **Saksi persetujuan** pada dasbor. Setelah konfirmasi saksi berhasil, perawat langsung diarahkan ke bagian tersebut. Pembatalan sesi oleh dokter kembali ke tab Tindakan.
- Koreksi coding kembali ke tab **Diagnosis**.
- Halaman pemeriksaan bersama dipakai Poli Umum dan Poli Gigi; perilaku tab dan finalisasi berlaku pada keduanya.

## Checklist perawat gigi

Kontrol konfirmasi tidak adanya kondisi khusus, operasi, rawat inap, atau kehamilan sebelumnya dibatasi dengan `!isDental`. Batas tersebut dihapus sehingga checklist juga tersedia di Poli Gigi. Konfirmasi tetap harus dipilih petugas; tidak dicentang otomatis dan tidak menimpa keterangan yang sudah diisi.

## Pilih satu atau semua temuan untuk diagnosis

- Poli Umum: pilihan satu temuan tetap tersedia. Tombol pilih semua mengisi keterangan draf dari temuan lokasi tubuh, sistem, dan ringkasan pemeriksaan yang tersimpan. Keterangan mengikuti batas 2.000 karakter dan memberikan pemberitahuan bila dipotong; temuan lengkap tetap ada pada pemeriksaan.
- Poli Gigi: pilih semua menyiapkan antrean usulan per gigi dan kondisi. Usulan yang sudah tercatat dilewati. Setelah dokter meninjau dan menyimpan satu diagnosis, draf berikutnya disiapkan. Gigi dan permukaan tidak digabung menjadi satu diagnosis yang kehilangan konteks.
- Pengguna dapat menghentikan antrean atau memilih satu temuan lain. Perubahan odontogram membatalkan antrean lama agar tidak melanjutkan usulan dari konteks yang berubah.
- Tidak ada penyimpanan massal atau penetapan diagnosis tanpa tinjauan dokter. Katalog WHO yang aktif tetap menjadi sumber kode diagnosis.

## Setelah finalisasi pemeriksaan

**Penyebab:** endpoint finalisasi mengarah ke daftar pemeriksaan, dan endpoint rujukan hanya mengizinkan pemeriksaan yang masih dapat diedit.

**Perbaikan:** finalisasi sukses tetap membuka pasien yang sama pada tab **Surat medis**. Dokter dapat menerbitkan surat dan membuka tab **Rujukan internal**. Rujukan setelah finalisasi memerlukan dokter yang berwenang atas kunjungan, tanggal pelayanan yang diizinkan, kunjungan tidak batal, dan integritas versi pemeriksaan yang valid. Rujukan ke poli yang sama dan rujukan aktif duplikat tetap ditolak. Penerbitan dicatat pada audit log tanpa mengubah versi pemeriksaan yang telah ditandatangani.

## Dokumen menyesuaikan input

Ringkasan RME untuk perawat menggunakan `includeUnassessed: false`. Ringkasan dokter dan versi historis juga mengecualikan sistem tanpa penilaian atau catatan. Sistem yang benar-benar dinilai, termasuk hasil negatif yang dikonfirmasi dan catatan ketidakpastian, tetap ditampilkan. Tabel cetak yang tidak mempunyai baris terisi sudah mengembalikan `null` sehingga tidak membuat section kosong.

Data lama yang benar-benar telah dicatat tidak dihapus hanya karena pengaturan formulir saat ini berubah. Pengaturan tampilan saat ini tidak boleh menghapus isi catatan historis. Cetak pengkajian perawat sebelumnya sudah memfilter sistem yang belum dinilai; perilaku tersebut dipertahankan.

## Audit per template Excel

Semua endpoint template kini menggunakan lembar pertama **Data** dan lembar kedua **Panduan**. Header mesin tetap berada di baris 1, pengisian mulai baris 2, dan Panduan memetakan nama kolom ke istilah aplikasi, aturan pengisian, serta contoh. Data awal kosong sehingga contoh tidak ikut menjadi master atau peserta sebenarnya. Format teks diterapkan ke seluruh kolom identitas, kode, dan tanggal, termasuk baris yang baru diisi. Header dibekukan, filter tersedia, teks membungkus, serta lebar kolom diatur.

| Template | Kolom / aturan yang diperiksa | Hasil |
| --- | --- | --- |
| Obat / BHP | 10 kolom katalog: kode, KFA, nama, satuan, konversi, stok minimum, jenis, indikasi, kandungan | Panduan sesuai master item. Stok awal melalui penerimaan persediaan. Jenis dibatasi obat/BHP seperti formulir master; panjang kode/nama dan stok minimum diselaraskan. Importer hanya membaca lembar pertama dan melewati baris kosong. |
| Kepesertaan internal | 14 kolom identitas, kategori, status, unit, hak layanan, kelahiran, agama, golongan darah, alamat | Panduan menjelaskan NIK 16 digit, NIP 8–30 digit, tanggal YYYY-MM-DD, L/P, hak layanan 1/0, dan kewajiban data. Importer yang sudah ada hanya membaca lembar pertama. |
| Referensi medis | `code`, `display`, `code_type` | Nama kolom diselaraskan dengan data katalog. Alias lama `title`/`type` tetap diterima importer. Sistem dan rilis dipilih pada formulir impor; sumber resmi tetap diperlukan. |
| SOP persetujuan tindakan | 7 kolom identifikasi/SOP dan 7 bagian penjelasan | Panduan menerjemahkan seluruh kolom, pilihan mode dan poli, batas 500 baris, serta status hasil impor sebagai draf yang harus ditinjau dan diterbitkan. |

**Bug tambahan:** impor obat memanggil `DB::transaction()` tanpa import kelas facade DB. Error tertangkap sebagai pesan gagal umum sehingga semua impor dapat gagal. Import facade diperbaiki dan exception sistem dilaporkan ke log. Uji unduh–isi–impor membuktikan nol awal kode tetap utuh dan Panduan tidak dianggap data; baris jenis/stok minimum yang tidak valid membatalkan seluruh impor. Template kosong ditolak dengan petunjuk pengisian, sehingga tidak dilaporkan sebagai impor sukses.

Ekspor laporan/master untuk dibaca pengguna tetap memakai label manusia. Berkas ekspor tidak otomatis menjadi template impor; workbook SOP memang mendukung pertukaran dengan kolom yang sama.

## Acuan ketentuan dan batas audit

Acuan RME: [Permenkes 24 Tahun 2022 pada JDIH Kemenkes](https://jdih.kemkes.go.id/documents/peraturan-menteri-kesehatan-nomor-24-tahun-2022), ditandai berlaku saat diperiksa. [Naskah resmi](https://jdih.kemkes.go.id/storage/documents/pdfs/2022permenkes024.pdf) menjadi acuan prinsip keamanan, kerahasiaan, dan pencatatan pelayanan. Penilaian kode di sini berfokus pada akses sesuai peran/poli, integritas catatan, dokumentasi sesuai input, serta bukti keputusan yang dapat ditelusuri.

Hasil ini merupakan audit teknis pada lingkup temuan, bukan pengesahan keseluruhan penyelenggaraan RME. Penerapan SOP klinik, penerimaan penanggung jawab, konfigurasi dan backup server, integrasi yang diwajibkan, serta status tanda tangan elektronik tersertifikasi memerlukan bukti operasional tersendiri.

## Verifikasi lokal

- TypeScript: `npm run types:check` — lulus.
- Frontend: seluruh suite render dan keamanan sesi — **325/325 lulus**, termasuk pemilihan semua temuan, antrean draf yang tidak menyimpan otomatis, tautan perangkat tanpa iframe, dan checklist gigi.
- Backend utama: 8 berkas terkait persetujuan, pengkajian, dokumen versi, odontogram, terminologi, dan template — **82/82 lulus, 1.384 assertion**.
- Backend lanjutan setelah penyempurnaan impor obat: `ImportTemplateAuditTest` dan `InternalClinicFlowTest` — **18/18 lulus, 208 assertion**. Batch ini mengulang sebagian cakupan template dari batch utama dan menguji aturan akhir serta template kosong.
- Build produksi: `npm run build` — lulus setelah perubahan frontend terakhir.
- Format PHP: `vendor/bin/pint --dirty` dan whitespace diff: `git diff --check` — lulus.
- Database pengujian memakai SQLite in-memory; hasil ini tidak membuktikan perilaku PostgreSQL server atau hasil penerapan ke staging.

## Pemeriksaan staging setelah penerapan

Gunakan pasien uji yang disetujui klinik untuk kedua poli: mulai sesi, buka formulir di perangkat, isi kode dan tanda tangan, pastikan dokter kembali ke tab Tindakan, lalu konfirmasi saksi dari akun perawat sesuai poli. Ulangi lewat QR pada ponsel. Selesaikan pemeriksaan dan terbitkan surat serta rujukan dari halaman yang sama. Cetak kasus tanpa ROS dan kasus dengan ROS terisi; bandingkan hasil dengan input. Unduh keempat template dan lakukan satu impor kecil yang valid serta satu impor yang sengaja salah untuk memeriksa rollback. Tampilan browser/perangkat dan aplikasi Excel asli belum diuji dalam pekerjaan lokal ini.
