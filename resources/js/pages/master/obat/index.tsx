import { ServiceReportLinks } from '@/components/reports/service-report-links';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { AlertTriangle, Boxes, Download, FileUp, Package, Pill, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { SummaryStatGrid } from '@/components/dashboard/summary-stat-grid';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { confirmAction } from '@/components/ui/confirm-dialog';
import { SpreadsheetImportDialog } from '@/components/admin/spreadsheet-import-dialog';

interface Medicine {
    id: number; code: string; kfaCode: string | null; name: string; largeUnit: string | null; smallUnit: string | null;
    quantityChoices?: number[] | null; unitConversion: number; stock: number; minimumStock: number;
    indication: string | null; ingredients: string | null; type: string; active: boolean;
    isHighAlert?: boolean; isLasa?: boolean; defaultRoute?: string | null;
}
interface Props {
    stats?: { total: number; obat: number; bhp: number; lowStock: number };
    medicines: PaginationData & { data: Medicine[] };
    filters: { search: string; type: string; status?: string; lowStock: boolean };
    canManageMedicines?: boolean;
}
const emptyForm = {
    kode: '', kode_kfa: '', nama: '', satuan_besar: '', satuan_kecil: '', konversi_satuan: '1',
    pilihan_jumlah: '', stok: '0', stok_minimum: '10', jenis: 'obat', rute_default: '',
    indikasi: '', kandungan: '', is_active: true, is_high_alert: false, is_lasa: false,
};

export default function MedicineIndex({ stats, medicines, filters, canManageMedicines = true }: Props) {
    const deletionError = (usePage().props.errors as Record<string, string> | undefined)?.obat;
    const [search, setSearch] = useState(filters.search);
    const [type, setType] = useState(filters.type);
    const [status, setStatus] = useState(filters.status ?? '');
    const [lowStock, setLowStock] = useState(filters.lowStock);
    const [editing, setEditing] = useState<Medicine | null>(null);
    const [open, setOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const form = useForm(emptyForm);

    function filter(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/master/obat', { search, jenis: type, status, stok_rendah: lowStock ? '1' : '' }, { preserveState: true, preserveScroll: true, replace: true });
    }
    function create() {
        setEditing(null);
        form.clearErrors();
        form.setData({ ...emptyForm });
        setOpen(true);
    }
    function edit(item: Medicine) {
        setEditing(item);
        form.clearErrors();
        form.setData({
            kode: item.code, kode_kfa: item.kfaCode ?? '', nama: item.name, satuan_besar: item.largeUnit ?? '',
            satuan_kecil: item.smallUnit ?? '', konversi_satuan: String(item.unitConversion),
            pilihan_jumlah: item.quantityChoices?.join(', ') ?? '', stok: String(item.stock),
            stok_minimum: String(item.minimumStock), jenis: item.type, rute_default: item.defaultRoute ?? '', indikasi: item.indication ?? '',
            kandungan: item.ingredients ?? '', is_active: item.active,
            is_high_alert: Boolean(item.isHighAlert), is_lasa: Boolean(item.isLasa),
        });
        setOpen(true);
    }
    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const options = { preserveScroll: true, onSuccess: () => setOpen(false) };
        if (editing) {
            form.put(`/master/obat/${editing.id}`, options);
        } else {
            form.post('/master/obat', options);
        }
    }
    function remove(item: Medicine) {
        confirmAction(`Hapus ${item.name} dari master obat dan BHP?`, () => { router.delete(`/master/obat/${item.id}`, { preserveScroll: true }); }, 'Hapus');
    }
    return <>
        <Head title="Master obat & BHP" />
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div><p className="text-sm font-medium text-neutral-700">Katalog farmasi</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Master obat & bahan habis pakai</h2><p className="mt-1 text-sm text-neutral-500">Kelola katalog obat dan BHP, satuan, kode KFA, serta batas stok minimum. Saldo fisik dan kedaluwarsa dicatat per batch pada modul Persediaan.</p></div>
                {canManageMedicines && <Button onClick={create}><Plus className="size-4" />Tambah item</Button>}
            </div>
            {deletionError && <p role="alert" className="text-sm text-red-700">{deletionError}</p>}
                <SummaryStatGrid ariaLabel="Ringkasan master obat dan BHP" columns={4}>
                <StatCard label="Total katalog" value={stats?.total ?? medicines.total} description="Seluruh obat & BHP terdaftar" icon={<Package className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                <StatCard label="Item obat" value={stats?.obat ?? medicines.data.filter((m) => m.type === 'obat').length} description="Sediaan obat klinik" icon={<Pill className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                <StatCard label="Item BHP" value={stats?.bhp ?? medicines.data.filter((m) => m.type === 'bhp').length} description="Bahan medis habis pakai" icon={<Boxes className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                <StatCard label="Stok kritis" value={stats?.lowStock ?? medicines.data.filter((m) => m.stock <= m.minimumStock).length} description="Pada atau di bawah batas minimum" icon={<AlertTriangle className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            </SummaryStatGrid>
            <FilterPanel actions={<div className="flex flex-wrap items-center gap-2"><ServiceReportLinks kind="stock" size="sm" />{canManageMedicines && <><Button asChild size="sm" variant="secondary"><a href="/master/obat-template"><Download className="size-4" />Template Excel</a></Button><Button onClick={() => setImportOpen(true)} size="sm" variant="secondary"><FileUp className="size-4" />Impor Excel</Button><Button asChild size="sm" variant="secondary"><a href="/master/obat-export"><Download className="size-4" />Ekspor semua item</a></Button></>}</div>}><form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={filter}>
                <Field htmlFor="filter-master-obat-index-1" label="Cari obat atau BHP"><Input id="filter-master-obat-index-1" onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, kode, atau KFA" value={search} /></Field>
                <Field htmlFor="filter-master-obat-index-2" label="Jenis item"><Select id="filter-master-obat-index-2" onChange={(event) => setType(event.target.value)} value={type}><option value="">Semua jenis</option><option value="obat">Obat</option><option value="bhp">BHP</option></Select></Field>
                <Field htmlFor="filter-master-obat-index-3" label="Status"><Select id="filter-master-obat-index-3" onChange={(event) => setStatus(event.target.value)} value={status}><option value="">Semua status</option><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option></Select></Field>
                <Label className="flex min-h-10 items-center gap-2 text-sm text-neutral-700"><Checkbox aria-label="Stok kritis saja" checked={lowStock} onCheckedChange={(checked) => setLowStock((checked === true))} />Stok kritis saja</Label>
                <FilterSubmit />
            </form></FilterPanel>
                <Card className="overflow-hidden">
                <CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Package className="size-5" /></span><div><CardTitle>Daftar obat & BHP</CardTitle><CardDescription className="mt-1">{new Intl.NumberFormat('id-ID').format(medicines.total)} item sesuai filter.</CardDescription></div></div></CardHeader>
                <CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[900px]"><TableHeader><TableRow><TableHead>Kode / KFA</TableHead><TableHead>Nama item</TableHead><TableHead>Satuan</TableHead><TableHead className="text-center">Stok / minimum</TableHead><TableHead>Status</TableHead><TableHead className="text-center">Aksi</TableHead></TableRow></TableHeader><TableBody>
                    {medicines.data.length ? medicines.data.map((item) => <TableRow key={item.id}><TableCell className="font-sans tabular-nums text-xs font-semibold">{item.code}{item.kfaCode && <span className="mt-1 block font-normal text-neutral-700">KFA: {item.kfaCode}</span>}</TableCell><TableCell className="font-medium text-neutral-900">{item.name}<div className="mt-1 flex flex-wrap items-center gap-1.5"><span className="text-xs uppercase text-neutral-500">{item.type}</span>{item.isHighAlert && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">HIGH ALERT</span>}{item.isLasa && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">LASA</span>}</div></TableCell><TableCell>{item.largeUnit ?? 'Belum diisi'} / {item.smallUnit ?? 'Belum diisi'}{item.unitConversion > 1 && <span className="mt-1 block text-xs text-neutral-500">1 {item.largeUnit} = {item.unitConversion} {item.smallUnit}</span>}</TableCell><TableCell className="text-center"><span className={item.stock <= 0 ? 'font-semibold text-red-700' : item.stock <= item.minimumStock ? 'font-semibold text-amber-700' : 'font-medium text-neutral-700'}>{item.stock} {item.smallUnit ?? ''}</span><span className="mt-1 block text-xs text-neutral-500">Minimum {item.minimumStock}</span></TableCell><TableCell><Badge>{item.active ? 'Aktif' : 'Nonaktif'}</Badge></TableCell><TableCell><div className="flex flex-wrap items-center justify-center gap-2"><ActionButton asChild action="stock" label="Kartu stok"><Link href={`/stok/persediaan/${item.id}`} /></ActionButton>{canManageMedicines && <><ActionButton onClick={() => edit(item)} action="edit" label="Edit" /><ActionButton onClick={() => remove(item)} action="delete" label="Hapus" /></>}</div></TableCell></TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={6}><Empty size="compact" title="Belum ada obat atau BHP sesuai filter." /></TableCell></TableRow>}
                </TableBody></Table></TableScroll><Pagination pagination={medicines} /></CardContent>
            </Card>
        </div>
        {canManageMedicines && <Dialog onOpenChange={setOpen} open={open}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>{editing ? 'Edit obat / BHP' : 'Tambah obat / BHP'}</DialogTitle><DialogDescription>Lengkapi informasi produk dan satuan. Stok dicatat melalui penerimaan batch pada Persediaan.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={save}>
            <div className="grid gap-4 sm:grid-cols-2"><Field error={form.errors.kode} htmlFor="medicine-code" label="Kode item" required><Input placeholder="Contoh: OBT-001" id="medicine-code" maxLength={30} onChange={(event) => form.setData('kode', event.target.value)} required value={form.data.kode} /></Field><Field error={form.errors.kode_kfa} htmlFor="medicine-kfa" label="Kode KFA"><Input placeholder="Kode sesuai katalog KFA" id="medicine-kfa" maxLength={30} onChange={(event) => form.setData('kode_kfa', event.target.value)} value={form.data.kode_kfa} /></Field></div>
            <Field error={form.errors.nama} htmlFor="medicine-name" label="Nama obat / BHP" required><Input placeholder="Nama item dan kekuatan sediaan" id="medicine-name" maxLength={200} onChange={(event) => form.setData('nama', event.target.value)} required value={form.data.nama} /></Field>
            <div className="grid gap-4 sm:grid-cols-3"><Field error={form.errors.satuan_besar} htmlFor="medicine-large-unit" label="Satuan besar"><Input placeholder="Contoh: dus atau kotak" id="medicine-large-unit" onChange={(event) => form.setData('satuan_besar', event.target.value)} value={form.data.satuan_besar} /></Field><Field error={form.errors.satuan_kecil} htmlFor="medicine-small-unit" label="Satuan kecil" required><Input placeholder="Contoh: tablet, ampul, atau buah" id="medicine-small-unit" required onChange={(event) => form.setData('satuan_kecil', event.target.value)} value={form.data.satuan_kecil} /></Field><Field error={form.errors.konversi_satuan} htmlFor="medicine-conversion" label="Isi per satuan besar" required><Input id="medicine-conversion" min="1" onChange={(event) => form.setData('konversi_satuan', event.target.value)} required step="any" type="number" value={form.data.konversi_satuan} /></Field></div>
            <div className="grid gap-4 sm:grid-cols-3"><Field error={form.errors.stok_minimum} htmlFor="medicine-minimum" label="Stok minimum" required><Input id="medicine-minimum" min="0" onChange={(event) => form.setData('stok_minimum', event.target.value)} required type="number" value={form.data.stok_minimum} /></Field><Field error={form.errors.jenis} htmlFor="medicine-type" label="Jenis" required><Select id="medicine-type" onChange={(event) => { const jenis = event.target.value; form.setData({ ...form.data, jenis, is_high_alert: jenis === 'obat' && form.data.is_high_alert, is_lasa: jenis === 'obat' && form.data.is_lasa }); }} value={form.data.jenis}><option value="obat">Obat</option><option value="bhp">BHP</option></Select></Field>{form.data.jenis === 'obat' && <Field error={form.errors.rute_default} htmlFor="medicine-route" label="Rute pemberian standar"><Select id="medicine-route" onChange={(event) => form.setData('rute_default', event.target.value)} value={form.data.rute_default}><option value="">Belum ditetapkan</option><option value="oral">Oral (Obat dalam)</option><option value="sublingual">Sublingual</option><option value="topikal">Topikal / Obat luar</option><option value="tetes_mata">Tetes / salep mata</option><option value="tetes_telinga">Tetes telinga</option><option value="inhalasi">Inhalasi</option><option value="injeksi">Injeksi</option><option value="lainnya">Lainnya</option></Select></Field>}</div>
            {form.data.jenis === 'obat' && <Field htmlFor="medicine-quantities" label="Pilihan jumlah resep" error={form.errors.pilihan_jumlah}><Input id="medicine-quantities" value={form.data.pilihan_jumlah} onChange={(event) => form.setData('pilihan_jumlah', event.target.value)} placeholder="Contoh: 5, 10, 15" /><p className="text-xs text-neutral-500">Pisahkan dengan koma. Jika kosong: tablet/kapsul 5 dan 10; botol/tube 1 dan 2. Dokter tetap dapat mengisi jumlah lain; pilihan ini bukan dosis.</p></Field>}
            <div className="grid gap-4 sm:grid-cols-2"><Field error={form.errors.indikasi} htmlFor="medicine-indication" label="Indikasi"><Textarea id="medicine-indication" placeholder="Indikasi sesuai formularium klinik" onChange={(event) => form.setData('indikasi', event.target.value)} rows={3} value={form.data.indikasi} /></Field><Field error={form.errors.kandungan} htmlFor="medicine-ingredients" label="Kandungan"><Textarea id="medicine-ingredients" placeholder="Zat aktif dan kekuatan sediaan" onChange={(event) => form.setData('kandungan', event.target.value)} rows={3} value={form.data.kandungan} /></Field></div>
            <div className="space-y-3"><Label className="flex items-center gap-2 text-sm text-neutral-700"><Checkbox aria-label="Item aktif" checked={form.data.is_active} onCheckedChange={(checked) => form.setData('is_active', (checked === true))} />Item aktif</Label>{form.data.jenis === 'obat' && <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3"><div className="grid gap-2 sm:grid-cols-2"><Label className="flex items-center gap-2 text-sm text-red-900"><Checkbox aria-label="Obat High Alert" checked={form.data.is_high_alert} onCheckedChange={(checked) => form.setData('is_high_alert', checked === true)} /><span><strong>Obat High Alert</strong> (waspada tinggi)</span></Label><Label className="flex items-center gap-2 text-sm text-amber-900"><Checkbox aria-label="Obat LASA" checked={form.data.is_lasa} onCheckedChange={(checked) => form.setData('is_lasa', checked === true)} /><span><strong>Obat LASA</strong> (rupa/ucapan mirip)</span></Label></div></div>}</div><div className="flex justify-end gap-2 border-t border-neutral-100 pt-4"><Button onClick={() => setOpen(false)} type="button" variant="secondary">Batal</Button><Button disabled={form.processing} type="submit">{form.processing ? 'Menyimpan…' : 'Simpan item'}</Button></div>
        </form></DialogContent></Dialog>}
        {canManageMedicines && <SpreadsheetImportDialog title="Impor obat & BHP" description="Gunakan template katalog dan isi kode item yang unik. Catat penerimaan stok melalui menu persediaan." importUrl="/master/obat-import" templateUrl="/master/obat-template" open={importOpen} onOpenChange={setImportOpen} accept=".xlsx,.xls,.csv" fileLabel="Berkas Excel atau CSV" />}
    </>;
}
