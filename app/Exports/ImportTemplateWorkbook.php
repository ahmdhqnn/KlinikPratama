<?php

namespace App\Exports;

use Maatwebsite\Excel\Concerns\Export;
use Maatwebsite\Excel\Concerns\WithMultipleSheets;

class ImportTemplateWorkbook implements Export, WithMultipleSheets
{
    public function __construct(private readonly array $columns) {}

    public static function medicine(): self
    {
        return new self([
            ['kode', 'Kode obat / item', 'Wajib; unik; maksimal 30 karakter. Simpan sebagai teks.', 'OBT001'],
            ['kode_kfa', 'Kode KFA', 'Opsional; teks sesuai katalog KFA.', ''],
            ['nama', 'Nama obat / item', 'Wajib; maksimal 200 karakter.', 'Nama item sesuai master'],
            ['satuan_besar', 'Satuan besar', 'Opsional; satuan kemasan.', 'Strip'],
            ['satuan_kecil', 'Satuan kecil', 'Wajib; satuan penyerahan.', 'Tablet'],
            ['konversi_satuan', 'Konversi satuan', 'Angka minimal 1; jumlah satuan kecil per satuan besar.', '10'],
            ['stok_minimum', 'Stok minimum', 'Bilangan bulat minimal 0. Stok awal tidak diimpor; gunakan penerimaan stok.', '20'],
            ['jenis', 'Jenis item', 'obat atau bhp, sesuai pilihan pada master item. Kosong berarti obat.', 'obat'],
            ['indikasi', 'Indikasi', 'Opsional; sesuai informasi item.', ''],
            ['kandungan', 'Kandungan', 'Opsional; sesuai informasi item.', ''],
            ['pilihan_jumlah', 'Pilihan jumlah resep', 'Opsional; maksimal 8 bilangan bulat 1–9999 dipisahkan koma. Kosong memakai pintasan sesuai satuan; jumlah manual tetap tersedia.', '5,10'],
        ]);
    }

    public static function membership(): self
    {
        return new self([
            ['nama', 'Nama peserta', 'Wajib; sesuai identitas.', 'Nama peserta'],
            ['nik', 'NIK', 'NIK atau NIP wajib. NIK 16 digit; format Teks agar digit tetap utuh.', '0000000000000001'],
            ['nip', 'NIP', 'NIK atau NIP wajib. Jika diisi: 8–30 digit; format Teks.', '000000000000000001'],
            ['kategori', 'Kategori', 'asn atau lainnya.', 'asn'],
            ['jenis_lainnya', 'Jenis peserta lainnya', 'Wajib jika kategori lainnya, misalnya magang atau staf.', ''],
            ['status_kepegawaian', 'Status kepegawaian', 'aktif atau nonaktif.', 'aktif'],
            ['unit_kerja', 'Unit kerja', 'Wajib: SETMEN, D1, D2, D3, D4, D5, PT, atau Magang. Nilai lama hanya dapat dipertahankan untuk peserta yang sama.', 'SETMEN'],
            ['hak_layanan', 'Hak layanan', '1 = berhak; 0 = tidak berhak. Peserta nonaktif harus 0.', '1'],
            ['tempat_lahir', 'Tempat lahir', 'Wajib; sesuai identitas.', 'Jakarta'],
            ['tanggal_lahir', 'Tanggal lahir', 'Wajib; teks YYYY-MM-DD; bukan tanggal mendatang.', '1990-01-01'],
            ['jenis_kelamin', 'Jenis kelamin', 'L atau P.', 'L'],
            ['agama', 'Agama', 'Wajib; sesuai identitas.', 'Islam'],
            ['golongan_darah', 'Golongan darah', 'Opsional; A, B, AB, atau O jika diketahui.', ''],
            ['alamat', 'Alamat', 'Wajib; alamat peserta.', 'Alamat sesuai identitas'],
        ]);
    }

    public static function terminology(): self
    {
        return new self([
            ['code', 'Kode', 'Wajib; format Teks agar nol awal dan titik kode tetap utuh.', ''],
            ['display', 'Nama / uraian', 'Wajib; uraian resmi dari sumber katalog.', ''],
            ['code_type', 'Jenis kode', 'diagnosis atau procedure sesuai sistem yang dipilih di aplikasi. Sistem kode dan rilis diisi pada formulir impor.', ''],
        ]);
    }

    public static function consent(): self
    {
        return new self([
            ['code', 'Kode tindakan', 'Wajib; kode ICD-9-CM aktif. Format Teks.', ''],
            ['release', 'Rilis katalog', 'Wajib; sama dengan rilis kode aktif.', ''],
            ['clinic_type', 'Poliklinik', 'umum atau gigi.', 'gigi'],
            ['version', 'Versi SOP', 'Wajib; unik untuk kode, rilis, dan poli yang sama.', 'v1'],
            ['mode', 'Jenis persetujuan', 'oral, written, atau conditional.', 'written'],
            ['trigger_condition', 'Kondisi pemicu tertulis', 'Isi bila mode conditional; wajib sebelum diterbitkan.', ''],
            ['sop_reference', 'Referensi SOP', 'Referensi SOP klinik; wajib sebelum diterbitkan.', ''],
            ['indication', 'Diagnosis dan indikasi', 'Uraian SOP; wajib sebelum diterbitkan.', ''],
            ['method', 'Cara dan tahapan', 'Uraian SOP; wajib sebelum diterbitkan.', ''],
            ['benefits', 'Tujuan dan manfaat', 'Uraian SOP; wajib sebelum diterbitkan.', ''],
            ['risks', 'Risiko dan komplikasi', 'Uraian SOP; wajib sebelum diterbitkan.', ''],
            ['alternatives', 'Alternatif dan risikonya', 'Uraian SOP; wajib sebelum diterbitkan.', ''],
            ['without_procedure', 'Konsekuensi tanpa tindakan', 'Uraian SOP; wajib sebelum diterbitkan.', ''],
            ['prognosis', 'Prognosis', 'Uraian SOP; wajib sebelum diterbitkan. Hasil impor berupa draf yang harus ditinjau dan diterbitkan. Maksimal 500 baris.', ''],
        ]);
    }

    public function sheets(): array
    {
        return [new ImportTemplateSheet($this->columns), new ImportTemplateSheet($this->columns, guide: true)];
    }
}
