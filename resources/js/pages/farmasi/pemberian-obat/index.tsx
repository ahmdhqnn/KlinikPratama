import { ServiceReportLinks } from '@/components/reports/service-report-links';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Head, Link, router } from '@inertiajs/react';
import { FilePlus2, Pill } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface DirectRecord {
    id: number; number: string; date: string; patient: string; medicalRecordNumber: string;
    medicine: string; quantity: number; unit: string; pharmacist: string | null;
    status: string; source: string; doctor: string | null; adjustedFrom: { jumlah: number; aturan_pakai: string } | null;
    rejectionReason: string | null; printUrl: string | null; handoverUrl: string | null; cancelUrl: string | null;
}
type RecordPage = PaginationData & { data: DirectRecord[] };

const statuses: Record<string, string> = {
    menunggu_verifikasi: 'Menunggu Verifikasi', siap_diserahkan: 'Siap Diserahkan',
    diserahkan: 'Diserahkan', ditolak: 'Ditolak', dibatalkan: 'Dibatalkan',
};

export default function DirectMedicineIndex({ stats, filters, readyRecords, waitingRecords, historyRecords, canManageDirectMedicine }: {
    stats: { ready: number; waiting: number; todayDispensed: number; allDispensed: number };
    filters: { search: string; status: string; dari: string; sampai: string };
    readyRecords: RecordPage; waitingRecords: RecordPage; historyRecords: RecordPage; canManageDirectMedicine: boolean;
}) {
    const [values, setValues] = useState(filters);
    const [cancelling, setCancelling] = useState<DirectRecord | null>(null);
    const [reason, setReason] = useState('');
    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/farmasi/pemberian-obat', values, { preserveState: true, preserveScroll: true, replace: true });
    }
    function cancel(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (cancelling?.cancelUrl && reason.trim().length >= 5) {
            router.post(cancelling.cancelUrl, { rejection_reason: reason.trim() }, { preserveScroll: true, onSuccess: () => { setCancelling(null); setReason(''); } });
        }
    }
    return <><Head title="Obat langsung" /><div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-neutral-700">Pelayanan farmasi</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Obat langsung</h2><p className="mt-1 text-sm text-neutral-500">Verifikasi dokter mendahului penyerahan obat dan pemotongan stok.</p></div><div className="flex flex-wrap gap-2"><ServiceReportLinks kind="direct" />{canManageDirectMedicine && <Button asChild><Link href="/farmasi/pemberian-obat/baru"><FilePlus2 className="size-4" />Permintaan baru</Link></Button>}</div></div>
        <section aria-label="Ringkasan obat langsung" className="balanced-stats">
            <StatCard label="Siap diserahkan" value={stats.ready} description="Sudah diverifikasi dokter" icon={<Pill className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Menunggu verifikasi" value={stats.waiting} description="Permintaan apoteker" icon={<Pill className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Diserahkan hari ini" value={stats.todayDispensed} description="Penyerahan selesai" icon={<Pill className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Seluruh penyerahan" value={stats.allDispensed} description="Riwayat selesai" icon={<Pill className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
        </section>
        <RecordList title="Siap Diserahkan" description="Rekomendasi dan persetujuan dokter yang menunggu penyerahan." records={readyRecords} onCancel={setCancelling} canManageDirectMedicine={canManageDirectMedicine} />
        <RecordList title="Menunggu Verifikasi Dokter" description="Permintaan yang belum diputuskan dokter." records={waitingRecords} onCancel={setCancelling} canManageDirectMedicine={canManageDirectMedicine} />
        <FilterPanel><form className="grid min-w-0 gap-4 sm:grid-cols-2" onSubmit={apply}>
            <Field htmlFor="direct-search" label="Cari pasien, transaksi, atau obat"><Input id="direct-search" onChange={(event) => setValues({ ...values, search: event.target.value })} value={values.search} /></Field>
            <Field htmlFor="direct-status" label="Status"><Select id="direct-status" onChange={(event) => setValues({ ...values, status: event.target.value })} value={values.status}><option value="">Semua status</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></Field>
            <Field htmlFor="direct-period" label="Periode"><DateRangePicker from={values.dari} id="direct-period" onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })} to={values.sampai} /></Field>
            <FilterSubmit />
        </form></FilterPanel>
        <RecordList title="Riwayat Obat Langsung" description={`${historyRecords.total.toLocaleString('id-ID')} catatan sesuai filter.`} records={historyRecords} onCancel={setCancelling} canManageDirectMedicine={canManageDirectMedicine} />
        <Dialog onOpenChange={(open) => { if (!open) { setCancelling(null); setReason(''); } }} open={cancelling !== null}><DialogContent><DialogHeader><DialogTitle>Batalkan permintaan obat</DialogTitle><DialogDescription>Catatan akan tetap tersimpan dalam riwayat. Jelaskan alasan pembatalan.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={cancel}><Field htmlFor="cancel-reason" label="Alasan pembatalan" required><Input id="cancel-reason" minLength={5} onChange={(event) => setReason(event.target.value)} required value={reason} /></Field><DialogFooter><Button onClick={() => setCancelling(null)} type="button" variant="secondary">Kembali</Button><Button disabled={reason.trim().length < 5} type="submit">Batalkan permintaan</Button></DialogFooter></form></DialogContent></Dialog>
    </div></>;
}

function RecordList({ title, description, records, onCancel, canManageDirectMedicine }: { title: string; description: string; records: RecordPage; onCancel: (record: DirectRecord) => void; canManageDirectMedicine: boolean }) {
    return <Card className="overflow-hidden"><CardHeader className="border-b border-neutral-100"><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[950px]"><TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Pasien</TableHead><TableHead>Obat</TableHead><TableHead>Sumber dan status</TableHead><TableHead>Dokter</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader><TableBody>{records.data.length ? records.data.map((record) => <TableRow key={record.id}><TableCell className="whitespace-nowrap">{record.date}<br /><span className="text-xs text-neutral-500">{record.number}</span></TableCell><TableCell>{record.patient}<br /><span className="text-xs text-neutral-500">{record.medicalRecordNumber}</span></TableCell><TableCell>{record.medicine} · {record.quantity} {record.unit}</TableCell><TableCell>{record.source}<br /><span className="text-xs text-neutral-500">{statuses[record.status]}</span>{record.adjustedFrom && <p className="text-xs text-amber-700">Disesuaikan dari {record.adjustedFrom.jumlah} · {record.adjustedFrom.aturan_pakai}</p>}{record.rejectionReason && <p className="max-w-56 text-xs text-red-700">{record.rejectionReason}</p>}</TableCell><TableCell>{record.doctor ?? 'Belum diverifikasi'}</TableCell><TableCell><div className="flex flex-wrap gap-2">{canManageDirectMedicine && record.handoverUrl && <Button asChild size="sm"><Link href={record.handoverUrl}>Siapkan &amp; Serahkan</Link></Button>}{record.printUrl && <Button asChild size="sm" variant="secondary"><Link href={record.printUrl}>Cetak</Link></Button>}{canManageDirectMedicine && record.cancelUrl && <Button onClick={() => onCancel(record)} size="sm" type="button" variant="secondary">Batalkan</Button>}</div></TableCell></TableRow>) : <TableRow><TableCell colSpan={6}><Empty size="compact" title="Belum ada catatan pada daftar ini." /></TableCell></TableRow>}</TableBody></Table></TableScroll><Pagination pagination={records} /></CardContent></Card>;
}
