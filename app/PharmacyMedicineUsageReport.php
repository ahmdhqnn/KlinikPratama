<?php

namespace App;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class PharmacyMedicineUsageReport
{
    public const COLUMNS = [
        'kode' => 'Kode obat', 'nama' => 'Nama obat', 'jumlah' => 'Jumlah bersih diserahkan',
        'satuan' => 'Satuan', 'bruto' => 'Jumlah awal diserahkan', 'retur' => 'Jumlah retur',
        'resep' => 'Bersih dari resep', 'langsung' => 'Bersih pemberian langsung',
        'transaksi' => 'Jumlah catatan penyerahan',
    ];

    public const DEFAULT_COLUMNS = ['nama', 'jumlah', 'satuan'];

    /** @param array{dari: string, sampai: string, search: string, sumber: string, poli: string} $filters */
    public function query(array $filters, ?int $clinicId, ?int $accountId): Builder
    {
        $prescriptions = DB::table('farmasi_item')
            ->join('farmasi', 'farmasi.id', '=', 'farmasi_item.farmasi_id')
            ->join('kunjungan', 'kunjungan.id', '=', 'farmasi.kunjungan_id')
            ->join('poliklinik', 'poliklinik.id', '=', 'kunjungan.poliklinik_id')
            ->where('farmasi.status', 'selesai')->whereNotNull('farmasi.dispensed_at')
            ->where('farmasi_item.jumlah_diberikan', '>', 0)->whereNotNull('farmasi_item.obat_id')
            ->when($accountId !== null, fn (Builder $query) => $query->where('farmasi.dispensed_by', $accountId))
            ->when($clinicId !== null, fn (Builder $query) => $query->where('kunjungan.poliklinik_id', $clinicId))
            ->when($clinicId === null && $filters['poli'] !== '', fn (Builder $query) => $query->where('poliklinik.jenis', $filters['poli']))
            ->whereDate('farmasi.dispensed_at', '>=', $filters['dari'])
            ->whereDate('farmasi.dispensed_at', '<=', $filters['sampai'])
            ->selectRaw("farmasi_item.obat_id as obat_id, farmasi_item.jumlah_diberikan as jumlah, 'resep' as sumber");

        $direct = DB::table('farmasi_mandiris')
            ->join('poliklinik', 'poliklinik.id', '=', 'farmasi_mandiris.poliklinik_id')
            ->where('farmasi_mandiris.status', 'diserahkan')->whereNotNull('farmasi_mandiris.diserahkan_pada')
            ->when($accountId !== null, fn (Builder $query) => $query->where('farmasi_mandiris.petugas_id', $accountId))
            ->when($clinicId !== null, fn (Builder $query) => $query->where('farmasi_mandiris.poliklinik_id', $clinicId))
            ->when($clinicId === null && $filters['poli'] !== '', fn (Builder $query) => $query->where('poliklinik.jenis', $filters['poli']))
            ->whereDate('farmasi_mandiris.diserahkan_pada', '>=', $filters['dari'])
            ->whereDate('farmasi_mandiris.diserahkan_pada', '<=', $filters['sampai'])
            ->selectRaw("farmasi_mandiris.obat_id as obat_id, farmasi_mandiris.jumlah as jumlah, 'langsung' as sumber");

        // Returns belong to the original handover period, even when the return was recorded later.
        $prescriptionReturns = DB::table('stok_mutasi')
            ->join('farmasi', 'farmasi.id', '=', 'stok_mutasi.referensi_id')
            ->join('kunjungan', 'kunjungan.id', '=', 'farmasi.kunjungan_id')
            ->join('poliklinik', 'poliklinik.id', '=', 'kunjungan.poliklinik_id')
            ->where('stok_mutasi.jenis', 'retur')->where('stok_mutasi.referensi_type', 'FarmasiRetur')
            ->where('farmasi.status', 'selesai')->whereNotNull('farmasi.dispensed_at')
            ->when($accountId !== null, fn (Builder $query) => $query->where('farmasi.dispensed_by', $accountId))
            ->when($clinicId !== null, fn (Builder $query) => $query->where('kunjungan.poliklinik_id', $clinicId))
            ->when($clinicId === null && $filters['poli'] !== '', fn (Builder $query) => $query->where('poliklinik.jenis', $filters['poli']))
            ->whereDate('farmasi.dispensed_at', '>=', $filters['dari'])
            ->whereDate('farmasi.dispensed_at', '<=', $filters['sampai'])
            ->selectRaw("stok_mutasi.obat_id as obat_id, -stok_mutasi.jumlah as jumlah, 'retur_resep' as sumber");

        $directReturns = DB::table('stok_mutasi')
            ->join('farmasi_mandiris', 'farmasi_mandiris.id', '=', 'stok_mutasi.referensi_id')
            ->join('poliklinik', 'poliklinik.id', '=', 'farmasi_mandiris.poliklinik_id')
            ->where('stok_mutasi.jenis', 'retur')->where('stok_mutasi.referensi_type', 'FarmasiMandiriRetur')
            ->where('farmasi_mandiris.status', 'diserahkan')->whereNotNull('farmasi_mandiris.diserahkan_pada')
            ->when($accountId !== null, fn (Builder $query) => $query->where('farmasi_mandiris.petugas_id', $accountId))
            ->when($clinicId !== null, fn (Builder $query) => $query->where('farmasi_mandiris.poliklinik_id', $clinicId))
            ->when($clinicId === null && $filters['poli'] !== '', fn (Builder $query) => $query->where('poliklinik.jenis', $filters['poli']))
            ->whereDate('farmasi_mandiris.diserahkan_pada', '>=', $filters['dari'])
            ->whereDate('farmasi_mandiris.diserahkan_pada', '<=', $filters['sampai'])
            ->selectRaw("stok_mutasi.obat_id as obat_id, -stok_mutasi.jumlah as jumlah, 'retur_langsung' as sumber");

        $source = match ($filters['sumber']) {
            'resep' => $prescriptions->unionAll($prescriptionReturns),
            'langsung' => $direct->unionAll($directReturns),
            default => $prescriptions->unionAll($direct)->unionAll($prescriptionReturns)->unionAll($directReturns),
        };

        return DB::query()->fromSub($source, 'pemakaian')
            ->join('obat', 'obat.id', '=', 'pemakaian.obat_id')
            ->when($filters['search'] !== '', fn (Builder $query) => $query->where(fn (Builder $match) => $match
                ->where('obat.nama', 'like', '%'.$filters['search'].'%')->orWhere('obat.kode', 'like', '%'.$filters['search'].'%')))
            ->selectRaw("obat.id as obat_id, obat.kode as kode, obat.nama as nama, obat.satuan_kecil as satuan, SUM(pemakaian.jumlah) as jumlah, SUM(CASE WHEN pemakaian.jumlah > 0 THEN pemakaian.jumlah ELSE 0 END) as bruto, SUM(CASE WHEN pemakaian.jumlah < 0 THEN -pemakaian.jumlah ELSE 0 END) as retur, SUM(CASE WHEN pemakaian.sumber IN ('resep', 'retur_resep') THEN pemakaian.jumlah ELSE 0 END) as resep, SUM(CASE WHEN pemakaian.sumber IN ('langsung', 'retur_langsung') THEN pemakaian.jumlah ELSE 0 END) as langsung, SUM(CASE WHEN pemakaian.jumlah > 0 THEN 1 ELSE 0 END) as transaksi")
            ->groupBy('obat.id', 'obat.kode', 'obat.nama', 'obat.satuan_kecil')
            ->orderBy('obat.nama')->orderBy('obat.id');
    }

    public function row(object $item, array $columns): array
    {
        $values = [
            'kode' => $item->kode, 'nama' => $item->nama, 'jumlah' => (float) $item->jumlah,
            'satuan' => $item->satuan, 'bruto' => (float) $item->bruto, 'retur' => (float) $item->retur,
            'resep' => (float) $item->resep,
            'langsung' => (float) $item->langsung, 'transaksi' => (int) $item->transaksi,
        ];

        return array_map(fn (string $key): mixed => $values[$key], $columns);
    }
}
