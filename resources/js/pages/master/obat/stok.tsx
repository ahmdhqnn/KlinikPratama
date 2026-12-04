import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, ClipboardList } from 'lucide-react';
import { handleBackNavigation } from '@/lib/navigation';

interface Movement { id: number; date: string | null; type: string; quantity: number; stockBefore: number; stockAfter: number; description: string | null }
interface Props { medicine: { id: number; code: string; name: string; stock: number; minimumStock: number; unit: string | null }; movements: PaginationData & { data: Movement[] } }

export default function MedicineStock({ medicine, movements }: Props) {
    const dateFormatter = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

    return <>
        <Head title={`Kartu Stok ${medicine.name}`} />
        <div className="space-y-6"><div><Button asChild className="mb-3" size="sm" variant="ghost"><Link href="/master/obat" onClick={(event) => handleBackNavigation(event, '/master/obat')}><ArrowLeft className="size-4" />Kembali</Link></Button><p className="text-sm font-medium text-neutral-700">Persediaan farmasi</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{medicine.name} <span className="font-sans tabular-nums text-base text-neutral-500">({medicine.code})</span></h2><p className="mt-1 text-sm text-neutral-500">Stok tersedia <strong className="text-neutral-900">{medicine.stock} {medicine.unit ?? ''}</strong> · batas minimum {medicine.minimumStock}</p></div>
            <Card><CardHeader><CardTitle>Penerimaan dan batch</CardTitle><CardDescription>Catat distribusi atau hibah, stok opname, serta kedaluwarsa pada persediaan batch.</CardDescription></CardHeader><CardContent className="flex justify-end"><Button asChild><Link href={`/stok/persediaan/${medicine.id}`}>Buka persediaan batch</Link></Button></CardContent></Card>
            <Card className="overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ClipboardList className="size-5" /></span><div><CardTitle>Kartu stok</CardTitle><CardDescription className="mt-1">{new Intl.NumberFormat('id-ID').format(movements.total)} mutasi tercatat.</CardDescription></div></div></CardHeader><CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[850px]"><TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Jenis mutasi</TableHead><TableHead className="text-center">Stok sebelum</TableHead><TableHead className="text-center">Jumlah</TableHead><TableHead className="text-center">Stok sesudah</TableHead><TableHead>Keterangan</TableHead></TableRow></TableHeader><TableBody>{movements.data.length ? movements.data.map((item) => <TableRow key={item.id}><TableCell className="whitespace-nowrap">{item.date ? dateFormatter.format(new Date(item.date)) : 'Belum diisi'}</TableCell><TableCell className="capitalize">{item.type}</TableCell><TableCell className="text-center font-sans tabular-nums">{item.stockBefore}</TableCell><TableCell className={`text-center font-sans tabular-nums font-semibold ${item.type === 'masuk' ? 'text-emerald-700' : 'text-red-700'}`}>{item.type === 'masuk' ? '+' : '−'}{item.quantity}</TableCell><TableCell className="text-center font-sans tabular-nums font-bold">{item.stockAfter}</TableCell><TableCell>{item.description ?? 'Belum diisi'}</TableCell></TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={6}><Empty size="compact" title="Belum ada riwayat mutasi stok." /></TableCell></TableRow>}</TableBody></Table></TableScroll><Pagination pagination={movements} /></CardContent></Card>
        </div>
    </>;
}
