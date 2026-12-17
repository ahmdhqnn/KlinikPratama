import { FollowUp, type FollowUpData } from '@/components/dashboard/follow-up';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { VisitTable, type DashboardVisit } from '@/components/dashboard/visit-table';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Head, Link, usePage, usePoll } from '@inertiajs/react';
import { ArrowRight, CalendarClock, ClipboardCheck, ClipboardList, Pill, Stethoscope, Syringe, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
    followUp: FollowUpData;
    pendingDirectMedicines: number;
    pendingDirectVisits?: number;
    stats: { visitsToday: number; totalVisits: number; waitingExaminations: number; completedToday: number };
    schedule: Array<{ id: number; clinic: string; start: string; end: string }>;
    recentVisits: PaginationData & { data: DashboardVisit[] };
}

export default function DoctorDashboard({ stats, schedule, recentVisits, followUp, pendingDirectMedicines, pendingDirectVisits = 0 }: Props) {
    usePoll(10_000, { only: ['stats', 'recentVisits', 'doctorQueues', 'pendingDirectMedicines', 'pendingDirectVisits'] });
    const { auth } = usePage<{ auth?: { user?: { clinicType?: string | null } | null } }>().props;
    const practiceLabel = auth?.user?.clinicType === 'gigi' ? 'Praktik dokter gigi' : auth?.user?.clinicType === 'umum' ? 'Praktik dokter umum' : 'Praktik dokter';

    return (
        <>
            <Head title="Dasbor dokter" />
            <div className="space-y-6">
                <div>
                    <p className="text-sm font-medium text-neutral-700">{practiceLabel}</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Ringkasan pelayanan</h2>
                    <p className="mt-1 text-sm text-neutral-500">Jadwal praktik dan kunjungan pasien yang ditugaskan kepada Anda.</p>
                </div>
                <section aria-label="Statistik praktik dokter" className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard description="Seluruh kunjungan yang ditugaskan kepada Anda" href="/dokter/kunjungan" icon={<ClipboardList className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Total kunjungan" value={stats.totalVisits} />
                    <StatCard description="Kunjungan yang ditugaskan kepada Anda hari ini" href="/dokter/kunjungan" icon={<CalendarClock className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Kunjungan saya hari ini" value={stats.visitsToday} />
                    <StatCard description="Menunggu atau sedang diperiksa dokter" href="/pelayanan/pemeriksaan" icon={<Stethoscope className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Antrean pemeriksaan dokter" value={stats.waitingExaminations} />
                    <StatCard description="Pemeriksaan dokter sudah ditandatangani hari ini" href="/dokter/kunjungan" icon={<ClipboardCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Pemeriksaan selesai" value={stats.completedToday} />
                </section>
                <FollowUp data={followUp} />
                {pendingDirectVisits > 0 && <Card><CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 pt-5 sm:p-6 sm:pt-6"><div className="flex min-w-0 items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Pill className="size-5" /></span><div className="min-w-0"><p className="text-sm font-semibold text-neutral-950">{pendingDirectVisits.toLocaleString('id-ID')} kunjungan obat langsung menunggu asesmen</p><p className="mt-1 text-xs text-neutral-500">Nilai kebutuhan obat pada menu Obat langsung sebelum pasien menuju apoteker.</p></div></div><Button asChild size="sm"><Link href="/dokter/obat-langsung">Buka antrean</Link></Button></CardContent></Card>}
                {pendingDirectMedicines > 0 && (
                    <Card>
                        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 pt-5 sm:p-6 sm:pt-6">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                                    <Pill className="size-5" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-neutral-950">
                                        {pendingDirectMedicines.toLocaleString('id-ID')} permintaan obat langsung perlu verifikasi
                                    </p>
                                    <p className="mt-1 text-xs text-neutral-500">
                                        Tinjau indikasi klinis, dosis, dan riwayat alergi pasien sebelum obat dapat diserahkan oleh apoteker.
                                    </p>
                                </div>
                            </div>
                            <Button asChild size="sm">
                                <Link href="/dokter/obat-langsung">Verifikasi permintaan</Link>
                            </Button>
                        </CardContent>
                    </Card>
                )}
                <Card>
                    <CardHeader>
                        <CardTitle>Akses cepat</CardTitle>
                        <CardDescription>Buka antrean pemeriksaan, tindakan, dan data pasien yang sering digunakan.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                        <QuickLink href="/pelayanan/pemeriksaan" icon={<Stethoscope className="size-4" />} label="Antrean pemeriksaan" />
                        <QuickLink href="/dokter/kunjungan" icon={<ClipboardList className="size-4" />} label="Kunjungan saya" />
                        <QuickLink href="/dokter/pasien" icon={<UsersRound className="size-4" />} label="Daftar pasien" />
                        <QuickLink href="/dokter/tindakan" icon={<Syringe className="size-4" />} label="Tindakan" />
                        <QuickLink href="/dokter/obat-langsung" icon={<Pill className="size-4" />} label="Obat langsung" />
                    </CardContent>
                </Card>
                <section className="grid items-stretch gap-6 2xl:gap-y-0 2xl:grid-cols-[minmax(16rem,0.75fr)_minmax(0,1.5fr)]">
                    <Card className="flex min-w-0 flex-col overflow-hidden 2xl:row-span-3 2xl:grid 2xl:grid-rows-subgrid 2xl:gap-y-0">
                        <CardHeader className="border-b border-neutral-100">
                            <CardTitle>Jadwal praktik hari ini</CardTitle>
                            <CardDescription>Poliklinik layanan hari ini; jam ditampilkan jika ditentukan pada jadwal khusus.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex-1 space-y-3 pt-5 sm:pt-6">
                            {schedule.length > 0 ? schedule.map((item) => (
                                <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-100 p-3" key={item.id}>
                                    <div><p className="font-medium text-neutral-900">{item.clinic}</p><p className="mt-1 text-xs text-neutral-500">Poliklinik</p></div>
                                    <p className="shrink-0 rounded-lg bg-neutral-50 px-2.5 py-1.5 text-xs font-semibold text-neutral-700">{item.start && item.end ? `${item.start}–${item.end}` : 'Tanpa jam tetap'}</p>
                                </div>
                            )) : <Empty description="Jadwal dokter yang aktif akan muncul di sini." size="compact" title="Tidak ada jadwal praktik aktif hari ini." />}
                        </CardContent>
                        <div className="flex justify-end border-t border-neutral-100 p-4"><Button asChild size="sm" variant="secondary"><Link href="/pendaftaran/jadwal-praktik">Lihat jadwal</Link></Button></div>
                    </Card>
                    <Card className="flex min-w-0 flex-col overflow-hidden 2xl:row-span-3 2xl:grid 2xl:grid-rows-subgrid 2xl:gap-y-0">
                        <CardHeader className="border-b border-neutral-100">
                            <CardTitle>Kunjungan saya hari ini</CardTitle>
                            <CardDescription>Pasien yang ditugaskan kepada Anda hari ini.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex min-w-0 flex-1 flex-col p-0">
                            <div className="flex-1"><VisitTable visits={recentVisits.data} /></div>
                            <Pagination pagination={recentVisits} />
                        </CardContent>
                        <div className="flex justify-end border-t border-neutral-100 p-4"><Button asChild size="sm" variant="secondary"><Link href="/dokter/kunjungan">Lihat semua kunjungan</Link></Button></div>
                    </Card>
                </section>
            </div>
        </>
    );
}

function QuickLink({ href, icon, label }: { href: string; icon: ReactNode; label: string }) {
    return (
        <Button asChild className="group h-auto w-full justify-start gap-3 py-3" variant="secondary">
            <Link href={href}>{icon}<span>{label}</span><ArrowRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-neutral-500 transition-transform group-hover:translate-x-0.5" /></Link>
        </Button>
    );
}
