<?php

namespace App;

use App\Models\ObatBatch;
use App\Models\StokMutasi;
use Illuminate\Database\Eloquent\Builder;

final class InventoryHistoryReport
{
    public const MOVEMENT_COLUMNS = [
        'tanggal' => 'Waktu mutasi', 'kode' => 'Kode item', 'nama' => 'Nama item',
        'jenis_item' => 'Jenis item', 'satuan' => 'Satuan', 'depo' => 'Depo',
        'batch' => 'Nomor batch', 'jenis_mutasi' => 'Jenis mutasi', 'jumlah' => 'Jumlah',
        'saldo_sebelum' => 'Saldo sebelum', 'saldo_sesudah' => 'Saldo sesudah',
        'petugas' => 'Petugas', 'keterangan' => 'Keterangan',
    ];

    public const BATCH_COLUMNS = [
        'kode' => 'Kode item', 'nama' => 'Nama item', 'jenis_item' => 'Jenis item',
        'satuan' => 'Satuan', 'depo' => 'Depo', 'batch' => 'Nomor batch',
        'kedaluwarsa' => 'Tanggal kedaluwarsa', 'status' => 'Status batch',
        'jumlah' => 'Stok batch saat ini', 'sumber' => 'Sumber',
    ];

    public const MOVEMENT_DEFAULT = ['tanggal', 'nama', 'depo', 'batch', 'jenis_mutasi', 'jumlah', 'saldo_sebelum', 'saldo_sesudah'];

    public const BATCH_DEFAULT = ['nama', 'depo', 'batch', 'kedaluwarsa', 'status', 'jumlah', 'satuan'];

    public function query(array $filters, ?int $depoId, ?string $clinicType): Builder
    {
        $medicine = fn (Builder $query): Builder => $query->withTrashed()->forClinicType($clinicType)
            ->when($filters['jenis_item'] !== '', fn (Builder $item) => $item->where('jenis', $filters['jenis_item']));
        $matchingName = fn (Builder $item): Builder => $item->withTrashed()->where(fn (Builder $match) => $match
            ->where('nama', 'like', '%'.$filters['search'].'%')->orWhere('kode', 'like', '%'.$filters['search'].'%'));

        if ($filters['jenis_data'] === 'batch') {
            return ObatBatch::query()->with([
                'obat' => fn ($query) => $query->withTrashed(),
                'depo' => fn ($query) => $query->withTrashed(),
            ])->whereHas('obat', $medicine)
                ->when($depoId !== null, fn (Builder $query) => $query->where('depo_id', $depoId))
                ->when($filters['search'] !== '', fn (Builder $query) => $query->where(fn (Builder $match) => $match
                    ->where('nomor_batch', 'like', '%'.$filters['search'].'%')->orWhereHas('obat', $matchingName)))
                ->when($filters['status_batch'] !== '', fn (Builder $query) => $filters['status_batch'] === 'kosong'
                    ? $query->where('stok', '<=', 0) : $query->where('status', $filters['status_batch']))
                ->when($filters['dari'] !== '', fn (Builder $query) => $query->whereDate('expired_at', '>=', $filters['dari']))
                ->when($filters['sampai'] !== '', fn (Builder $query) => $query->whereDate('expired_at', '<=', $filters['sampai']))
                ->orderBy('expired_at')->orderBy('id');
        }

        return StokMutasi::query()->with([
            'obat' => fn ($query) => $query->withTrashed(),
            'batch', 'depo' => fn ($query) => $query->withTrashed(), 'actor',
        ])->whereHas('obat', $medicine)
            ->when($depoId !== null, fn (Builder $query) => $query->where('depo_id', $depoId))
            ->when($filters['search'] !== '', fn (Builder $query) => $query->where(fn (Builder $match) => $match
                ->whereHas('obat', $matchingName)->orWhereHas('batch', fn (Builder $batch) => $batch->where('nomor_batch', 'like', '%'.$filters['search'].'%'))))
            ->when($filters['jenis_mutasi'] !== '', fn (Builder $query) => $query->where('jenis', $filters['jenis_mutasi']))
            ->whereDate('created_at', '>=', $filters['dari'])
            ->whereDate('created_at', '<=', $filters['sampai'])
            ->latest('created_at')->latest('id');
    }

    public function row(ObatBatch|StokMutasi $record, array $columns, bool $maskClinicalReason, bool $depoBalance): array
    {
        $medicine = $record->obat;
        $values = [
            'kode' => $medicine?->kode,
            'nama' => $medicine?->nama ?? 'Item tidak tersedia',
            'jenis_item' => $medicine?->jenis,
            'satuan' => $medicine?->satuan_kecil,
            'depo' => $record->depo?->nama ?? 'Tanpa depo',
            'batch' => $record instanceof ObatBatch ? $record->nomor_batch : $record->batch?->nomor_batch,
            'jumlah' => $record instanceof ObatBatch ? (float) $record->stok : (float) $record->jumlah,
        ];
        if ($record instanceof ObatBatch) {
            $values['kedaluwarsa'] = $record->expired_at?->format('d/m/Y');
            $values['status'] = $record->status;
            $values['sumber'] = $record->sumber;
        } else {
            $clinical = in_array($record->referensi_type, ['Farmasi', 'FarmasiMandiri', 'FarmasiRetur', 'FarmasiMandiriRetur', 'TindakanBhp'], true);
            $values['tanggal'] = $record->created_at?->format('d/m/Y H:i');
            $values['jenis_mutasi'] = $record->jenis;
            $values['saldo_sebelum'] = $depoBalance ? ($record->batch_stok_sebelum === null ? null : (float) $record->batch_stok_sebelum) : (float) $record->stok_sebelum;
            $values['saldo_sesudah'] = $depoBalance ? ($record->batch_stok_sesudah === null ? null : (float) $record->batch_stok_sesudah) : (float) $record->stok_sesudah;
            $values['petugas'] = $record->actor?->name;
            $values['keterangan'] = $maskClinicalReason && $clinical ? 'Mutasi pelayanan tercatat' : $record->keterangan;
        }

        return array_map(fn (string $column): mixed => $values[$column], $columns);
    }
}
