import { ServiceReportLinks } from '@/components/reports/service-report-links';
import { StatCard } from '@/components/dashboard/stat-card';
import { DatePicker } from '@/components/ui/date-picker';
import { ActionButton } from '@/components/ui/action-button';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Head, Link, router } from '@inertiajs/react';
import { Activity, CalendarDays, Clock3, ClipboardCheck, HeartPulse } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { StatusBadge, visitStatusFilterLabels } from '@/components/dashboard/status-badge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';

interface Clinic {
    id: number;
    name: string;
}

interface Visit {
    id: number;
    number: string;
    date: string;
    patient: string;
    medicalRecordNumber: string;
    clinic: string;
    serviceName?: string;
    hasScreening: boolean;
    status: string;
    examinationStarted: boolean;
    screeningState: string;
    screeningUrl: string;
    canUpdateScreening: boolean;
    visitUrl: string;
    recordUrl: string | null;
    actionUrl: string;
    actionLabel: string;
    printUrl: string | null;
}

interface Props {
    serviceName: string;
    stats: { total: number; waiting: number; submitted: number; allPending: number };
    filters: { search: string; tanggal: string; poliklinikId: number | ''; statusPengkajian?: string; status?: string };
    clinics: Clinic[];
    canSelectClinic: boolean;
    visits: PaginationData & { data: Visit[] };
    todayVisits: PaginationData & { data: Visit[] };
}

export default function ScreeningQueue({ filters: initialFilters, clinics, canSelectClinic, visits, todayVisits, stats, serviceName }: Props) {
    const [filters, setFilters] = useState({
        ...initialFilters,
        statusPengkajian: initialFilters.statusPengkajian ?? '',
        status: initialFilters.status ?? '',
    });

    useEffect(() => {
        const refresh = () => {
            if (document.visibilityState === 'visible') {
                router.reload({ only: ['stats', 'todayVisits', 'visits'], async: true });
            }
        };
        const interval = window.setInterval(refresh, 15_000);
        window.addEventListener('focus', refresh);

        return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); };
    }, []);

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/pelayanan/screening', {
            search: filters.search,
            tanggal: filters.tanggal,
            status_pengkajian: filters.statusPengkajian,
            status: filters.status,
            ...(canSelectClinic ? { poliklinik_id: filters.poliklinikId } : {}),
        }, { preserveState: true, preserveScroll: true, replace: true });
    }

    return (
        <>
            <Head title="Pengkajian awal" />
            <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4"><div>
                    <p className="text-sm font-medium text-neutral-700">Pelayanan keperawatan</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Pengkajian awal</h2>
                    <p className="mt-1 text-sm text-neutral-500">Catat tanda vital, keluhan utama, triase, dan riwayat awal pasien sebelum pemeriksaan dokter. Pengkajian terkirim tetap dapat diperbarui selama dokter belum memulai pemeriksaan.</p>
                </div><ServiceReportLinks kind="screening" /></div>
                <section aria-label="Ringkasan pengkajian hari ini" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard label="Kunjungan poli hari ini" value={stats.total} description={serviceName} icon={<Activity className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Menunggu pengkajian" value={stats.waiting} description="Kunjungan hari ini yang belum selesai dikaji" icon={<Clock3 className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Pengkajian selesai hari ini" value={stats.submitted} description="Pengkajian yang dikirim hari ini" icon={<ClipboardCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Pengkajian tertunda" value={stats.allPending} description="Termasuk kunjungan dari hari sebelumnya" icon={<HeartPulse className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                </section>
                <VisitList title="Menunggu pengkajian hari ini" description="Kunjungan hari ini yang belum dikirim ke dokter, diurutkan dari waktu tunggu terlama." icon={<Clock3 className="size-5" />} visits={todayVisits} />
                <FilterPanel>
                    <form className={canSelectClinic ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-5' : 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4'} onSubmit={applyFilters}>
                        <Field htmlFor="screening-queue-search" label="Cari pasien atau kunjungan">
                            <Input id="screening-queue-search" onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Nama, No. RM, atau No. kunjungan" value={filters.search} />
                        </Field>
                        <Field htmlFor="screening-queue-date" label="Tanggal kunjungan">
                            <DatePicker id="screening-queue-date" onChange={(event) => setFilters({ ...filters, tanggal: event.target.value })} value={filters.tanggal} />
                        </Field>
                        {canSelectClinic && <Field htmlFor="screening-queue-clinic" label="Poliklinik">
                            <Select id="screening-queue-clinic" onChange={(event) => setFilters({ ...filters, poliklinikId: event.target.value ? Number(event.target.value) : '' })} value={filters.poliklinikId}>
                                <option value="">Semua poliklinik</option>{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
                            </Select>
                        </Field>}
                        <Field htmlFor="screening-queue-state" label="Status pengkajian">
                            <Select id="screening-queue-state" onChange={(event) => setFilters({ ...filters, statusPengkajian: event.target.value })} value={filters.statusPengkajian}>
                                <option value="">Semua status pengkajian</option>
                                <option value="belum">Belum dikaji</option>
                                <option value="proses">Dalam proses</option>
                                <option value="terkirim">Terkirim</option>
                            </Select>
                        </Field>
                        <Field htmlFor="screening-queue-visit-status" label="Status kunjungan">
                            <Select id="screening-queue-visit-status" onChange={(event) => setFilters({ ...filters, status: event.target.value })} value={filters.status}>
                                <option value="">Semua status kunjungan</option>
                                {Object.entries(visitStatusFilterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </Select>
                        </Field>
                        <FilterSubmit />
                    </form>
                </FilterPanel>
                <VisitList title="Daftar kunjungan pasien" description={`${new Intl.NumberFormat('id-ID').format(visits.total)} kunjungan sesuai filter. Pengkajian yang sudah dikirim dapat diperbarui selama dokter belum mulai memeriksa.`} icon={<CalendarDays className="size-5" />} visits={visits} />
            </div>
        </>
    );
}

function VisitList({ title, description, icon, visits }: { title: string; description: string; icon: ReactNode; visits: Props['visits'] }) {
    return <Card className="overflow-hidden">
        <CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">{icon}</span><div><CardTitle>{title}</CardTitle><CardDescription className="mt-1">{description}</CardDescription></div></div></CardHeader>
        <CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[1040px]"><TableHeader><TableRow><TableHead>No. kunjungan</TableHead><TableHead>Tanggal</TableHead><TableHead>Pasien</TableHead><TableHead>Poliklinik</TableHead><TableHead>Status pengkajian</TableHead><TableHead>Status kunjungan</TableHead><TableHead className="text-center">Aksi</TableHead></TableRow></TableHeader><TableBody>
            {visits.data.length ? visits.data.map((visit) => <TableRow key={visit.id}>
                <TableCell className="font-sans tabular-nums text-xs text-neutral-600">{visit.number}</TableCell>
                <TableCell className="whitespace-nowrap text-neutral-600">{visit.date}</TableCell>
                <TableCell><p className="font-medium text-neutral-900">{visit.patient}</p><p className="mt-0.5 text-xs text-neutral-500">{visit.medicalRecordNumber}</p></TableCell>
                <TableCell className="text-neutral-600">{visit.clinic}<p className="mt-0.5 text-xs text-neutral-500">{visit.serviceName ?? "Belum diisi"}</p></TableCell>
                <TableCell><Badge variant={visit.screeningState === 'Terkirim' ? 'complete' : 'default'}>{visit.screeningState}</Badge></TableCell>
                <TableCell><StatusBadge context="nurse" examinationStarted={visit.examinationStarted} status={visit.status} /></TableCell>
                <TableCell><div className="flex justify-center gap-2"><ActionButton asChild action="detail" label="Detail kunjungan"><Link href={visit.visitUrl} /></ActionButton><ActionButton asChild action="screening" disabled={!visit.canUpdateScreening} disabledReason={visit.status === 'batal' ? 'Kunjungan telah dibatalkan.' : 'Pengkajian tersedia mulai tanggal kunjungan dan sebelum dokter mulai memeriksa.'} label={visit.actionLabel.includes('pengkajian') ? visit.actionLabel : 'Perbarui pengkajian'}><Link href={visit.screeningUrl} /></ActionButton><ActionButton asChild action="rme" disabled={!visit.recordUrl} disabledReason="Rekam medis pasien tidak tersedia." label="Lihat RME"><Link href={visit.recordUrl ?? ''} /></ActionButton><ActionButton disabledReason="Dokumen belum tersedia untuk dicetak." disabled={!visit.printUrl} asChild action="print" label={`Cetak pengkajian ${visit.number}`}><Link href={visit.printUrl ?? ''} /></ActionButton></div></TableCell>
            </TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={7}><Empty size="compact" title="Belum ada kunjungan" description="Kunjungan pada poli dan filter ini akan tampil di sini." /></TableCell></TableRow>}
        </TableBody></Table></TableScroll></CardContent><Pagination pagination={visits} />
    </Card>;
}
