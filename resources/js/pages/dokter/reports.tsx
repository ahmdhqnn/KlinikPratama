import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { StatCard } from '@/components/dashboard/stat-card';
import { VisitActionButtons } from '@/components/dashboard/visit-action-buttons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Head, router } from '@inertiajs/react';
import { ClipboardCheck, Download, FileText, Pill, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';

type ReportType = 'tindakan' | 'obat';

interface ReportRow {
    date: string;
    number: string;
    patient: string;
    medicalRecordNumber: string;
    clinic: string;
    statusLabel: string;
    name: string;
    quantity: number;
    executionRole?: string | null;
    instruction?: string | null;
    external?: boolean;
    detailUrl: string | null;
    letterUrl: string | null;
    recordUrl: string | null;
}

interface Props {
    type: ReportType;
    baseUrl?: string;
    isAdmin?: boolean;
    clinics?: { id: number; name: string }[];
    filters: { dari: string; sampai: string; search: string; status?: string; poliklinik_id?: string };
    stats: { total: number; secondary: number; tertiary: number; related: number };
    rows: PaginationData & { data: ReportRow[] };
    exportUrl: string;
    exportColumns: ExportColumn[];
}

const reportDetails: Record<ReportType, { title: string; description: string; icon: typeof ClipboardCheck; empty: string }> = {
    tindakan: { title: 'Laporan tindakan', description: 'Tindakan yang dicatat pada pemeriksaan dokter.', icon: ClipboardCheck, empty: 'Belum ada tindakan pada periode ini.' },
    obat: { title: 'Laporan obat', description: 'Obat yang diresepkan pada pemeriksaan dokter.', icon: Pill, empty: 'Belum ada obat yang diresepkan pada periode ini.' },
};

export default function DoctorReports({ type, baseUrl = `/dokter/laporan/${type}`, isAdmin = false, clinics = [], filters, stats, rows, exportUrl, exportColumns }: Props) {
    const [selectedColumns, setSelectedColumns] = useState(exportColumns?.map((column) => column.key) ?? []);
    const [values, setValues] = useState({
        ...filters,
        status: filters.status ?? '',
        poliklinik_id: filters.poliklinik_id ?? '',
    });
    const detail = reportDetails[type];
    const Icon = detail.icon;
    const title = isAdmin ? (type === 'tindakan' ? 'Laporan tindakan dokter' : 'Laporan resep dokter') : detail.title;

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(baseUrl, values, { preserveState: true, preserveScroll: true, replace: true });
    }

    return (
        <>
            <Head title={title} />
            <div className="space-y-6">
                <div>
                    <p className="text-sm font-medium text-neutral-700">Laporan pelayanan dokter</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{title}</h2>
                    <p className="mt-1 text-sm text-neutral-500">{detail.description} {isAdmin ? 'Mencakup dokter di poli umum dan poli gigi yang aktif.' : 'Mencakup catatan Anda.'}</p>
                </div>
                <section aria-label="Ringkasan laporan" className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard label={type === 'tindakan' ? 'Total tindakan' : 'Total obat'} value={stats.total} description="Sesuai filter laporan" icon={<Icon className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label={type === 'tindakan' ? 'Menunggu tindakan' : 'Resep klinik'} value={stats.secondary} description={type === 'tindakan' ? 'Belum selesai dilaksanakan' : 'Obat untuk pelayanan farmasi'} icon={<FileText className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label={type === 'tindakan' ? 'Tindakan selesai' : 'Resep luar'} value={stats.tertiary} description={type === 'tindakan' ? 'Sudah dilaksanakan' : 'Obat ditebus di luar klinik'} icon={<ClipboardCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label={type === 'tindakan' ? 'Kunjungan terkait' : 'Resep terkait'} value={stats.related} description="Sesuai filter laporan" icon={<UsersRound className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                </section>
                <FilterPanel actions={<Button asChild size="sm" variant="secondary"><a href={exportUrlWithColumns(exportUrl, selectedColumns)}><Download className="size-4" />Ekspor Excel</a></Button>}>
                    <div className="space-y-4"><form className={`grid min-w-0 gap-4 sm:grid-cols-2 ${isAdmin && clinics.length > 0 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`} onSubmit={applyFilters}>
                        <Field htmlFor="doctor-report-search" label="Cari pasien atau catatan"><Input id="doctor-report-search" onChange={(event) => setValues({ ...values, search: event.target.value })} placeholder="Nama, No. RM, No. kunjungan, atau catatan" value={values.search} /></Field>
                        <Field htmlFor="doctor-report-period" label="Periode kunjungan"><DateRangePicker from={values.dari} id="doctor-report-period" onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })} to={values.sampai} /></Field>
                        {isAdmin && clinics.length > 0 && (
                            <Field htmlFor="doctor-report-clinic" label="Poliklinik">
                                <Select id="doctor-report-clinic" onChange={(event) => setValues({ ...values, poliklinik_id: event.target.value })} value={values.poliklinik_id}>
                                    <option value="">Semua poliklinik</option>
                                    {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
                                </Select>
                            </Field>
                        )}
                        <Field htmlFor="doctor-report-status" label={type === 'tindakan' ? 'Status tindakan' : 'Status resep'}>
                            <Select id="doctor-report-status" onChange={(event) => setValues({ ...values, status: event.target.value })} value={values.status}>
                                <option value="">Semua status</option>
                                {type === 'tindakan' ? (
                                    <>
                                        <option value="pending">Belum selesai</option>
                                        <option value="completed">Selesai</option>
                                    </>
                                ) : (
                                    <>
                                        <option value="menunggu">Menunggu farmasi</option>
                                        <option value="diproses">Sedang disiapkan</option>
                                        <option value="selesai">Disiapkan farmasi</option>
                                        <option value="batal">Resep dibatalkan</option>
                                    </>
                                )}
                            </Select>
                        </Field>
                        <FilterSubmit actions={<ExportColumnPicker columns={exportColumns} onChange={setSelectedColumns} selected={selectedColumns} />} />
                    </form></div>
                </FilterPanel>
                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Icon className="size-5" /></span><div><CardTitle>{title}</CardTitle><CardDescription className="mt-1">{rows.total.toLocaleString('id-ID')} data sesuai pilihan.</CardDescription></div></div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <TableScroll className="overflow-x-auto"><Table className="min-w-[1000px]">
                            <TableHeader><TableRow>
                                <TableHead className="text-center">Tanggal</TableHead><TableHead className="text-center">No. kunjungan</TableHead><TableHead className="text-center">Pasien</TableHead><TableHead className="text-center">Poliklinik</TableHead>
                                <TableHead className="text-center">{type === 'tindakan' ? 'Tindakan' : 'Obat'}</TableHead><TableHead className="text-center">Jumlah</TableHead>{type === 'tindakan' ? <><TableHead className="text-center">Pelaksana</TableHead><TableHead className="text-center">Status</TableHead></> : <><TableHead className="text-center">Aturan pakai</TableHead><TableHead className="text-center">Status resep</TableHead></>}
                                <TableHead className="text-center">Aksi</TableHead>
                            </TableRow></TableHeader>
                            <TableBody>
                                {rows.data.length ? rows.data.map((row, index) => <TableRow key={`${row.number}-${index}`}>
                                    <TableCell className="whitespace-nowrap text-center">{row.date}</TableCell><TableCell className="text-center font-sans tabular-nums text-xs">{row.number}</TableCell><TableCell className="text-center"><p className="font-medium">{row.patient}</p><p className="text-xs text-neutral-500">{row.medicalRecordNumber}</p></TableCell><TableCell className="text-center">{row.clinic}</TableCell>
                                    <TableCell className="max-w-56 text-center"><span className="line-clamp-2">{row.name}</span>{row.external && <span className="mt-1 block text-xs text-neutral-500">Resep luar</span>}</TableCell><TableCell className="text-center tabular-nums">{row.quantity}</TableCell>{type === 'tindakan' ? <><TableCell className="text-center">{row.executionRole === 'perawat' ? 'Perawat' : 'Dokter'}</TableCell><TableCell className="text-center"><Badge className="whitespace-nowrap">{row.statusLabel}</Badge></TableCell></> : <><TableCell className="max-w-48 text-center"><span className="block truncate" title={row.instruction || 'Belum dicatat'}>{row.instruction || 'Belum dicatat'}</span></TableCell><TableCell className="text-center"><Badge className="whitespace-nowrap">{row.statusLabel}</Badge></TableCell></>}
                                    <TableCell className="text-center"><VisitActionButtons letterUrl={row.letterUrl} patient={row.patient} primary={row.detailUrl ? { href: row.detailUrl, label: `Lihat pemeriksaan ${row.number}`, type: 'detail' } : undefined} recordUrl={row.recordUrl} showLetterAction={!isAdmin} /></TableCell>
                                </TableRow>) : <TableRow className="hover:bg-transparent"><TableCell className="text-center" colSpan={9}><Empty size="compact" title={detail.empty} /></TableCell></TableRow>}
                            </TableBody>
                        </Table></TableScroll>
                        <Pagination pagination={rows} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}

