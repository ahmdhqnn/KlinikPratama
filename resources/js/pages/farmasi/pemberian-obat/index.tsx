import { type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { DirectMedicineStatusBadge, directMedicineStatusLabels } from '@/components/obat-langsung/direct-medicine-status-badge';
import { ServiceReportLinks } from '@/components/reports/service-report-links';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTableWrapper } from '@/components/ui/data-table-wrapper';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Head, Link, router } from '@inertiajs/react';
import { ClipboardCheck, ClipboardList, Clock3, FileCheck2, FilePlus2, Pill } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

interface DirectRecord {
    id: number;
    number: string;
    date: string;
    patient: string;
    medicalRecordNumber: string;
    medicine: string;
    quantity: number;
    unit: string;
    instruction?: string | null;
    pharmacist: string | null;
    status: string;
    source: string;
    doctor: string | null;
    adjustedFrom: { jumlah: number; aturan_pakai: string } | null;
    rejectionReason: string | null;
    printUrl: string | null;
    handoverUrl: string | null;
    cancelUrl: string | null;
}

type RecordPage = PaginationData & { data: DirectRecord[] };

export default function DirectMedicineIndex({
    stats,
    filters,
    readyRecords,
    waitingRecords,
    historyRecords,
    canManageDirectMedicine,
}: {
    stats: { ready: number; waiting: number; todayDispensed: number; allDispensed: number };
    filters: { search: string; status: string; dari: string; sampai: string };
    readyRecords: RecordPage;
    waitingRecords: RecordPage;
    historyRecords: RecordPage;
    canManageDirectMedicine: boolean;
}) {
    const [values, setValues] = useState(filters);
    const [cancelling, setCancelling] = useState<DirectRecord | null>(null);
    const [reason, setReason] = useState('');

    useEffect(() => {
        setValues(filters);
    }, [filters]);

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/farmasi/pemberian-obat', values, { preserveState: true, preserveScroll: true, replace: true });
    }

    function cancel(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (cancelling?.cancelUrl && reason.trim().length >= 5) {
            router.post(
                cancelling.cancelUrl,
                { rejection_reason: reason.trim() },
                {
                    preserveScroll: true,
                    onSuccess: () => {
                        setCancelling(null);
                        setReason('');
                    },
                },
            );
        }
    }

    return (
        <>
            <Head title="Obat langsung" />
            <div className="space-y-6">
                <PageHeaderWithActions
                    actions={
                        <>
                            <ServiceReportLinks kind="direct" />
                            {canManageDirectMedicine && (
                                <Button asChild>
                                    <Link href="/farmasi/pemberian-obat/baru">
                                        <FilePlus2 className="size-4" />
                                        Permintaan baru
                                    </Link>
                                </Button>
                            )}
                        </>
                    }
                    description="Ajukan permintaan obat langsung untuk diverifikasi dokter dan serahkan obat yang telah disetujui dari stok layak pakai."
                    eyebrow="Pelayanan farmasi"
                    title="Obat langsung"
                />

                <section aria-label="Ringkasan obat langsung" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        description="Sudah diverifikasi dokter"
                        icon={<FileCheck2 className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Siap diserahkan"
                        value={stats.ready}
                    />
                    <StatCard
                        description="Permintaan apoteker menunggu dokter"
                        icon={<Clock3 className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Menunggu verifikasi"
                        value={stats.waiting}
                    />
                    <StatCard
                        description="Penyerahan selesai hari ini"
                        icon={<ClipboardCheck className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Diserahkan hari ini"
                        value={stats.todayDispensed}
                    />
                    <StatCard
                        description="Seluruh riwayat penyerahan selesai"
                        icon={<Pill className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Seluruh penyerahan"
                        value={stats.allDispensed}
                    />
                </section>

                <RecordList
                    canManageDirectMedicine={canManageDirectMedicine}
                    description="Rekomendasi dan persetujuan dokter yang menunggu telaah serta penyerahan apoteker."
                    icon={<FileCheck2 className="size-5" />}
                    mode="ready"
                    onCancel={setCancelling}
                    records={readyRecords}
                    title="Siap diserahkan"
                />

                <RecordList
                    canManageDirectMedicine={canManageDirectMedicine}
                    description="Permintaan obat langsung dari apoteker yang belum diputuskan dokter."
                    icon={<Clock3 className="size-5" />}
                    mode="waiting"
                    onCancel={setCancelling}
                    records={waitingRecords}
                    title="Menunggu verifikasi dokter"
                />

                <FilterPanel>
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={apply}>
                        <Field htmlFor="direct-search" label="Cari pasien, transaksi, atau obat">
                            <Input
                                id="direct-search"
                                onChange={(event) => setValues({ ...values, search: event.target.value })}
                                placeholder="Nama, No. RM, nomor transaksi, atau obat"
                                value={values.search}
                            />
                        </Field>
                        <Field htmlFor="direct-status" label="Status">
                            <Select
                                id="direct-status"
                                onChange={(event) => setValues({ ...values, status: event.target.value })}
                                value={values.status}
                            >
                                <option value="">Semua status</option>
                                {Object.entries(directMedicineStatusLabels).map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field htmlFor="direct-period" label="Periode">
                            <DateRangePicker
                                from={values.dari}
                                id="direct-period"
                                onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })}
                                to={values.sampai}
                            />
                        </Field>
                        <FilterSubmit />
                    </form>
                </FilterPanel>

                <RecordList
                    canManageDirectMedicine={canManageDirectMedicine}
                    description={`${historyRecords.total.toLocaleString('id-ID')} catatan sesuai filter.`}
                    icon={<ClipboardList className="size-5" />}
                    mode="history"
                    onCancel={setCancelling}
                    records={historyRecords}
                    title="Riwayat obat langsung"
                />

                <Dialog
                    onOpenChange={(open) => {
                        if (!open) {
                            setCancelling(null);
                            setReason('');
                        }
                    }}
                    open={cancelling !== null}
                >
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Batalkan permintaan obat</DialogTitle>
                            <DialogDescription>
                                {cancelling?.number} · Catatan akan tetap tersimpan dalam riwayat. Jelaskan alasan pembatalan.
                            </DialogDescription>
                        </DialogHeader>
                        <form className="space-y-4" onSubmit={cancel}>
                            <Field htmlFor="cancel-reason" label="Alasan pembatalan" required>
                                <Textarea
                                    id="cancel-reason"
                                    minLength={5}
                                    onChange={(event) => setReason(event.target.value)}
                                    required
                                    value={reason}
                                />
                            </Field>
                            <DialogFooter>
                                <Button onClick={() => setCancelling(null)} type="button" variant="secondary">
                                    Kembali
                                </Button>
                                <Button disabled={reason.trim().length < 5} type="submit">
                                    Batalkan permintaan
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>
        </>
    );
}

function RecordList({
    title,
    description,
    icon,
    mode,
    records,
    onCancel,
    canManageDirectMedicine,
}: {
    title: string;
    description: string;
    icon: ReactNode;
    mode: 'ready' | 'waiting' | 'history';
    records: RecordPage;
    onCancel: (record: DirectRecord) => void;
    canManageDirectMedicine: boolean;
}) {
    return (
        <DataTableWrapper description={description} icon={icon} pagination={records} title={title}>
            <Table className="min-w-[920px]">
                <TableHeader>
                    <TableRow>
                        <TableHead className="text-center">Tanggal</TableHead>
                        <TableHead className="text-center">Pasien</TableHead>
                        <TableHead className="text-center">Obat</TableHead>
                        <TableHead className="text-center">Sumber</TableHead>
                        <TableHead className="text-center">Status</TableHead>
                        <TableHead className="text-center">Dokter verifikator</TableHead>
                        <TableHead className="text-center">Aksi</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {records.data.length ? (
                        records.data.map((record) => (
                            <TableRow key={record.id}>
                                <TableCell className="text-center">
                                    <span className="whitespace-nowrap font-medium text-neutral-900">{record.date}</span>
                                    <span className="mx-auto mt-0.5 block max-w-44 truncate font-sans text-xs tabular-nums text-neutral-500" title={record.number}>
                                        {record.number}
                                    </span>
                                </TableCell>
                                <TableCell className="text-center">
                                    <p className="font-medium text-neutral-900">{record.patient}</p>
                                    <p className="font-sans text-xs tabular-nums text-neutral-500">{record.medicalRecordNumber}</p>
                                </TableCell>
                                <TableCell className="text-center">
                                    <p className="font-medium text-neutral-900">
                                        {record.medicine} · {record.quantity} {record.unit}
                                    </p>
                                    {record.instruction && (
                                        <p className="mx-auto mt-0.5 max-w-56 line-clamp-2 text-xs text-neutral-500">{record.instruction}</p>
                                    )}
                                </TableCell>
                                <TableCell className="text-center">
                                    <Badge variant="secondary">{record.source}</Badge>
                                </TableCell>
                                <TableCell className="text-center">
                                    <div className="flex flex-col items-center gap-1">
                                        <DirectMedicineStatusBadge status={record.status} />
                                        {record.adjustedFrom && (
                                            <p className="max-w-52 text-xs text-amber-700">
                                                Disesuaikan dari {record.adjustedFrom.jumlah} · {record.adjustedFrom.aturan_pakai}
                                            </p>
                                        )}
                                        {record.rejectionReason && (
                                            <p className="max-w-52 text-xs text-red-700">{record.rejectionReason}</p>
                                        )}
                                    </div>
                                </TableCell>
                                <TableCell className="text-center">{record.doctor ?? 'Belum diverifikasi'}</TableCell>
                                <TableCell className="text-center whitespace-nowrap">
                                    <div className="flex items-center justify-center gap-1.5">
                                        {mode === 'ready' && (
                                            <>
                                                <ActionButton
                                                    action="pharmacy"
                                                    asChild
                                                    disabled={!canManageDirectMedicine || !record.handoverUrl}
                                                    disabledReason="Hanya apoteker yang dapat menyerahkan obat langsung."
                                                    label={`Siapkan & serahkan ${record.number}`}
                                                >
                                                    <Link href={record.handoverUrl ?? ''} />
                                                </ActionButton>
                                                <ActionButton
                                                    action="cancel"
                                                    disabled={!canManageDirectMedicine || !record.cancelUrl}
                                                    disabledReason="Hanya apoteker yang dapat membatalkan permintaan."
                                                    label={`Batalkan ${record.number}`}
                                                    onClick={() => onCancel(record)}
                                                />
                                            </>
                                        )}
                                        {mode === 'waiting' && (
                                            <ActionButton
                                                action="cancel"
                                                disabled={!canManageDirectMedicine || !record.cancelUrl}
                                                disabledReason="Hanya apoteker yang dapat membatalkan permintaan."
                                                label={`Batalkan ${record.number}`}
                                                onClick={() => onCancel(record)}
                                            />
                                        )}
                                        {mode === 'history' && (
                                            <>
                                                <ActionButton
                                                    action="pharmacy"
                                                    asChild
                                                    disabled={!canManageDirectMedicine || !record.handoverUrl}
                                                    disabledReason={
                                                        !canManageDirectMedicine
                                                            ? 'Hanya apoteker yang dapat menyerahkan obat langsung.'
                                                            : 'Penyerahan hanya tersedia untuk status siap diserahkan.'
                                                    }
                                                    label={`Siapkan & serahkan ${record.number}`}
                                                >
                                                    <Link href={record.handoverUrl ?? ''} />
                                                </ActionButton>
                                                <ActionButton
                                                    action="print"
                                                    asChild
                                                    disabled={!record.printUrl}
                                                    disabledReason="Bukti pemberian tersedia setelah obat diserahkan."
                                                    label={`Cetak bukti ${record.number}`}
                                                >
                                                    <Link href={record.printUrl ?? ''} />
                                                </ActionButton>
                                                <ActionButton
                                                    action="cancel"
                                                    disabled={!canManageDirectMedicine || !record.cancelUrl}
                                                    disabledReason={
                                                        !canManageDirectMedicine
                                                            ? 'Hanya apoteker yang dapat membatalkan permintaan.'
                                                            : 'Pembatalan hanya tersedia sebelum obat diserahkan.'
                                                    }
                                                    label={`Batalkan ${record.number}`}
                                                    onClick={() => onCancel(record)}
                                                />
                                            </>
                                        )}
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))
                    ) : (
                        <TableRow className="hover:bg-transparent">
                            <TableCell className="text-center" colSpan={7}>
                                <Empty size="compact" title="Belum ada catatan obat langsung pada daftar ini." />
                            </TableCell>
                        </TableRow>
                    )}
                </TableBody>
            </Table>
        </DataTableWrapper>
    );
}
