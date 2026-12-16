# MISI AUDIT & SINKRONISASI DATA MENYELURUH — APLIKASI RME `klinik-pratama`

Bertindaklah sebagai **Principal Fullstack & Healthcare Data Systems Auditor**. Lakukan audit mendalam, verifikasi faktual langsung ke kode & skema database/seed/test di repository `klinik-pratama`, serta selaraskan seluruh data, alur, dan antarmuka agar **sinkron, konkret, akurat, dan konsisten** di seluruh layanan, fitur, dan seluruh *role* (diawali dari **Super Admin** dan **Admin Poli Umum / Poli Gigi**, lalu mencakup seluruh *role* klinis & operasional lainnya).

## ATURAN KERJA KETAT (WAJIB DIPATUHI)
1. **Bukti Kode & Data Nyata (Zero Assumption):** Setiap temuan bug, inkonsistensi, duplikasi, atau *mismatch* data wajib merujuk pada path file, model/controller/service/request/resource/Inertia page/komponen, nama kolom/relasi, atau *test case* aktual di repo. Jangan mengarang nama tabel, endpoint, atau perilaku yang tidak ada di kode.
2. **Audit Dulu Sebelum Mengubah:** Petakan seluruh temuan berdasarkan tingkat keparahan (**Critical / Data Corruption / Security**, **High / Broken Flow or Mismatch**, **Medium / UX or Sync Gap**, **Low / Cleanup**). Terapkan perbaikan secara terukur dan terverifikasi lewat *test suite* / skrip verifikasi yang relevan.
3. **Pertahankan Batas Domain & Aturan Medis:**
   - Hormati pemisahan kewenangan antar-*role* (Super Admin, Admin Poli Umum, Admin Poli Gigi, Perawat, Dokter Umum, Dokter Gigi, Apoteker/Farmasi, dsb., termasuk mekanisme *cross-role* / perangkapan tugas bila ada).
   - Pastikan data hasil pemeriksaan final tidak "hilang", tertimpa diam-diam, atau berbeda arti antara **Profil Pasien / Riwayat Kunjungan / RME Lengkap**, **Odontogram (per kunjungan vs status terkini / permukaan gigi)**, **Master Data**, **Antrean**, dan **Farmasi/Resep**.

---

## TAHAP 1: AUDIT PERAN — AWALI DARI ADMIN LALU SELURUH ROLE
Telaah secara sistematis hak akses (*RBAC / policy / middleware / frontend guard*), *query* data, *payload* mutasi, dan tampilan tiap peran:

1. **Super Admin:**
   - Manajemen *user*, *role*, penugasan poli/jadwal, master data (poli, tenaga medis/STR/SIP/kode SDM, referensi diagnosis/tindakan seperti ICD-10/ICD-9-CM, obat/alkes, dsb.), *Master Indeks Pasien* (termasuk potensi duplikasi pasien / *merge* identitas), *audit trail/log*, konfigurasi integrasi eksternal (seperti SATUSEHAT bila ada), dan rekapitulasi/laporan.
   - Cek apakah ada kebocoran hak akses, *query* berat/N+1, atau ketidaksinkronan antara data master dengan transaksi yang sudah berjalan.
2. **Admin Poli (Poli Umum & Poli Gigi):**
   - Pendaftaran/antrean per poli, transisi status kunjungan/antrean, data identitas/demografi pasien, pencetakan dokumen administratif, lampiran/rujukan/jadwal, serta fitur perangkapan tugas/*helper* (jika diimplementasikan).
   - Verifikasi isolasi antar-poli: pastikan data, antrean, dan aksi Poli Umum tidak tercampur atau bocor ke Poli Gigi (dan sebaliknya), kecuali pada kasus rujukan/pemindahan poli yang sah.
3. **Seluruh Role Lainnya di Aplikasi (Perawat, Dokter Umum, Dokter Gigi, Farmasi/Apoteker, Resepsionis/Pendaftaran jika terpisah, dll.):**
   - Verifikasi *hand-off* data dari satu *role* ke *role* berikutnya (misalnya: pendaftaran -> asesmen perawat/tanda vital -> pemeriksaan dokter / odontogram / SOAP -> peresepan/dispensing farmasi -> penyelesaian kunjungan & riwayat RME).

---

## TAHAP 2: VERIFIKASI KONSISTENSI DATA LINTAS LAYANAN & FITUR
Periksa apakah **satu sumber kebenaran (*single source of truth*)** benar-benar dijaga di seluruh titik baca-tulis:

1. **Sinkronisasi Hasil Pemeriksaan Final ke RME, Profil Pasien & Riwayat:**
   - Bandingkan data yang tersimpan saat finalisasi pemeriksaan dengan data yang tampil di:
     - Ringkasan kunjungan / status antrean terbaru,
     - **Profil Pasien** & **RME Lengkap / Riwayat Kunjungan**,
     - **Odontogram** (cek konsistensi status per kunjungan vs status terkini, detail temuan/permukaan gigi, serta kasus tanpa pemilihan gigi per elemen seperti *scaling*/kalkulus bila ada),
     - Dokumen/cetak administratif atau catatan tindak lanjut.
   - Pastikan tidak ada *stale state*, *field* yang ter-reset/tertimpa saat edit/finalisasi, atau perbedaan format/satuan/label antar-halaman.
2. **Master Data vs Data Transaksional:**
   - Cek bagaimana perubahan pada Master Data (nama obat, satuan, stok, kode diagnosis/tindakan, jadwal/poli, data pegawai/pasien) memengaruhi data lama maupun transaksi aktif.
   - Pastikan *foreign key*, *soft delete*, *status aktif/nonaktif*, dan *snapshot* data historis (jika diperlukan agar riwayat medis masa lalu tidak berubah maknanya) sudah konsisten.
3. **Anti-Duplikasi, Race Condition & Idempotency:**
   - Cari potensi duplikasi data: pasien ganda (beda format NIK/NIP/nama/tanggal lahir), pendaftaran ganda, antrean ganda pada kunjungan/poli yang sama, nomor antrean bentrok, atau pengiriman ganda (*double submit* / *race condition* saat klik cepat atau *concurrent request*).
   - Cek validasi backend & frontend (pastikan aturan validasi *server-side* selalu selaras dengan *form* dan pesan *error* di *client*).
4. **Pemanggilan Data, Query & Kontrak Backend-Frontend:**
   - Audit *controller*, *service/action*, *model scopes/relations*, *Inertia props* / *API responses*, dan komponen *frontend* untuk menemukan:
     - Pemanggilan data ke *endpoint*/relasi yang salah, kosong, atau *nullable* tak tertangani,
     - Inkonsistensi penamaan *field* (`snake_case` vs `camelCase`, boolean, enum status, tanggal/zona waktu),
     - *N+1 query*, *eager loading* yang kurang, atau *pagination/filter/search* yang tidak sinkron dengan *total/status*.

---

## TAHAP 3: SKENARIO & KASUS UJI KONTKRIT (WAJIB DIUJI / DIVERIFIKASI)
Susun dan jalankan verifikasi (termasuk *automated tests* / skrip pengecekan yang aman di lingkungan pengujian) untuk mencakup minimal kasus berikut:
- Alur normal penuh dari pendaftaran -> asesmen awal -> pemeriksaan dokter/gigi -> farmasi/tindakan -> finalisasi -> tampil konsisten di RME profil & riwayat.
- Kasus khusus poli gigi (misalnya temuan gigi spesifik/permukaan gigi dan tindakan/temuan non-per-gigi seperti *scaling*/kalkulus, serta tampilan odontogram).
- Kasus perangkapan tugas / *cross-role* (jika ada) dan upaya akses di luar *role* atau lintas poli yang tidak berwenang.
- Kasus batas & cacat data: input kosong/tidak valid, data terhapus/*inactive*, kunjungan dibatalkan/dipindah poli, pasien dengan riwayat multi-kunjungan, dan *double submit* / data ganda.

---

## FORMAT OUTPUT YANG DIHARAPKAN
Sajikan hasil akhir secara terstruktur, jelas, dan padat:
1. **Ringkasan Eksekutif & Status Kesiapan Data** (temuan kritis/tinggi/sedang/rendah + area paling berisiko).
2. **Temuan Audit per Role** (dimulai dari **Super Admin**, lalu **Admin Poli Umum & Poli Gigi**, diikuti **Role Lainnya** — lengkap dengan lokasi file, akar masalah, dan dampak data).
3. **Matriks Sinkronisasi Data Lintas Fitur** (Master, Pendaftaran/Antrean, Pemeriksaan/Odontogram/SOAP, Farmasi, Profil & Riwayat RME).
4. **Perbaikan yang Diterapkan & Bukti Verifikasi** (daftar perubahan kode/uji, *test* yang dijalankan, dan hasil verifikasinya).
5. **Sisa Risiko / Kasus Lanjutan** (hanya jika ada hal yang memerlukan keputusan bisnis/regulasi atau data *environment* produksi/SATUSEHAT di luar repo).