import { type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTableWrapper } from '@/components/ui/data-table-wrapper';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Head, Link, router } from '@inertiajs/react';
import { ClipboardCheck, Download, FileText, Pill, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

interface Row {
    date: string;
    number: string;
    patient: string;
    medicalRecordNumber: string;
    medicine: string;
    quantity: number;
    unit: string;
    instruction: string;
    pharmacist: string;
    source: string;
    doctor: string;
    printUrl: string;
}

interface Filters {
    dari: string;
    sampai: string;
    search: string;
}

export default function PharmacyReport({
    filters,
    stats,
    rows,
    exportUrl,
    exportColumns,
    personal = false,
}: {
    personal?: boolean;
    filters: Filters;
    stats: { total: number; patients: number; items: number };
    rows: PaginationData & { data: Row[] };
    exportUrl: string;
    exportColumns: ExportColumn[];
}) {
    const [values, setValues] = useState(filters);
    const [selectedColumns, setSelectedColumns] = useState(exportColumns?.map((column) => column.key) ?? []);

    useEffect(() => {
        setValues(filters);
    }, [filters]);

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/farmasi/laporan/pemberian-langsung', { ...values }, { preserveState: true, preserveScroll: true, replace: true });
    }

    return (
        <>
            <Head title="Laporan obat langsung" />
            <div className="space-y-6">
                <PageHeaderWithActions
                    description={
                        personal
                            ? 'Obat langsung yang Anda serahkan.'
                            : 'Obat langsung yang telah diverifikasi dokter dan diserahkan, sesuai periode yang dipilih.'
                    }
                    eyebrow="Laporan pelayanan farmasi"
                    title="Laporan obat langsung"
                />

                <section aria-label="Ringkasan laporan" className="balanced-stats">
                    <StatCard
                        description="Transaksi pemberian langsung"
                        icon={<ClipboardCheck className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Total penyerahan"
                        value={stats.total}
                    />
                    <StatCard
                        description="Pasien unik sesuai filter"
                        icon={<UsersRound className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Pasien dilayani"
                        value={stats.patients}
                    />
                    <StatCard
                        description="Jenis obat yang diberikan sesuai filter"
                        icon={<Pill className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Jenis obat"
                        value={stats.items}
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
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2" onSubmit={apply}>
                        <Field htmlFor="pharmacy-report-search" label="Cari pasien, transaksi, atau obat">
                            <Input
                                id="pharmacy-report-search"
                                onChange={(event) => setValues({ ...values, search: event.target.value })}
                                placeholder="Nama, No. RM, nomor transaksi, atau obat"
                                value={values.search}
                            />
                        </Field>
                        <Field htmlFor="pharmacy-report-period" label="Periode penyerahan">
                            <DateRangePicker
                                from={values.dari}
                                id="pharmacy-report-period"
                                onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })}
                                to={values.sampai}
                            />
                        </Field>
                        <FilterSubmit actions={<ExportColumnPicker columns={exportColumns} selected={selectedColumns} onChange={setSelectedColumns} />} />
                    </form>
                </FilterPanel>

                <DataTableWrapper
                    description={`${rows.total.toLocaleString('id-ID')} transaksi sesuai filter.`}
                    icon={<FileText className="size-5" />}
                    pagination={rows}
                    title="Riwayat pemberian obat langsung"
                >
                    <Table className="min-w-[1050px]">
                        <TableHeader>
                            <TableRow>
                                <TableHead className="text-center">Tanggal</TableHead>
                                <TableHead className="text-center">No. transaksi</TableHead>
                                <TableHead className="text-center">Pasien</TableHead>
                                <TableHead className="text-center">Obat</TableHead>
                                <TableHead className="text-center">Jumlah</TableHead>
                                <TableHead className="text-center">Aturan pakai</TableHead>
                                <TableHead className="text-center">Petugas</TableHead>
                                <TableHead className="text-center">Sumber</TableHead>
                                <TableHead className="text-center">Dokter verifikator</TableHead>
                                <TableHead className="text-center">Aksi</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.data.length ? (
                                rows.data.map((row) => (
                                    <TableRow key={row.number}>
                                        <TableCell className="text-center whitespace-nowrap">{row.date}</TableCell>
                                        <TableCell className="text-center font-sans text-xs tabular-nums">{row.number}</TableCell>
                                        <TableCell className="text-center">
                                            <p className="font-medium text-neutral-900">{row.patient}</p>
                                            <p className="text-xs text-neutral-500">{row.medicalRecordNumber}</p>
                                        </TableCell>
                                        <TableCell className="text-center font-medium text-neutral-900">{row.medicine}</TableCell>
                                        <TableCell className="text-center whitespace-nowrap tabular-nums">
                                            {row.quantity} {row.unit}
                                        </TableCell>
                                        <TableCell className="max-w-56 text-center">
                                            <span className="line-clamp-2">{row.instruction}</span>
                                        </TableCell>
                                        <TableCell className="text-center">{row.pharmacist}</TableCell>
                                        <TableCell className="text-center">
                                            <Badge variant="secondary">{row.source}</Badge>
                                        </TableCell>
                                        <TableCell className="text-center">{row.doctor}</TableCell>
                                        <TableCell className="text-center">
                                            <ActionButton action="print" asChild label="Cetak bukti">
                                                <Link href={row.printUrl} />
                                            </ActionButton>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell className="text-center" colSpan={10}>
                                        <Empty size="compact" title="Belum ada penyerahan obat pada periode ini." />
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </DataTableWrapper>
            </div>
        </>
    );
}
