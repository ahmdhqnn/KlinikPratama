import { StatCard } from '@/components/dashboard/stat-card';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { Input } from '@/components/ui/input';
import { VisitActionButtons } from '@/components/dashboard/visit-action-buttons';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Head, Link, router } from '@inertiajs/react';
import { Activity, CalendarDays, ClipboardCheck, Clock3, Download, FileText, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { PriorityBadge } from '@/components/dashboard/priority-badge';
import { StatusBadge, visitStatusFilterLabels } from '@/components/dashboard/status-badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { DateRangePicker } from '@/components/ui/date-range-picker';

interface Visit {
    id: number;
    date: string;
    number: string;
    patient: string;
    medicalRecordNumber: string;
    clinic: string;
    serviceName?: string;
    directMedicineVisit?: boolean;
    status: string;
    examinationStarted?: boolean;
    canExamine: boolean;
    pendingReservation?: boolean;
    isReservation?: boolean;
    triage?: string | null;
    priority?: string | null;
    examinationUrl: string | null;
    recordUrl: string | null;
    letterUrl: string | null;
    directMedicineUrl?: string | null;
    doctor?: string | null;
    diagnoses: string;
    finalizedAt: string | null;
}

interface Props {
    filters: { dari: string; sampai: string; search: string; status?: string; poliklinik_id?: string; kategori_penyakit?: string; gigi_fdi?: string };
    diseaseCategories?: Record<string, string>;
    toothOptions?: string[];
    clinicType?: 'umum' | 'gigi' | null;
    clinics?: { id: number; name: string; type: 'umum' | 'gigi' }[];
    isReport: boolean;
    isAdmin?: boolean;
    pageUrl?: string;
    exportUrl: string | null;
    exportColumns: ExportColumn[];
    stats: { total: number; today?: number; waiting?: number; completed?: number; draft?: number; final?: number; patients?: number };
    visits: PaginationData & { data: Visit[] };
}

export default function DoctorAppointments({ filters, clinics = [], visits, isReport, isAdmin = false, clinicType = null, pageUrl = isReport ? '/dokter/laporan-pemeriksaan' : '/dokter/kunjungan', exportUrl, exportColumns, stats, diseaseCategories = {}, toothOptions = [] }: Props) {
    const [selectedColumns, setSelectedColumns] = useState(exportColumns?.map((column) => column.key) ?? []);
    const [dates, setDates] = useState({
        ...filters,
        status: filters.status ?? '',
        poliklinik_id: filters.poliklinik_id ?? '',
        kategori_penyakit: filters.kategori_penyakit ?? '',
        gigi_fdi: filters.gigi_fdi ?? '',
    });
    const title = isAdmin ? 'Laporan pemeriksaan dokter' : isReport ? 'Laporan pemeriksaan' : 'Daftar kunjungan pasien';
    const activeClinicType = isAdmin ? (clinics.find((clinic) => String(clinic.id) === dates.poliklinik_id)?.type ?? null) : clinicType;

    useEffect(() => { setSelectedColumns(exportColumns?.map((column) => column.key) ?? []); }, [clinicType]);

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(pageUrl, { ...dates, kategori_penyakit: activeClinicType === 'gigi' ? '' : dates.kategori_penyakit, gigi_fdi: activeClinicType === 'umum' ? '' : dates.gigi_fdi }, { preserveState: true, preserveScroll: true, replace: true });
    }

    return (
        <>
            <Head title={title} />
            <div className="space-y-6">
                <div>
                    <p className="text-sm font-medium text-neutral-700">{isAdmin ? 'Pelayanan klinis' : 'Praktik dokter'}</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{title}</h2>
                    <p className="mt-1 text-sm text-neutral-500">{isAdmin ? 'Pemeriksaan draf dan final dari seluruh dokter sesuai filter.' : isReport ? 'Pemeriksaan pasien yang Anda tangani sesuai filter.' : 'Kunjungan pasien yang terdaftar untuk pelayanan Anda.'}</p>
                    {isReport && !isAdmin && <Button asChild className="mt-3" size="sm" variant="secondary"><Link href="/dokter/rekap-pasien">Buka rekap pasien bulanan</Link></Button>}
                </div>
                <section aria-label={isReport ? 'Ringkasan laporan pemeriksaan' : 'Ringkasan kunjungan dokter'} className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4 [&>section]:h-full [&>section>div]:h-full">
                    <StatCard label={isReport ? 'Total pemeriksaan' : 'Total kunjungan'} value={stats.total} description={isReport ? 'Sesuai filter laporan' : 'Seluruh kunjungan Anda'} icon={<Activity className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label={isReport ? 'Draf pemeriksaan' : 'Kunjungan hari ini'} value={(isReport ? stats.draft : stats.today) ?? 0} description={isReport ? 'Belum difinalisasi' : 'Terdaftar untuk layanan Anda'} icon={isReport ? <FileText className="size-5" /> : <CalendarDays className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label={isReport ? 'Pemeriksaan final' : 'Pengkajian awal'} value={(isReport ? stats.final : stats.waiting) ?? 0} description={isReport ? 'Sudah difinalisasi' : 'Menunggu / sedang dikaji hari ini'} icon={isReport ? <ClipboardCheck className="size-5" /> : <Clock3 className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label={isReport ? 'Pasien ditangani' : 'Pemeriksaan selesai'} value={(isReport ? stats.patients : stats.completed) ?? 0} description={isReport ? 'Pasien unik sesuai filter' : 'Kunjungan hari ini sudah final'} icon={isReport ? <UsersRound className="size-5" /> : <ClipboardCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                </section>
                <FilterPanel actions={exportUrl && <Button asChild size="sm" variant="secondary"><a href={exportUrlWithColumns(exportUrl, selectedColumns)}><Download className="size-4" />Ekspor Excel</a></Button>}>
                    <div className="space-y-4"><form className={`grid min-w-0 gap-4 sm:grid-cols-2 ${isAdmin && clinics.length > 0 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`} onSubmit={applyFilters}>
                        <Field htmlFor="doctor-report-search" label="Cari pasien atau kunjungan"><Input id="doctor-report-search" placeholder="Nama, No. RM, atau No. kunjungan" value={dates.search} onChange={(event) => setDates({ ...dates, search: event.target.value })} /></Field>
                        <Field htmlFor="doctor-appointments-period" label="Periode kunjungan">
                            <DateRangePicker id="doctor-appointments-period" from={dates.dari} onChange={(range) => setDates({ ...dates, dari: range.from, sampai: range.to })} to={dates.sampai} />
                        </Field>
                        {isAdmin && clinics.length > 0 && (
                            <Field htmlFor="doctor-appointments-clinic" label="Poliklinik">
                                <Select id="doctor-appointments-clinic" value={dates.poliklinik_id} onChange={(event) => setDates({ ...dates, poliklinik_id: event.target.value, kategori_penyakit: '', gigi_fdi: '' })}>
                                    <option value="">Semua poliklinik</option>
                                    {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
                                </Select>
                            </Field>
                        )}
                        <Field htmlFor="doctor-appointments-status" label={isReport ? 'Status pemeriksaan' : 'Status kunjungan'}>
                            <Select id="doctor-appointments-status" value={dates.status} onChange={(event) => setDates({ ...dates, status: event.target.value })}>
                                <option value="">Semua status</option>
                                {isReport ? (
                                    <>
                                        <option value="draf">Draf</option>
                                        <option value="final">Final</option>
                                    </>
                                ) : (
                                    Object.entries(visitStatusFilterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)
                                )}
                            </Select>
                        </Field>
                        {isReport && activeClinicType !== 'gigi' &&
                            <Field htmlFor="doctor-appointments-category" label="Kategori penyakit · Poli Umum"><Select id="doctor-appointments-category" value={dates.kategori_penyakit} onChange={(event) => setDates({ ...dates, kategori_penyakit: event.target.value, gigi_fdi: '' })}><option value="">Semua kategori</option>{Object.entries(diseaseCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}<option value="belum_tercatat">Belum tercatat</option></Select></Field>
                        }
                        {isReport && activeClinicType !== 'umum' &&
                            <Field htmlFor="doctor-appointments-tooth" label="Gigi FDI · Poli Gigi"><Select id="doctor-appointments-tooth" value={dates.gigi_fdi} onChange={(event) => setDates({ ...dates, gigi_fdi: event.target.value, kategori_penyakit: '' })}><option value="">Semua gigi</option>{toothOptions.map((code) => <option key={code} value={code}>Gigi {code}</option>)}<option value="belum_tercatat">Tanpa nomor FDI</option></Select></Field>
                        }
                        <FilterSubmit actions={exportUrl && <ExportColumnPicker columns={exportColumns} onChange={setSelectedColumns} selected={selectedColumns} />} />
                    </form></div>
                </FilterPanel>
                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><CalendarDays className="size-5" /></span>
                            <div><CardTitle>{isReport ? 'Daftar pemeriksaan' : 'Daftar kunjungan'}</CardTitle><CardDescription className="mt-1">{visits.total} kunjungan dalam hasil pencarian.</CardDescription></div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <TableScroll className="overflow-x-auto">
                            <Table className="min-w-[850px]">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>No. kunjungan</TableHead>
                                        <TableHead>Tanggal</TableHead>
                                        <TableHead>Pasien</TableHead>
                                        <TableHead>Poliklinik</TableHead>
                                        {isAdmin && <TableHead>Dokter pemeriksa</TableHead>}
                                        <TableHead className="text-center">Status</TableHead>
                                        <TableHead className="text-center">{isReport ? 'Diagnosis' : 'Prioritas'}</TableHead>
                                        <TableHead className="text-center">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {visits.data.length > 0 ? visits.data.map((visit) => (
                                        <TableRow key={visit.id}>
                                            <TableCell className="font-sans tabular-nums text-xs font-semibold text-neutral-700">{visit.number}</TableCell>
                                            <TableCell className="whitespace-nowrap text-neutral-600">{visit.date}</TableCell>
                                            <TableCell><p className="font-medium text-neutral-900">{visit.patient}</p><p className="mt-0.5 text-xs text-neutral-500">{visit.medicalRecordNumber}</p></TableCell>
                                            <TableCell className="text-neutral-600">{visit.clinic}<p className="mt-0.5 text-xs text-neutral-500">{visit.serviceName ?? "Belum diisi"}</p></TableCell>
                                            {isAdmin && <TableCell>{visit.doctor ?? 'Belum tercatat'}</TableCell>}
                                            <TableCell className="text-center">{isReport ? <div><span className="font-medium">{visit.finalizedAt ? 'Final' : 'Draf'}</span>{visit.finalizedAt && <p className="mt-1 text-xs text-neutral-500">{visit.finalizedAt}</p>}</div> : <StatusBadge examinationStarted={visit.examinationStarted} directMedicine={visit.directMedicineVisit} reservation={visit.isReservation} pendingReservation={visit.pendingReservation} status={visit.status} />}</TableCell>
                                            <TableCell className="text-center">{isReport ? <p className="max-w-xs whitespace-normal">{visit.diagnoses || 'Belum dicatat'}</p> : <PriorityBadge triage={visit.triage} priority={visit.priority} />}</TableCell>
                                            <TableCell className="text-center"><VisitActionButtons directMedicineUrl={visit.directMedicineUrl} letterUrl={visit.letterUrl} patient={visit.patient} showLetterAction={!isAdmin && !visit.directMedicineVisit} primary={!visit.examinationUrl ? undefined : isAdmin ? { href: visit.examinationUrl, label: visit.directMedicineVisit ? 'Lihat kunjungan obat langsung' : 'Lihat pemeriksaan', type: 'detail' } : visit.directMedicineVisit ? { href: visit.examinationUrl, label: visit.status === 'pemeriksaan' ? 'Asesmen obat langsung' : 'Tinjau obat langsung', type: 'pharmacy' } : { href: visit.examinationUrl, label: visit.canExamine ? (visit.status === 'pemeriksaan' ? (visit.examinationStarted ? 'Lanjutkan pemeriksaan' : 'Mulai pemeriksaan') : 'Tinjau pemeriksaan') : visit.status === 'batal' ? 'Kunjungan dibatalkan' : visit.isReservation ? 'Sesuai jadwal kunjungan' : 'Menunggu pengkajian perawat', disabled: !visit.canExamine, title: visit.canExamine ? undefined : visit.status === 'batal' ? 'Kunjungan dibatalkan dan tidak dapat diperiksa.' : visit.isReservation ? 'Pemeriksaan dapat dimulai pada tanggal kunjungan.' : 'Pemeriksaan dokter dapat dimulai setelah pengkajian awal dikirim.', type: 'examination' }} recordLabel="Rekam medis" recordUrl={visit.recordUrl} /></TableCell>
                                        </TableRow>
                                    )) : <TableRow className="hover:bg-transparent"><TableCell colSpan={isAdmin ? 8 : 7}><Empty size="compact" title="Belum ada kunjungan pada rentang tanggal ini." /></TableCell></TableRow>}
                                </TableBody>
                            </Table>
                        </TableScroll>
                        <Pagination pagination={visits} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
