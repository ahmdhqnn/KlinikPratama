import { ReportTableCard } from '@/components/dashboard/report-table-card';
import { StatCard } from '@/components/dashboard/stat-card';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { DirectMedicineStatusBadge, directMedicineSourceLabels } from '@/components/obat-langsung/direct-medicine-status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { paginateItems } from '@/lib/client-pagination';
import { Head, router } from '@inertiajs/react';
import { Building2, ClipboardCheck, ClipboardList, Download, Pill } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

interface Props {
    filters: { from: string; to: string; clinic: string };
    canChooseClinic: boolean;
    statuses: { clinicId: number; clinic: string; clinicType: string; source: string; status: string; total: number }[];
    medicines: {
        clinicId: number;
        clinic: string;
        clinicType: string;
        medicineId: number;
        medicineCode: string;
        medicine: string;
        unit: string;
        quantity: number;
        total: number;
    }[];
    exportUrl: string;
    exportColumns: ExportColumn[];
}

export default function DirectMedicineAggregateReport({ filters, canChooseClinic, statuses, medicines, exportUrl, exportColumns }: Props) {
    const [draft, setDraft] = useState(filters);
    const [selectedColumns, setSelectedColumns] = useState(exportColumns?.map((column) => column.key) ?? []);
    const [statusPage, setStatusPage] = useState(1);
    const [medicinePage, setMedicinePage] = useState(1);

    useEffect(() => {
        setDraft(filters);
        setStatusPage(1);
        setMedicinePage(1);
    }, [filters]);

    const pagedStatuses = paginateItems(statuses, statusPage, 10);
    const pagedMedicines = paginateItems(medicines, medicinePage, 10);

    const totalRequests = statuses.reduce((sum, row) => sum + row.total, 0);
    const totalDispensed = statuses.filter((row) => row.status === 'diserahkan').reduce((sum, row) => sum + row.total, 0);
    const distinctMedicines = new Set(medicines.map((row) => row.medicineId)).size;
    const clinicCount = new Set([...statuses.map((row) => row.clinicId), ...medicines.map((row) => row.clinicId)]).size;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setStatusPage(1);
        setMedicinePage(1);
        router.get('/admin/laporan/obat-langsung', { dari: draft.from, sampai: draft.to, poli: draft.clinic }, { preserveScroll: true });
    }

    return (
        <>
            <Head title="Laporan obat langsung" />
            <div className="space-y-6">
                <PageHeaderWithActions
                    description="Rekap agregat permintaan, sumber verifikasi, dan pemakaian obat langsung per poliklinik tanpa identitas pasien."
                    eyebrow="Laporan & analitik"
                    title="Laporan obat langsung"
                />

                <section aria-label="Ringkasan laporan obat langsung" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        description="Seluruh catatan obat langsung sesuai filter"
                        icon={<ClipboardList className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Total permintaan"
                        value={totalRequests}
                    />
                    <StatCard
                        description="Permintaan terverifikasi yang selesai diserahkan"
                        icon={<ClipboardCheck className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Sudah diserahkan"
                        value={totalDispensed}
                    />
                    <StatCard
                        description="Item obat aktif yang keluar pada periode ini"
                        icon={<Pill className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Jenis obat diserahkan"
                        value={distinctMedicines}
                    />
                    <StatCard
                        description="Poliklinik dengan catatan sesuai filter"
                        icon={<Building2 className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Poliklinik tercakup"
                        value={clinicCount}
                    />
                </section>

                <FilterPanel
                    actions={
                        <Button asChild size="sm" variant="secondary">
                            <a href={exportUrlWithColumns(exportUrl, selectedColumns)}>
                                <Download className="size-4" />
                                Ekspor Excel
                            </a>
                        </Button>
                    }
                >
                    <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={submit}>
                        <Field htmlFor="direct-medicine-period" label="Periode permintaan">
                            <DateRangePicker
                                from={draft.from}
                                id="direct-medicine-period"
                                onChange={(dates) => setDraft({ ...draft, ...dates })}
                                to={draft.to}
                            />
                        </Field>
                        {canChooseClinic && (
                            <Field htmlFor="direct-medicine-clinic" label="Poliklinik">
                                <Select
                                    id="direct-medicine-clinic"
                                    onChange={(event) => setDraft({ ...draft, clinic: event.target.value })}
                                    value={draft.clinic}
                                >
                                    <option value="">Semua poliklinik</option>
                                    <option value="umum">Poli Umum</option>
                                    <option value="gigi">Poli Gigi</option>
                                </Select>
                            </Field>
                        )}
                        <FilterSubmit actions={<ExportColumnPicker columns={exportColumns} selected={selectedColumns} onChange={setSelectedColumns} />} />
                    </form>
                </FilterPanel>

                <ReportTableCard
                    description="Jumlah permintaan berdasarkan poliklinik, sumber, dan status verifikasi."
                    icon={<ClipboardList className="size-5" />}
                    onPageChange={setStatusPage}
                    pagination={pagedStatuses}
                    title="Status permintaan"
                >
                    <Table className="min-w-[680px]">
                        <TableHeader>
                            <TableRow>
                                <TableHead>Poliklinik</TableHead>
                                <TableHead>Jenis poli</TableHead>
                                <TableHead>Sumber</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Jumlah</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {pagedStatuses.items.length ? (
                                pagedStatuses.items.map((row) => (
                                    <TableRow key={`${row.clinicId}-${row.source}-${row.status}`}>
                                        <TableCell className="font-medium text-neutral-900">{row.clinic}</TableCell>
                                        <TableCell>{row.clinicType === 'gigi' ? 'Gigi' : 'Umum'}</TableCell>
                                        <TableCell>
                                            <Badge variant="secondary">{directMedicineSourceLabels[row.source] ?? row.source}</Badge>
                                        </TableCell>
                                        <TableCell>
                                            <DirectMedicineStatusBadge status={row.status} />
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">{row.total.toLocaleString('id-ID')}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell className="text-center" colSpan={5}>
                                        <Empty size="compact" title="Belum ada permintaan obat langsung sesuai filter." />
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </ReportTableCard>

                <ReportTableCard
                    description="Jumlah obat langsung yang sudah diserahkan kepada pasien pada periode terpilih."
                    icon={<Pill className="size-5" />}
                    onPageChange={setMedicinePage}
                    pagination={pagedMedicines}
                    title="Pemakaian obat"
                >
                    <Table className="min-w-[760px]">
                        <TableHeader>
                            <TableRow>
                                <TableHead>Poliklinik</TableHead>
                                <TableHead>Jenis poli</TableHead>
                                <TableHead>Kode obat</TableHead>
                                <TableHead>Nama obat</TableHead>
                                <TableHead className="text-right">Penyerahan</TableHead>
                                <TableHead className="text-right">Jumlah obat</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {pagedMedicines.items.length ? (
                                pagedMedicines.items.map((row) => (
                                    <TableRow key={`${row.clinicId}-${row.medicineId}`}>
                                        <TableCell className="font-medium text-neutral-900">{row.clinic}</TableCell>
                                        <TableCell>{row.clinicType === 'gigi' ? 'Gigi' : 'Umum'}</TableCell>
                                        <TableCell className="font-sans text-xs tabular-nums text-neutral-600">{row.medicineCode}</TableCell>
                                        <TableCell className="font-medium text-neutral-900">{row.medicine}</TableCell>
                                        <TableCell className="text-right tabular-nums">{row.total.toLocaleString('id-ID')}</TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.quantity.toLocaleString('id-ID')} {row.unit}
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell className="text-center" colSpan={6}>
                                        <Empty size="compact" title="Belum ada obat langsung yang diserahkan sesuai filter." />
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </ReportTableCard>
            </div>
        </>
    );
}
