import { printFontCss, printWithFonts } from '@/lib/print-typography';
import { Pagination } from '@/components/dashboard/pagination';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { AssistanceReasonField } from '@/components/kunjungan/assistance-reason-field';
import { PatientContextBar } from '@/components/kunjungan/patient-context-bar';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { confirmAction } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { getAllergyStatus } from '@/lib/allergy-status';
import { paginateItems } from '@/lib/client-pagination';
import { handleBackNavigation } from '@/lib/navigation';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import type { SharedProps } from '@/types';
import { Check, ChevronDown, ChevronUp, CircleCheck, CircleHelp, ClipboardCheck, Pill, Printer, Save, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { toast } from 'sonner';

interface PrescriptionItem {
    id: number;
    medicineId: number | null;
    name: string;
    type: string;
    route?: string | null;
    labelColor?: 'putih' | 'biru';
    expiryDate?: string | null;
    isHighAlert?: boolean;
    isLasa?: boolean;
    nearExpiryDate?: string | null;
    allergyOverrideReason?: string | null;
    allergyMatchedTerm?: string | null;
    requestedQuantity: number;
    dispensedQuantity: number;
    unit: string | null;
    instructions: string | null;
    external: boolean;
    externalByPharmacy: boolean;
    externalActionUrl: string;
    externalPrintUrl: string;
    reserved: boolean;
    stock: number;
    stockUnit: string | null;
}

interface ReviewSummary {
    decision: string;
    at: string | null;
    isCurrent: boolean;
}

interface Visit {
    id: number;
    number: string;
    serviceName?: string;
    status: string;
    examinationSigned: boolean;
    prescriptionNumber: string | null;
    patient: {
        defaultRecipient: { name: string; relationship: string };
        maternal?: { hasRisk?: boolean; summaryText?: string | null } | null;
        weight?: number | null;
        weightRecordedAt?: string | null;
        weightSource?: string | null;
        id: number;
        name: string;
        medicalRecordNumber: string;
        birthDate?: string | null;
        gender?: string | null;
        age?: number | null;
        allergies: string | null;
        screeningAllergies: string | null;
        examinationAllergies: string | null;
    };
    doctor: string | null;
    doctorSip?: string | null;
    reviewSummary?: ReviewSummary | null;
    pharmacy: {
        status: string;
        notes: string | null;
        counselingNotes?: string | null;
        recipientName?: string | null;
        recipientRelationship?: string | null;
        recipientVerified?: boolean;
        counselingCompleted?: boolean;
        items: {
            prescriptionItemId: number | null;
            medicineId: number | null;
            dispensedQuantity: number;
            instructions: string | null;
            notes: string | null;
        }[];
    } | null;
    prescriptionItems: PrescriptionItem[];
    allocations: {
        medicine: string;
        batch: string | null;
        expiry: string | null;
        quantity: number;
        actor: string | null;
        at: string | null;
    }[];
}

interface DispenseItem {
    resep_obat_id: number;
    obat_id: number | null;
    jumlah_diberikan: string;
    aturan_pakai: string;
    catatan: string;
}

interface FormData {
    pharmacy_review?: string;
    recipient_name: string;
    recipient_relationship: string;
    recipient_verified: boolean;
    counseling_completed: boolean;
    counseling_notes: string;
    assistance_reason: string;
    items: DispenseItem[];
    catatan: string;
}

interface ClinicProfile {
    name?: string;
    address?: string | null;
    phone?: string | null;
}

interface PharmacistInfo {
    name?: string | null;
    sipa?: string | null;
}

interface StoredHandoverDraft {
    savedAt: number;
    serverState: string;
    signature: string;
    recipient_name: string;
    recipient_relationship: string;
    recipient_verified: boolean;
    counseling_completed: boolean;
    counseling_notes: string;
    assistance_reason: string;
    items: DispenseItem[];
}

export function draftStorageKey(visitId: number, userId: number | undefined): string {
    return `klinik:farmasi-handover-draft:${userId}:${visitId}`;
}

export function handoverDraftIsCurrent(draft: Partial<StoredHandoverDraft>, userId: number | undefined, serverState: string, now = Date.now()): boolean {
    return Boolean(userId) && draft.serverState === serverState && typeof draft.savedAt === 'number'
        && Number.isFinite(draft.savedAt) && draft.savedAt <= now && now - draft.savedAt <= 15 * 60_000;
}

function prescriptionSignature(items: PrescriptionItem[]): string {
    return JSON.stringify(items.map(item => [item.id, item.medicineId, item.external, item.requestedQuantity, item.instructions]));
}

function clearHandoverDraft(visitId: number, userId: number | undefined): void {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.removeItem(draftStorageKey(visitId, userId));
    } catch {
        // Ignore storage errors in restricted browsing modes.
    }
}

export default function PharmacyDispensing({
    adminAssistance = false,
    visit,
    today,
    appName,
    clinicProfile,
    pharmacist,
}: {
    adminAssistance?: boolean;
    visit: Visit;
    today: string;
    appName: string;
    clinicProfile?: ClinicProfile;
    pharmacist?: PharmacistInfo;
}) {
    const userId = usePage<SharedProps>().props.auth?.user?.id;
    const serverState = JSON.stringify(visit.pharmacy);
    const [itemPage, setItemPage] = useState(1);
    const [allocationPage, setAllocationPage] = useState(1);
    const [etiketItem, setEtiketItem] = useState<{
        name: string;
        instructions: string;
        quantity: number;
        unit: string | null;
        color: 'putih' | 'biru';
        expiryDate?: string | null;
    } | null>(null);
    const [allocationsExpanded, setAllocationsExpanded] = useState(false);

    const initialNotes = visit.pharmacy?.counselingNotes ?? visit.pharmacy?.notes ?? '';
    const alreadyComplete = visit.pharmacy?.status === 'selesai' || visit.status !== 'farmasi';
    const currentSignature = prescriptionSignature(visit.prescriptionItems);

    const form = useForm<FormData>({
        recipient_name: visit.pharmacy?.recipientName || visit.patient.defaultRecipient.name,
        recipient_relationship: visit.pharmacy?.recipientRelationship || visit.patient.defaultRecipient.relationship,
        recipient_verified: Boolean(visit.pharmacy?.recipientVerified),
        counseling_completed: Boolean(visit.pharmacy?.counselingCompleted),
        counseling_notes: initialNotes,
        assistance_reason: '',
        items: visit.prescriptionItems.map((item) => ({
            resep_obat_id: item.id,
            obat_id: item.medicineId,
            jumlah_diberikan: item.external ? '0' : String(item.dispensedQuantity),
            aturan_pakai: item.instructions ?? '',
            catatan: visit.pharmacy?.items.find((dispensed) => dispensed.prescriptionItemId === item.id)?.notes ?? '',
        })),
        catatan: initialNotes,
    });

    const hydratedVisitRef = useRef<number | null>(null);

    useEffect(() => {
        if (alreadyComplete) {
            clearHandoverDraft(visit.id, userId);
            return;
        }
        if (hydratedVisitRef.current === visit.id || typeof window === 'undefined') {
            return;
        }
        hydratedVisitRef.current = visit.id;
        try {
            const raw = window.sessionStorage.getItem(draftStorageKey(visit.id, userId));
            if (!raw) return;
            const parsed = JSON.parse(raw) as Partial<StoredHandoverDraft>;
            if (!handoverDraftIsCurrent(parsed, userId, serverState)) { clearHandoverDraft(visit.id, userId); return; }
            if (parsed.signature !== currentSignature) {
                // Prescription items changed (e.g. external mark), preserve recipient & counseling fields only.
                const restoredNotes = typeof parsed.counseling_notes === 'string' ? parsed.counseling_notes : initialNotes;
                form.setData((current) => ({
                    ...current,
                    recipient_name: typeof parsed.recipient_name === 'string' ? parsed.recipient_name : current.recipient_name,
                    recipient_relationship: typeof parsed.recipient_relationship === 'string' ? parsed.recipient_relationship : current.recipient_relationship,
                    recipient_verified: typeof parsed.recipient_verified === 'boolean' ? parsed.recipient_verified : current.recipient_verified,
                    counseling_completed: typeof parsed.counseling_completed === 'boolean' ? parsed.counseling_completed : current.counseling_completed,
                    counseling_notes: restoredNotes,
                    catatan: restoredNotes,
                    assistance_reason: typeof parsed.assistance_reason === 'string' ? parsed.assistance_reason : current.assistance_reason,
                }));
                return;
            }
            const restoredNotes = typeof parsed.counseling_notes === 'string' ? parsed.counseling_notes : initialNotes;
            form.setData((current) => ({
                ...current,
                recipient_name: typeof parsed.recipient_name === 'string' ? parsed.recipient_name : current.recipient_name,
                recipient_relationship: typeof parsed.recipient_relationship === 'string' ? parsed.recipient_relationship : current.recipient_relationship,
                recipient_verified: typeof parsed.recipient_verified === 'boolean' ? parsed.recipient_verified : current.recipient_verified,
                counseling_completed: typeof parsed.counseling_completed === 'boolean' ? parsed.counseling_completed : current.counseling_completed,
                counseling_notes: restoredNotes,
                catatan: restoredNotes,
                assistance_reason: typeof parsed.assistance_reason === 'string' ? parsed.assistance_reason : current.assistance_reason,
                items: Array.isArray(parsed.items) && parsed.items.length === current.items.length ? parsed.items : current.items,
            }));
        } catch {
            // Ignore malformed storage entries.
        }
    }, [alreadyComplete, currentSignature, initialNotes, serverState, userId, visit.id]);

    useEffect(() => {
        if (!userId || alreadyComplete || typeof window === 'undefined' || hydratedVisitRef.current !== visit.id) {
            return;
        }
        try {
            const payload: StoredHandoverDraft = {
                savedAt: Date.now(),
                serverState,
                signature: currentSignature,
                recipient_name: form.data.recipient_name,
                recipient_relationship: form.data.recipient_relationship,
                recipient_verified: form.data.recipient_verified,
                counseling_completed: form.data.counseling_completed,
                counseling_notes: form.data.counseling_notes,
                assistance_reason: form.data.assistance_reason,
                items: form.data.items,
            };
            window.sessionStorage.setItem(draftStorageKey(visit.id, userId), JSON.stringify(payload));
        } catch {
            // Ignore quota errors.
        }
    }, [alreadyComplete, currentSignature, form.data, serverState, userId, visit.id]);

    const bypassingGuardRef = useRef(false);
    useUnsavedChangesGuard(!alreadyComplete && form.isDirty && !form.processing && !bypassingGuardRef.current);

    function setUnifiedNotes(value: string) {
        form.setData((current) => ({
            ...current,
            counseling_notes: value,
            catatan: value,
        }));
    }

    function saveDispensing(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (alreadyComplete) return;
        form.post(`/pelayanan/farmasi/${visit.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                clearHandoverDraft(visit.id, userId);
                form.setDefaults();
            },
        });
    }

    function savePlanAndReview() {
        if (alreadyComplete || form.processing) return;
        form.post(`/pelayanan/farmasi/${visit.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                clearHandoverDraft(visit.id, userId);
                form.setDefaults();
                bypassingGuardRef.current = true;
                router.visit(`/pelayanan/farmasi/${visit.id}/review`, {
                    onFinish: () => {
                        bypassingGuardRef.current = false;
                    },
                });
            },
        });
    }

    function finishDispensing(event: MouseEvent<HTMLButtonElement>) {
        if (!event.currentTarget.form?.reportValidity()) return;
        confirmAction(
            allExternal
                ? 'Selesaikan layanan resep luar? Tidak ada obat yang diserahkan dari stok klinik. Pastikan dokumen resep luar sudah disiapkan untuk pasien.'
                : 'Selesaikan penyerahan obat? Perubahan formulir akan disimpan bersama proses ini dan stok akan berkurang dari batch layak pakai sesuai jumlah yang diserahkan.',
            () => {
                form.post(`/pelayanan/farmasi/${visit.id}/selesai`, {
                    preserveScroll: true,
                    onSuccess: () => clearHandoverDraft(visit.id, userId),
                });
            },
            'Lanjutkan',
        );
    }

    function markExternal(item: PrescriptionItem) {
        confirmAction(
            `Stok ${item.name} kosong. Catat obat ini untuk ditebus di luar klinik dan siapkan dokumen resep luar?`,
            () => {
                bypassingGuardRef.current = true;
                router.post(
                    item.externalActionUrl,
                    { assistance_reason: form.data.assistance_reason },
                    {
                        preserveScroll: true,
                        preserveState: false,
                        onFinish: () => {
                            bypassingGuardRef.current = false;
                        },
                    },
                );
            },
            'Catat resep luar',
        );
    }

    const facilityName = clinicProfile?.name || appName;
    const facilityAddress = clinicProfile?.address || 'Gedung Sapta Pesona, Jl. Medan Merdeka Barat No. 17, Jakarta Pusat';
    const facilityPhone = clinicProfile?.phone || '(021) 3838142';
    const sipaLine = pharmacist?.name
        ? `Apoteker: ${pharmacist.name}${pharmacist.sipa ? ` · SIPA: ${pharmacist.sipa}` : ''}`
        : 'Instalasi Farmasi Klinik Pratama';

    function printLabel() {
        if (!etiketItem) return;
        document.getElementById('pharmacy-label-print-frame')?.remove();
        const frame = document.createElement('iframe');
        frame.id = 'pharmacy-label-print-frame';
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;pointer-events:none';
        document.body.appendChild(frame);
        const printWindow = frame.contentWindow;
        if (!printWindow) {
            frame.remove();
            toast.error('Etiket obat belum dapat disiapkan untuk dicetak.');
            return;
        }

        const isBlue = etiketItem.color === 'biru';
        const bgColor = isBlue ? '#dbeafe' : '#ffffff';
        const borderColor = isBlue ? '#1d4ed8' : '#262626';
        const bannerHtml = isBlue
            ? '<div class="usage-banner blue">OBAT LUAR — TIDAK UNTUK DITELAN</div>'
            : '<div class="usage-banner white">OBAT DALAM</div>';
        const patientIdentity = [
            `No. RM: ${visit.patient.medicalRecordNumber}`,
            visit.patient.birthDate ? `Tgl Lahir: ${visit.patient.birthDate}` : null,
        ].filter(Boolean).join(' · ');
        const rxMeta = [
            visit.prescriptionNumber ? `No. Resep: ${visit.prescriptionNumber}` : `Kunjungan: ${visit.number}`,
            `Tgl: ${today}`,
        ].join(' · ');

        printWindow.document.open();
        printWindow.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Etiket Obat - ${escapeHtml(visit.patient.name)}</title><style>${printFontCss}body{font-family:'Plus Jakarta Sans Variable',sans-serif;line-height:1.4;padding:18px;background:#f5f5f5;color:#111}.label{background:${bgColor};border:2px solid ${borderColor};border-radius:10px;padding:14px 16px;max-width:340px;margin:0 auto;print-color-adjust:exact;-webkit-print-color-adjust:exact}.head{text-align:center;border-bottom:1.5px solid ${borderColor};padding-bottom:8px}.brand{font-size:12px;font-weight:800;text-transform:uppercase}.sub{font-size:9.5px;color:#333;margin-top:2px}.meta{display:flex;justify-content:space-between;font-size:9.5px;margin-top:8px;color:#222}.patient{margin:8px 0;padding:6px 8px;border:1px solid ${borderColor};border-radius:6px;background:rgba(255,255,255,0.7)}.patient strong{display:block;font-size:13px}.patient span{font-size:10px;color:#333}.medicine{text-align:center;font-size:15px;font-weight:800;margin:10px 0 4px}.qty{text-align:center;font-size:11px;font-weight:600;color:#333;margin-bottom:8px}.sig{background:rgba(255,255,255,0.9);border:1px solid ${borderColor};border-radius:6px;padding:8px;text-align:center;font-size:13px;font-weight:700}.usage-banner{margin-top:8px;padding:4px 8px;border-radius:4px;text-align:center;font-size:10px;font-weight:800;letter-spacing:0.04em}.usage-banner.blue{background:#1e40af;color:#fff}.usage-banner.white{border:1px solid #525252;color:#171717;background:#fafafa}.foot{margin-top:8px;display:flex;justify-content:space-between;font-size:9.5px;color:#333}@media print{body{padding:0;background:#fff}@page{size:80mm auto;margin:3mm}}</style></head><body><main class="label"><div class="head"><div class="brand">${escapeHtml(facilityName)}</div><div class="sub">${escapeHtml(facilityAddress)} · Telp. ${escapeHtml(facilityPhone)}</div><div class="sub"><strong>${escapeHtml(sipaLine)}</strong></div></div><div class="meta"><span>${escapeHtml(rxMeta)}</span></div><div class="patient"><strong>${escapeHtml(visit.patient.name)}</strong><span>${escapeHtml(patientIdentity)}</span></div><div class="medicine">${escapeHtml(etiketItem.name)}</div><div class="qty">Jumlah: ${escapeHtml(`${etiketItem.quantity} ${etiketItem.unit ?? ''}`.trim())}</div><div class="sig">${escapeHtml(etiketItem.instructions || 'Ikuti petunjuk dokter')}</div>${bannerHtml}<div class="foot"><span>${etiketItem.expiryDate ? `ED: ${escapeHtml(etiketItem.expiryDate)}` : 'Simpan di tempat sejuk & kering'}</span><span>Semoga lekas sembuh</span></div></main></body></html>`);
        printWindow.document.close();
        void printWithFonts(printWindow).finally(() => {
            window.setTimeout(() => frame.remove(), 1000);
        });
    }

    const pagedPrescriptionRows = paginateItems(
        visit.prescriptionItems.map((item, originalIndex) => ({ item, originalIndex })),
        itemPage,
        10,
    );
    const pagedAllocations = paginateItems(visit.allocations, allocationPage, 10);
    const allExternal = visit.prescriptionItems.length > 0 && visit.prescriptionItems.every((item) => item.external);
    const pharmacyStatus = visit.status === 'batal' ? null : visit.pharmacy?.status ?? (visit.status === 'farmasi' ? 'menunggu' : null);
    const dispensedMedicineCount = new Set(visit.allocations.map((allocation) => allocation.medicine)).size;
    const firstAllocation = visit.allocations[0];
    const allergyStatus = getAllergyStatus([
        visit.patient.examinationAllergies,
        visit.patient.screeningAllergies,
        visit.patient.allergies,
    ]);
    const notesError = form.errors.counseling_notes ?? form.errors.catatan;
    const completedNotes = visit.pharmacy?.counselingNotes ?? visit.pharmacy?.notes ?? null;
    const reviewStatusMeta = !visit.reviewSummary
        ? { label: 'Belum ditelaah', variant: 'secondary' as const }
        : !visit.reviewSummary.isCurrent
            ? { label: 'Perlu telaah ulang', variant: 'warning' as const }
            : visit.reviewSummary.decision === 'approved'
                ? { label: 'Telaah disetujui', variant: 'complete' as const }
                : visit.reviewSummary.decision === 'hold'
                    ? { label: 'Ditahan untuk tindak lanjut', variant: 'warning' as const }
                    : { label: 'Tercatat', variant: 'secondary' as const };

    return (
        <>
            <Head title={`Penyerahan obat ${visit.patient.name}`} />
            <div className="space-y-6">
                <PageHeaderWithActions
                    actions={alreadyComplete ? (
                        <Button asChild size="sm" variant="secondary">
                            <Link href={`/pelayanan/farmasi/${visit.id}/review`}>Riwayat telaah dan penyerahan</Link>
                        </Button>
                    ) : undefined}
                    backHref="/pelayanan/farmasi"
                    backLabel="Kembali ke penyerahan obat"
                    eyebrow="Penyerahan obat"
                    subtitle={`${visit.patient.medicalRecordNumber} · Kunjungan ${visit.number}`}
                    title={visit.patient.name}
                />
                <PatientContextBar
                    serviceName={visit.serviceName}
                    age={visit.patient.age}
                    allergyText={allergyStatus.state === 'reported' ? allergyStatus.label : null}
                    gender={visit.patient.gender}
                    maternalRisk={Boolean(visit.patient.maternal?.hasRisk)}
                    maternalSummary={visit.patient.maternal?.summaryText}
                    medicalRecordNumber={visit.patient.medicalRecordNumber}
                    patientName={visit.patient.name}
                    unsavedCount={!alreadyComplete && form.isDirty ? 1 : 0}
                    visitNumber={visit.number}
                    weight={visit.patient.weight}
                />

                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <CardTitle>Detail resep</CardTitle>
                        <CardDescription>Informasi resep, dokter peresep, dan kondisi klinis pasien yang relevan.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto_minmax(15rem,1.4fr)] lg:items-center">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Nomor resep</p>
                            <p className="mt-1 break-all font-sans text-lg font-semibold tabular-nums text-neutral-950">{visit.prescriptionNumber ?? 'Belum diisi'}</p>
                        </div>
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Dokter peresep</p>
                            <p className="mt-1 text-sm font-medium text-neutral-900">{visit.doctor ?? 'Belum ditentukan'}</p>
                            <p className="mt-1 text-xs text-neutral-500">SIP: {visit.doctorSip || 'Belum terdokumentasi'}</p>
                        </div>
                        <div>
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-600">Status</p>
                            <StatusBadge context={pharmacyStatus ? 'pharmacy' : 'visit'} status={pharmacyStatus ?? visit.status} />
                        </div>
                        <div className={allergyStatus.state === 'reported' ? 'flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900' : 'flex items-start gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-sm text-neutral-700'}>
                            {allergyStatus.state === 'reported' ? <TriangleAlert className="mt-0.5 size-4 shrink-0" /> : allergyStatus.state === 'none' ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-neutral-500" /> : <CircleHelp className="mt-0.5 size-4 shrink-0 text-neutral-500" />}
                            <span><strong>Status alergi:</strong> {allergyStatus.label}</span>
                        </div>
                    </CardContent>
                    <div className="space-y-2 border-t border-neutral-100 bg-neutral-50/40 px-5 py-4 sm:px-6">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                            <p><strong>Berat badan:</strong> {visit.patient.weight == null ? 'Belum diukur pada kunjungan ini' : `${visit.patient.weight} kg`}</p>
                            {visit.patient.weight != null && (
                                <span className="text-xs text-neutral-500">
                                    ({visit.patient.weightSource ?? 'Pengkajian kunjungan ini'} · {visit.patient.weightRecordedAt ?? 'Waktu pengkajian belum tercatat'})
                                </span>
                            )}
                        </div>
                        {visit.patient.maternal?.summaryText && (
                            <p className={visit.patient.maternal.hasRisk ? 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950' : 'text-xs text-neutral-600'}>
                                <strong>Kondisi kehamilan / laktasi:</strong> {visit.patient.maternal.summaryText}
                            </p>
                        )}
                    </div>
                </Card>

                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                <Pill className="size-5" />
                            </span>
                            <div>
                                <CardTitle>{alreadyComplete ? 'Rincian penyerahan resep' : 'Verifikasi dan penyiapan obat'}</CardTitle>
                                <CardDescription className="mt-1">
                                    {alreadyComplete
                                        ? 'Jumlah, aturan pakai, dan catatan konseling yang tercatat pada kunjungan ini.'
                                        : 'Periksa jumlah dan aturan pakai, simpan rencana untuk telaah resep apoteker, lalu lengkapi konseling saat penyerahan.'}
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>

                    {adminAssistance && !alreadyComplete && (
                        <CardContent className="space-y-4 border-b border-neutral-100 pt-5 sm:pt-6">
                            <p className="text-sm text-neutral-600">Bantuan farmasi admin. Akun Anda dicatat sebagai pelaku penyerahan; alasan bantuan dipisahkan dari catatan tindak lanjut resep.</p>
                            <AssistanceReasonField
                                disabled={form.processing}
                                error={form.errors.assistance_reason}
                                id="pharmacy-assistance"
                                onChange={(value) => form.setData('assistance_reason', value)}
                                value={form.data.assistance_reason}
                            />
                        </CardContent>
                    )}

                    <form onSubmit={saveDispensing}>
                        <CardContent className="p-0">
                            <TableScroll className="overflow-x-auto">
                                <Table className={alreadyComplete ? 'min-w-[640px]' : 'min-w-[980px]'}>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="text-center">Obat</TableHead>
                                            <TableHead className="text-center">Permintaan resep</TableHead>
                                            {!alreadyComplete && <TableHead className="text-center">Stok layak pakai</TableHead>}
                                            <TableHead className="text-center">Jumlah diserahkan</TableHead>
                                            <TableHead className="text-center">Aturan pakai</TableHead>
                                            <TableHead className="text-center">Aksi</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {pagedPrescriptionRows.items.length ? pagedPrescriptionRows.items.map(({ item, originalIndex: index }) => {
                                            const current = form.data.items[index];
                                            const quantity = alreadyComplete ? item.dispensedQuantity : Number(current?.jumlah_diberikan ?? 0);
                                            const instructions = alreadyComplete ? item.instructions : current?.aturan_pakai;
                                            const quantityError = form.errors[`items.${index}.jumlah_diberikan` as keyof typeof form.errors];
                                            const quantityErrorId = `dispensed-quantity-${item.id}-error`;
                                            const sufficient = quantity <= item.requestedQuantity && quantity <= item.stock;
                                            return (
                                                <TableRow key={item.id}>
                                                    <TableCell className="text-center">
                                                        <p className="font-medium text-neutral-900">{item.name}</p>
                                                        <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                                                            <span className="rounded-full bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700">{item.type === 'jadi' ? 'Obat jadi' : 'Racikan'}</span>
                                                            {item.labelColor === 'biru' && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-900">Etiket biru · Obat luar</span>}
                                                            {item.external && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">Resep luar</span>}
                                                            {item.isHighAlert && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">HIGH ALERT</span>}
                                                            {item.isLasa && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">LASA</span>}
                                                            {item.nearExpiryDate && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">ED dekat: {item.nearExpiryDate}</span>}
                                                        </div>
                                                        {item.allergyOverrideReason && <p className="mt-1 text-xs text-red-700">Override alergi ({item.allergyMatchedTerm}): {item.allergyOverrideReason}</p>}
                                                    </TableCell>
                                                    <TableCell className="whitespace-nowrap text-center font-sans tabular-nums text-neutral-700">{item.requestedQuantity} {item.unit}</TableCell>
                                                    {!alreadyComplete && (
                                                        <TableCell className="whitespace-nowrap text-center">
                                                            {item.external
                                                                ? <span className="text-xs text-neutral-500">Ditebus di luar</span>
                                                                : item.reserved
                                                                    ? <span className="text-xs font-medium text-neutral-700">Sudah direservasi</span>
                                                                    : <span className={item.stock >= quantity ? 'font-medium text-emerald-700' : 'font-medium text-red-700'}>{item.stock} {item.stockUnit}</span>}
                                                        </TableCell>
                                                    )}
                                                    <TableCell className="text-center">
                                                        {item.external
                                                            ? <span className="font-medium text-neutral-700">Tidak diserahkan di klinik</span>
                                                            : alreadyComplete
                                                                ? <span className="whitespace-nowrap font-sans tabular-nums">{item.dispensedQuantity} {item.unit}</span>
                                                                : (
                                                                    <div className="flex flex-col items-center gap-1">
                                                                        <Input
                                                                            aria-describedby={quantityError ? quantityErrorId : undefined}
                                                                            aria-invalid={Boolean(quantityError)}
                                                                            aria-label={`Jumlah ${item.name} diserahkan`}
                                                                            className="w-32 text-center font-sans tabular-nums"
                                                                            min="0"
                                                                            onChange={(event) => form.setData('items', form.data.items.map((entry, itemIndex) => itemIndex === index ? { ...entry, jumlah_diberikan: event.target.value } : entry))}
                                                                            step="1"
                                                                            type="number"
                                                                            value={current?.jumlah_diberikan ?? '0'}
                                                                        />
                                                                        {!sufficient && <p className="text-xs font-medium text-red-700">Jumlah melebihi resep atau stok tersedia.</p>}
                                                                        {quantityError && <p className="text-xs text-red-700" id={quantityErrorId}>{quantityError}</p>}
                                                                    </div>
                                                                )}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        {alreadyComplete || item.external
                                                            ? instructions || 'Belum dicatat'
                                                            : (
                                                                <Input
                                                                    aria-label={`Aturan pakai ${item.name}`}
                                                                    className="text-center"
                                                                    onChange={(event) => form.setData('items', form.data.items.map((entry, itemIndex) => itemIndex === index ? { ...entry, aturan_pakai: event.target.value } : entry))}
                                                                    placeholder="Dosis, frekuensi, dan waktu penggunaan"
                                                                    value={instructions ?? ''}
                                                                />
                                                            )}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        <div className="flex items-center justify-center gap-2">
                                                            {(!alreadyComplete || !item.external) && (
                                                                <ActionButton
                                                                    action="print"
                                                                    disabled={item.external || (!alreadyComplete && item.stock <= 0) || quantity <= 0}
                                                                    label="Cetak etiket"
                                                                    onClick={() => setEtiketItem({ name: item.name, instructions: instructions ?? '', quantity, unit: item.unit, color: item.labelColor ?? 'putih', expiryDate: item.expiryDate })}
                                                                    type="button"
                                                                />
                                                            )}
                                                            {(!alreadyComplete || item.external) && (
                                                                <ActionButton
                                                                    action="print"
                                                                    asChild
                                                                    disabled={!item.external || !visit.examinationSigned || !item.externalPrintUrl}
                                                                    disabledReason="Cetak resep luar tersedia setelah obat ditetapkan sebagai resep luar dan pemeriksaan ditandatangani."
                                                                    label="Cetak resep luar"
                                                                >
                                                                    <Link href={item.externalPrintUrl ?? ''} />
                                                                </ActionButton>
                                                            )}
                                                            {!alreadyComplete && (
                                                                <ActionButton
                                                                    action="issue"
                                                                    disabled={item.external || !visit.examinationSigned || item.reserved || item.stock > 0 || item.medicineId === null}
                                                                    disabledReason={item.external ? 'Obat sudah dicatat sebagai resep luar.' : !visit.examinationSigned ? 'Pemeriksaan dokter belum ditandatangani.' : item.reserved ? 'Obat sudah disiapkan untuk penyerahan.' : item.stock > 0 ? 'Stok obat masih tersedia.' : 'Obat tidak memenuhi syarat untuk dicatat sebagai resep luar.'}
                                                                    label="Catat resep luar"
                                                                    onClick={() => markExternal(item)}
                                                                />
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        }) : (
                                            <TableRow className="hover:bg-transparent">
                                                <TableCell className="text-center" colSpan={alreadyComplete ? 5 : 6}>
                                                    <Empty size="compact" title="Tidak ada item resep." />
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </TableScroll>
                            <Pagination onPageChange={setItemPage} pagination={pagedPrescriptionRows} />
                        </CardContent>

                        {!alreadyComplete ? (
                            <>
                                <div className="space-y-6 border-t border-neutral-100 p-5 sm:p-6">
                                    <div className="flex flex-col justify-between gap-4 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 sm:flex-row sm:items-center">
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="text-sm font-semibold text-neutral-950">Telaah resep klinis apoteker</p>
                                                <Badge variant={reviewStatusMeta.variant}>{reviewStatusMeta.label}</Badge>
                                                {visit.reviewSummary?.at && (
                                                    <span className="text-xs text-neutral-500">· {visit.reviewSummary.at}</span>
                                                )}
                                            </div>
                                            <p className="text-xs leading-relaxed text-neutral-600">
                                                Simpan rencana penyerahan sebelum telaah resep. Seluruh isian penerima dan catatan di bawah ini tetap tersimpan saat berpindah ke halaman telaah.
                                            </p>
                                        </div>
                                        <Button
                                            className="shrink-0"
                                            disabled={form.processing}
                                            onClick={savePlanAndReview}
                                            size="sm"
                                            type="button"
                                            variant="secondary"
                                        >
                                            <ClipboardCheck className="size-4" />
                                            Simpan rencana &amp; telaah resep
                                        </Button>
                                    </div>

                                    {form.errors.pharmacy_review && (
                                        <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800" role="alert">
                                            {form.errors.pharmacy_review}
                                        </p>
                                    )}
                                    {form.errors.items && (
                                        <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800" role="alert">
                                            {form.errors.items}
                                        </p>
                                    )}

                                    <div className="space-y-4 border-t border-neutral-100 pt-5">
                                        <div>
                                            <h3 className="text-sm font-semibold text-neutral-950">Verifikasi penerima &amp; konseling penyerahan</h3>
                                            <p className="mt-0.5 text-xs text-neutral-500">
                                                Pastikan identitas penerima obat telah diperiksa dan informasi penggunaan, penyimpanan, serta tindak lanjut telah dipahami.
                                            </p>
                                        </div>

                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <Field error={form.errors.recipient_name} htmlFor="pharmacy-recipient" label="Nama penerima obat / resep luar" required>
                                                <Input
                                                    id="pharmacy-recipient"
                                                    maxLength={200}
                                                    onChange={(event) => form.setData('recipient_name', event.target.value)}
                                                    value={form.data.recipient_name}
                                                />
                                            </Field>
                                            <Field error={form.errors.recipient_relationship} htmlFor="pharmacy-recipient-relationship" label="Hubungan dengan pasien" required>
                                                <Input
                                                    id="pharmacy-recipient-relationship"
                                                    maxLength={200}
                                                    onChange={(event) => form.setData('recipient_relationship', event.target.value)}
                                                    value={form.data.recipient_relationship}
                                                />
                                            </Field>
                                        </div>

                                        <div className="space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4">
                                            <div className="space-y-1">
                                                <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-6 text-neutral-800" htmlFor="pharmacy-recipient-verified">
                                                    <Checkbox
                                                        checked={form.data.recipient_verified}
                                                        className="mt-1 shrink-0"
                                                        id="pharmacy-recipient-verified"
                                                        onCheckedChange={(checked) => form.setData('recipient_verified', checked === true)}
                                                    />
                                                    <span>Identitas penerima telah diperiksa</span>
                                                </label>
                                                {form.errors.recipient_verified && <p className="text-xs text-red-600" role="alert">{form.errors.recipient_verified}</p>}
                                            </div>
                                            <div className="space-y-1">
                                                <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-6 text-neutral-800" htmlFor="pharmacy-counseling">
                                                    <Checkbox
                                                        checked={form.data.counseling_completed}
                                                        className="mt-1 shrink-0"
                                                        id="pharmacy-counseling"
                                                        onCheckedChange={(checked) => form.setData('counseling_completed', checked === true)}
                                                    />
                                                    <span>Konfirmasi konseling: penerima memahami aturan pakai, cara penyimpanan, hal yang perlu diwaspadai, dan tindak lanjut</span>
                                                </label>
                                                {form.errors.counseling_completed && <p className="text-xs text-red-600" role="alert">{form.errors.counseling_completed}</p>}
                                            </div>
                                        </div>

                                        <Field
                                            error={notesError}
                                            htmlFor="pharmacy-counseling-notes"
                                            label="Catatan konseling & catatan tambahan"
                                        >
                                            <Textarea
                                                aria-describedby="pharmacy-counseling-notes-hint"
                                                className="min-h-32"
                                                id="pharmacy-counseling-notes"
                                                maxLength={2000}
                                                onChange={(event) => setUnifiedNotes(event.target.value)}
                                                placeholder="Catat pemahaman penerima terhadap aturan pakai, cara penyimpanan obat, rencana tindak lanjut, atau catatan tambahan penyerahan"
                                                rows={4}
                                                value={form.data.counseling_notes}
                                            />
                                            <p className="text-xs leading-relaxed text-neutral-500" id="pharmacy-counseling-notes-hint">
                                                Opsional. Catat informasi tambahan atau tindak lanjut bila diperlukan. Penyerahan tetap memerlukan konfirmasi konseling di atas.
                                            </p>
                                        </Field>
                                    </div>
                                </div>

                                <div className="space-y-3 border-t border-neutral-100 bg-neutral-50/40 px-5 py-4 sm:px-6">
                                    {form.isDirty && (
                                        <p className="text-xs font-medium text-neutral-600" role="status">
                                            Ada perubahan yang belum tersimpan. Simpan draf atau lanjutkan penyerahan obat.
                                        </p>
                                    )}
                                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                        <p className="text-xs text-neutral-500">
                                            {allExternal
                                                ? 'Siapkan dokumen resep luar untuk pasien. Tidak ada obat yang diserahkan dari stok klinik.'
                                                : 'Obat dari resep luar dicatat, tetapi tidak mengurangi persediaan klinik.'}
                                        </p>
                                        <div className="flex flex-wrap justify-end gap-2">
                                            <Button asChild variant="secondary">
                                                <Link href="/pelayanan/farmasi" onClick={(event) => handleBackNavigation(event, '/pelayanan/farmasi')}>
                                                    Batalkan
                                                </Link>
                                            </Button>
                                            <Button disabled={form.processing || alreadyComplete} type="submit" variant="secondary">
                                                <Save className="size-4" />
                                                {form.processing ? 'Menyimpan…' : 'Simpan draf'}
                                            </Button>
                                            <Button disabled={form.processing || alreadyComplete || visit.prescriptionItems.length === 0} onClick={finishDispensing} type="button">
                                                <Check className="size-4" />
                                                {allExternal ? 'Selesaikan resep luar' : 'Serahkan obat & selesaikan'}
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </>
                        ) : (
                            (completedNotes || visit.pharmacy?.recipientName) && (
                                <div className="grid gap-4 border-t border-neutral-100 p-5 sm:grid-cols-2 sm:p-6">
                                    {visit.pharmacy?.recipientName && (
                                        <div className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-4">
                                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Penerima obat</p>
                                            <p className="mt-1 text-sm font-semibold text-neutral-950">{visit.pharmacy.recipientName}</p>
                                            {visit.pharmacy.recipientRelationship && (
                                                <p className="mt-0.5 text-xs text-neutral-600">{visit.pharmacy.recipientRelationship}</p>
                                            )}
                                        </div>
                                    )}
                                    {completedNotes && (
                                        <div className={`rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 ${visit.pharmacy?.recipientName ? '' : 'sm:col-span-2'}`}>
                                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Catatan konseling &amp; penyerahan</p>
                                            <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-800">{completedNotes}</p>
                                        </div>
                                    )}
                                </div>
                            )
                        )}
                    </form>
                </Card>

                {visit.allocations.length > 0 && (
                    <Card className="overflow-hidden">
                        <CardHeader>
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <CardTitle>Obat telah diserahkan</CardTitle>
                                    <CardDescription className="mt-1">
                                        {dispensedMedicineCount} jenis obat · {visit.allocations.length} rincian batch
                                        {firstAllocation ? ` · ${firstAllocation.actor ?? 'Petugas historis'} · ${firstAllocation.at ?? 'Waktu historis'}` : ''}
                                    </CardDescription>
                                </div>
                                <Button
                                    aria-controls="dispensed-allocation-details"
                                    aria-expanded={allocationsExpanded}
                                    onClick={() => setAllocationsExpanded((expanded) => !expanded)}
                                    size="sm"
                                    type="button"
                                    variant="secondary"
                                >
                                    {allocationsExpanded
                                        ? <><ChevronUp className="size-4" />Tutup detail</>
                                        : <><ChevronDown className="size-4" />Detail penyerahan</>}
                                </Button>
                            </div>
                        </CardHeader>
                        {allocationsExpanded && (
                            <div className="border-t border-neutral-100" id="dispensed-allocation-details">
                                <TableScroll className="overflow-x-auto">
                                    <Table className="min-w-[760px]">
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="text-center">Obat</TableHead>
                                                <TableHead className="text-center">Batch</TableHead>
                                                <TableHead className="text-center">Kedaluwarsa</TableHead>
                                                <TableHead className="text-center">Jumlah</TableHead>
                                                <TableHead className="text-center">Petugas / waktu</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {pagedAllocations.items.map((allocation, index) => (
                                                <TableRow key={`${allocation.medicine}-${allocation.batch ?? 'historis'}-${index}`}>
                                                    <TableCell className="text-center">{allocation.medicine}</TableCell>
                                                    <TableCell className="text-center font-sans tabular-nums">{allocation.batch ?? 'Historis'}</TableCell>
                                                    <TableCell className="text-center">{allocation.expiry ?? 'Historis'}</TableCell>
                                                    <TableCell className="text-center">{allocation.quantity}</TableCell>
                                                    <TableCell className="text-center">
                                                        {allocation.actor ?? 'Historis'}
                                                        <p className="text-xs text-muted-foreground">{allocation.at}</p>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </TableScroll>
                                <Pagination onPageChange={setAllocationPage} pagination={pagedAllocations} />
                            </div>
                        )}
                    </Card>
                )}
            </div>

            <Dialog onOpenChange={(open) => { if (!open) setEtiketItem(null); }} open={Boolean(etiketItem)}>
                <DialogContent className="max-h-[90dvh] max-w-[210mm] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Pratinjau etiket obat (Permenkes 73/2016)</DialogTitle>
                        <DialogDescription>Pilih jenis etiket Putih (obat dalam) atau Biru (obat luar) sebelum mencetak.</DialogDescription>
                    </DialogHeader>
                    {etiketItem && (
                        <>
                            <div aria-label="Jenis warna etiket" className="flex gap-2" role="group">
                                <Button onClick={() => setEtiketItem({ ...etiketItem, color: 'putih' })} size="sm" type="button" variant={etiketItem.color === 'putih' ? 'default' : 'secondary'}>
                                    Etiket Putih · Obat Dalam
                                </Button>
                                <Button onClick={() => setEtiketItem({ ...etiketItem, color: 'biru' })} size="sm" type="button" variant={etiketItem.color === 'biru' ? 'default' : 'secondary'}>
                                    Etiket Biru · Obat Luar
                                </Button>
                            </div>
                            <div className="print-preview-paper grid min-h-[110mm] place-items-center p-6 sm:p-10">
                            <div
                                className="w-full max-w-[80mm] rounded-xl border-2 p-4 text-center"
                                style={{
                                    backgroundColor: etiketItem.color === 'biru' ? '#eff6ff' : '#ffffff',
                                    borderColor: etiketItem.color === 'biru' ? '#1d4ed8' : '#404040',
                                    color: '#0a0a0a',
                                }}
                            >
                                <p className="text-xs font-bold uppercase" style={{ color: '#0a0a0a' }}>{facilityName}</p>
                                <p className="mt-0.5 text-[11px]" style={{ color: '#525252' }}>{facilityAddress} · Telp. {facilityPhone}</p>
                                <p className="mt-0.5 text-[11px] font-semibold" style={{ color: '#262626' }}>{sipaLine}</p>
                                <div className="my-2.5 border-y py-2 text-left text-xs" style={{ borderColor: '#d4d4d4' }}>
                                    <p className="text-[11px]" style={{ color: '#525252' }}>{visit.prescriptionNumber ? `No. Resep: ${visit.prescriptionNumber}` : `Kunjungan: ${visit.number}`} · {today}</p>
                                    <p className="mt-1 text-sm font-bold" style={{ color: '#0a0a0a' }}>{visit.patient.name}</p>
                                    <p className="text-[11px] font-medium" style={{ color: '#404040' }}>No. RM: {visit.patient.medicalRecordNumber}{visit.patient.birthDate ? ` · Tgl Lahir: ${visit.patient.birthDate}` : ''}</p>
                                </div>
                                <p className="text-base font-bold" style={{ color: '#0a0a0a' }}>{etiketItem.name}</p>
                                <p className="text-xs font-medium" style={{ color: '#404040' }}>Jumlah: {etiketItem.quantity} {etiketItem.unit ?? ''}</p>
                                <p className="mt-2 rounded-lg border px-3 py-2 text-sm font-bold" style={{ backgroundColor: '#ffffff', borderColor: '#d4d4d4', color: '#0a0a0a' }}>
                                    {etiketItem.instructions || 'Ikuti petunjuk dokter'}
                                </p>
                                <p
                                    className="mt-2 rounded px-2 py-1 text-[11px] font-bold tracking-wide uppercase"
                                    style={etiketItem.color === 'biru'
                                        ? { backgroundColor: '#1e40af', color: '#ffffff' }
                                        : { backgroundColor: '#f5f5f5', border: '1px solid #a3a3a3', color: '#171717' }}
                                >
                                    {etiketItem.color === 'biru' ? 'OBAT LUAR — TIDAK UNTUK DITELAN' : 'OBAT DALAM'}
                                </p>
                                <div className="mt-2.5 flex items-center justify-between text-[11px]" style={{ color: '#525252' }}>
                                    <span>{etiketItem.expiryDate ? `ED: ${etiketItem.expiryDate}` : 'Simpan sejuk & kering'}</span>
                                    <span className="italic">Semoga lekas sembuh</span>
                                </div>
                            </div>
                            </div>
                            <div className="flex justify-end gap-2">
                                <Button onClick={() => setEtiketItem(null)} type="button" variant="secondary">Tutup</Button>
                                <Button onClick={printLabel} type="button"><Printer className="size-4" />Cetak</Button>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}

function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}
