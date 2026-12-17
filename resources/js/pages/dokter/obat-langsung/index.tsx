import { type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { DirectMedicineStatusBadge, directMedicineStatusLabels } from '@/components/obat-langsung/direct-medicine-status-badge';
import { ServiceReportLinks } from '@/components/reports/service-report-links';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Head, Link, router, useForm } from '@inertiajs/react';
import { ClipboardCheck, ClipboardList, Clock3, FileCheck2, Pill, UserRound } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

interface RecordItem {
    id: number;
    number: string;
    status: string;
    date: string;
    patient: string;
    medicalRecordNumber: string;
    allergies: string | null;
    medicine: string;
    quantity: number;
    unit: string;
    instruction: string;
    stock: number;
    pharmacistNotes: string | null;
    doctor: string | null;
    source: string;
    adjustedFrom: { jumlah: number; aturan_pakai: string } | null;
    rejectionReason: string | null;
    verifyUrl: string | null;
    cancelUrl: string | null;
    printUrl: string | null;
}

interface DirectVisit {
    id: number;
    number: string;
    date: string;
    patient: string;
    medicalRecordNumber: string;
    service: string;
    url: string;
}

type RecordPage = PaginationData & { data: RecordItem[] };

interface Filters {
    search: string;
    status: string;
    dari: string;
    sampai: string;
}

export default function DoctorDirectMedicineIndex({
    stats,
    status,
    filters,
    pendingRequests,
    records,
    directVisits,
}: {
    stats: { waiting: number; ready: number; dispensedToday: number; myRecommendations: number };
    status?: string;
    filters?: Filters;
    pendingRequests: RecordPage;
    records: RecordPage;
    directVisits?: PaginationData & { data: DirectVisit[] };
}) {
    const initialFilters: Filters = {
        search: filters?.search ?? '',
        status: filters?.status ?? status ?? '',
        dari: filters?.dari ?? '',
        sampai: filters?.sampai ?? '',
    };
    const [values, setValues] = useState<Filters>(initialFilters);
    const [verifying, setVerifying] = useState<RecordItem | null>(null);
    const [cancelling, setCancelling] = useState<RecordItem | null>(null);
    const verify = useForm({
        decision: 'approve',
        jumlah: '',
        aturan_pakai: '',
        doctor_notes: '',
        rejection_reason: '',
        doctor_clinical_checked: false,
        doctor_counseling_given: false,
    });
    const cancel = useForm({ rejection_reason: '' });

    useEffect(() => {
        setValues({
            search: filters?.search ?? '',
            status: filters?.status ?? status ?? '',
            dari: filters?.dari ?? '',
            sampai: filters?.sampai ?? '',
        });
    }, [filters?.dari, filters?.sampai, filters?.search, filters?.status, status]);

    useEffect(() => {
        if (verifying) {
            verify.setData({
                decision: 'approve',
                jumlah: String(verifying.quantity),
                aturan_pakai: verifying.instruction,
                doctor_notes: '',
                rejection_reason: '',
                doctor_clinical_checked: false,
                doctor_counseling_given: false,
            });
            verify.clearErrors();
        }
    }, [verifying?.id]);

    function applyFilter(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/dokter/obat-langsung', { ...values }, { preserveState: true, preserveScroll: true, replace: true });
    }

    function submitVerify(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (verifying?.verifyUrl) {
            verify.post(verifying.verifyUrl, {
                preserveScroll: true,
                onSuccess: () => setVerifying(null),
            });
        }
    }

    function submitCancel(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (cancelling?.cancelUrl) {
            cancel.post(cancelling.cancelUrl, {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelling(null);
                    cancel.reset();
                },
            });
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
                            <Button asChild>
                                <Link href="/dokter/obat-langsung/baru">
                                    <Pill className="size-4" />
                                    Obat langsung
                                </Link>
                            </Button>
                        </>
                    }
                    description="Verifikasi permintaan obat langsung dari apoteker dan rekomendasikan obat untuk pasien di poliklinik Anda."
                    eyebrow="Pelayanan dokter"
                    title="Obat langsung"
                />

                <section aria-label="Ringkasan obat langsung" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        description="Permintaan apoteker untuk dokter di poli Anda"
                        href="/dokter/obat-langsung"
                        icon={<Clock3 className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Perlu verifikasi"
                        value={stats.waiting}
                    />
                    <StatCard
                        description="Menunggu penyerahan oleh apoteker"
                        icon={<FileCheck2 className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Siap diserahkan"
                        value={stats.ready}
                    />
                    <StatCard
                        description="Sudah diserahkan kepada pasien hari ini"
                        icon={<ClipboardCheck className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Diserahkan hari ini"
                        value={stats.dispensedToday}
                    />
                    <StatCard
                        description="Rekomendasi obat langsung yang Anda buat"
                        icon={<UserRound className="size-5" />}
                        iconClassName="bg-neutral-100 text-neutral-700"
                        label="Rekomendasi saya"
                        value={stats.myRecommendations}
                    />
                </section>

                {directVisits && <DataTableWrapper
                    title="Kunjungan menunggu asesmen obat langsung"
                    description="Pasien yang didaftarkan untuk layanan ini langsung dinilai dokter tanpa pengkajian perawat."
                    pagination={directVisits}
                >
                    <Table className="min-w-[680px]">
                        <TableHeader><TableRow><TableHead>No. kunjungan</TableHead><TableHead>Pasien</TableHead><TableHead>Tanggal</TableHead><TableHead>Layanan</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader>
                        <TableBody>{directVisits.data.length ? directVisits.data.map((visit) => <TableRow key={visit.id}>
                            <TableCell className="whitespace-nowrap font-medium">{visit.number}</TableCell>
                            <TableCell><span className="font-medium">{visit.patient}</span><span className="block text-xs text-neutral-500">{visit.medicalRecordNumber}</span></TableCell>
                            <TableCell>{visit.date}</TableCell><TableCell>{visit.service}</TableCell>
                            <TableCell><Button asChild size="sm"><Link href={visit.url}>Mulai asesmen</Link></Button></TableCell>
                        </TableRow>) : <TableRow><TableCell colSpan={5}><Empty size="compact" title="Tidak ada kunjungan obat langsung yang menunggu asesmen." /></TableCell></TableRow>}</TableBody>
                    </Table>
                </DataTableWrapper>}

                <RecordTable
                    description="Permintaan obat langsung dari apoteker yang menunggu keputusan Anda."
                    icon={<Clock3 className="size-5" />}
                    mode="pending"
                    onCancel={setCancelling}
                    onVerify={setVerifying}
                    page={pendingRequests}
                    title="Perlu verifikasi"
                />

                <FilterPanel>
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={applyFilter}>
                        <Field htmlFor="doctor-direct-search" label="Cari pasien, transaksi, atau obat">
                            <Input
                                id="doctor-direct-search"
                                onChange={(event) => setValues({ ...values, search: event.target.value })}
                                placeholder="Nama, No. RM, nomor transaksi, atau obat"
                                value={values.search}
                            />
                        </Field>
                        <Field htmlFor="doctor-direct-status" label="Status">
                            <Select
                                id="doctor-direct-status"
                                onChange={(event) => setValues({ ...values, status: event.target.value })}
                                value={values.status}
                            >
                                <option value="">Semua status</option>
                                {Object.entries(directMedicineStatusLabels).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field htmlFor="doctor-direct-period" label="Periode">
                            <DateRangePicker
                                from={values.dari}
                                id="doctor-direct-period"
                                onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })}
                                to={values.sampai}
                            />
                        </Field>
                        <FilterSubmit />
                    </form>
                </FilterPanel>

                <RecordTable
                    description={`${records.total.toLocaleString('id-ID')} catatan sesuai filter.`}
                    icon={<ClipboardList className="size-5" />}
                    mode="history"
                    onCancel={setCancelling}
                    onVerify={setVerifying}
                    page={records}
                    title="Riwayat obat langsung"
                />

                <Dialog
                    onOpenChange={(open) => {
                        if (!open) setVerifying(null);
                    }}
                    open={verifying !== null}
                >
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Verifikasi obat langsung</DialogTitle>
                            <DialogDescription>
                                {verifying?.patient} · No. RM {verifying?.medicalRecordNumber}
                            </DialogDescription>
                        </DialogHeader>
                        {verifying && (
                            <form className="space-y-4" onSubmit={submitVerify}>
                                <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-sm text-neutral-700">
                                    <p>
                                        <strong>Riwayat alergi:</strong> {verifying.allergies || 'Belum tercatat; pastikan kepada pasien.'}
                                    </p>
                                    <p>
                                        <strong>Obat:</strong> {verifying.medicine} · {verifying.quantity} {verifying.unit}
                                    </p>
                                    <p>
                                        <strong>Catatan apoteker:</strong> {verifying.pharmacistNotes || 'Tidak ada'}
                                    </p>
                                </div>

                                <Field htmlFor="verify-decision" label="Keputusan">
                                    <Select
                                        id="verify-decision"
                                        onChange={(event) => verify.setData('decision', event.target.value)}
                                        value={verify.data.decision}
                                    >
                                        <option value="approve">Setujui</option>
                                        <option value="reject">Tolak dengan alasan</option>
                                    </Select>
                                </Field>

                                {verify.data.decision === 'approve' ? (
                                    <>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <Field error={verify.errors.jumlah} htmlFor="verify-quantity" label="Jumlah">
                                                <Input
                                                    id="verify-quantity"
                                                    max={Math.floor(verifying.stock)}
                                                    min="1"
                                                    onChange={(event) => verify.setData('jumlah', event.target.value)}
                                                    type="number"
                                                    value={verify.data.jumlah}
                                                />
                                            </Field>
                                            <Field error={verify.errors.aturan_pakai} htmlFor="verify-instruction" label="Aturan pakai">
                                                <Input
                                                    id="verify-instruction"
                                                    onChange={(event) => verify.setData('aturan_pakai', event.target.value)}
                                                    value={verify.data.aturan_pakai}
                                                />
                                            </Field>
                                        </div>
                                        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4">
                                            <div>
                                                <label className="flex items-start gap-2.5 text-sm leading-5 text-neutral-700" htmlFor="verify-clinical-check">
                                                    <Checkbox
                                                        checked={verify.data.doctor_clinical_checked}
                                                        className="mt-0.5"
                                                        id="verify-clinical-check"
                                                        onCheckedChange={(checked) => verify.setData('doctor_clinical_checked', checked === true)}
                                                    />
                                                    <span>Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa</span>
                                                </label>
                                                {verify.errors.doctor_clinical_checked && (
                                                    <p className="mt-1 text-xs text-red-600">{verify.errors.doctor_clinical_checked}</p>
                                                )}
                                            </div>
                                            <div>
                                                <label className="flex items-start gap-2.5 text-sm leading-5 text-neutral-700" htmlFor="verify-counseling-check">
                                                    <Checkbox
                                                        checked={verify.data.doctor_counseling_given}
                                                        className="mt-0.5"
                                                        id="verify-counseling-check"
                                                        onCheckedChange={(checked) => verify.setData('doctor_counseling_given', checked === true)}
                                                    />
                                                    <span>Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan</span>
                                                </label>
                                                {verify.errors.doctor_counseling_given && (
                                                    <p className="mt-1 text-xs text-red-600">{verify.errors.doctor_counseling_given}</p>
                                                )}
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <Field error={verify.errors.rejection_reason} htmlFor="verify-reason" label="Alasan penolakan" required>
                                        <Textarea
                                            id="verify-reason"
                                            minLength={5}
                                            onChange={(event) => verify.setData('rejection_reason', event.target.value)}
                                            value={verify.data.rejection_reason}
                                        />
                                    </Field>
                                )}

                                <Field error={verify.errors.doctor_notes} htmlFor="verify-notes" label="Catatan dokter">
                                    <Textarea
                                        id="verify-notes"
                                        onChange={(event) => verify.setData('doctor_notes', event.target.value)}
                                        value={verify.data.doctor_notes}
                                    />
                                </Field>

                                <DialogFooter>
                                    <Button onClick={() => setVerifying(null)} type="button" variant="secondary">
                                        Batal
                                    </Button>
                                    <Button
                                        disabled={
                                            verify.processing ||
                                            (verify.data.decision === 'approve' &&
                                                (!verify.data.doctor_clinical_checked || !verify.data.doctor_counseling_given))
                                        }
                                        type="submit"
                                    >
                                        Simpan keputusan
                                    </Button>
                                </DialogFooter>
                            </form>
                        )}
                    </DialogContent>
                </Dialog>

                <Dialog
                    onOpenChange={(open) => {
                        if (!open) {
                            setCancelling(null);
                            cancel.reset();
                            cancel.clearErrors();
                        }
                    }}
                    open={cancelling !== null}
                >
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Batalkan rekomendasi</DialogTitle>
                            <DialogDescription>
                                {cancelling?.number} · Sebutkan alasan pembatalan sebelum obat diserahkan oleh apoteker.
                            </DialogDescription>
                        </DialogHeader>
                        <form className="space-y-4" onSubmit={submitCancel}>
                            <Field error={cancel.errors.rejection_reason} htmlFor="cancel-reason" label="Alasan pembatalan" required>
                                <Textarea
                                    id="cancel-reason"
                                    minLength={5}
                                    onChange={(event) => cancel.setData('rejection_reason', event.target.value)}
                                    required
                                    value={cancel.data.rejection_reason}
                                />
                            </Field>
                            <DialogFooter>
                                <Button onClick={() => setCancelling(null)} type="button" variant="secondary">
                                    Kembali
                                </Button>
                                <Button disabled={cancel.processing || cancel.data.rejection_reason.trim().length < 5} type="submit">
                                    Batalkan rekomendasi
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>
        </>
    );
}

function RecordTable({
    title,
    description,
    icon,
    mode,
    page,
    onVerify,
    onCancel,
}: {
    title: string;
    description: string;
    icon: ReactNode;
    mode: 'pending' | 'history';
    page: RecordPage;
    onVerify: (item: RecordItem) => void;
    onCancel: (item: RecordItem) => void;
}) {
    return (
        <DataTableWrapper description={description} icon={icon} pagination={page} title={title}>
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
                    {page.data.length ? (
                        page.data.map((item) => (
                            <TableRow key={item.id}>
                                <TableCell className="text-center">
                                    <span className="whitespace-nowrap font-medium text-neutral-900">{item.date}</span>
                                    <span className="mx-auto mt-0.5 block max-w-44 truncate font-sans text-xs tabular-nums text-neutral-500" title={item.number}>
                                        {item.number}
                                    </span>
                                </TableCell>
                                <TableCell className="text-center">
                                    <p className="font-medium text-neutral-900">{item.patient}</p>
                                    <p className="font-sans text-xs tabular-nums text-neutral-500">{item.medicalRecordNumber}</p>
                                </TableCell>
                                <TableCell className="text-center">
                                    <p className="font-medium text-neutral-900">
                                        {item.medicine} · {item.quantity} {item.unit}
                                    </p>
                                    <p className="mx-auto mt-0.5 max-w-56 line-clamp-2 text-xs text-neutral-500">{item.instruction}</p>
                                </TableCell>
                                <TableCell className="text-center">
                                    <Badge variant="secondary">{item.source}</Badge>
                                </TableCell>
                                <TableCell className="text-center">
                                    <div className="flex flex-col items-center gap-1">
                                        <DirectMedicineStatusBadge status={item.status} />
                                        {item.adjustedFrom && (
                                            <p className="max-w-52 text-xs text-amber-700">
                                                Disesuaikan dari {item.adjustedFrom.jumlah} · {item.adjustedFrom.aturan_pakai}
                                            </p>
                                        )}
                                        {item.rejectionReason && (
                                            <p className="max-w-52 text-xs text-red-700">{item.rejectionReason}</p>
                                        )}
                                    </div>
                                </TableCell>
                                <TableCell className="text-center">{item.doctor ?? 'Belum diverifikasi'}</TableCell>
                                <TableCell className="text-center whitespace-nowrap">
                                    <div className="flex items-center justify-center gap-1.5">
                                        {mode === 'pending' ? (
                                            <ActionButton
                                                action="verify"
                                                disabled={!item.verifyUrl}
                                                disabledReason="Permintaan tidak tersedia untuk diverifikasi oleh akun ini."
                                                label={`Verifikasi ${item.number}`}
                                                onClick={() => onVerify(item)}
                                            />
                                        ) : (
                                            <>
                                                <ActionButton
                                                    action="verify"
                                                    disabled={!item.verifyUrl}
                                                    disabledReason="Verifikasi hanya tersedia untuk permintaan berstatus menunggu verifikasi yang ditujukan kepada Anda."
                                                    label={`Verifikasi ${item.number}`}
                                                    onClick={() => onVerify(item)}
                                                />
                                                <ActionButton
                                                    action="print"
                                                    asChild
                                                    disabled={!item.printUrl}
                                                    disabledReason="Bukti pemberian tersedia setelah obat diserahkan oleh apoteker."
                                                    label={`Cetak bukti ${item.number}`}
                                                >
                                                    <Link href={item.printUrl ?? ''} />
                                                </ActionButton>
                                                <ActionButton
                                                    action="cancel"
                                                    disabled={!item.cancelUrl}
                                                    disabledReason="Pembatalan hanya tersedia untuk rekomendasi Anda yang belum diserahkan."
                                                    label={`Batalkan ${item.number}`}
                                                    onClick={() => onCancel(item)}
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
