import { type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { DirectMedicineStatusBadge, directMedicineStatusLabels } from '@/components/obat-langsung/direct-medicine-status-badge';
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
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Head, Link, router } from '@inertiajs/react';
import { ClipboardCheck, Download, FileText, Pill, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

interface Row {
    id: number;
    date: string;
    number: string;
    patient: string;
    medicalRecordNumber: string;
    medicine: string;
    quantity: number;
    unit: string;
    instruction: string;
    source: string;
    status: string;
    pharmacist: string | null;
    printUrl: string | null;
}

interface Filters {
    dari: string;
    sampai: string;
    search: string;
    status: string;
}

const reportableStatuses = ['siap_diserahkan', 'diserahkan', 'ditolak', 'dibatalkan'] as const;

export default function DoctorDirectMedicineReport({
    filters,
    stats,
    rows,
    exportUrl,
}: {
    filters: Filters;
    stats: { total: number; dispensed: number; patients: number; items: number };
    rows: PaginationData & { data: Row[] };
    exportUrl: string;
}) {
    const [values, setValues] = useState<Filters>(filters);

    useEffect(() => {
        setValues(filters);
    }, [filters]);

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/dokter/laporan/obat-langsung', { ...values }, { preserveState: true, preserveScroll: true, replace: true });
    }

    return (
        <>
            <Head title="Laporan obat langsung" />
            <div className="space-y-6">
                <PageHeaderWithActions
                    description="Rekap rekomendasi dan verifikasi obat langsung yang Anda tangani pada poliklinik penugasan."
                    eyebrow="Laporan pelayanan dokter"
                    title="Laporan obat langsung"
                />

                <section aria-label="Ringkasan laporan obat langsung" className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        description="Rekomendasi & verifikasi sesuai filter"
                        icon={<FileText className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Total catatan"
                        value={stats.total}
                    />
                    <StatCard
                        description="Telah diserahkan oleh apoteker"
                        icon={<ClipboardCheck className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Sudah diserahkan"
                        value={stats.dispensed}
                    />
                    <StatCard
                        description="Pasien unik sesuai filter"
                        icon={<UsersRound className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Pasien dilayani"
                        value={stats.patients}
                    />
                    <StatCard
                        description="Item obat unik sesuai filter"
                        icon={<Pill className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Jenis obat"
                        value={stats.items}
                    />
                </section>

                <FilterPanel
                    actions={
                        <Button asChild size="sm" variant="secondary">
                            <a href={exportUrl}>
                                <Download className="size-4" />
                                Ekspor Excel
                            </a>
                        </Button>
                    }
                >
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={apply}>
                        <Field htmlFor="doctor-direct-report-search" label="Cari pasien, transaksi, atau obat">
                            <Input
                                id="doctor-direct-report-search"
                                onChange={(event) => setValues({ ...values, search: event.target.value })}
                                placeholder="Nama, No. RM, nomor transaksi, atau obat"
                                value={values.search}
                            />
                        </Field>
                        <Field htmlFor="doctor-direct-report-period" label="Periode">
                            <DateRangePicker
                                from={values.dari}
                                id="doctor-direct-report-period"
                                onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })}
                                to={values.sampai}
                            />
                        </Field>
                        <Field htmlFor="doctor-direct-report-status" label="Status">
                            <Select
                                id="doctor-direct-report-status"
                                onChange={(event) => setValues({ ...values, status: event.target.value })}
                                value={values.status}
                            >
                                <option value="">Semua status</option>
                                {reportableStatuses.map((key) => (
                                    <option key={key} value={key}>
                                        {directMedicineStatusLabels[key]}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <FilterSubmit />
                    </form>
                </FilterPanel>

                <DataTableWrapper
                    description={`${rows.total.toLocaleString('id-ID')} catatan sesuai filter.`}
                    icon={<FileText className="size-5" />}
                    pagination={rows}
                    title="Riwayat obat langsung"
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
                                <TableHead className="text-center">Sumber</TableHead>
                                <TableHead className="text-center">Status</TableHead>
                                <TableHead className="text-center">Petugas farmasi</TableHead>
                                <TableHead className="text-center">Aksi</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.data.length ? (
                                rows.data.map((row) => (
                                    <TableRow key={row.id}>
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
                                        <TableCell className="text-center">
                                            <Badge variant="secondary">{row.source}</Badge>
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <DirectMedicineStatusBadge status={row.status} />
                                        </TableCell>
                                        <TableCell className="text-center">{row.pharmacist ?? 'Belum diserahkan'}</TableCell>
                                        <TableCell className="text-center">
                                            <ActionButton
                                                action="print"
                                                asChild
                                                disabled={!row.printUrl}
                                                disabledReason="Bukti pemberian tersedia setelah obat diserahkan oleh apoteker."
                                                label={`Cetak bukti ${row.number}`}
                                            >
                                                <Link href={row.printUrl ?? ''} />
                                            </ActionButton>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell className="text-center" colSpan={10}>
                                        <Empty size="compact" title="Belum ada catatan obat langsung pada periode ini." />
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
