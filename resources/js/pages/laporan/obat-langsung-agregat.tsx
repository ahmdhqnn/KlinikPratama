import { Head, router } from '@inertiajs/react';
import { Download, Pill } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ReportTableCard } from '@/components/dashboard/report-table-card';
import { Button } from '@/components/ui/button';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface Props {
    filters: { from: string; to: string; clinic: string };
    canChooseClinic: boolean;
    statuses: { clinicId: number; clinic: string; clinicType: string; source: string; status: string; total: number }[];
    medicines: { clinicId: number; clinic: string; clinicType: string; medicineId: number; medicineCode: string; medicine: string; unit: string; quantity: number; total: number }[];
    exportUrl: string;
}

const labels: Record<string, string> = {
    dokter: 'Rekomendasi Dokter', farmasi: 'Permintaan Apoteker',
    menunggu_verifikasi: 'Menunggu Verifikasi', siap_diserahkan: 'Siap Diserahkan',
    diserahkan: 'Diserahkan', ditolak: 'Ditolak', dibatalkan: 'Dibatalkan',
};

export default function DirectMedicineAggregateReport({ filters, canChooseClinic, statuses, medicines, exportUrl }: Props) {
    const [draft, setDraft] = useState(filters);
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/admin/laporan/obat-langsung', { dari: draft.from, sampai: draft.to, poli: draft.clinic }, { preserveScroll: true });
    }

    return <>
        <Head title="Laporan obat langsung" />
        <div className="space-y-6">
            <header>
                <p className="text-sm font-medium text-neutral-700">Laporan & analitik</p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Laporan obat langsung</h2>
                <p className="mt-1 text-sm text-neutral-500">Rekap per poli tanpa identitas pasien.</p>
            </header>
            <FilterPanel actions={<Button asChild size="sm" variant="secondary"><a href={exportUrl}><Download className="size-4" />Ekspor Excel</a></Button>}>
                <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={submit}>
                    <Field htmlFor="direct-medicine-period" label="Periode permintaan">
                        <DateRangePicker id="direct-medicine-period" from={draft.from} to={draft.to} onChange={(dates) => setDraft({ ...draft, ...dates })} />
                    </Field>
                    {canChooseClinic && <Field htmlFor="direct-medicine-clinic" label="Poliklinik">
                        <Select id="direct-medicine-clinic" value={draft.clinic} onChange={(event) => setDraft({ ...draft, clinic: event.target.value })}>
                            <option value="">Semua poliklinik</option><option value="umum">Poli Umum</option><option value="gigi">Poli Gigi</option>
                        </Select>
                    </Field>}
                    <FilterSubmit />
                </form>
            </FilterPanel>
            <ReportTableCard title="Status permintaan" description="Jumlah berdasarkan sumber dan status" icon={<Pill className="size-5" />}>
                <Table><TableHeader><TableRow><TableHead>Poliklinik</TableHead><TableHead>Jenis poli</TableHead><TableHead>Sumber</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Jumlah</TableHead></TableRow></TableHeader>
                    <TableBody>{statuses.length ? statuses.map((row) => <TableRow key={`${row.clinicId}-${row.source}-${row.status}`}>
                        <TableCell>{row.clinic}</TableCell><TableCell>{row.clinicType === 'gigi' ? 'Gigi' : 'Umum'}</TableCell><TableCell>{labels[row.source] ?? row.source}</TableCell><TableCell>{labels[row.status] ?? row.status}</TableCell><TableCell className="text-right tabular-nums">{row.total.toLocaleString('id-ID')}</TableCell>
                    </TableRow>) : <TableRow><TableCell colSpan={5}>Belum ada permintaan sesuai filter.</TableCell></TableRow>}</TableBody></Table>
            </ReportTableCard>
            <ReportTableCard title="Pemakaian obat" description="Jumlah yang sudah diserahkan" icon={<Pill className="size-5" />}>
                <Table><TableHeader><TableRow><TableHead>Poliklinik</TableHead><TableHead>Jenis poli</TableHead><TableHead>Kode obat</TableHead><TableHead>Nama obat</TableHead><TableHead className="text-right">Penyerahan</TableHead><TableHead className="text-right">Jumlah obat</TableHead></TableRow></TableHeader>
                    <TableBody>{medicines.length ? medicines.map((row) => <TableRow key={`${row.clinicId}-${row.medicineId}`}>
                        <TableCell>{row.clinic}</TableCell><TableCell>{row.clinicType === 'gigi' ? 'Gigi' : 'Umum'}</TableCell><TableCell>{row.medicineCode}</TableCell><TableCell>{row.medicine}</TableCell><TableCell className="text-right tabular-nums">{row.total.toLocaleString('id-ID')}</TableCell><TableCell className="text-right tabular-nums">{row.quantity.toLocaleString('id-ID')} {row.unit}</TableCell>
                    </TableRow>) : <TableRow><TableCell colSpan={6}>Belum ada obat yang diserahkan sesuai filter.</TableCell></TableRow>}</TableBody></Table>
            </ReportTableCard>
        </div>
    </>;
}
