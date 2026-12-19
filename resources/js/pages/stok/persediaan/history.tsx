import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Head, Link, router } from '@inertiajs/react';
import { Download } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface Filters {
    jenis_data: 'mutasi' | 'batch'; dari: string; sampai: string; search: string;
    jenis_item: string; jenis_mutasi: string; status_batch: string; poliklinik_id: number | string;
}

export default function InventoryHistory({ filters, depoBalance, clinics, columns, defaultColumns, exportUrl, rows }: {
    filters: Filters;
    depoBalance: boolean;
    clinics: { id: number; name: string }[];
    columns: ExportColumn[];
    defaultColumns: string[];
    exportUrl: string;
    rows: PaginationData & { data: Record<string, string | number | null>[] };
}) {
    const [values, setValues] = useState(filters);
    const [selectedColumns, setSelectedColumns] = useState(defaultColumns);
    const isBatch = filters.jenis_data === 'batch';

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/stok/laporan-riwayat', { ...values }, { preserveScroll: true, replace: true });
    }

    return <>
        <Head title="Mutasi dan batch persediaan" />
        <div className="space-y-6">
            <header>
                <p className="text-sm font-medium text-neutral-700">Pengelolaan obat</p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Mutasi dan batch persediaan</h2>
                <p className="mt-1 text-sm text-neutral-500">Tarik mutasi lintas item menurut waktu pencatatan atau posisi batch saat ini menurut tanggal kedaluwarsa.</p>
                <Button asChild className="mt-3" size="sm" variant="secondary"><Link href="/stok/persediaan">Kembali ke stok saat ini</Link></Button>
            </header>
            <FilterPanel actions={<Button asChild size="sm" variant="secondary"><a href={exportUrlWithColumns(exportUrl, selectedColumns.length ? selectedColumns : defaultColumns)}><Download className="size-4" />Ekspor Excel</a></Button>}>
                <div className="space-y-4">
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={apply}>
                        <Field htmlFor="history-mode" label="Jenis laporan"><Select id="history-mode" value={values.jenis_data} onChange={(event) => setValues({ ...values, jenis_data: event.target.value as Filters['jenis_data'], dari: '', sampai: '' })}><option value="mutasi">Riwayat mutasi</option><option value="batch">Posisi batch saat ini</option></Select></Field>
                        <Field htmlFor="history-period" label={values.jenis_data === 'batch' ? 'Rentang kedaluwarsa' : 'Periode mutasi'}><DateRangePicker id="history-period" from={values.dari} to={values.sampai} onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })} /></Field>
                        <Field htmlFor="history-search" label="Cari item atau batch"><Input id="history-search" value={values.search} onChange={(event) => setValues({ ...values, search: event.target.value })} placeholder="Nama, kode, atau nomor batch" /></Field>
                        <Field htmlFor="history-item-type" label="Jenis item"><Select id="history-item-type" value={values.jenis_item} onChange={(event) => setValues({ ...values, jenis_item: event.target.value })}><option value="">Obat dan BHP</option><option value="obat">Obat</option><option value="bhp">BHP</option></Select></Field>
                        {values.jenis_data === 'mutasi' ? <Field htmlFor="history-movement-type" label="Jenis mutasi"><Select id="history-movement-type" value={values.jenis_mutasi} onChange={(event) => setValues({ ...values, jenis_mutasi: event.target.value })}><option value="">Semua mutasi</option>{['masuk', 'keluar', 'opname', 'rusak', 'pemusnahan', 'retur', 'verifikasi_masuk', 'verifikasi_keluar'].map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</Select></Field>
                            : <Field htmlFor="history-batch-status" label="Status batch"><Select id="history-batch-status" value={values.status_batch} onChange={(event) => setValues({ ...values, status_batch: event.target.value })}><option value="">Semua status</option><option value="tersedia">Tersedia</option><option value="karantina">Karantina</option><option value="kosong">Stok batch kosong</option></Select></Field>}
                        {clinics.length > 0 && <Field htmlFor="history-clinic" label="Poliklinik"><Select id="history-clinic" value={values.poliklinik_id} onChange={(event) => setValues({ ...values, poliklinik_id: event.target.value })}><option value="">Semua poliklinik</option>{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</Select></Field>}
                        <FilterSubmit actions={<ExportColumnPicker columns={columns} selected={selectedColumns.length ? selectedColumns : defaultColumns} onChange={setSelectedColumns} />} />
                    </form>
                </div>
            </FilterPanel>
            <Card className="overflow-hidden"><CardHeader className="border-b border-neutral-100"><CardTitle>{isBatch ? 'Daftar batch' : 'Daftar mutasi'}</CardTitle>
                <CardDescription>{rows.total.toLocaleString('id-ID')} catatan sesuai filter. {isBatch ? 'Jumlah menunjukkan stok batch sekarang.' : (depoBalance ? 'Saldo sebelum dan sesudah adalah saldo batch pada setiap mutasi.' : 'Saldo sebelum dan sesudah adalah saldo item global pada setiap mutasi.')}</CardDescription></CardHeader>
                <CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[1000px]"><TableHeader><TableRow>{columns.map((column) => <TableHead key={column.key}>{column.label}</TableHead>)}</TableRow></TableHeader>
                    <TableBody>{rows.data.length ? rows.data.map((row, index) => <TableRow key={`${row.kode}-${row.batch}-${index}`}>{columns.map((column) => <TableCell key={column.key}>{row[column.key] ?? '—'}</TableCell>)}</TableRow>) : <TableRow><TableCell colSpan={columns.length}><Empty size="compact" title="Belum ada catatan sesuai filter." /></TableCell></TableRow>}</TableBody>
                </Table></TableScroll><Pagination pagination={rows} /></CardContent>
            </Card>
        </div>
    </>;
}
