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

interface Filters { dari: string; sampai: string; search: string; sumber: string; poli: string }
interface Row { kode: string; nama: string; jumlah: number; satuan: string; bruto: number; retur: number; resep: number; langsung: number; transaksi: number }

export default function PharmacyMedicineRecap({ filters, personal, canChooseClinic, exportUrl, columns, defaultColumns, rows }: {
    filters: Filters;
    personal: boolean;
    canChooseClinic: boolean;
    exportUrl: string;
    columns: ExportColumn[];
    defaultColumns: string[];
    rows: PaginationData & { data: Row[] };
}) {
    const [values, setValues] = useState(filters);
    const [selectedColumns, setSelectedColumns] = useState(defaultColumns);

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/farmasi/laporan/rekap-obat', { ...values }, { preserveState: true, preserveScroll: true, replace: true });
    }

    return <>
        <Head title="Rekap obat diserahkan" />
        <div className="space-y-6">
            <header><p className="text-sm font-medium text-neutral-700">Laporan pelayanan farmasi</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Rekap obat diserahkan</h2>
                <p className="mt-1 text-sm text-neutral-500">Jumlah bersih obat yang diserahkan dari resep dan pemberian langsung setelah retur. {personal ? 'Data mengikuti akun penyerah Anda.' : 'Data mengikuti filter periode dan poliklinik.'}</p>
                <Button asChild className="mt-3" size="sm" variant="secondary"><Link href="/stok/persediaan">Lihat stok tersedia saat ini</Link></Button>
            </header>
            <FilterPanel actions={<Button asChild size="sm" variant="secondary"><a href={exportUrlWithColumns(exportUrl, selectedColumns)}><Download className="size-4" />Ekspor Excel</a></Button>}>
                <div className="space-y-4">
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={apply}>
                        <Field htmlFor="medicine-recap-period" label="Periode penyerahan"><DateRangePicker id="medicine-recap-period" from={values.dari} to={values.sampai} onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })} /></Field>
                        <Field htmlFor="medicine-recap-search" label="Cari obat"><Input id="medicine-recap-search" placeholder="Nama atau kode obat" value={values.search} onChange={(event) => setValues({ ...values, search: event.target.value })} /></Field>
                        <Field htmlFor="medicine-recap-source" label="Sumber penyerahan"><Select id="medicine-recap-source" value={values.sumber} onChange={(event) => setValues({ ...values, sumber: event.target.value })}><option value="semua">Resep dan pemberian langsung</option><option value="resep">Dari resep</option><option value="langsung">Pemberian langsung</option></Select></Field>
                        {canChooseClinic && <Field htmlFor="medicine-recap-clinic" label="Jenis poliklinik"><Select id="medicine-recap-clinic" value={values.poli} onChange={(event) => setValues({ ...values, poli: event.target.value })}><option value="">Semua poli</option><option value="umum">Poli umum</option><option value="gigi">Poli gigi</option></Select></Field>}
                        <FilterSubmit actions={<ExportColumnPicker columns={columns} selected={selectedColumns} onChange={setSelectedColumns} compact={['nama', 'jumlah']} />} />
                    </form>
                </div>
            </FilterPanel>
            <Card className="overflow-hidden"><CardHeader className="border-b border-neutral-100"><CardTitle>Jumlah per obat</CardTitle><CardDescription>{rows.total.toLocaleString('id-ID')} jenis obat sesuai filter. Retur mengikuti periode penyerahan awal; seluruh jumlah memakai satuan kecil yang tercatat.</CardDescription></CardHeader>
                <CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[900px]"><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Obat</TableHead><TableHead className="text-right">Bersih</TableHead><TableHead>Satuan</TableHead><TableHead className="text-right">Awal</TableHead><TableHead className="text-right">Retur</TableHead><TableHead className="text-right">Dari resep</TableHead><TableHead className="text-right">Langsung</TableHead><TableHead className="text-right">Catatan penyerahan</TableHead></TableRow></TableHeader>
                    <TableBody>{rows.data.length ? rows.data.map((row) => <TableRow key={row.kode}><TableCell className="font-sans text-xs">{row.kode}</TableCell><TableCell className="font-medium">{row.nama}</TableCell><TableCell className="text-right tabular-nums">{row.jumlah.toLocaleString('id-ID')}</TableCell><TableCell>{row.satuan}</TableCell><TableCell className="text-right tabular-nums">{row.bruto.toLocaleString('id-ID')}</TableCell><TableCell className="text-right tabular-nums">{row.retur.toLocaleString('id-ID')}</TableCell><TableCell className="text-right tabular-nums">{row.resep.toLocaleString('id-ID')}</TableCell><TableCell className="text-right tabular-nums">{row.langsung.toLocaleString('id-ID')}</TableCell><TableCell className="text-right tabular-nums">{row.transaksi.toLocaleString('id-ID')}</TableCell></TableRow>) : <TableRow><TableCell colSpan={9}><Empty size="compact" title="Belum ada obat yang diserahkan sesuai filter." /></TableCell></TableRow>}</TableBody>
                </Table></TableScroll><Pagination pagination={rows} /></CardContent>
            </Card>
        </div>
    </>;
}
