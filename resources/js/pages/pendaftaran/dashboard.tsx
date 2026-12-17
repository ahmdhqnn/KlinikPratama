import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Empty } from '@/components/ui/empty';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { ActionButton } from '@/components/ui/action-button';
import { FollowUp, type FollowUpData } from '@/components/dashboard/follow-up';
import { Head, Link } from '@inertiajs/react';
import { ArrowRight, ArrowUpRight, CalendarDays, CalendarCheck2, ClipboardList, UserRoundPlus, UsersRound } from 'lucide-react';
import { StatCard } from '@/components/dashboard/stat-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Props {
    schedules: { id: number; doctorId: number; doctor: string; clinic: string; start: string; end: string }[];
    visits: PaginationData & { data: { id: number; number: string; date: string; patient: string; medicalRecordNumber: string; clinic: string; serviceName?: string; doctor: string; status: string; directMedicine?: boolean; examinationStarted: boolean; detailUrl: string; pendingReservation?: boolean; ticketUrl: string | null }[] };

    today: string;
    followUp: FollowUpData;
    stats: {
        visitsToday: number;
        totalVisits: number;
        waitingScreening: number;
        inProgress: number;
    };
}

export default function RegistrationDashboard({ stats, followUp, today, schedules, visits }: Props) {
    return (
        <>
            <Head title="Dasbor pendaftaran" />
            <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <p className="text-sm font-medium text-neutral-700">Meja layanan pendaftaran</p>
                        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Ringkasan pendaftaran</h2>
                        <p className="mt-1 text-sm text-neutral-500">Pantau kunjungan, jadwal praktik, dan tindak lanjut hari ini.</p>
                    </div>
                    <Button asChild>
                        <Link href="/pendaftaran/pendaftaran-baru"><UserRoundPlus className="size-4" />Daftarkan pasien</Link>
                    </Button>
                </div>

                <section aria-label="Statistik pendaftaran" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard description="Jumlah kunjungan yang terdaftar di poli Anda." href="/pendaftaran/kunjungan-per-poli" icon={<ClipboardList className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Total kunjungan" value={stats.totalVisits} />
                    <StatCard description="Jumlah kunjungan terdaftar pada tanggal hari ini." href={`/pendaftaran/kunjungan-per-poli?tanggal=${today}`} icon={<CalendarCheck2 className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Kunjungan hari ini" value={stats.visitsToday} />
                    <StatCard description="Kunjungan hari ini yang menunggu pengkajian awal perawat." href={`/pendaftaran/kunjungan-per-poli?status=menunggu&tanggal=${today}`} icon={<UsersRound className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Menunggu pengkajian awal" value={stats.waitingScreening} />
                    <StatCard description="Kunjungan hari ini dalam pengkajian awal, asesmen dokter, atau tindakan." href={`/pendaftaran/kunjungan-per-poli?tanggal=${today}`} icon={<ClipboardList className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Sedang dilayani" value={stats.inProgress} />
                </section>
                <FollowUp data={followUp} />
                <Card>
                    <CardHeader>
                        <CardTitle>Akses cepat</CardTitle>
                        <CardDescription>Buka menu pendaftaran yang sering digunakan.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {[
                            { href: '/pendaftaran/pendaftaran-baru', icon: <UserRoundPlus className="size-4" />, label: 'Pendaftaran pasien' },
                            { href: `/pendaftaran/kunjungan-per-poli?tanggal=${today}`, icon: <ClipboardList className="size-4" />, label: 'Kunjungan poli' },
                            { href: '/pendaftaran/jadwal-praktik', icon: <CalendarDays className="size-4" />, label: 'Jadwal praktik' },
                            { href: '/pendaftaran/database-pasien', icon: <UsersRound className="size-4" />, label: 'Pasien' },
                        ].map((item) => (
                            <Button asChild className="group h-auto w-full justify-start gap-3 py-3" key={item.href} variant="secondary">
                                <Link href={item.href}>{item.icon}<span>{item.label}</span><ArrowRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-neutral-500 transition-transform group-hover:translate-x-0.5" /></Link>
                            </Button>
                        ))}
                    </CardContent>
                </Card>
                <section className="grid items-stretch gap-6 2xl:gap-y-0 2xl:grid-cols-[minmax(16rem,0.75fr)_minmax(0,1.5fr)]">
                <Card className="flex min-w-0 flex-col overflow-hidden 2xl:row-span-3 2xl:grid 2xl:grid-rows-subgrid 2xl:gap-y-0">
                    <CardHeader className="border-b border-neutral-100"><CardTitle>Jadwal praktik hari ini</CardTitle><CardDescription>Dokter yang praktik di poli Anda hari ini.</CardDescription></CardHeader>
                    <CardContent className="flex-1 space-y-3 pt-5 sm:pt-6">
                        <div className="max-h-80 space-y-3 overflow-y-auto">
                            {schedules.length ? schedules.map((schedule) => <div className="rounded-xl bg-neutral-100/60 p-3" key={`${schedule.doctorId}-${schedule.id}`}><p className="font-medium">{schedule.clinic}</p><p className="mt-1 text-sm text-neutral-600">{schedule.doctor}</p><p className="mt-2 text-sm tabular-nums text-neutral-500">{schedule.start && schedule.end ? `${schedule.start}–${schedule.end}` : 'Tanpa jam tetap'}</p></div>) : <Empty size="compact" title="Tidak ada jadwal praktik hari ini" />}
                        </div>
                    </CardContent>
                    <div className="flex justify-end border-t border-neutral-100 p-4"><Button asChild size="sm" variant="secondary"><Link href="/pendaftaran/jadwal-praktik"><CalendarDays className="size-4" />Lihat jadwal</Link></Button></div>
                </Card>
                <Card className="flex min-w-0 flex-col overflow-hidden 2xl:row-span-3 2xl:grid 2xl:grid-rows-subgrid 2xl:gap-y-0">
                    <CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ClipboardList className="size-5" /></span><div><CardTitle>Kunjungan hari ini</CardTitle><CardDescription className="mt-1">Kunjungan terbaru di poli Anda hari ini.</CardDescription></div></div></CardHeader>
                    <div className="flex min-w-0 flex-1 flex-col">
                    <CardContent className="flex-1 p-0">
                        <TableScroll>
                        <Table className="min-w-[980px]"><TableHeader><TableRow><TableHead>No. kunjungan</TableHead><TableHead>Tanggal</TableHead><TableHead>Pasien</TableHead><TableHead>Poliklinik</TableHead><TableHead>Dokter</TableHead><TableHead>Status</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader>
                            <TableBody>{visits.data.length ? visits.data.map((visit) => <TableRow key={visit.id}>
                                <TableCell className="font-sans tabular-nums text-xs">{visit.number}</TableCell>
                                <TableCell className="whitespace-nowrap text-neutral-600">{visit.date}</TableCell>
                                <TableCell><p className="font-medium">{visit.patient}</p><p className="text-xs text-neutral-500">{visit.medicalRecordNumber}</p></TableCell>
                                <TableCell>{visit.clinic}<p className="mt-0.5 text-xs text-neutral-500">{visit.serviceName ?? 'Belum diisi'}</p></TableCell><TableCell>{visit.doctor}</TableCell>
                                <TableCell><StatusBadge status={visit.status} directMedicine={visit.directMedicine} pendingReservation={visit.pendingReservation} examinationStarted={visit.examinationStarted} /></TableCell>
                                <TableCell><div className="flex justify-center gap-2"><ActionButton asChild action="detail" label={`Detail ${visit.number}`}><Link href={visit.detailUrl} /></ActionButton><ActionButton asChild action="print" label={`Cetak tiket ${visit.number}`} disabled={!visit.ticketUrl} disabledReason={visit.pendingReservation ? "Konfirmasikan reservasi sebelum mencetak tiket." : "Tiket tidak tersedia untuk kunjungan ini."}><Link href={visit.ticketUrl ?? ''} /></ActionButton></div></TableCell>
                            </TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={7}><Empty size="compact" title="Belum ada kunjungan hari ini" /></TableCell></TableRow>}</TableBody>
                        </Table>
                        </TableScroll>
                    </CardContent>
                    <Pagination pagination={visits} />
                    </div>
                    <div className="flex justify-end border-t border-neutral-100 p-4"><Button asChild size="sm" variant="secondary"><Link href={`/pendaftaran/kunjungan-per-poli?tanggal=${today}`}>Lihat semua kunjungan<ArrowUpRight className="size-4" /></Link></Button></div>
                </Card>
                </section>

            </div>
        </>
    );
}
