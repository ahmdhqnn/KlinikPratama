import { useDentalDraft } from './use-dental-draft';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { VisitAttachments, type ClinicalAttachment } from '@/components/kunjungan/visit-attachments';
import { ConsentDialogSkeleton } from '@/components/loading-skeletons';
import { MedicineQuantity } from '@/components/obat-langsung/medicine-quantity';
import { safeDentalFindings } from '@/lib/dental-procedure-location';
import { DentalClinicalControls } from '@/components/odontogram/dental-clinical-controls';
import { DentalSurfaceChart, findingColors, toothSurfaceLabel } from '@/components/odontogram/dental-surface-chart';
import { DentalQuickDiagnosis, type DentalCatalogDiagnosis, type RecordedDentalDiagnosis } from '@/components/pemeriksaan/dental-quick-diagnosis';
import {
    DentalQuickProcedure,
    type DentalCatalogProcedureMeta,
    type MasterDentalTreatment,
    type RecordedDentalProcedure,
} from '@/components/pemeriksaan/dental-quick-procedure';
import { ActionButton } from '@/components/ui/action-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { confirmAction, confirmReason } from '@/components/ui/confirm-dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SearchSelect } from '@/components/ui/search-select';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { detectClientAllergyMatch } from '@/lib/prescribing-safety';
import { isReportedAllergy } from '@/lib/allergy-status';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';
import { legacyClinicalWorkflow, resolveClinicalWorkflow, type ClinicalWorkflowConfig } from '@/lib/clinical-workflow';
import { handleBackNavigation } from '@/lib/navigation';
import { signingCredentialFieldConfig } from '@/lib/signing-credential';
import { cn } from '@/lib/utils';
import ProcedureConsent, { type ProcedureConsentProps } from '@/pages/pelayanan/pemeriksaan/procedure-consent';
import type { SharedProps } from '@/types';
import { Head, Link, router, useForm, usePage, useRemember } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    ChevronDown,
    ClipboardCheck,
    Pill,
    FileText,
    Play,
    Plus,
    Save,
    Stethoscope,
    UserRound,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

interface PrescriptionItem {
    id: number;
    medicineId?: number | null;
    name: string;
    quantity: number;
    unit: string | null;
    instructions: string | null;
    external: boolean;
}

interface DentalFinding {
    details?: Record<string, string> | null;
    detailSummary?: string | null;
    toothFdi: string;
    surface: string;
    findingCode: string;
    notes: string | null;
}

export interface DentalWorkspaceProps {
    assistanceReview?: { auditId: number; operator: string | null; lastEditedAt: string | null; draftHash: string | null } | null;
    examinerName?: string | null;
    visit: {
        id: number;
        number: string;
        status: string;
        isReservation?: boolean;
        canClaim: boolean;
        screeningSubmitted: boolean;
        screeningRevision?: string | null;
        dentalEscalationRequired?: boolean;
        doctorId: number | null;
        clinicId: number;
        clinicType: string | null;
        clinic: string;
        serviceName?: string;
        serviceCode?: string | null;
        recordUrl?: string | null;
        attachments?: ClinicalAttachment[];
        attachmentArchive?: ClinicalAttachment[];
        cancelledDraftEntries?: Array<{
            id: number;
            kind: string;
            label: string;
            details: string | null;
            reason: string;
            at: string;
            actorId: number;
        }>;
        incomingReferral?: {
            number: string | null;
            fromClinic: string | null;
            originVisit: string | null;
            note: string | null;
            content: string | null;
        } | null;
        patient: {
            id: number;
            name: string;
            medicalRecordNumber: string;
            gender: string | null;
            age: number | null;
            bloodType: string | null;
            allergies: string | null;
            maternal?: {
                applicable?: boolean;
                hasRisk?: boolean;
                summaryText?: string | null;
                pregnancyLabel?: string | null;
                lactationLabel?: string | null;
            } | null;
        };
        examinationFormDefaults: {
            anamnesis: string | null;
            pemeriksaan_ekstraoral?: string | null;
            riwayat_perawatan_gigi?: string | null;
            kebiasaan_gigi?: string | null;
        };
        screening: {
            summary?: Record<string, string | null>;
            systolic: number | null;
            diastolic: number | null;
            temperature: number | null;
            pulse: number | null;
            respiration?: number | null;
            oxygenSaturation?: number | null;
            weight?: number | null;
            height?: number | null;
            bmi?: number | null;
            bmiCategory?: string | null;
            complaint: string | null;
            medicalHistory: string | null;
            allergyHistory: string | null;
            triage: string | null;
            priority: string | null;
            dentalHypertensionAlert?: boolean;
            dentalMedicalRisks: string[];
            dentalNotes: string | null;
        } | null;
        examination: {
            startedAt: string | null;
            anamnesis: string | null;
            physicalExam: string | null;
            extraoralExam: string | null;
            differentialDiagnosis?: string | null;
            findingDraft?: {
                tooth_fdi: string;
                surfaces: string[];
                finding_code: string;
                notes?: string | null;
                details?: Record<string, string> | null;
            } | null;
            odontogramSummary?: string | null;
            oralHygieneIndex?: number | null;
            disposition?: string | null;
            dentalFollowUp?: string | null;
            dentalFollowUpNotes?: string | null;
            followUpDate: string | null;
            notes: string | null;
            education: string | null;
            clinicalAssessment?: { encounter_scope?: { mode?: string; reason?: string; observation?: string } };
            status: string;
            signedAt: string | null;
            signedBy: string | null;
        } | null;
        diagnoses: RecordedDentalDiagnosis[];
        treatments: RecordedDentalProcedure[];
        odontogram: DentalFinding[];
        prescription: { status: string | null; items: PrescriptionItem[]; printUrl: string | null };
    };
    treatments: MasterDentalTreatment[];
    medicines: Array<{
        id: number;
        name: string;
        stock: number;
        unit: string | null;
        quantityChoices?: number[];
        code?: string;
        ingredients?: string | null;
    }>;
    procedureSearchUrl: string;
    dentalOptions: {
        teeth: string[];
        surfaces: Record<string, string>;
        findings: Record<string, string>;
        findingGroups?: Record<string, string[]>;
        wholeToothFindings?: string[];
        detailOptions?: Record<string, Record<string, string>>;
        catalog?: {
            diagnoses: DentalCatalogDiagnosis[];
            procedures: DentalCatalogProcedureMeta[];
            follow_up_options: Array<{ code: string; label: string }>;
        } | null;
    };
    today: string;
    workflowSettings?: Partial<ClinicalWorkflowConfig>;
}

const STEPS = [
    { id: 'section-anamnesis', label: 'Catatan Klinis', icon: ClipboardCheck },
    { id: 'section-odontogram', label: 'Odontogram', icon: Stethoscope },
    { id: 'section-treatment-medication', label: 'Tindakan & Obat', icon: Pill },
    { id: 'section-confirmation', label: 'Konfirmasi & Simpan', icon: CheckCircle2 },
];

function formatBloodPressure(systolic: number | null, diastolic: number | null): string {
    return `${systolic ?? '—'} / ${diastolic ?? '—'} mmHg`;
}

function formatMeasurement(value: number | string | null | undefined, unit: string): string | null {
    return value === null || value === undefined || value === '' ? null : `${value} ${unit}`;
}

export function DentalExamWorkspace({
    assistanceReview,
    examinerName,
    visit,
    treatments,
    medicines,
    procedureSearchUrl,
    dentalOptions,
    today,
    workflowSettings,
}: DentalWorkspaceProps) {
    const { auth } = usePage<SharedProps>().props;
    const workflow = resolveClinicalWorkflow(workflowSettings, legacyClinicalWorkflow);
    const signingConfig = signingCredentialFieldConfig(auth?.user, 'dokter');

    const isFinalized = visit.examination?.status === 'selesai' || Boolean(visit.examination?.signedAt);
    const hasStarted = Boolean(visit.examination?.startedAt || visit.examination?.status);
    const canStart = visit.status === 'pemeriksaan' && visit.screeningSubmitted && !hasStarted && !visit.canClaim;
    const editable = visit.status === 'pemeriksaan' && visit.screeningSubmitted && hasStarted && !isFinalized && !visit.canClaim;

    const odontogram = safeDentalFindings(visit.odontogram);
    const restored = visit.examination?.findingDraft;
    const [step, setStep] = useState(restored ? 1 : 0);
    const [procedureTeeth, setProcedureTeeth] = useRemember<string[]>([], `dental-procedure-teeth:${visit.id}`);
    const [toothSelectionMode, setToothSelectionMode] = useState(false);
    const [selectedTooth, setSelectedTooth] = useState(restored?.tooth_fdi ?? '');
    const [findingSurfaces, setFindingSurfaces] = useState<string[]>(restored?.surfaces ?? ['W']);
    const [findingCode, setFindingCode] = useState(restored?.finding_code ?? 'caries');
    const [findingNotes, setFindingNotes] = useState(restored?.notes ?? '');
    const [findingDetails, setFindingDetails] = useState<Record<string, string>>(restored?.details ?? {});
    const [showExternalPrescription, setShowExternalPrescription] = useState(false);
    const [signatureDialogOpen, setSignatureDialogOpen] = useState(false);
    const [nurseDialogOpen, setNurseDialogOpen] = useState(false);
    const [findingDialogOpen, setFindingDialogOpen] = useState(Boolean(restored));
    const [consentUrl, setConsentUrl] = useState<string | null>(null);
    const [consentDetails, setConsentDetails] = useState<ProcedureConsentProps | null>(null);
    const [consentLoadFailed, setConsentLoadFailed] = useState(false);
    const [diagnosisPending, setDiagnosisPending] = useState(false);
    const [procedurePending, setProcedurePending] = useState(false);
    const [findingPending, setFindingPending] = useState(Boolean(restored));
    const [findingSaving, setFindingSaving] = useState(false);
    const [findingErrors, setFindingErrors] = useState<Record<string, string>>({});

    const startForm = useForm({});
    const examForm = useForm({
        anamnesis: visit.examination?.anamnesis ?? visit.examinationFormDefaults.anamnesis ?? visit.screening?.complaint ?? '',
        pemeriksaan_ekstraoral: '',
        pemeriksaan_fisik: [visit.examination?.extraoralExam, visit.examination?.physicalExam].filter(Boolean).join('\n'),
        diagnosis_banding: visit.examination?.differentialDiagnosis ?? '',
        ringkasan_odontogram: visit.examination?.odontogramSummary ?? '',
        oral_hygiene_index: visit.examination?.oralHygieneIndex != null ? String(visit.examination.oralHygieneIndex) : '',
        dental_follow_up: visit.examination?.dentalFollowUp ?? (visit.examination?.followUpDate ? 'kontrol' : 'selesai'),
        dental_follow_up_notes: visit.examination?.dentalFollowUpNotes ?? '',
        kontrol_berikutnya: visit.examination?.followUpDate ?? '',
        edukasi: visit.examination?.education ?? '',
        catatan: visit.examination?.notes ?? '',
        clinical_assessment: {
            encounter_scope: {
                mode: visit.examination?.clinicalAssessment?.encounter_scope?.mode ?? 'selective',
                reason: visit.examination?.clinicalAssessment?.encounter_scope?.reason ?? '',
                observation: visit.examination?.clinicalAssessment?.encounter_scope?.observation ?? '',
            },
        },
    });

    const rxForm = useForm({
        obat_id: '',
        nama_obat: '',
        jumlah: 10,
        satuan: '',
        aturan_pakai: '',
        catatan: '',
        allergy_override_reason: '',
        jenis: 'jadi',
        is_resep_luar: false,
    });

    const finalizeForm = useForm({
        review_dental_assessment: false,
        review_admin_assistance: false,
        assistance_review_id: assistanceReview?.auditId ?? null,
        assistance_review_hash: assistanceReview?.draftHash ?? null,
        review_performed_procedures: false,
        review_final_plan: false,
        screening_revision: visit.screeningRevision ?? '',
        dental_follow_up: visit.examination?.dentalFollowUp ?? (visit.examination?.followUpDate ? 'kontrol' : 'selesai'),
        dental_follow_up_notes: visit.examination?.dentalFollowUpNotes ?? '',
        dental_escalation_decision: '',
        dental_escalation_note: '',
        signature_password: '',
    });

    const prescriptionPending = Boolean(rxForm.data.obat_id || rxForm.data.nama_obat.trim() || rxForm.data.aturan_pakai.trim());
    const pendingEntry = diagnosisPending || procedurePending || prescriptionPending || findingPending;
    const effectiveSurfaces = dentalOptions.wholeToothFindings?.includes(findingCode) ? ['W'] : findingSurfaces;
    const finding = {
        tooth_fdi: selectedTooth,
        surfaces: effectiveSurfaces,
        finding_code: findingCode,
        notes: findingNotes.trim() || null,
        details: Object.keys(findingDetails).length ? findingDetails : null,
    };
    const draft = useDentalDraft(
        visit.id,
        {
            ...examForm.data,
            dental_finding_draft: findingPending ? finding : null,
        },
        editable && !findingSaving && !examForm.processing && !signatureDialogOpen,
    );
    useUnsavedChangesGuard(editable && (draft.dirty || draft.saving || diagnosisPending || procedurePending || prescriptionPending));
    const goTo = (next: number, target = 'dental-steps') => {
        void draft.save();
        setFindingDialogOpen(false);
        setStep(next);
        window.requestAnimationFrame(() => {
            const element = document.getElementById(target);
            element?.focus({ preventScroll: true });
            element?.scrollIntoView({ block: 'start' });
        });
    };

    const selectTooth = (tooth: string, recorded?: DentalFinding) => {
        if (findingSaving || (findingPending && !window.confirm('Batalkan isian temuan yang belum ditambahkan?'))) return;
        setSelectedTooth(tooth);
        setFindingSurfaces([recorded?.surface ?? 'W']);
        setFindingCode(recorded?.findingCode ?? 'caries');
        setFindingNotes(recorded?.notes ?? '');
        setFindingDetails(recorded?.details ?? {});
        setFindingPending(false);
        setFindingErrors({});
    };
    const counselingOnly = examForm.data.clinical_assessment.encounter_scope.mode === 'counseling';

    useEffect(() => {
        if (!consentUrl) return;
        const controller = new AbortController();
        fetch(consentUrl, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then((response) => {
                if (!response.ok) throw new Error('Persetujuan gagal dimuat');
                return response.json() as Promise<ProcedureConsentProps>;
            })
            .then((data) => {
                if (!controller.signal.aborted) setConsentDetails(data);
            })
            .catch(() => {
                if (!controller.signal.aborted) setConsentLoadFailed(true);
            });
        return () => controller.abort();
    }, [consentUrl]);

    const openProcedureConsent = (url: string) => {
        setConsentDetails(null);
        setConsentLoadFailed(false);
        setConsentUrl(url);
    };

    const selectedMedicine = useMemo(
        () => medicines.find((item) => String(item.id) === String(rxForm.data.obat_id)) ?? null,
        [medicines, rxForm.data.obat_id],
    );

    const allergyWarning = [visit.patient.allergies, visit.screening?.allergyHistory].find(isReportedAllergy);
    const matchedPrescriptionAllergy = detectClientAllergyMatch(
        [visit.patient.allergies, visit.screening?.allergyHistory].filter(isReportedAllergy).join('; '),
        showExternalPrescription ? null : selectedMedicine,
        showExternalPrescription ? rxForm.data.nama_obat : '',
    );
    useEffect(() => {
        rxForm.setData('allergy_override_reason', '');
        rxForm.clearErrors('allergy_override_reason');
    }, [rxForm.data.obat_id, rxForm.data.nama_obat, showExternalPrescription]);
    const medicalRecordUrl = visit.recordUrl ?? (!visit.canClaim ? `/pelayanan/pasien/${visit.patient.id}/rekam-medis` : null);
    const doctorProceduresCount = visit.treatments.filter((item) => item.executionRole === 'dokter').length;
    const pendingConsentProcedures = visit.treatments.filter((item) => {
        if (!item.consent) return false;
        return !(item.consent.planMatches && ['accepted', 'oral', 'not_required', 'emergency'].includes(item.consent.decision));
    });

    const screeningMeasures = visit.screening
        ? [
              {
                  label: 'Tekanan darah',
                  value:
                      visit.screening.systolic !== null || visit.screening.diastolic !== null
                          ? formatBloodPressure(visit.screening.systolic, visit.screening.diastolic)
                          : null,
              },
              { label: 'Suhu', value: formatMeasurement(visit.screening.temperature, '°C') },
              { label: 'Nadi', value: formatMeasurement(visit.screening.pulse, 'x/menit') },
              { label: 'Respirasi', value: formatMeasurement(visit.screening.respiration, 'x/menit') },
              { label: 'SpO₂', value: formatMeasurement(visit.screening.oxygenSaturation, '%') },
              { label: 'Berat badan', value: formatMeasurement(visit.screening.weight, 'kg') },
              { label: 'Tinggi badan', value: formatMeasurement(visit.screening.height, 'cm') },
              {
                  label: 'IMT',
                  value:
                      visit.screening.bmi == null
                          ? null
                          : `${visit.screening.bmi} kg/m²${visit.screening.bmiCategory ? ` (${visit.screening.bmiCategory})` : ''}`,
              },
          ].filter((item): item is { label: string; value: string } => item.value !== null)
        : [];

    const screeningEntries = Object.entries(visit.screening?.summary ?? {}).filter(([, value]) => Boolean(normalizeClinicalAnswer(value)));

    const requestFinish = () => {
        if (!editable) return;
        if (pendingEntry || findingSaving) {
            toast.error('Tambahkan atau batalkan isian diagnosis, tindakan, obat, atau temuan gigi yang belum tercatat.');
            if (findingPending || findingSaving) goTo(1);
            else if (diagnosisPending) goTo(0, 'section-diagnosa');
            else goTo(2, procedurePending ? 'section-tindakan' : 'section-resep');
            return;
        }
        if (!examForm.data.anamnesis.trim()) {
            toast.error('Catat keluhan / anamnesis terlebih dahulu sebelum menyelesaikan pemeriksaan.');
            goTo(0, 'dental-anamnesis');
            return;
        }
        if (visit.diagnoses.filter((item) => item.type === 'utama').length !== 1) {
            toast.error('Tetapkan tepat satu diagnosis utama sebelum menyelesaikan pemeriksaan.');
            goTo(0, 'section-diagnosa');
            return;
        }
        // Persist inherited defaults as well as edits before opening signing.
        if (draft.saving || draft.dirty || examForm.processing) return;
        examForm.post(`/pelayanan/pemeriksaan/${visit.id}`, {
            preserveScroll: true,
            onSuccess: () => setSignatureDialogOpen(true),
            onError: (errors) => {
                toast.error(Object.values(errors)[0]);
                goTo(errors.ringkasan_odontogram ? 1 : 0);
            },
        });
    };

    const saveOdontogramFinding = (event: FormEvent) => {
        event.preventDefault();
        if (!editable || !selectedTooth || findingSaving || draft.saving) return;
        setFindingSaving(true);
        setFindingErrors({});
        router.post(
            `/pelayanan/pemeriksaan/${visit.id}/odontogram`,
            { ...finding, surface: effectiveSurfaces[0] },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setFindingPending(false);
                    setFindingDialogOpen(false);
                },
                onError: setFindingErrors,
                onFinish: () => setFindingSaving(false),
            },
        );
    };

    const submitPrescription = (event: FormEvent) => {
        event.preventDefault();
        if (!editable) return;
        rxForm.transform((data) => ({
            ...data,
            is_resep_luar: showExternalPrescription,
            obat_id: showExternalPrescription ? null : Number(data.obat_id),
        }));
        rxForm.post(`/pelayanan/pemeriksaan/${visit.id}/resep`, {
            preserveScroll: true,
            onSuccess: () => {
                rxForm.reset('obat_id', 'nama_obat', 'satuan', 'catatan', 'aturan_pakai', 'allergy_override_reason');
                rxForm.setData('jumlah', 10);
            },
            onError: (errors) => toast.error(Object.values(errors)[0] ?? 'Resep belum tersimpan.'),
        });
    };

    const submitFinalize = (event: FormEvent) => {
        event.preventDefault();
        if (!editable || finalizeForm.processing) return;

        finalizeForm.transform((data) => ({
            ...data,
            assistance_review_id: assistanceReview?.auditId ?? null,
            assistance_review_hash: assistanceReview?.draftHash ?? null,
            dental_follow_up: examForm.data.dental_follow_up,
            dental_follow_up_notes: examForm.data.dental_follow_up_notes,
        }));
        finalizeForm.post(`/pelayanan/pemeriksaan/${visit.id}/selesai`, {
            preserveScroll: true,
            onError: (errors) => {
                toast.error(Object.values(errors)[0] ?? 'Pemeriksaan belum dapat diselesaikan. Periksa isian wajib.');
            },
            onSuccess: () => {
                setSignatureDialogOpen(false);
                finalizeForm.reset('signature_password');
            },
        });
    };

    const disclosureToggle = (
        <span className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}>
            <span className="group-open/disclosure:hidden">Buka</span>
            <span className="hidden group-open/disclosure:inline">Tutup</span>
            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/disclosure:rotate-180" />
        </span>
    );

    const nurseReference = (
        <>
            {/* Ringkasan Pengkajian Awal Perawat — konsisten dengan Poli Umum */}
            <details className="group/disclosure min-w-0 rounded-lg bg-neutral-50" id="nurse-assessment-summary" open>
                <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0 text-sm leading-6">
                        <p className="font-semibold">Ringkasan pengkajian awal perawat</p>
                        <p className="line-clamp-2 text-neutral-600">
                            TD: {visit.screening ? formatBloodPressure(visit.screening.systolic, visit.screening.diastolic) : 'Belum diukur'} | Suhu:{' '}
                            {visit.screening?.temperature != null ? `${visit.screening.temperature} °C` : 'Belum diukur'} | Alergi:{' '}
                            {visit.screening?.allergyHistory || 'Belum diketahui'}
                        </p>
                    </div>
                    {disclosureToggle}
                </summary>
                <div className="space-y-5 border-t border-neutral-200 p-4 sm:p-5">
                    {editable && (
                        <div className="flex flex-wrap gap-1">
                            <Button variant="ghost" size="sm" asChild>
                                <Link href={`/pelayanan/pasien/${visit.patient.id}`}>Profil pasien</Link>
                            </Button>
                            {medicalRecordUrl && (
                                <Button variant="ghost" size="sm" asChild>
                                    <Link href={medicalRecordUrl}>Riwayat RME</Link>
                                </Button>
                            )}
                        </div>
                    )}
                    {visit.screening ? (
                        <>
                            {screeningMeasures.length > 0 && (
                                <section aria-label="Hasil pengukuran perawat" className="space-y-3">
                                    <h3 className="text-sm font-semibold text-neutral-800">Hasil pengukuran</h3>
                                    <dl className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                        {screeningMeasures.map(({ label, value }) => (
                                            <div className="min-w-0 rounded-xl border border-neutral-200 bg-neutral-50 p-3 sm:p-4" key={label}>
                                                <dt className="text-xs font-medium text-neutral-500">{label}</dt>
                                                <dd className="mt-1 break-words text-sm font-semibold text-neutral-900">{value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </section>
                            )}
                            {screeningEntries.length > 0 ? (
                                <section className="min-w-0 rounded-xl border border-neutral-200 bg-surface p-4 sm:p-5">
                                    <h3 className="mb-4 text-sm font-semibold text-neutral-900">Pengkajian gigi dan mulut</h3>
                                    <dl className="grid min-w-0 gap-x-5 gap-y-4 sm:grid-cols-2">
                                        {screeningEntries.map(([label, value]) => (
                                            <div className="min-w-0" key={label}>
                                                <dt className="text-xs font-medium text-neutral-500">{label}</dt>
                                                <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-neutral-800 [overflow-wrap:anywhere]">
                                                    {value}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                </section>
                            ) : (
                                screeningMeasures.length === 0 && (
                                    <Empty className="min-h-0 py-5" title="Belum ada isian pengkajian untuk ditampilkan" />
                                )
                            )}
                        </>
                    ) : (
                        <Empty className="min-h-0 py-5" title="Pengkajian awal perawat belum tercatat" />
                    )}
                </div>
            </details>

            {visit.incomingReferral && (
                <details className="group/disclosure rounded-lg bg-neutral-50 p-3 text-sm">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                        <span>
                            Rujukan masuk{' '}
                            <span>
                                {[visit.incomingReferral.fromClinic, visit.incomingReferral.number, visit.incomingReferral.originVisit]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                        </span>
                        {disclosureToggle}
                    </summary>
                    <div className="mt-3 space-y-3 break-words">
                        {visit.incomingReferral.note && (
                            <div>
                                <p className="font-medium">Catatan konsultasi</p>
                                <p className="mt-1 whitespace-pre-wrap">{visit.incomingReferral.note}</p>
                            </div>
                        )}
                        {visit.incomingReferral.content && (
                            <div>
                                <p className="font-medium">Isi surat rujukan</p>
                                <p className="mt-1 whitespace-pre-wrap">{visit.incomingReferral.content}</p>
                            </div>
                        )}
                    </div>
                </details>
            )}
        </>
    );

    return (
        <>
            <Head title={`Pemeriksaan ${visit.patient.name}`} />
            <div className="w-full min-w-0 space-y-6">
                {editable ? (
                    <header className="flex flex-wrap items-end justify-between gap-4">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-neutral-700">{visit.clinic}</p>
                            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Pemeriksaan poli gigi dan mulut</h2>
                            <p className="mt-1 max-w-3xl text-sm text-neutral-500">
                                {visit.number} · {visit.patient.name} · No. RM {visit.patient.medicalRecordNumber}
                                {examinerName ? ` · ${examinerName}` : ''}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button type="button" variant="secondary" size="sm" onClick={() => setNurseDialogOpen(true)}>
                                <ClipboardCheck className="size-4" />
                                Ringkasan pengkajian
                            </Button>
                            <Button asChild size="sm" variant="secondary">
                                <Link href="/pelayanan/pemeriksaan" onClick={(event) => handleBackNavigation(event, '/pelayanan/pemeriksaan')}>
                                    <ArrowLeft className="size-4" />
                                    Kembali
                                </Link>
                            </Button>
                        </div>
                    </header>
                ) : (
                    <>
                        <header className="flex flex-wrap items-end justify-between gap-4">
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-neutral-700">{visit.clinic}</p>
                                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Pemeriksaan Medis · Poli Gigi</h2>
                                <p className="mt-1 max-w-3xl text-sm text-neutral-500">
                                    {visit.number} · {visit.patient.name} · No. RM {visit.patient.medicalRecordNumber}
                                    {examinerName ? ` · ${examinerName}` : ''}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button asChild size="sm" variant="secondary">
                                    <Link href="/pelayanan/pemeriksaan" onClick={(event) => handleBackNavigation(event, '/pelayanan/pemeriksaan')}>
                                        <ArrowLeft className="size-4" />
                                        Kembali
                                    </Link>
                                </Button>
                            </div>
                        </header>

                        {/* Card Profil Pasien — konsisten dengan Poli Umum */}
                        <Card>
                            <CardContent className="space-y-4 p-5 pt-5 sm:p-6 sm:pt-6">
                                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                    <div className="flex min-w-0 items-center gap-3">
                                        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-lg font-bold text-neutral-800">
                                            {visit.patient.name.slice(0, 1).toLocaleUpperCase()}
                                        </span>
                                        <div className="min-w-0 text-left">
                                            <p className="text-xs font-medium text-neutral-500">
                                                {visit.number} · {visit.clinic}
                                            </p>
                                            <h2 className="mt-0.5 text-lg font-semibold text-neutral-950">{visit.patient.name}</h2>
                                            <p className="mt-1 text-sm text-neutral-600">
                                                {visit.patient.medicalRecordNumber} ·{' '}
                                                {visit.patient.gender === 'L'
                                                    ? 'Laki-laki'
                                                    : visit.patient.gender === 'P'
                                                      ? 'Perempuan'
                                                      : 'Belum diketahui'}{' '}
                                                · {visit.patient.age === null ? 'umur belum diketahui' : `${visit.patient.age} th`} · Gol.{' '}
                                                {visit.patient.bloodType ?? 'Belum diketahui'}
                                            </p>
                                            <div className="mt-2">
                                                <StatusBadge
                                                    examinationStarted={Boolean(visit.examination)}
                                                    reservation={visit.isReservation}
                                                    status={visit.status}
                                                />
                                            </div>
                                            {visit.examination?.startedAt && (
                                                <p className="mt-1 text-xs text-neutral-500">Pemeriksaan dimulai {visit.examination.startedAt}</p>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 flex-wrap justify-start gap-2 sm:justify-end">
                                        {visit.canClaim ? (
                                            <>
                                                <Button
                                                    disabled
                                                    size="sm"
                                                    title="Ambil kunjungan terlebih dahulu untuk membuka profil pasien"
                                                    variant="secondary"
                                                >
                                                    <UserRound className="size-4" />
                                                    Profil pasien
                                                </Button>
                                                <Button
                                                    onClick={() => router.post(`/pelayanan/pemeriksaan/${visit.id}/ambil`)}
                                                    size="sm"
                                                    type="button"
                                                >
                                                    Ambil kunjungan
                                                </Button>
                                            </>
                                        ) : (
                                            <Button asChild size="sm" variant="secondary">
                                                <Link href={`/pelayanan/pasien/${visit.patient.id}`}>
                                                    <UserRound className="size-4" />
                                                    Profil pasien
                                                </Link>
                                            </Button>
                                        )}
                                        {medicalRecordUrl ? (
                                            <Button asChild size="sm" variant="secondary">
                                                <Link href={medicalRecordUrl}>Riwayat RME</Link>
                                            </Button>
                                        ) : (
                                            <Button
                                                disabled
                                                size="sm"
                                                title="Mulai pemeriksaan terlebih dahulu untuk membuka rekam medis"
                                                variant="secondary"
                                            >
                                                Riwayat RME
                                            </Button>
                                        )}
                                        {canStart && (
                                            <Button
                                                disabled={startForm.processing}
                                                onClick={() =>
                                                    confirmAction(
                                                        'Mulai pemeriksaan pasien ini?',
                                                        () => startForm.post(`/pelayanan/pemeriksaan/${visit.id}/mulai`, { preserveScroll: true }),
                                                        'Mulai pemeriksaan',
                                                        'Mulai pemeriksaan',
                                                    )
                                                }
                                                size="sm"
                                                type="button"
                                            >
                                                <Play className="size-4" />
                                                {startForm.processing ? 'Memulai…' : 'Mulai pemeriksaan'}
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                {allergyWarning && (
                                    <Alert className="text-left" dismissible={false} variant="destructive">
                                        <AlertTriangle aria-hidden="true" />
                                        <AlertTitle>Peringatan alergi</AlertTitle>
                                        <AlertDescription>{allergyWarning}</AlertDescription>
                                    </Alert>
                                )}
                            </CardContent>
                        </Card>

                        {nurseReference}
                    </>
                )}
                {editable && (allergyWarning || visit.patient.maternal?.hasRisk) && (
                    <p role="alert" className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        <AlertTriangle className="size-4 shrink-0" />
                        {[allergyWarning && `Alergi: ${allergyWarning}`, visit.patient.maternal?.hasRisk && visit.patient.maternal.summaryText]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                )}
                {visit.screeningSubmitted && visit.screening?.dentalHypertensionAlert && (
                    <Alert dismissible={false} variant="destructive">
                        <AlertTriangle aria-hidden="true" />
                        <AlertTitle>
                            Peringatan hipertensi kritis Poli Gigi ({formatBloodPressure(visit.screening.systolic, visit.screening.diastolic)})
                        </AlertTitle>
                        <AlertDescription>
                            Tekanan darah ≥ 180/110 mmHg: tunda ekstraksi atau tindakan invasif berisiko perdarahan dan hindari anestesi lokal
                            ber-adrenalin sebelum stabilisasi medis.
                        </AlertDescription>
                    </Alert>
                )}

                {visit.screeningSubmitted && ['darurat', 'segera'].includes(visit.screening?.priority ?? '') && (
                    <Alert dismissible={false} variant={visit.screening?.priority === 'darurat' ? 'destructive' : 'default'}>
                        <AlertTriangle aria-hidden="true" />
                        <AlertTitle>Prioritas pengkajian perawat · {visit.screening?.priority}</AlertTitle>
                        <AlertDescription>
                            {visit.screening?.summary?.['Tanda bahaya gigi / mulut'] ??
                                visit.screening?.summary?.['Tanda bahaya / hasil penilaian'] ??
                                'Tinjau hasil pengkajian sebelum melanjutkan.'}
                        </AlertDescription>
                    </Alert>
                )}

                {isFinalized && (
                    <Alert dismissible={false}>
                        <AlertDescription>
                            <strong>Pemeriksaan sudah ditandatangani</strong> pada {visit.examination?.signedAt ?? '—'} oleh{' '}
                            {visit.examination?.signedBy ?? 'Dokter Gigi'}. Dokumen kini bersifat baca-saja.
                        </AlertDescription>
                    </Alert>
                )}

                {editable && (
                    <>
                        <nav
                            id="dental-steps"
                            tabIndex={-1}
                            aria-label="Langkah pemeriksaan gigi"
                            className="relative scroll-mt-24 pt-1 outline-none"
                        >
                            <div aria-hidden="true" className="absolute inset-x-[12.5%] top-6 h-px bg-neutral-200" />
                            <ol className="relative grid grid-cols-4">
                                {STEPS.map(({ id, label, icon: Icon }, index) => (
                                    <li key={id}>
                                        <button
                                            type="button"
                                            aria-current={step === index ? 'step' : undefined}
                                            aria-controls={id}
                                            onClick={() => goTo(index)}
                                            className={cn(
                                                'flex w-full flex-col items-center gap-2 rounded-xl px-1 pb-1 text-center text-[10px] font-bold uppercase tracking-wide transition-colors sm:text-xs',
                                                step === index ? 'text-neutral-900' : 'text-neutral-500 hover:text-neutral-900',
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'grid size-10 place-items-center rounded-xl border transition-colors',
                                                    step === index
                                                        ? 'border-neutral-900 bg-neutral-900 text-neutral-50 shadow-sm'
                                                        : 'border-neutral-200 bg-surface',
                                                )}
                                            >
                                                <Icon className="size-5" aria-hidden="true" />
                                            </span>
                                            {label}
                                        </button>
                                    </li>
                                ))}
                            </ol>
                        </nav>

                        {draft.error && (
                            <p role="alert" className="text-sm text-red-700">
                                Draf belum tersimpan. {draft.error}
                            </p>
                        )}
                        <Card id="section-anamnesis" hidden={step !== 0}>
                            <CardHeader className="flex flex-wrap items-center justify-between gap-3 space-y-0">
                                <div>
                                    <CardTitle>Catatan Klinis (SOAP)</CardTitle>
                                    <CardDescription>Catat hasil pemeriksaan gigi dan mulut.</CardDescription>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="grid min-w-0 items-start gap-5 md:grid-cols-2 [&_textarea]:min-h-32">
                                    <Field error={examForm.errors.anamnesis} htmlFor="dental-anamnesis" label="Subjektif (S)" required>
                                        <Textarea
                                            id="dental-anamnesis"
                                            rows={5}
                                            maxLength={10000}
                                            placeholder="Keluhan utama dan riwayat yang relevan"
                                            value={examForm.data.anamnesis}
                                            onChange={(event) => examForm.setData('anamnesis', event.target.value)}
                                        />
                                    </Field>
                                    <Field error={examForm.errors.pemeriksaan_fisik} htmlFor="dental-objective" label="Objektif (O)">
                                        <Textarea
                                            id="dental-objective"
                                            rows={5}
                                            maxLength={10000}
                                            placeholder="Temuan pemeriksaan dokter pada gigi, jaringan mulut, dan ekstraoral"
                                            value={
                                                counselingOnly
                                                    ? examForm.data.clinical_assessment.encounter_scope.observation
                                                    : examForm.data.pemeriksaan_fisik
                                            }
                                            onChange={(event) =>
                                                counselingOnly
                                                    ? examForm.setData('clinical_assessment', {
                                                          encounter_scope: {
                                                              ...examForm.data.clinical_assessment.encounter_scope,
                                                              observation: event.target.value,
                                                          },
                                                      })
                                                    : examForm.setData('pemeriksaan_fisik', event.target.value)
                                            }
                                        />
                                    </Field>
                                    <Field error={examForm.errors.diagnosis_banding} htmlFor="dental-assessment" label="Asesmen (A)">
                                        <Textarea
                                            id="dental-assessment"
                                            rows={5}
                                            maxLength={5000}
                                            placeholder="Penilaian klinis dan pertimbangan diagnosis"
                                            value={examForm.data.diagnosis_banding}
                                            onChange={(event) => examForm.setData('diagnosis_banding', event.target.value)}
                                        />
                                    </Field>
                                    <Field error={examForm.errors.catatan} htmlFor="dental-notes" label="Rencana (P)">
                                        <Textarea
                                            id="dental-notes"
                                            rows={5}
                                            maxLength={5000}
                                            placeholder="Rencana perawatan, terapi, edukasi, dan tindak lanjut"
                                            value={examForm.data.catatan}
                                            onChange={(event) => examForm.setData('catatan', event.target.value)}
                                        />
                                    </Field>
                                </div>
                                <section
                                    id="section-diagnosa"
                                    tabIndex={-1}
                                    className="scroll-mt-28 space-y-3 border-t border-neutral-200 pt-5 outline-none"
                                >
                                    <h3 className="text-sm font-semibold">Diagnosis</h3>
                                    <DentalQuickDiagnosis
                                        allowedTeeth={dentalOptions.teeth}
                                        onPendingChange={setDiagnosisPending}
                                        allowManualCoding={workflow.gigi_allow_manual_coding !== false}
                                        catalogDiagnoses={dentalOptions.catalog?.diagnoses ?? []}
                                        editable={editable}
                                        recordedDiagnoses={visit.diagnoses}
                                        visitId={visit.id}
                                    />
                                </section>
                                {Object.values(examForm.errors).length > 0 && (
                                    <p role="alert" className="text-sm text-red-700">
                                        {Object.values(examForm.errors).join(' ')}
                                    </p>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="scroll-mt-32" id="section-odontogram" hidden={step !== 1}>
                            <CardHeader>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0 space-y-1">
                                        <CardTitle>Peta Gigi</CardTitle>
                                        <CardDescription>
                                            Catat kondisi per permukaan atau pilih satu/beberapa elemen untuk tindakan. Cakupan tindakan (umum, rahang, kuadran, atau elemen gigi) diatur pada langkah Tindakan &amp; Obat.
                                        </CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="space-y-5">
                                    <div role="group" aria-label="Mode odontogram" className="flex flex-wrap items-center gap-2">
                                        <Button
                                            size="sm"
                                            type="button"
                                            variant={!toothSelectionMode ? 'default' : 'secondary'}
                                            aria-pressed={!toothSelectionMode}
                                            onClick={() => setToothSelectionMode(false)}
                                        >
                                            Catat kondisi
                                        </Button>
                                        <Button
                                            size="sm"
                                            type="button"
                                            variant={toothSelectionMode ? 'default' : 'secondary'}
                                            aria-pressed={toothSelectionMode}
                                            onClick={() => setToothSelectionMode(true)}
                                        >
                                            Pilih elemen tindakan ({procedureTeeth.length})
                                        </Button>
                                    </div>
                                    {procedureTeeth.length > 0 && (
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-sm text-neutral-600">Elemen untuk tindakan: {procedureTeeth.join(', ')}</p>
                                            <Button type="button" size="sm" variant="ghost" onClick={() => setProcedureTeeth([])}>
                                                Kosongkan pilihan
                                            </Button>
                                        </div>
                                    )}
                                    <DentalSurfaceChart
                                        findings={odontogram}
                                        findingLabels={dentalOptions.findings}
                                        surfaceLabels={dentalOptions.surfaces}
                                        selectedTooth={selectedTooth}
                                        selectionMode={toothSelectionMode}
                                        selectedTeeth={procedureTeeth}
                                        onToggleTooth={(tooth) =>
                                            setProcedureTeeth((teeth) =>
                                                teeth.includes(tooth) ? teeth.filter((item) => item !== tooth) : [...teeth, tooth],
                                            )
                                        }
                                        disabled={!editable || findingSaving}
                                        onSelect={(tooth, surface) => {
                                            if (findingPending) {
                                                setFindingDialogOpen(true);
                                                return;
                                            }
                                            const recorded =
                                                odontogram.find((item) => item.toothFdi === tooth && item.surface === surface) ??
                                                odontogram.find((item) => item.toothFdi === tooth && item.surface === 'W');
                                            selectTooth(tooth, recorded);
                                            setFindingSurfaces([recorded?.surface ?? surface]);
                                            setFindingDialogOpen(true);
                                        }}
                                    />
                                    <div className="space-y-4">
                                        {editable && (
                                            <Dialog open={findingDialogOpen} onOpenChange={setFindingDialogOpen}>
                                                <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                                                    <DialogHeader>
                                                        <DialogTitle>
                                                            Kondisi gigi {selectedTooth} ·{' '}
                                                            {effectiveSurfaces
                                                                .map((surface) => toothSurfaceLabel(selectedTooth, surface))
                                                                .join(' · ')}
                                                        </DialogTitle>
                                                        <DialogDescription>Pilih kondisi pada permukaan gigi yang diperiksa.</DialogDescription>
                                                    </DialogHeader>
                                                    <form className="space-y-4" onSubmit={saveOdontogramFinding}>
                                                        {Object.values(findingErrors).length > 0 && (
                                                            <p role="alert" className="text-sm text-red-700">
                                                                {Object.values(findingErrors).join(' ')}
                                                            </p>
                                                        )}
                                                        {findingPending && (
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <Badge variant="warning">Draf temuan · belum ditambahkan</Badge>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="secondary"
                                                                    disabled={findingSaving}
                                                                    onClick={() => {
                                                                        setFindingNotes('');
                                                                        setFindingDetails({});
                                                                        setFindingSurfaces(['W']);
                                                                        setFindingCode('caries');
                                                                        setFindingPending(false);
                                                                        setFindingErrors({});
                                                                    }}
                                                                >
                                                                    Batalkan isian temuan
                                                                </Button>
                                                            </div>
                                                        )}
                                                        {[false, true].map((whole) => {
                                                            const choices = Object.entries(dentalOptions.findings).filter(
                                                                ([code]) => Boolean(dentalOptions.wholeToothFindings?.includes(code)) === whole,
                                                            );
                                                            const options = (
                                                                <div
                                                                    role="radiogroup"
                                                                    aria-label={whole ? 'Kondisi seluruh gigi' : 'Kondisi permukaan gigi'}
                                                                    className="grid gap-2 sm:grid-cols-2"
                                                                >
                                                                    {choices.map(([code, label]) => (
                                                                        <button
                                                                            key={code}
                                                                            type="button"
                                                                            role="radio"
                                                                            aria-checked={findingCode === code}
                                                                            disabled={findingSaving}
                                                                            className={cn(
                                                                                'flex items-center gap-2 rounded-lg border border-transparent px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500',
                                                                                findingCode === code
                                                                                    ? 'border-neutral-500 bg-neutral-900 text-neutral-50 dark:bg-neutral-800'
                                                                                    : 'bg-neutral-50 text-neutral-800 hover:border-neutral-300 hover:bg-neutral-100 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800',
                                                                            )}
                                                                            onClick={() => {
                                                                                setFindingCode(code);
                                                                                setFindingDetails({});
                                                                                setFindingPending(true);
                                                                            }}
                                                                        >
                                                                            <span
                                                                                className="size-3 shrink-0 rounded-full border border-neutral-300"
                                                                                style={{ backgroundColor: findingColors[code] ?? '#a78bfa' }}
                                                                            />
                                                                            {label}
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            );
                                                            return whole ? (
                                                                <details
                                                                    key="whole"
                                                                    open={dentalOptions.wholeToothFindings?.includes(findingCode)}
                                                                    className="group/disclosure space-y-3"
                                                                >
                                                                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                                                                        <span>Kondisi seluruh gigi</span>
                                                                        {disclosureToggle}
                                                                    </summary>
                                                                    {options}
                                                                </details>
                                                            ) : (
                                                                <div key="surface">{options}</div>
                                                            );
                                                        })}
                                                        {selectedTooth && !(dentalOptions.wholeToothFindings ?? []).includes(findingCode) && (
                                                            <DentalClinicalControls
                                                                mode="surface"
                                                                details={findingDetails}
                                                                disabled={!editable || findingSaving}
                                                                finding={findingCode}
                                                                onChange={(details) => {
                                                                    setFindingDetails(details);
                                                                    setFindingPending(true);
                                                                }}
                                                                onSurface={(surface) => {
                                                                    const nextSurfaces =
                                                                        surface === 'W'
                                                                            ? ['W']
                                                                            : findingSurfaces.includes(surface)
                                                                              ? findingSurfaces.filter((s) => s !== surface)
                                                                              : [...findingSurfaces.filter((s) => s !== 'W'), surface];
                                                                    setFindingSurfaces(nextSurfaces.length > 0 ? nextSurfaces : ['W']);
                                                                    setFindingPending(true);
                                                                }}
                                                                selectedSurfaces={effectiveSurfaces}
                                                                surface={findingSurfaces[0] ?? 'W'}
                                                                tooth={selectedTooth}
                                                            />
                                                        )}

                                                        {[
                                                            'caries',
                                                            'restored',
                                                            'temporary_restoration',
                                                            'crown',
                                                            'bridge_pontic',
                                                            'bridge_abutment',
                                                            'root_canal',
                                                            'non_vital',
                                                            'partial_erupted',
                                                            'impacted',
                                                            'malposition',
                                                            'anomaly',
                                                            'removable_denture',
                                                        ].includes(findingCode) && (
                                                            <details
                                                                className="group/disclosure space-y-3"
                                                                open={findingCode === 'caries' && workflow.gigi_caries_details_required === true}
                                                            >
                                                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                                                                    <span>
                                                                        Rincian kondisi{' '}
                                                                        {findingCode === 'caries' && workflow.gigi_caries_details_required
                                                                            ? '(diperlukan sebelum finalisasi)'
                                                                            : ''}
                                                                    </span>
                                                                    {disclosureToggle}
                                                                </summary>
                                                                <div className="grid gap-3 sm:grid-cols-2">
                                                                    {(findingCode === 'caries'
                                                                        ? [
                                                                              'site',
                                                                              'activity',
                                                                              'icdas',
                                                                              'depth',
                                                                              ...(findingDetails.site === 'root' ? ['root_severity'] : []),
                                                                              'pulpal',
                                                                              'periapical',
                                                                              'black_class',
                                                                          ]
                                                                        : ((
                                                                              {
                                                                                  restored: ['material', 'restoration_state'],
                                                                                  temporary_restoration: ['material'],
                                                                                  crown: ['material', 'prosthesis'],
                                                                                  bridge_pontic: ['material', 'prosthesis'],
                                                                                  bridge_abutment: ['material', 'prosthesis'],
                                                                                  root_canal: ['endodontic'],
                                                                                  non_vital: ['endodontic'],
                                                                                  partial_erupted: ['eruption'],
                                                                                  impacted: ['eruption'],
                                                                                  malposition: ['position'],
                                                                                  anomaly: ['morphology'],
                                                                                  removable_denture: ['prosthesis', 'material', 'prosthesis_region'],
                                                                              } as Record<string, string[]>
                                                                          )[findingCode] ?? [])
                                                                    ).map(
                                                                        (key) =>
                                                                            dentalOptions.detailOptions?.[key] && (
                                                                                <Field
                                                                                    key={key}
                                                                                    htmlFor={`odo-detail-${key}`}
                                                                                    label={
                                                                                        (
                                                                                            {
                                                                                                site: 'Jenis / lokasi lesi',
                                                                                                activity: 'Aktivitas lesi',
                                                                                                icdas: 'ICDAS',
                                                                                                depth: 'Kedalaman',
                                                                                                root_severity: 'Kavitas lesi akar',
                                                                                                pulpal: 'Kondisi pulpa',
                                                                                                periapical: 'Kondisi apikal',
                                                                                                black_class: 'Kelas Black',
                                                                                                material: 'Bahan',
                                                                                                restoration_state: 'Status restorasi',
                                                                                                prosthesis: 'Prostesis',
                                                                                                prosthesis_region: 'Rahang prostesis',
                                                                                                endodontic: 'Status endodontik',
                                                                                                eruption: 'Status erupsi',
                                                                                                position: 'Posisi',
                                                                                                morphology: 'Bentuk gigi',
                                                                                            } as Record<string, string>
                                                                                        )[key]
                                                                                    }
                                                                                >
                                                                                    <Select
                                                                                        id={`odo-detail-${key}`}
                                                                                        value={findingDetails[key] ?? ''}
                                                                                        onChange={(event) => {
                                                                                            setFindingDetails((data) => ({
                                                                                                ...data,
                                                                                                [key]: event.target.value,
                                                                                            }));
                                                                                            setFindingPending(true);
                                                                                        }}
                                                                                    >
                                                                                        <option value="">Belum dinilai</option>
                                                                                        {Object.entries(dentalOptions.detailOptions[key]).map(
                                                                                            ([value, label]) => (
                                                                                                <option key={value} value={value}>
                                                                                                    {label}
                                                                                                </option>
                                                                                            ),
                                                                                        )}
                                                                                    </Select>
                                                                                </Field>
                                                                            ),
                                                                    )}
                                                                </div>
                                                            </details>
                                                        )}
                                                        <details
                                                            className="group/disclosure space-y-3"
                                                            hidden={[
                                                                'implant',
                                                                'bridge_pontic',
                                                                'removable_denture',
                                                                'missing',
                                                                'extracted',
                                                                'unerupted',
                                                            ].includes(findingCode)}
                                                        >
                                                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                                                                <span>Tes klinis</span>
                                                                {disclosureToggle}
                                                            </summary>
                                                            <DentalClinicalControls
                                                                mode="tests"
                                                                tooth={selectedTooth}
                                                                surface={findingSurfaces[0] ?? 'W'}
                                                                finding={findingCode}
                                                                details={findingDetails}
                                                                disabled={findingSaving}
                                                                onSurface={() => undefined}
                                                                onChange={(details) => {
                                                                    setFindingDetails(details);
                                                                    setFindingPending(true);
                                                                }}
                                                            />
                                                        </details>
                                                        <Field htmlFor="odo-notes" label="Catatan temuan">
                                                            <Input
                                                                disabled={!selectedTooth || findingSaving}
                                                                id="odo-notes"
                                                                maxLength={2000}
                                                                onChange={(event) => {
                                                                    setFindingNotes(event.target.value);
                                                                    setFindingPending(true);
                                                                }}
                                                                placeholder="Keterangan klinis tambahan untuk gigi ini"
                                                                value={findingNotes}
                                                            />
                                                        </Field>

                                                        <div className="flex flex-wrap justify-end gap-2">
                                                            {selectedTooth && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="secondary"
                                                                    onClick={() => goTo(0, 'section-diagnosa')}
                                                                >
                                                                    Ke diagnosis
                                                                </Button>
                                                            )}
                                                            {selectedTooth && (
                                                                <Button type="button" size="sm" variant="secondary" onClick={() => goTo(2)}>
                                                                    Ke tindakan
                                                                </Button>
                                                            )}
                                                            <Button
                                                                disabled={!selectedTooth || findingSaving || draft.saving}
                                                                size="sm"
                                                                type="submit"
                                                            >
                                                                <Plus className="size-4" />
                                                                Simpan temuan
                                                            </Button>
                                                        </div>
                                                    </form>
                                                </DialogContent>
                                            </Dialog>
                                        )}

                                        <section className="space-y-2.5" aria-labelledby="dental-recorded-findings-title">
                                            <h4 className="text-sm font-semibold text-neutral-900" id="dental-recorded-findings-title">
                                                Temuan odontogram tercatat ({odontogram.length})
                                            </h4>
                                            <div className="overflow-hidden rounded-xl border border-neutral-200">
                                                <TableScroll className="overflow-x-auto">
                                                    <Table aria-label="Tabel temuan odontogram" className="min-w-[26rem] table-fixed">
                                                        <TableHeader>
                                                            <TableRow>
                                                                <TableHead className="w-[18%] text-center">Gigi</TableHead>
                                                                <TableHead className="w-[20%] text-center">Permukaan</TableHead>
                                                                <TableHead className="w-[48%] text-left">Temuan &amp; catatan</TableHead>
                                                                <TableHead className="w-[14%] text-center">Aksi</TableHead>
                                                            </TableRow>
                                                        </TableHeader>
                                                        <TableBody>
                                                            {odontogram.length > 0 ? (
                                                                odontogram.map((finding) => (
                                                                    <TableRow key={`${finding.toothFdi}-${finding.surface}-${finding.findingCode}`}>
                                                                        <TableCell className="align-top text-center font-semibold tabular-nums">
                                                                            <Button
                                                                                variant="link"
                                                                                size="sm"
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    selectTooth(finding.toothFdi, finding);
                                                                                    setFindingDialogOpen(true);
                                                                                }}
                                                                                aria-label={`Pilih gigi ${finding.toothFdi}, permukaan ${finding.surface}`}
                                                                            >
                                                                                {finding.toothFdi}
                                                                            </Button>
                                                                        </TableCell>
                                                                        <TableCell className="align-top text-center text-xs">
                                                                            {toothSurfaceLabel(finding.toothFdi, finding.surface)}
                                                                        </TableCell>
                                                                        <TableCell className="align-top whitespace-normal text-left text-xs [overflow-wrap:anywhere]">
                                                                            <p className="font-medium text-neutral-900">
                                                                                {dentalOptions.findings[finding.findingCode] ?? finding.findingCode}
                                                                            </p>
                                                                            {finding.detailSummary && (
                                                                                <p className="mt-1 whitespace-pre-wrap text-neutral-600">
                                                                                    {finding.detailSummary}
                                                                                </p>
                                                                            )}
                                                                            {finding.notes && (
                                                                                <p className="mt-0.5 text-neutral-600">{finding.notes}</p>
                                                                            )}
                                                                        </TableCell>
                                                                        <TableCell className="px-2 align-top text-center">
                                                                            {editable && (
                                                                                <ActionButton
                                                                                    action="delete"
                                                                                    label={`Hapus temuan gigi ${finding.toothFdi}`}
                                                                                    onClick={() =>
                                                                                        confirmReason(
                                                                                            'Batalkan temuan gigi ini? Catatan asli tetap tersimpan.',
                                                                                            (reason) =>
                                                                                                router.delete(
                                                                                                    `/pelayanan/pemeriksaan/${visit.id}/odontogram`,
                                                                                                    {
                                                                                                        data: {
                                                                                                            tooth_fdi: finding.toothFdi,
                                                                                                            surface: finding.surface,
                                                                                                            reason,
                                                                                                        },
                                                                                                        preserveScroll: true,
                                                                                                    },
                                                                                                ),
                                                                                            'Batalkan temuan',
                                                                                            'Alasan pembatalan',
                                                                                            1,
                                                                                        )
                                                                                    }
                                                                                    type="button"
                                                                                />
                                                                            )}
                                                                        </TableCell>
                                                                    </TableRow>
                                                                ))
                                                            ) : (
                                                                <TableRow className="hover:bg-transparent">
                                                                    <TableCell colSpan={4}>
                                                                        <Empty
                                                                            description="Kunjungan scaling atau konsultasi rutin tetap dapat diselesaikan tanpa temuan gigi tunggal."
                                                                            size="compact"
                                                                            title="Belum ada temuan odontogram."
                                                                        />
                                                                    </TableCell>
                                                                </TableRow>
                                                            )}
                                                        </TableBody>
                                                    </Table>
                                                </TableScroll>
                                            </div>
                                        </section>
                                    </div>
                                </div>
                                {(workflow.gigi_ohis || visit.examination?.oralHygieneIndex != null) && (
                                    <div className="max-w-xs">
                                        <Field htmlFor="dental-ohis" label="Skor OHI-S" error={examForm.errors.oral_hygiene_index}>
                                            <Input
                                                id="dental-ohis"
                                                type="number"
                                                min={0}
                                                max={6}
                                                step="0.1"
                                                value={examForm.data.oral_hygiene_index}
                                                onChange={(event) => examForm.setData('oral_hygiene_index', event.target.value)}
                                            />
                                        </Field>
                                    </div>
                                )}
                                <Field htmlFor="dental-odontogram-summary" label="Ringkasan odontogram" error={examForm.errors.ringkasan_odontogram}>
                                    <Textarea
                                        id="dental-odontogram-summary"
                                        disabled={!editable}
                                        rows={2}
                                        maxLength={5000}
                                        value={examForm.data.ringkasan_odontogram}
                                        onChange={(event) => examForm.setData('ringkasan_odontogram', event.target.value)}
                                        placeholder="Ringkasan kondisi gigi dan jaringan penyangga yang relevan"
                                    />
                                </Field>
                            </CardContent>
                        </Card>

                        <section
                            id="section-treatment-medication"
                            hidden={step !== 2}
                            className="min-w-0 scroll-mt-32 space-y-5"
                            aria-label="Tindakan dan obat"
                        >
                            <div className="grid min-w-0 items-stretch gap-5 xl:grid-cols-2">
                                <DentalQuickProcedure
                                    selectedTeeth={procedureTeeth}
                                    findings={odontogram}
                                    findingLabels={dentalOptions.findings}
                                    onPendingChange={setProcedurePending}
                                    catalogProcedures={dentalOptions.catalog?.procedures ?? []}
                                    editable={editable}
                                    inlineConsentEnabled={workflow.gigi_inline_consent !== false}
                                    masterTreatments={treatments}
                                    onOpenConsent={openProcedureConsent}
                                    procedureSearchUrl={procedureSearchUrl}
                                    recordedProcedures={visit.treatments}
                                    serviceCode={visit.serviceCode}
                                    visitId={visit.id}
                                />

                                <Card className="scroll-mt-32" id="section-resep">
                                    <CardHeader>
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div className="flex items-start gap-3">
                                                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                                                    <Pill aria-hidden="true" className="size-5" />
                                                </span>
                                                <div className="min-w-0 space-y-1">
                                                    <CardTitle>Resep obat</CardTitle>
                                                    <CardDescription>Tambahkan terapi obat minum klinik atau resep luar.</CardDescription>
                                                </div>
                                            </div>
                                            <Badge variant={visit.prescription.items.length > 0 ? 'complete' : 'secondary'}>
                                                {visit.prescription.items.length} item obat
                                            </Badge>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        {editable && (
                                            <form className="space-y-4" onSubmit={submitPrescription}>
                                                <div className="flex items-center gap-2">
                                                    <Button
                                                        onClick={() => setShowExternalPrescription(false)}
                                                        size="sm"
                                                        type="button"
                                                        variant={!showExternalPrescription ? 'default' : 'secondary'}
                                                    >
                                                        Resep klinik
                                                    </Button>
                                                    <Button
                                                        onClick={() => setShowExternalPrescription(true)}
                                                        size="sm"
                                                        type="button"
                                                        variant={showExternalPrescription ? 'default' : 'secondary'}
                                                    >
                                                        Resep luar
                                                    </Button>
                                                </div>

                                                <div className="grid gap-3 sm:grid-cols-2">
                                                    {!showExternalPrescription ? (
                                                        <div className="sm:col-span-2">
                                                            <Field
                                                                error={rxForm.errors.obat_id}
                                                                htmlFor="dental-rx-med"
                                                                label="Pilih obat klinik"
                                                                required
                                                            >
                                                                <SearchSelect
                                                                    id="dental-rx-med"
                                                                    onChange={(value) => rxForm.setData('obat_id', value)}
                                                                    options={medicines.map((med) => ({
                                                                        value: String(med.id),
                                                                        label: `${med.name} (stok ${med.stock} ${med.unit ?? ''})`,
                                                                    }))}
                                                                    placeholder="Cari obat (mis. Amoxicillin, Asam Mefenamat)…"
                                                                    value={String(rxForm.data.obat_id)}
                                                                />
                                                            </Field>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="sm:col-span-2">
                                                                <Field
                                                                    error={rxForm.errors.nama_obat}
                                                                    htmlFor="dental-rx-ext"
                                                                    label="Nama obat luar"
                                                                    required
                                                                >
                                                                    <Input
                                                                        id="dental-rx-ext"
                                                                        onChange={(event) => rxForm.setData('nama_obat', event.target.value)}
                                                                        placeholder="Nama obat & kekuatan"
                                                                        value={rxForm.data.nama_obat}
                                                                    />
                                                                </Field>
                                                            </div>
                                                            <div className="min-w-0">
                                                                <Field error={rxForm.errors.satuan} htmlFor="dental-rx-unit" label="Satuan">
                                                                    <Input
                                                                        id="dental-rx-unit"
                                                                        onChange={(event) => rxForm.setData('satuan', event.target.value)}
                                                                        placeholder="Tablet / Botol"
                                                                        value={rxForm.data.satuan}
                                                                    />
                                                                </Field>
                                                            </div>
                                                        </>
                                                    )}

                                                    <div className="min-w-0">
                                                        <Field error={rxForm.errors.jumlah} htmlFor="dental-rx-qty" label="Jumlah" required>
                                                            {!showExternalPrescription && selectedMedicine ? (
                                                                <MedicineQuantity
                                                                    id="dental-rx-qty"
                                                                    maximum={selectedMedicine.stock}
                                                                    onChange={(val) => rxForm.setData('jumlah', Number(val) || 1)}
                                                                    quantities={selectedMedicine.quantityChoices}
                                                                    unit={selectedMedicine.unit}
                                                                    value={String(rxForm.data.jumlah)}
                                                                />
                                                            ) : (
                                                                <Input
                                                                    id="dental-rx-qty"
                                                                    min={showExternalPrescription ? 0.01 : 1}
                                                                    step={showExternalPrescription ? 0.01 : 1}
                                                                    onChange={(event) =>
                                                                        rxForm.setData(
                                                                            'jumlah',
                                                                            Math.max(
                                                                                showExternalPrescription ? 0.01 : 1,
                                                                                Number(event.target.value) || 1,
                                                                            ),
                                                                        )
                                                                    }
                                                                    type="number"
                                                                    value={rxForm.data.jumlah}
                                                                />
                                                            )}
                                                        </Field>
                                                    </div>

                                                    <div className="sm:col-span-2">
                                                        <Field
                                                            error={rxForm.errors.aturan_pakai}
                                                            htmlFor="dental-rx-signa"
                                                            label="Aturan pakai (Signa)"
                                                            required
                                                        >
                                                            <Input
                                                                id="dental-rx-signa"
                                                                onChange={(event) => rxForm.setData('aturan_pakai', event.target.value)}
                                                                placeholder="Contoh: 3 x 1 tablet sesudah makan"
                                                                value={rxForm.data.aturan_pakai}
                                                            />
                                                        </Field>
                                                    </div>
                                                </div>

                                                {(matchedPrescriptionAllergy || rxForm.errors.allergy_override_reason) && (
                                                    <Alert variant="destructive">
                                                        <AlertTitle>Peringatan alergi obat</AlertTitle>
                                                        <AlertDescription>
                                                            Kecocokan dengan riwayat alergi: {matchedPrescriptionAllergy ?? 'riwayat tercatat'}.
                                                            Tinjau pilihan obat sebelum melanjutkan.
                                                        </AlertDescription>
                                                        <Field
                                                            htmlFor="dental-rx-allergy-reason"
                                                            label="Pertimbangan klinis jika tetap diresepkan"
                                                            required
                                                            error={rxForm.errors.allergy_override_reason}
                                                        >
                                                            <Textarea
                                                                id="dental-rx-allergy-reason"
                                                                minLength={10}
                                                                maxLength={2000}
                                                                required
                                                                value={rxForm.data.allergy_override_reason}
                                                                onChange={(event) => rxForm.setData('allergy_override_reason', event.target.value)}
                                                            />
                                                        </Field>
                                                    </Alert>
                                                )}
                                                <div className="flex flex-wrap justify-end gap-2">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="secondary"
                                                        disabled={rxForm.processing}
                                                        onClick={() => rxForm.reset()}
                                                    >
                                                        Batal
                                                    </Button>
                                                    <Button
                                                        disabled={
                                                            rxForm.processing ||
                                                            !rxForm.data.aturan_pakai.trim() ||
                                                            Boolean(
                                                                matchedPrescriptionAllergy && rxForm.data.allergy_override_reason.trim().length < 10,
                                                            ) ||
                                                            (!showExternalPrescription && !rxForm.data.obat_id) ||
                                                            (showExternalPrescription && !rxForm.data.nama_obat.trim())
                                                        }
                                                        size="sm"
                                                        type="submit"
                                                    >
                                                        <Plus className="size-4" />
                                                        {rxForm.processing ? 'Menambah…' : 'Tambah ke resep'}
                                                    </Button>
                                                </div>
                                            </form>
                                        )}

                                        <section className="space-y-3 border-t border-neutral-200 pt-4">
                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <h4 className="text-sm font-semibold text-neutral-900">Resep tercatat</h4>
                                                {visit.prescription.printUrl && <Button asChild size="sm" variant="secondary"><Link href={visit.prescription.printUrl}><FileText className="size-4" />Cetak resep</Link></Button>}
                                            </div>
                                            <ul aria-label="Obat tercatat" className="space-y-3">
                                                {' '}
                                                {visit.prescription.items.length > 0 ? (
                                                    visit.prescription.items.map((item) => (
                                                        <li
                                                            key={item.id}
                                                            className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-lg border border-neutral-200 p-4 text-sm"
                                                        >
                                                            <div className="min-w-0 font-medium">{item.name}</div>
                                                            <div className="min-w-0">
                                                                <Badge variant="secondary">{item.external ? 'Resep luar' : 'Klinik'}</Badge>
                                                            </div>
                                                            <dl className="min-w-0 space-y-2">
                                                                <div><dt className="text-xs text-neutral-500">Jumlah</dt><dd>{item.quantity} {item.unit ?? ''}</dd></div>
                                                                <div><dt className="text-xs text-neutral-500">Aturan pakai</dt><dd className="whitespace-pre-wrap break-words">{item.instructions || 'Belum dicatat'}</dd></div>
                                                            </dl>
                                                            <div className="justify-self-end">
                                                                {editable && (
                                                                    <ActionButton
                                                                        action="delete"
                                                                        label={`Hapus obat ${item.name}`}
                                                                        onClick={() =>
                                                                            confirmReason(
                                                                                `Batalkan resep ${item.name}? Catatan asli tetap tersimpan.`,
                                                                                (reason) =>
                                                                                    router.delete(`/pelayanan/pemeriksaan/resep/${item.id}`, {
                                                                                        data: { reason },
                                                                                        preserveScroll: true,
                                                                                    }),
                                                                                'Batalkan resep',
                                                                                'Alasan pembatalan',
                                                                                1,
                                                                            )
                                                                        }
                                                                        type="button"
                                                                    />
                                                                )}
                                                            </div>
                                                        </li>
                                                    ))
                                                ) : (
                                                    <li>
                                                        <div className="min-w-0">
                                                            <p className="py-3 text-sm text-neutral-500">Belum ada obat dalam resep.</p>
                                                        </div>
                                                    </li>
                                                )}
                                            </ul>
                                        </section>
                                    </CardContent>
                                </Card>
                            </div>
                        </section>

                        <section id="section-confirmation" hidden={step !== 3} className="space-y-5 rounded-xl border border-neutral-200 bg-surface p-5 sm:p-6">
                            <div className="space-y-1">
                                <h2 className="text-lg font-semibold">Konfirmasi &amp; Simpan</h2>
                                <p className="text-sm text-neutral-500">Tinjau kelengkapan pemeriksaan sebelum mengesahkan catatan klinis.</p>
                            </div>
                            <section aria-labelledby="dental-followup-heading" className="space-y-4 rounded-xl border border-neutral-200 bg-surface p-4">
                                <h3 id="dental-followup-heading" className="text-sm font-semibold">
                                    Tindak lanjut perawatan
                                </h3>
                                <div className="grid gap-4 border-t border-neutral-200 pt-4">
                                    <div className="space-y-2">
                                        <span id="dental-followup-label" className="text-sm font-medium text-neutral-900">
                                            Pilihan tindak lanjut
                                        </span>
                                        <div role="group" aria-labelledby="dental-followup-label" className="flex flex-wrap gap-2">
                                            {(
                                                dentalOptions.catalog?.follow_up_options ?? [
                                                    { code: 'selesai', label: 'Selesai' },
                                                    { code: 'kontrol', label: 'Kontrol / Lanjutan' },
                                                    { code: 'rujuk_foto', label: 'Rujuk Foto' },
                                                ]
                                            ).map((opt) => {
                                                const active = examForm.data.dental_follow_up === opt.code;
                                                return (
                                                    <Button
                                                        key={opt.code}
                                                        aria-pressed={active}
                                                        disabled={!editable}
                                                        onClick={() =>
                                                            examForm.setData((data) => ({
                                                                ...data,
                                                                dental_follow_up: opt.code,
                                                                dental_follow_up_notes:
                                                                    data.dental_follow_up === opt.code ? data.dental_follow_up_notes : '',
                                                                kontrol_berikutnya: opt.code === 'kontrol' ? data.kontrol_berikutnya : '',
                                                            }))
                                                        }
                                                        type="button"
                                                        variant={active ? 'default' : 'secondary'}
                                                        className="h-auto min-h-10 flex-1 whitespace-normal px-3 py-2"
                                                    >
                                                        {active && <CheckCircle2 className="size-4" />}
                                                        {opt.label}
                                                    </Button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {examForm.data.dental_follow_up !== 'selesai' && (
                                        <div className="grid gap-4 md:grid-cols-2">
                                            {examForm.data.dental_follow_up === 'kontrol' && (
                                                <Field
                                                    error={examForm.errors.kontrol_berikutnya}
                                                    htmlFor="dental-control-date"
                                                    label="Tanggal kontrol / lanjutan"
                                                >
                                                    <DatePicker
                                                        disabled={!editable}
                                                        id="dental-control-date"
                                                        min={today}
                                                        onChange={(event) => examForm.setData('kontrol_berikutnya', event.target.value)}
                                                        value={examForm.data.kontrol_berikutnya}
                                                    />
                                                </Field>
                                            )}
                                            <Field
                                                error={examForm.errors.dental_follow_up_notes}
                                                htmlFor="dental-followup-notes"
                                                className={examForm.data.dental_follow_up === 'rujuk_foto' ? 'md:col-span-2' : undefined}
                                                label={
                                                    examForm.data.dental_follow_up === 'rujuk_foto'
                                                        ? 'Jenis foto & catatan rujukan'
                                                        : 'Rencana perawatan lanjutan'
                                                }
                                            >
                                                <Input
                                                    disabled={!editable}
                                                    id="dental-followup-notes"
                                                    maxLength={2000}
                                                    onChange={(event) => examForm.setData('dental_follow_up_notes', event.target.value)}
                                                    placeholder={
                                                        examForm.data.dental_follow_up === 'rujuk_foto'
                                                            ? 'Contoh: Foto panoramik / periapikal gigi 38'
                                                            : 'Contoh: Evaluasi tambalan / pengisian saluran akar'
                                                    }
                                                    value={examForm.data.dental_follow_up_notes}
                                                />
                                            </Field>
                                        </div>
                                    )}
                                </div>
                            </section>
                            {Boolean(visit.cancelledDraftEntries?.length) && (
                                <details className="group/disclosure rounded-xl bg-neutral-50/60 p-4 text-sm">
                                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                                        <span>Riwayat pembatalan entri draf ({visit.cancelledDraftEntries?.length})</span>
                                        {disclosureToggle}
                                    </summary>
                                    <ul className="mt-3 space-y-3">
                                        {visit.cancelledDraftEntries?.map((entry) => (
                                            <li key={entry.id} className="border-t border-neutral-200 pt-3">
                                                <p className="font-medium">{entry.label}</p>
                                                {entry.details && <p className="text-neutral-600">{entry.details}</p>}
                                                <p>Alasan: {entry.reason}</p>
                                                <p className="text-xs text-neutral-500">{entry.at}</p>
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            )}
                            {pendingEntry && (
                                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                                    <span>Lengkapi atau batalkan isian yang belum ditambahkan.</span>
                                    {diagnosisPending && (
                                        <Button size="sm" variant="secondary" onClick={() => goTo(0, 'section-diagnosa')}>
                                            Diagnosis
                                        </Button>
                                    )}
                                    {findingPending && (
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={() => {
                                                goTo(1);
                                                setFindingDialogOpen(true);
                                            }}
                                        >
                                            Temuan gigi
                                        </Button>
                                    )}
                                    {procedurePending && (
                                        <Button size="sm" variant="secondary" onClick={() => goTo(2)}>
                                            Tindakan
                                        </Button>
                                    )}
                                    {prescriptionPending && (
                                        <Button size="sm" variant="secondary" onClick={() => goTo(2, 'section-resep')}>
                                            Obat
                                        </Button>
                                    )}
                                </div>
                            )}
                            <dl className="grid gap-4 text-sm sm:grid-cols-2">
                                {[
                                    ['Subjektif', examForm.data.anamnesis],
                                    [
                                        'Objektif',
                                        counselingOnly
                                            ? [
                                                  examForm.data.clinical_assessment.encounter_scope.reason,
                                                  examForm.data.clinical_assessment.encounter_scope.observation,
                                              ].join(' · ')
                                            : [examForm.data.pemeriksaan_ekstraoral, examForm.data.pemeriksaan_fisik].filter(Boolean).join(' · '),
                                    ],
                                    [
                                        'Asesmen',
                                        [
                                            examForm.data.diagnosis_banding,
                                            ...visit.diagnoses.map((item) =>
                                                [item.type === 'utama' ? 'Utama' : 'Tambahan', item.code, item.name, item.locationLabel]
                                                    .filter(Boolean)
                                                    .join(' · '),
                                            ),
                                        ]
                                            .filter(Boolean)
                                            .join('\n'),
                                    ],
                                    [
                                        'Rencana dan edukasi',
                                        [
                                            examForm.data.catatan,
                                            examForm.data.edukasi,
                                            { selesai: 'Selesai', kontrol: 'Kontrol', rujuk_foto: 'Rujuk foto' }[examForm.data.dental_follow_up],
                                            examForm.data.kontrol_berikutnya,
                                            examForm.data.dental_follow_up_notes,
                                        ]
                                            .filter(Boolean)
                                            .join('\n'),
                                    ],
                                    [
                                        'Odontogram',
                                        [
                                            examForm.data.ringkasan_odontogram,
                                            ...odontogram.map((item) =>
                                                [
                                                    `Gigi ${item.toothFdi} (${item.surface})`,
                                                    dentalOptions.findings[item.findingCode],
                                                    item.detailSummary,
                                                    item.notes,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · '),
                                            ),
                                        ]
                                            .filter(Boolean)
                                            .join('\n'),
                                    ],
                                    [
                                        'Tindakan',
                                        visit.treatments
                                            .map((item) =>
                                                [
                                                    item.name,
                                                    item.locationLabel,
                                                    `${item.quantity}×`,
                                                    item.executionRole === 'perawat' ? 'Perawat Gigi / TGM' : 'Dokter',
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · '),
                                            )
                                            .join('\n'),
                                    ],
                                    [
                                        'Obat',
                                        visit.prescription.items
                                            .map((item) =>
                                                [
                                                    item.name,
                                                    `${item.quantity} ${item.unit ?? ''}`,
                                                    item.instructions,
                                                    item.external ? 'Resep luar' : 'Farmasi',
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · '),
                                            )
                                            .join('\n'),
                                    ],
                                    ['Dokter pemeriksa', examinerName || auth?.user?.name],
                                ].map(([label, value]) => (
                                    <div key={label} className="min-w-0 border-t border-neutral-200 pt-3">
                                        <dt className="font-semibold">{label}</dt>
                                        <dd className="mt-1 whitespace-pre-wrap text-neutral-600 [overflow-wrap:anywhere]">{value || '—'}</dd>
                                    </div>
                                ))}
                            </dl>
                            <p className="rounded-lg bg-neutral-50 p-3 text-sm">
                                Alur pasien ·{' '}
                                {[
                                    visit.treatments.some((item) => item.executionRole === 'perawat') && 'Tindakan perawat',
                                    visit.prescription.items.some((item) => !item.external) && 'Farmasi',
                                    'Selesai',
                                ]
                                    .filter(Boolean)
                                    .join(' → ')}
                            </p>
                        </section>
                        <footer className="rounded-xl bg-surface p-4 sm:sticky sm:bottom-3 sm:z-10 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={draft.saving || !draft.dirty || findingSaving}
                                    onClick={() => void draft.save()}
                                    type="button"
                                >
                                    <Save className="size-4" /> Simpan draf
                                </Button>
                                <span role="status" className="text-xs text-neutral-600">
                                    {draft.status}
                                    {(diagnosisPending || procedurePending || prescriptionPending) && (
                                        <span className="block text-amber-700">Entri yang belum ditambahkan hanya tersimpan di layar ini.</span>
                                    )}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {step > 0 && (
                                    <Button size="sm" type="button" variant="secondary" onClick={() => goTo(step - 1)}>
                                        <ArrowLeft className="size-4" /> Sebelumnya
                                    </Button>
                                )}
                                {step < STEPS.length - 1 ? (
                                    <Button size="sm" type="button" onClick={() => goTo(step + 1)}>
                                        Lanjut <ArrowRight className="size-4" />
                                    </Button>
                                ) : (
                                    <Button
                                        disabled={draft.dirty || draft.saving || examForm.processing || finalizeForm.processing || findingSaving}
                                        onClick={requestFinish}
                                        type="button"
                                    >
                                        <Check className="size-4" /> Konfirmasi &amp; tandatangani
                                    </Button>
                                )}
                            </div>
                        </footer>
                    </>
                )}
            </div>

            {/* Modal Persetujuan Tindakan Tertulis — sama dengan Poli Umum */}
            <Dialog open={nurseDialogOpen} onOpenChange={setNurseDialogOpen}>
                <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Ringkasan pengkajian perawat gigi</DialogTitle>
                        <DialogDescription>Acuan pengkajian awal untuk pemeriksaan dokter.</DialogDescription>
                    </DialogHeader>
                    {nurseReference}
                    {Boolean(visit.attachments?.length || visit.attachmentArchive?.length) && (
                        <VisitAttachments archive={visit.attachmentArchive} attachments={visit.attachments} disabled />
                    )}
                </DialogContent>
            </Dialog>
            <Dialog
                open={Boolean(consentUrl)}
                onOpenChange={(open) => {
                    if (!open) setConsentUrl(null);
                }}
            >
                <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl" onInteractOutside={(event) => event.preventDefault()}>
                    <DialogHeader>
                        <DialogTitle>Persetujuan tindakan</DialogTitle>
                        <DialogDescription>Tinjau keputusan persetujuan untuk tindakan pada kunjungan ini.</DialogDescription>
                    </DialogHeader>
                    {consentDetails ? (
                        <ProcedureConsent
                            {...consentDetails}
                            onSaved={() => {
                                setConsentUrl(null);
                            }}
                        />
                    ) : consentLoadFailed ? (
                        <p className="text-sm text-red-700" role="alert">
                            Persetujuan gagal dimuat.{' '}
                            <Link className="underline" href={consentUrl ?? ''}>
                                Buka halaman persetujuan
                            </Link>
                        </p>
                    ) : (
                        <ConsentDialogSkeleton label="Memuat persetujuan…" />
                    )}
                </DialogContent>
            </Dialog>

            {/* Modal Finalisasi & Tanda Tangan — sama dengan Poli Umum */}
            <Dialog onOpenChange={setSignatureDialogOpen} open={signatureDialogOpen}>
                <DialogContent className="max-h-[90dvh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Selesaikan pemeriksaan</DialogTitle>
                        <DialogDescription>
                            {signingConfig.usesPin
                                ? 'Tinjau kembali hasil pemeriksaan, lalu masukkan PIN pengesahan klinis pribadi Anda untuk menandatangani.'
                                : 'Tinjau kembali hasil pemeriksaan, lalu masukkan kata sandi akun Anda untuk menandatangani.'}
                        </DialogDescription>
                    </DialogHeader>
                    <fieldset className="min-w-0" disabled={finalizeForm.processing}>
                        <form className="space-y-4" onSubmit={submitFinalize}>
                            <p className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-700">
                                {visit.treatments.some((item) => item.executionRole === 'perawat')
                                    ? visit.prescription.items.some((item) => !item.external)
                                        ? 'Pasien diteruskan ke Perawat Gigi / TGM untuk tindakan, kemudian ke farmasi, lalu selesai.'
                                        : 'Pasien diteruskan ke Perawat Gigi / TGM untuk tindakan, kemudian kunjungan selesai tanpa farmasi.'
                                    : visit.prescription.items.some((item) => !item.external)
                                      ? 'Pasien diteruskan ke farmasi untuk resep klinik.'
                                      : visit.prescription.items.some((item) => item.external)
                                        ? 'Kunjungan selesai setelah ditandatangani. Resep luar ditebus di luar klinik.'
                                        : 'Kunjungan selesai setelah ditandatangani tanpa resep obat.'}
                            </p>

                            {pendingConsentProcedures.length > 0 && (
                                <Alert dismissible={false} variant="default">
                                    <AlertTriangle className="size-4" />
                                    <AlertTitle>Tindakan perlu persetujuan</AlertTitle>
                                    <AlertDescription className="space-y-2">
                                        <p>Konfirmasi persetujuan tindakan berikut sebelum menandatangani:</p>
                                        <div className="flex flex-wrap gap-2">
                                            {pendingConsentProcedures.map((item) => (
                                                <Button
                                                    key={item.id}
                                                    onClick={() => {
                                                        if (item.consent?.url) {
                                                            setSignatureDialogOpen(false);
                                                            openProcedureConsent(item.consent.url);
                                                        }
                                                    }}
                                                    size="sm"
                                                    type="button"
                                                    variant="secondary"
                                                >
                                                    {item.name}
                                                </Button>
                                            ))}
                                        </div>
                                    </AlertDescription>
                                </Alert>
                            )}

                            {Object.keys(finalizeForm.errors).length > 0 && (
                                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
                                    <ul className="list-inside list-disc space-y-1">
                                        {Object.entries(finalizeForm.errors).map(([key, msg]) => (
                                            <li key={key}>{msg}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <div className="space-y-2.5 text-sm">
                                {assistanceReview && (
                                    <label className="flex items-start gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 leading-6">
                                        <Checkbox
                                            checked={finalizeForm.data.review_admin_assistance}
                                            onCheckedChange={(checked) => finalizeForm.setData('review_admin_assistance', checked === true)}
                                        />
                                        <span>
                                            Saya telah meninjau draf bantuan {assistanceReview.operator ?? 'admin'} dan bertanggung jawab atas hasil
                                            pemeriksaan ini.
                                        </span>
                                    </label>
                                )}
                                <label className="flex items-start gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 leading-6">
                                    <Checkbox
                                        checked={finalizeForm.data.review_final_plan}
                                        className="mt-1"
                                        onCheckedChange={(checked) => finalizeForm.setData('review_final_plan', checked === true)}
                                        required
                                    />
                                    <span>Saya telah meninjau diagnosis, edukasi, dan rencana tindak lanjut perawatan.</span>
                                </label>
                                <label className="flex items-start gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 leading-6">
                                    <Checkbox
                                        checked={finalizeForm.data.review_dental_assessment}
                                        className="mt-1"
                                        onCheckedChange={(checked) => finalizeForm.setData('review_dental_assessment', checked === true)}
                                        required
                                    />
                                    <span>Saya telah meninjau pengkajian awal Perawat Gigi / TGM serta hasil pemeriksaan klinis gigi.</span>
                                </label>
                                {doctorProceduresCount > 0 && (
                                    <label className="flex items-start gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 leading-6">
                                        <Checkbox
                                            checked={finalizeForm.data.review_performed_procedures}
                                            className="mt-1"
                                            onCheckedChange={(checked) => finalizeForm.setData('review_performed_procedures', checked === true)}
                                            required
                                        />
                                        <span>
                                            Saya mengonfirmasi seluruh tindakan dokter yang tercatat ({doctorProceduresCount}) telah benar-benar
                                            dilakukan.
                                        </span>
                                    </label>
                                )}
                            </div>

                            {visit.dentalEscalationRequired && (
                                <div className="grid gap-3">
                                    <Field
                                        error={finalizeForm.errors.dental_escalation_decision}
                                        htmlFor="dental-esc-decision"
                                        label="Keputusan dokter gigi penanggung jawab"
                                        required
                                    >
                                        <Select
                                            id="dental-esc-decision"
                                            onChange={(event) => finalizeForm.setData('dental_escalation_decision', event.target.value)}
                                            required
                                            value={finalizeForm.data.dental_escalation_decision}
                                        >
                                            <option value="">Pilih keputusan</option>
                                            <option value="deferred">Tindakan ditunda</option>
                                            <option value="stabilized">Penanganan awal sesuai kemampuan klinik</option>
                                            <option value="referred">Koordinasi penilaian lanjutan atau rujukan</option>
                                            <option value="reassessed">Dinilai ulang dan dapat melanjutkan</option>
                                        </Select>
                                    </Field>
                                    <Field
                                        error={finalizeForm.errors.dental_escalation_note}
                                        htmlFor="dental-esc-note"
                                        label="Temuan, tindakan awal, dan tindak lanjut"
                                        required
                                    >
                                        <Textarea
                                            id="dental-esc-note"
                                            onChange={(event) => finalizeForm.setData('dental_escalation_note', event.target.value)}
                                            placeholder="Catat hasil penilaian ulang dan tindak lanjut"
                                            required
                                            rows={2}
                                            value={finalizeForm.data.dental_escalation_note}
                                        />
                                    </Field>
                                </div>
                            )}

                            <Field
                                error={finalizeForm.errors.signature_password}
                                htmlFor="dental-sign-credential"
                                label={signingConfig.label}
                                required
                            >
                                <Input
                                    autoComplete={signingConfig.autoComplete}
                                    id="dental-sign-credential"
                                    inputMode={signingConfig.usesPin ? 'numeric' : undefined}
                                    onChange={(event) => finalizeForm.setData('signature_password', event.target.value)}
                                    placeholder={signingConfig.placeholder}
                                    required
                                    type="password"
                                    value={finalizeForm.data.signature_password}
                                />
                                <p className="text-xs text-neutral-500">{signingConfig.description}</p>
                            </Field>

                            <div className="flex justify-end gap-2">
                                <Button onClick={() => setSignatureDialogOpen(false)} type="button" variant="secondary">
                                    Batal
                                </Button>
                                <Button disabled={finalizeForm.processing} type="submit">
                                    <Check className="size-4" />
                                    {finalizeForm.processing ? 'Menandatangani…' : 'Tandatangani pemeriksaan'}
                                </Button>
                            </div>
                        </form>
                    </fieldset>
                </DialogContent>
            </Dialog>
        </>
    );
}
