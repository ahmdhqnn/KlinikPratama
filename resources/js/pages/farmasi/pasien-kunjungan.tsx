import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, ClipboardCheck, Pill, Printer, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { paginateItems } from '@/lib/client-pagination';
import { handleBackNavigation } from '@/lib/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';

interface Item { name: string; requested: number; dispensed: number; unit: string | null; instructions: string | null; external: boolean }
interface Visit { number: string; date: string | null; patient: string | null; medicalRecordNumber: string | null; clinic: string | null; doctor: string | null; prescriptionNumber: string | null; completedAt: string | null; pharmacist: string | null; notes: string | null; externalPrintUrl: string; items: Item[] }

export default function PharmacyPatientVisit({ visit, backUrl, backLabel }: { visit: Visit; backUrl: string; backLabel: string }) {
    const [page, setPage] = useState(1);
    const pagedItems = paginateItems(visit.items, page, 10);
    const hasExternal = visit.items.some((item) => item.external);

    return <><Head title="Detail layanan farmasi" /><div className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4"><div className="min-w-0 flex-1"><p className="text-sm font-medium text-neutral-700">Pelayanan farmasi</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Detail layanan pasien</h2><p className="mt-1 max-w-3xl text-sm text-neutral-500">Riwayat resep dan obat yang telah diserahkan pada kunjungan ini.</p></div><div className="flex flex-wrap items-center gap-2"><Button asChild size="sm" variant="secondary"><Link href={backUrl} onClick={(event) => handleBackNavigation(event, backUrl)}><ArrowLeft className="size-4" />{backLabel}</Link></Button></div></header>
        <Card><CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UserRound className="size-5" /></span><div><CardTitle>Data kunjungan</CardTitle><CardDescription className="mt-1">{visit.number} · {visit.date ?? 'Tanggal belum tersedia'}</CardDescription></div></div></CardHeader><CardContent className="grid gap-5 pt-5 sm:grid-cols-2 sm:pt-6"><Detail label="Pasien" value={visit.patient} /><Detail label="No. rekam medis" value={visit.medicalRecordNumber} /><Detail label="Poliklinik" value={visit.clinic} /><Detail label="Dokter" value={visit.doctor} /><Detail label="No. resep" value={visit.prescriptionNumber} /><Detail label="Selesai dilayani" value={visit.completedAt} /><Detail label="Petugas farmasi" value={visit.pharmacist} /></CardContent></Card>
        <Card className="overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Pill className="size-5" /></span><div><CardTitle>Obat dalam resep</CardTitle><CardDescription className="mt-1">Jumlah yang diberikan dan aturan pakai sesuai catatan layanan.</CardDescription></div></div>{hasExternal && <Button asChild size="sm" variant="secondary"><Link href={visit.externalPrintUrl}><Printer className="size-4" />Cetak resep luar</Link></Button>}</div></CardHeader><CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[720px]"><TableHeader><TableRow><TableHead className="text-center">Obat</TableHead><TableHead className="text-center">Diresepkan</TableHead><TableHead className="text-center">Diserahkan</TableHead><TableHead className="text-center">Aturan pakai</TableHead><TableHead className="text-center">Keterangan</TableHead></TableRow></TableHeader><TableBody>{pagedItems.items.length ? pagedItems.items.map((item, index) => <TableRow key={`${item.name}-${index}`}><TableCell className="text-center font-medium">{item.name}</TableCell><TableCell className="whitespace-nowrap text-center">{item.requested} {item.unit}</TableCell><TableCell className="whitespace-nowrap text-center">{item.external ? '—' : `${item.dispensed} ${item.unit ?? ''}`}</TableCell><TableCell className="text-center">{item.instructions || '—'}</TableCell><TableCell className="text-center">{item.external ? 'Resep luar' : item.dispensed > 0 ? 'Diserahkan di klinik' : 'Belum diserahkan'}</TableCell></TableRow>) : <TableRow className="hover:bg-transparent"><TableCell className="text-center" colSpan={5}><Empty size="compact" title="Tidak ada item resep." /></TableCell></TableRow>}</TableBody></Table></TableScroll><Pagination onPageChange={setPage} pagination={pagedItems} /></CardContent></Card>
        <Card><CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ClipboardCheck className="size-5" /></span><div><CardTitle>Catatan layanan</CardTitle><CardDescription className="mt-1">Informasi penyerahan yang dicatat petugas farmasi.</CardDescription></div></div></CardHeader><CardContent className="pt-5 text-sm text-neutral-700 sm:pt-6"><p>{visit.notes || 'Tidak ada catatan tambahan.'}</p></CardContent></Card>
    </div></>;
}

function Detail({ label, value }: { label: string; value: string | null }) {
    return <div><p className="text-xs font-medium text-neutral-500">{label}</p><p className="mt-1 text-sm font-medium text-neutral-900">{value || '—'}</p></div>;
}
