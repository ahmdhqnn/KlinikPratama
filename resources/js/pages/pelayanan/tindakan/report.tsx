import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { ClinicalDocumentFooter } from '@/components/clinical-document-footer';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { printWithFonts } from '@/lib/print-typography';
import { Head, Link, router } from '@inertiajs/react';
import { Activity, CalendarDays, Check, ClipboardCheck, Download, Printer } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface ProcedureRow {
    id: number;
    date: string;
    visitNumber: string;
    patient: string;
    medicalRecordNumber: string;
    clinic: string;
    doctor: string;
    name: string;
    code: string | null;
    quantity: number;
    tooth: string | null;
    instructions: string | null;
    status: 'pending' | 'completed';
    result: string | null;
    performedBy: string | null;
    performedAt: string | null;
    visitUrl: string | null;
}

interface Props {
    title: string;
    clinicName: string;
    baseUrl?: string;
    filters: { dari: string | null; sampai: string | null; search: string | null; status: string | null };
    stats: { total: number; visits: number; pending: number; completed: number };
    procedures: PaginationData & { data: ProcedureRow[] };
    exportUrl: string | null;
    exportColumns?: ExportColumn[];
    printUrl: string | null;
    clinic?: ClinicProfile;
    printMode: boolean;
    personal?: boolean;
}

export default function NursingProcedureReport({
    title,
    clinicName,
    clinic,
    baseUrl = '/perawat/laporan-tindakan',
    filters: initialFilters,
    stats,
    procedures,
    exportUrl,
    exportColumns = [],
    printMode,
    personal = false,
}: Props) {
    const [filters, setFilters] = useState({
        dari: initialFilters.dari ?? '',
        sampai: initialFilters.sampai ?? '',
        search: initialFilters.search ?? '',
        status: initialFilters.status ?? '',
    });
    const [selectedColumns, setSelectedColumns] = useState(exportColumns?.map((column) => column.key) ?? []);

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(baseUrl, filters, { preserveState: true, preserveScroll: true, replace: true });
    }

    const statsSection = (
        <section
            aria-label="Ringkasan laporan tindakan"
            className={personal ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-4'}
        >
            <StatCard label="Total tindakan" value={stats.total} description="Sesuai periode dan filter" icon={<Activity className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Kunjungan" value={stats.visits} description="Memiliki tindakan perawat" icon={<CalendarDays className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            {!personal && <StatCard label="Menunggu tindakan" value={stats.pending} description="Belum dilaksanakan" icon={<ClipboardCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />}
            {!personal && <StatCard label="Tindakan selesai" value={stats.completed} description="Hasil pelaksanaan sudah dicatat" icon={<Check className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />}
        </section>
    );

    const procedureTable = (
        <TableScroll className="overflow-x-auto print:overflow-visible">
            <Table className={printMode ? 'min-w-[1040px] print:min-w-0' : 'min-w-[980px]'}>
                <TableHeader>
                    <TableRow>
                        <TableHead>No. kunjungan</TableHead>
                        <TableHead>Tanggal</TableHead>
                        <TableHead>Pasien</TableHead>
                        <TableHead>Tindakan</TableHead>
                        {printMode && <TableHead>Instruksi dan hasil</TableHead>}
                        <TableHead>Pelaksana</TableHead>
                        <TableHead>Status</TableHead>
                        {!printMode && <TableHead className="text-center print:hidden">Aksi</TableHead>}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {procedures.data.length ? (
                        procedures.data.map((procedure) => (
                            <TableRow className="align-top" key={procedure.id}>
                                <TableCell className="whitespace-nowrap font-sans text-xs tabular-nums text-neutral-600">{procedure.visitNumber}</TableCell>
                                <TableCell className="whitespace-nowrap text-neutral-600">{procedure.date}</TableCell>
                                <TableCell className="min-w-40">
                                    <p className="font-medium text-neutral-900">{procedure.patient}</p>
                                    <p className="mt-0.5 text-xs text-neutral-500">{procedure.medicalRecordNumber}</p>
                                    <p className="mt-1 text-xs text-neutral-500">{procedure.clinic} · {procedure.doctor}</p>
                                </TableCell>
                                <TableCell className={printMode ? 'min-w-44' : 'max-w-64'}>
                                    <p className={printMode ? 'font-medium text-neutral-900' : 'truncate font-medium text-neutral-900'} title={procedure.name}>
                                        {procedure.name}
                                    </p>
                                    {procedure.code && <p className="mt-1 text-xs text-neutral-500">ICD-9-CM {procedure.code}</p>}
                                    <p className="mt-1 text-xs text-neutral-500">
                                        Jumlah: {procedure.quantity}
                                        {procedure.tooth ? ` · Gigi ${procedure.tooth}` : ''}
                                    </p>
                                </TableCell>
                                {printMode && (
                                    <TableCell className="min-w-56">
                                        <p className="whitespace-pre-wrap text-neutral-700">{procedure.instructions || 'Tidak ada instruksi tambahan'}</p>
                                        {procedure.status === 'completed' && (
                                            <p className="mt-2 whitespace-pre-wrap border-t border-neutral-100 pt-2 text-xs text-neutral-600">
                                                Hasil: {procedure.result || 'Belum ada catatan hasil'}
                                            </p>
                                        )}
                                    </TableCell>
                                )}
                                <TableCell className="min-w-36">
                                    {procedure.status === 'completed' ? (
                                        <>
                                            <p className="font-medium text-neutral-800">{procedure.performedBy || 'Belum dicatat'}</p>
                                            <p className="mt-0.5 text-xs text-neutral-500">{procedure.performedAt || 'Waktu belum dicatat'}</p>
                                        </>
                                    ) : (
                                        <span className="text-neutral-500">Belum dilaksanakan</span>
                                    )}
                                </TableCell>
                                <TableCell>
                                    <Badge>{procedure.status === 'completed' ? 'Selesai' : 'Menunggu tindakan'}</Badge>
                                </TableCell>
                                {!printMode && (
                                    <TableCell className="print:hidden">
                                        <div className="flex justify-center">
                                            <ActionButton disabledReason="Detail kunjungan belum tersedia." disabled={!procedure.visitUrl} asChild action="detail" label="Lihat pelaksanaan">
                                                <Link href={procedure.visitUrl ?? ''} />
                                            </ActionButton>
                                        </div>
                                    </TableCell>
                                )}
                            </TableRow>
                        ))
                    ) : (
                        <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={printMode ? 7 : 8}>
                                <Empty size="compact" title="Belum ada tindakan sesuai filter." description="Ubah periode atau kata pencarian untuk melihat catatan tindakan lainnya." />
                            </TableCell>
                        </TableRow>
                    )}
                </TableBody>
            </Table>
        </TableScroll>
    );

    if (printMode) {
        return (
            <>
                <Head title={title} />
                <div className="space-y-6 pb-8 print:space-y-0 print:pb-0">
                    <div className="print:hidden">
                        <PageHeaderWithActions
                            actions={
                                <Button onClick={() => void printWithFonts()} size="sm" type="button">
                                    <Printer className="size-4" />
                                    Cetak laporan
                                </Button>
                            }
                            backHref={`${baseUrl}${queryString(filters)}`}
                            backLabel="Kembali ke laporan tindakan"
                            eyebrow={`Pelayanan keperawatan · ${clinicName}`}
                            subtitle={`${new Intl.NumberFormat('id-ID').format(procedures.total)} tindakan sesuai filter`}
                            title={title || 'Cetak laporan tindakan perawat'}
                        />
                    </div>

                    <article className="print-preview-paper mx-auto w-full max-w-[297mm] space-y-6 p-6 sm:p-10 print:max-w-none print:p-0">
                        <ClinicalDocumentHeader clinic={clinic} />
                        <div className="text-center">
                            <h1 className="text-base font-bold uppercase tracking-wide text-neutral-950">Laporan Tindakan Perawat</h1>
                            <p className="mt-1 text-xs text-neutral-600">
                                {clinicName} · {new Intl.NumberFormat('id-ID').format(procedures.total)} tindakan sesuai filter
                            </p>
                        </div>
                        {statsSection}
                        <div className="overflow-hidden rounded-xl border border-neutral-200 print:overflow-visible print:rounded-none print:border-neutral-300">
                            {procedureTable}
                        </div>
                        <ClinicalDocumentFooter reference={clinicName} confidential={false} description="Laporan tindakan perawat sesuai filter yang dipilih." />
                    </article>
                </div>
                <style>{'@media print { @page { size: A4 landscape; margin: 12mm; } body { background: #fff !important; } }'}</style>
            </>
        );
    }

    return (
        <>
            <Head title={title} />
            <div className="space-y-6">
                <div>
                    <p className="text-sm font-medium text-neutral-700">Pelayanan keperawatan · {clinicName}</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{title}</h2>
                    <p className="mt-1 text-sm text-neutral-500">
                        {personal
                            ? 'Tindakan yang pelaksanaannya dicatat oleh akun Anda, berdasarkan tanggal kunjungan.'
                            : 'Ringkasan tindakan perawat yang disiapkan dokter, berdasarkan tanggal kunjungan.'}
                    </p>
                </div>

                {statsSection}

                <FilterPanel
                    actions={
                        <div className="flex flex-wrap gap-2">
                            {exportUrl && (
                                <Button asChild size="sm" variant="secondary">
                                    <a href={exportUrlWithColumns(exportUrl, selectedColumns)}>
                                        <Download className="size-4" />
                                        Ekspor Excel
                                    </a>
                                </Button>
                            )}
                        </div>
                    }
                >
                    <div className="space-y-4"><form className={personal ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'} onSubmit={applyFilters}>
                        <Field htmlFor="nursing-procedure-report-search" label="Cari pasien, kunjungan, atau tindakan">
                            <Input
                                id="nursing-procedure-report-search"
                                placeholder="Nama, No. RM, No. kunjungan, atau tindakan"
                                value={filters.search}
                                onChange={(event) => setFilters({ ...filters, search: event.target.value })}
                            />
                        </Field>
                        <Field htmlFor="nursing-procedure-report-period" label="Periode tanggal kunjungan">
                            <DateRangePicker
                                id="nursing-procedure-report-period"
                                from={filters.dari}
                                onChange={(range) => setFilters({ ...filters, dari: range.from, sampai: range.to })}
                                to={filters.sampai}
                            />
                        </Field>
                        {!personal && (
                            <Field htmlFor="nursing-procedure-report-status" label="Status tindakan">
                                <Select id="nursing-procedure-report-status" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
                                    <option value="">Semua status</option>
                                    <option value="pending">Menunggu tindakan</option>
                                    <option value="completed">Selesai</option>
                                </Select>
                            </Field>
                        )}
                        <FilterSubmit actions={exportUrl && <ExportColumnPicker columns={exportColumns} onChange={setSelectedColumns} selected={selectedColumns} />} />
                    </form></div>
                </FilterPanel>

                <Card className="overflow-hidden print:rounded-none print:border-0 print:shadow-none">
                    <CardHeader className="border-b border-neutral-100 print:px-0 print:pt-0">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 print:hidden">
                                <ClipboardCheck className="size-5" />
                            </span>
                            <div>
                                <CardTitle>Daftar tindakan</CardTitle>
                                <CardDescription className="mt-1">
                                    {clinicName} · {new Intl.NumberFormat('id-ID').format(procedures.total)} tindakan sesuai filter.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0 print:px-0">
                        {procedureTable}
                        <Pagination pagination={procedures} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}

function queryString(filters: Record<keyof Props['filters'], string>): string {
    const query = new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)));
    return query.size > 0 ? `?${query.toString()}` : '';
}
