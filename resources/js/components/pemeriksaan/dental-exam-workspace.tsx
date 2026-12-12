import { StatusBadge } from '@/components/dashboard/status-badge';
import { PatientContextBar } from '@/components/kunjungan/patient-context-bar';
import { VisitAttachments, type ClinicalAttachment } from '@/components/kunjungan/visit-attachments';
import { ConsentDialogSkeleton } from '@/components/loading-skeletons';
import { MedicineQuantity } from '@/components/obat-langsung/medicine-quantity';
import { DentalClinicalControls } from '@/components/odontogram/dental-clinical-controls';
import { OdontogramFdi } from '@/components/odontogram/odontogram-fdi';
import { DentalQuickDiagnosis, type DentalCatalogDiagnosis, type RecordedDentalDiagnosis } from '@/components/pemeriksaan/dental-quick-diagnosis';
import { DentalQuickProcedure, type DentalCatalogProcedureMeta, type MasterDentalTreatment, type RecordedDentalProcedure } from '@/components/pemeriksaan/dental-quick-procedure';
import { ActionButton } from '@/components/ui/action-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { confirmAction } from '@/components/ui/confirm-dialog';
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
import { isReportedAllergy } from '@/lib/allergy-status';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';
import { legacyClinicalWorkflow, resolveClinicalWorkflow, type ClinicalWorkflowConfig } from '@/lib/clinical-workflow';
import { handleBackNavigation } from '@/lib/navigation';
import { signingCredentialFieldConfig } from '@/lib/signing-credential';
import { cn } from '@/lib/utils';
import ProcedureConsent, { type ProcedureConsentProps } from '@/pages/pelayanan/pemeriksaan/procedure-consent';
import type { SharedProps } from '@/types';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    CheckCircle2,
    ChevronDown,
    ClipboardCheck,
    Pill,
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
            odontogramSummary?: string | null;
            oralHygieneIndex?: number | null;
            disposition?: string | null;
            dentalFollowUp?: string | null;
            dentalFollowUpNotes?: string | null;
            followUpDate: string | null;
            notes: string | null;
            education: string | null;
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

const NORMAL_EXTRAORAL = 'Wajah simetris, tidak ada pembengkakan, tidak ada nyeri tekan TMJ, KGB tidak teraba membesar.';
const NORMAL_INTRAORAL = 'Mukosa bibir, pipi, lidah, palatum, dan dasar mulut dalam batas normal; tidak tampak lesi akut.';

const ANCHOR_LINKS = [
    { id: 'section-anamnesis', label: 'Anamnesis & klinis' },
    { id: 'section-odontogram', label: 'Odontogram' },
    { id: 'section-diagnosa', label: 'Diagnosis' },
    { id: 'section-tindakan', label: 'Tindakan' },
    { id: 'section-resep', label: 'Resep' },
    { id: 'section-tindak-lanjut', label: 'Tindak lanjut' },
];

function formatBloodPressure(systolic: number | null, diastolic: number | null): string {
    return `${systolic ?? '—'} / ${diastolic ?? '—'} mmHg`;
}

function formatMeasurement(value: number | string | null | undefined, unit: string): string | null {
    return value === null || value === undefined || value === '' ? null : `${value} ${unit}`;
}

export function DentalExamWorkspace({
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
    const editable = visit.status === 'pemeriksaan' && visit.screeningSubmitted && hasStarted && !isFinalized;

    const [dentition, setDentition] = useState<'adult' | 'primary'>(visit.patient.age !== null && visit.patient.age < 12 ? 'primary' : 'adult');
    const [selectedTooth, setSelectedTooth] = useState('');
    const [findingSurfaces, setFindingSurfaces] = useState<string[]>(['W']);
    const [findingCode, setFindingCode] = useState('caries');
    const [findingNotes, setFindingNotes] = useState('');
    const [findingDetails, setFindingDetails] = useState<Record<string, string>>({});
    const [showExternalPrescription, setShowExternalPrescription] = useState(false);
    const [signatureDialogOpen, setSignatureDialogOpen] = useState(false);
    const [consentUrl, setConsentUrl] = useState<string | null>(null);
    const [consentDetails, setConsentDetails] = useState<ProcedureConsentProps | null>(null);
    const [consentLoadFailed, setConsentLoadFailed] = useState(false);
    const [draftStatus, setDraftStatus] = useState('');

    const startForm = useForm({});
    const examForm = useForm({
        anamnesis: visit.examination?.anamnesis ?? visit.examinationFormDefaults.anamnesis ?? visit.screening?.complaint ?? '',
        pemeriksaan_ekstraoral: visit.examination?.extraoralExam ?? visit.examinationFormDefaults.pemeriksaan_ekstraoral ?? '',
        pemeriksaan_fisik: visit.examination?.physicalExam ?? '',
        ringkasan_odontogram: visit.examination?.odontogramSummary ?? '',
        oral_hygiene_index: visit.examination?.oralHygieneIndex != null ? String(visit.examination.oralHygieneIndex) : '',
        dental_follow_up: visit.examination?.dentalFollowUp ?? 'selesai',
        dental_follow_up_notes: visit.examination?.dentalFollowUpNotes ?? '',
        kontrol_berikutnya: visit.examination?.followUpDate ?? '',
        edukasi: visit.examination?.education ?? '',
        catatan: visit.examination?.notes ?? '',
    });

    const rxForm = useForm({
        obat_id: '',
        nama_obat: '',
        jumlah: 10,
        satuan: '',
        aturan_pakai: '3 x 1 tablet sesudah makan',
        catatan: '',
        jenis: 'jadi',
        is_resep_luar: false,
    });

    const finalizeForm = useForm({
        review_dental_assessment: false,
        review_performed_procedures: false,
        review_final_plan: false,
        screening_revision: visit.screeningRevision ?? '',
        dental_follow_up: visit.examination?.dentalFollowUp ?? 'selesai',
        dental_follow_up_notes: visit.examination?.dentalFollowUpNotes ?? '',
        dental_escalation_decision: '',
        dental_escalation_note: '',
        signature_password: '',
    });

    useUnsavedChangesGuard(editable && examForm.isDirty && !examForm.processing);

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

    const bloodPressureShort =
        visit.screening?.systolic && visit.screening?.diastolic
            ? `${visit.screening.systolic}/${visit.screening.diastolic}`
            : null;

    const allergyWarning = [visit.patient.allergies, visit.screening?.allergyHistory].find(isReportedAllergy);
    const medicalRecordUrl = visit.recordUrl ?? (!visit.canClaim ? `/pelayanan/pasien/${visit.patient.id}/rekam-medis` : null);
    const doctorProceduresCount = visit.treatments.filter((item) => item.executionRole === 'dokter').length;
    const pendingConsentProcedures = visit.treatments.filter((item) => {
        if (!item.consent) return false;
        return !(item.consent.planMatches && ['accepted', 'oral', 'not_required', 'emergency'].includes(item.consent.decision));
    });

    const screeningMeasures = visit.screening
        ? [
              { label: 'Tekanan darah', value: visit.screening.systolic !== null || visit.screening.diastolic !== null ? formatBloodPressure(visit.screening.systolic, visit.screening.diastolic) : null },
              { label: 'Suhu', value: formatMeasurement(visit.screening.temperature, '°C') },
              { label: 'Nadi', value: formatMeasurement(visit.screening.pulse, 'x/menit') },
              { label: 'Respirasi', value: formatMeasurement(visit.screening.respiration, 'x/menit') },
              { label: 'SpO₂', value: formatMeasurement(visit.screening.oxygenSaturation, '%') },
              { label: 'Berat badan', value: formatMeasurement(visit.screening.weight, 'kg') },
              { label: 'Tinggi badan', value: formatMeasurement(visit.screening.height, 'cm') },
              { label: 'IMT', value: visit.screening.bmi == null ? null : `${visit.screening.bmi} kg/m²${visit.screening.bmiCategory ? ` (${visit.screening.bmiCategory})` : ''}` },
          ].filter((item): item is { label: string; value: string } => item.value !== null)
        : [];

    const screeningEntries = Object.entries(visit.screening?.summary ?? {}).filter(([, value]) => Boolean(normalizeClinicalAnswer(value)));

    const saveDraft = (onAfterSave?: () => void) => {
        if (!editable || examForm.processing) return;
        setDraftStatus('Menyimpan draf…');
        examForm.post(`/pelayanan/pemeriksaan/${visit.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                examForm.setDefaults(examForm.data);
                setDraftStatus('Draf pemeriksaan tersimpan');
                onAfterSave?.();
            },
            onError: () => {
                setDraftStatus('Draf belum tersimpan. Periksa kembali isian.');
            },
        });
    };

    const requestFinish = () => {
        if (!editable) return;
        if (!examForm.data.anamnesis.trim()) {
            toast.error('Catat keluhan / anamnesis terlebih dahulu sebelum menyelesaikan pemeriksaan.');
            document.getElementById('dental-anamnesis')?.focus();
            return;
        }
        if (visit.diagnoses.filter((item) => item.type === 'utama').length !== 1) {
            toast.error('Tetapkan tepat satu diagnosis utama sebelum menyelesaikan pemeriksaan.');
            document.getElementById('section-diagnosa')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        if (examForm.isDirty) {
            saveDraft(() => setSignatureDialogOpen(true));
            return;
        }
        setSignatureDialogOpen(true);
    };

    const saveOdontogramFinding = (event: FormEvent) => {
        event.preventDefault();
        if (!editable || !selectedTooth) return;
        const isWholeTooth = (dentalOptions.wholeToothFindings ?? []).includes(findingCode);
        const surfaces = isWholeTooth ? ['W'] : (findingSurfaces.length > 0 ? findingSurfaces : ['W']);

        router.post(
            `/pelayanan/pemeriksaan/${visit.id}/odontogram`,
            {
                tooth_fdi: selectedTooth,
                surfaces,
                finding_code: findingCode,
                notes: findingNotes.trim() || null,
                details: Object.keys(findingDetails).length > 0 ? findingDetails : null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setFindingNotes('');
                    setFindingDetails({});
                },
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
                rxForm.reset('obat_id', 'nama_obat', 'satuan', 'catatan');
                rxForm.setData('jumlah', 10);
            },
        });
    };

    const submitFinalize = (event: FormEvent) => {
        event.preventDefault();
        if (!editable || finalizeForm.processing) return;

        finalizeForm.transform((data) => ({
            ...data,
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

    return (
        <>
            <Head title={`Pemeriksaan ${visit.patient.name}`} />
            <div className="space-y-6">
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
                                        {visit.patient.gender === 'L' ? 'Laki-laki' : visit.patient.gender === 'P' ? 'Perempuan' : 'Belum diketahui'} ·{' '}
                                        {visit.patient.age === null ? 'umur belum diketahui' : `${visit.patient.age} th`} · Gol.{' '}
                                        {visit.patient.bloodType ?? 'Belum diketahui'}
                                    </p>
                                    <div className="mt-2">
                                        <StatusBadge examinationStarted={Boolean(visit.examination)} reservation={visit.isReservation} status={visit.status} />
                                    </div>
                                    {visit.examination?.startedAt && (
                                        <p className="mt-1 text-xs text-neutral-500">Pemeriksaan dimulai {visit.examination.startedAt}</p>
                                    )}
                                </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap justify-start gap-2 sm:justify-end">
                                {visit.canClaim ? (
                                    <>
                                        <Button disabled size="sm" title="Ambil kunjungan terlebih dahulu untuk membuka profil pasien" variant="secondary">
                                            <UserRound className="size-4" />
                                            Profil pasien
                                        </Button>
                                        <Button onClick={() => router.post(`/pelayanan/pemeriksaan/${visit.id}/ambil`)} size="sm" type="button">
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
                                    <Button disabled size="sm" title="Mulai pemeriksaan terlebih dahulu untuk membuka rekam medis" variant="secondary">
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

                {visit.incomingReferral && (
                    <Card>
                        <CardHeader>
                            <CardTitle>Rujukan masuk</CardTitle>
                            <CardDescription>
                                {[visit.incomingReferral.fromClinic, visit.incomingReferral.number, visit.incomingReferral.originVisit]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3 break-words text-sm">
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
                        </CardContent>
                    </Card>
                )}

                {visit.screeningSubmitted && visit.screening?.dentalHypertensionAlert && (
                    <Alert dismissible={false} variant="destructive">
                        <AlertTriangle aria-hidden="true" />
                        <AlertTitle>
                            Peringatan hipertensi kritis Poli Gigi ({formatBloodPressure(visit.screening.systolic, visit.screening.diastolic)})
                        </AlertTitle>
                        <AlertDescription>
                            Tekanan darah ≥ 180/110 mmHg: tunda ekstraksi atau tindakan invasif berisiko perdarahan dan hindari anestesi lokal ber-adrenalin sebelum stabilisasi medis.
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

                {/* Ringkasan Pengkajian Awal Perawat — konsisten dengan Poli Umum */}
                <details
                    className="group/disclosure rounded-xl border border-neutral-200 bg-surface"
                    id="nurse-assessment-summary"
                    open={!visit.examination || ['darurat', 'segera'].includes(visit.screening?.priority ?? '')}
                >
                    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
                        <div className="min-w-0 text-sm leading-6">
                            <p className="font-semibold">Ringkasan pengkajian awal perawat</p>
                            <p className="line-clamp-2 text-neutral-600">
                                TD: {visit.screening ? formatBloodPressure(visit.screening.systolic, visit.screening.diastolic) : 'Belum diukur'} | Suhu:{' '}
                                {visit.screening?.temperature != null ? `${visit.screening.temperature} °C` : 'Belum diukur'} | Alergi:{' '}
                                {visit.screening?.allergyHistory || 'Belum diketahui'} | Keluhan: {visit.screening?.complaint || 'Belum dicatat'}
                            </p>
                        </div>
                        {disclosureToggle}
                    </summary>
                    <div className="space-y-5 border-t border-neutral-200 p-4 sm:p-5">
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

                {isFinalized && (
                    <Alert dismissible={false}>
                        <AlertDescription>
                            <strong>Pemeriksaan sudah ditandatangani</strong> pada {visit.examination?.signedAt ?? '—'} oleh{' '}
                            {visit.examination?.signedBy ?? 'Dokter Gigi'}. Dokumen kini bersifat baca-saja.
                        </AlertDescription>
                    </Alert>
                )}

                {hasStarted && (
                    <>
                        {/* Sticky PatientContextBar — persis sama seperti Poli Umum & Perawat */}
                        <PatientContextBar
                            age={visit.patient.age}
                            allergyText={visit.patient.allergies || visit.screening?.allergyHistory}
                            bloodPressure={bloodPressureShort}
                            gender={visit.patient.gender}
                            maternalRisk={Boolean(visit.patient.maternal?.hasRisk)}
                            maternalSummary={visit.patient.maternal?.summaryText}
                            medicalRecordNumber={visit.patient.medicalRecordNumber}
                            oxygenSaturation={visit.screening?.oxygenSaturation}
                            patientName={visit.patient.name}
                            pulse={visit.screening?.pulse}
                            serviceName={visit.serviceName}
                            temperature={visit.screening?.temperature}
                            triage={visit.screening?.triage}
                            unsavedCount={examForm.isDirty ? 1 : 0}
                            visitNumber={visit.number}
                            weight={visit.screening?.weight}
                        />

                        {/* Navigasi cepat antar section dalam 1 layar */}
                        <nav
                            aria-label="Navigasi bagian pemeriksaan gigi"
                            className="flex flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-surface p-1.5"
                        >
                            {ANCHOR_LINKS.map((link) => (
                                <a
                                    key={link.id}
                                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-950"
                                    href={`#${link.id}`}
                                >
                                    {link.label}
                                </a>
                            ))}
                        </nav>

                        {/* 1. Anamnesis & Pemeriksaan Klinis */}
                        <Card className="scroll-mt-32" id="section-anamnesis">
                            <CardHeader>
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                                        <Stethoscope aria-hidden="true" className="size-5" />
                                    </span>
                                    <div className="min-w-0 space-y-1">
                                        <CardTitle>Anamnesis &amp; pemeriksaan klinis</CardTitle>
                                        <CardDescription>
                                            Catat keluhan utama dokter serta pemeriksaan ekstraoral dan intraoral.
                                        </CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <Field error={examForm.errors.anamnesis} htmlFor="dental-anamnesis" label="Anamnesis / keluhan pasien" required>
                                    <Textarea
                                        disabled={!editable}
                                        id="dental-anamnesis"
                                        onChange={(event) => examForm.setData('anamnesis', event.target.value)}
                                        placeholder="Keluhan utama, lokasi nyeri, riwayat singkat"
                                        rows={2}
                                        value={examForm.data.anamnesis}
                                    />
                                </Field>
                                <div className="grid gap-4 md:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-sm font-medium text-neutral-900" htmlFor="dental-extraoral">
                                                Pemeriksaan ekstraoral
                                            </label>
                                            {editable && (
                                                <button
                                                    className="text-xs font-medium text-neutral-600 underline hover:text-neutral-950"
                                                    onClick={() => examForm.setData('pemeriksaan_ekstraoral', NORMAL_EXTRAORAL)}
                                                    type="button"
                                                >
                                                    Isi normal
                                                </button>
                                            )}
                                        </div>
                                        <Textarea
                                            disabled={!editable}
                                            id="dental-extraoral"
                                            onChange={(event) => examForm.setData('pemeriksaan_ekstraoral', event.target.value)}
                                            placeholder="Simetri wajah, pembengkakan, TMJ, KGB"
                                            rows={2}
                                            value={examForm.data.pemeriksaan_ekstraoral}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-sm font-medium text-neutral-900" htmlFor="dental-intraoral">
                                                Pemeriksaan intraoral
                                            </label>
                                            {editable && (
                                                <button
                                                    className="text-xs font-medium text-neutral-600 underline hover:text-neutral-950"
                                                    onClick={() => examForm.setData('pemeriksaan_fisik', NORMAL_INTRAORAL)}
                                                    type="button"
                                                >
                                                    Isi normal
                                                </button>
                                            )}
                                        </div>
                                        <Textarea
                                            disabled={!editable}
                                            id="dental-intraoral"
                                            onChange={(event) => examForm.setData('pemeriksaan_fisik', event.target.value)}
                                            placeholder="Kondisi mukosa, gingiva, kalkulus, oklusi"
                                            rows={2}
                                            value={examForm.data.pemeriksaan_fisik}
                                        />
                                    </div>
                                </div>
                                {workflow.gigi_ohis && (
                                    <div className="max-w-xs">
                                        <Field error={examForm.errors.oral_hygiene_index} htmlFor="dental-ohis" label="Skor OHI-S (0,0 – 6,0)">
                                            <Input
                                                disabled={!editable}
                                                id="dental-ohis"
                                                max={6}
                                                min={0}
                                                onChange={(event) => examForm.setData('oral_hygiene_index', event.target.value)}
                                                step="0.1"
                                                type="number"
                                                value={examForm.data.oral_hygiene_index}
                                            />
                                        </Field>
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* 2. Odontogram & Temuan Gigi (Proporsional & Terintegrasi) */}
                        <Card className="scroll-mt-32" id="section-odontogram">
                            <CardHeader>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0 space-y-1">
                                        <CardTitle>Odontogram &amp; temuan gigi</CardTitle>
                                        <CardDescription>
                                            Klik gigi pada peta FDI untuk mencatat temuan. Gigi terpilih juga dapat langsung dipakai di bagian Diagnosis &amp; Tindakan.
                                        </CardDescription>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            onClick={() => setDentition('adult')}
                                            size="sm"
                                            type="button"
                                            variant={dentition === 'adult' ? 'default' : 'secondary'}
                                        >
                                            Dewasa (32)
                                        </Button>
                                        <Button
                                            onClick={() => setDentition('primary')}
                                            size="sm"
                                            type="button"
                                            variant={dentition === 'primary' ? 'default' : 'secondary'}
                                        >
                                            Anak (20)
                                        </Button>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
                                    <OdontogramFdi
                                        compact
                                        dentition={dentition}
                                        disabled={!editable}
                                        findingLabels={dentalOptions.findings}
                                        findings={visit.odontogram}
                                        onSelect={setSelectedTooth}
                                        selectedTooth={selectedTooth}
                                        surfaceLabels={dentalOptions.surfaces}
                                    />

                                    <div className="space-y-4">
                                        {editable && (
                                            <form className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4" onSubmit={saveOdontogramFinding}>
                                                <div className="flex items-center justify-between gap-2">
                                                    <h4 className="text-sm font-semibold text-neutral-900">
                                                        Catat temuan gigi {selectedTooth ? `FDI ${selectedTooth}` : '(pilih gigi di peta)'}
                                                    </h4>
                                                    {selectedTooth && <Badge variant="default">Gigi {selectedTooth}</Badge>}
                                                </div>

                                                <Field htmlFor="odo-finding" label="Kondisi / temuan">
                                                    <Select
                                                        disabled={!selectedTooth}
                                                        id="odo-finding"
                                                        onChange={(event) => setFindingCode(event.target.value)}
                                                        value={findingCode}
                                                    >
                                                        {Object.entries(dentalOptions.findings).map(([code, label]) => (
                                                            <option key={code} value={code}>
                                                                {label}
                                                            </option>
                                                        ))}
                                                    </Select>
                                                </Field>

                                                {selectedTooth && !(dentalOptions.wholeToothFindings ?? []).includes(findingCode) && (
                                                    <DentalClinicalControls
                                                        details={findingDetails}
                                                        disabled={!editable}
                                                        finding={findingCode}
                                                        onChange={setFindingDetails}
                                                        onSurface={(surface) => {
                                                            const nextSurfaces =
                                                                surface === 'W'
                                                                    ? ['W']
                                                                    : findingSurfaces.includes(surface)
                                                                        ? findingSurfaces.filter((s) => s !== surface)
                                                                        : [...findingSurfaces.filter((s) => s !== 'W'), surface];
                                                            setFindingSurfaces(nextSurfaces.length > 0 ? nextSurfaces : ['W']);
                                                        }}
                                                        selectedSurfaces={findingSurfaces}
                                                        surface={findingSurfaces[0] ?? 'W'}
                                                        tooth={selectedTooth}
                                                    />
                                                )}

                                                <Field htmlFor="odo-notes" label="Catatan temuan (opsional)">
                                                    <Input
                                                        disabled={!selectedTooth}
                                                        id="odo-notes"
                                                        onChange={(event) => setFindingNotes(event.target.value)}
                                                        placeholder="Keterangan klinis tambahan untuk gigi ini"
                                                        value={findingNotes}
                                                    />
                                                </Field>

                                                <div className="flex justify-end">
                                                    <Button disabled={!selectedTooth} size="sm" type="submit">
                                                        <Plus className="size-4" />
                                                        Simpan temuan
                                                    </Button>
                                                </div>
                                            </form>
                                        )}

                                        <section className="space-y-2.5" aria-labelledby="dental-recorded-findings-title">
                                            <h4 className="text-sm font-semibold text-neutral-900" id="dental-recorded-findings-title">
                                                Temuan odontogram tercatat ({visit.odontogram.length})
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
                                                            {visit.odontogram.length > 0 ? (
                                                                visit.odontogram.map((finding) => (
                                                                    <TableRow key={`${finding.toothFdi}-${finding.surface}-${finding.findingCode}`}>
                                                                        <TableCell className="align-top text-center font-semibold tabular-nums">
                                                                            {finding.toothFdi}
                                                                        </TableCell>
                                                                        <TableCell className="align-top text-center text-xs">
                                                                            {dentalOptions.surfaces[finding.surface] ?? finding.surface}
                                                                        </TableCell>
                                                                        <TableCell className="align-top whitespace-normal text-left text-xs [overflow-wrap:anywhere]">
                                                                            <p className="font-medium text-neutral-900">
                                                                                {dentalOptions.findings[finding.findingCode] ?? finding.findingCode}
                                                                            </p>
                                                                            {finding.notes && <p className="mt-0.5 text-neutral-600">{finding.notes}</p>}
                                                                        </TableCell>
                                                                        <TableCell className="px-2 align-top text-center">
                                                                            {editable && (
                                                                                <ActionButton
                                                                                    action="delete"
                                                                                    label={`Hapus temuan gigi ${finding.toothFdi}`}
                                                                                    onClick={() =>
                                                                                        router.delete(`/pelayanan/pemeriksaan/${visit.id}/odontogram`, {
                                                                                            data: { tooth_fdi: finding.toothFdi, surface: finding.surface },
                                                                                            preserveScroll: true,
                                                                                        })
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
                            </CardContent>
                        </Card>

                        {/* 3. Diagnosis */}
                        <DentalQuickDiagnosis
                            allowManualCoding={workflow.gigi_allow_manual_coding !== false}
                            allowedTeeth={dentalOptions.teeth}
                            catalogDiagnoses={dentalOptions.catalog?.diagnoses ?? []}
                            editable={editable}
                            recordedDiagnoses={visit.diagnoses}
                            selectedSurfaces={findingSurfaces}
                            selectedTooth={selectedTooth}
                            visitId={visit.id}
                        />

                        {/* 4. Tindakan */}
                        <DentalQuickProcedure
                            allowedTeeth={dentalOptions.teeth}
                            catalogProcedures={dentalOptions.catalog?.procedures ?? []}
                            editable={editable}
                            inlineConsentEnabled={workflow.gigi_inline_consent !== false}
                            masterTreatments={treatments}
                            onOpenConsent={openProcedureConsent}
                            procedureSearchUrl={procedureSearchUrl}
                            recordedProcedures={visit.treatments}
                            selectedSurfaces={findingSurfaces}
                            selectedTooth={selectedTooth}
                            serviceCode={visit.serviceCode}
                            visitId={visit.id}
                        />

                        {/* 5. Terapi Obat Minum (Resep) */}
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
                                    <form className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4" onSubmit={submitPrescription}>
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

                                        <div className="grid gap-3 md:grid-cols-12">
                                            {!showExternalPrescription ? (
                                                <div className="md:col-span-6">
                                                    <Field error={rxForm.errors.obat_id} htmlFor="dental-rx-med" label="Pilih obat klinik" required>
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
                                                    <div className="md:col-span-4">
                                                        <Field error={rxForm.errors.nama_obat} htmlFor="dental-rx-ext" label="Nama obat luar" required>
                                                            <Input
                                                                id="dental-rx-ext"
                                                                onChange={(event) => rxForm.setData('nama_obat', event.target.value)}
                                                                placeholder="Nama obat & kekuatan"
                                                                value={rxForm.data.nama_obat}
                                                            />
                                                        </Field>
                                                    </div>
                                                    <div className="md:col-span-2">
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

                                            <div className="md:col-span-2">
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
                                                            min={1}
                                                            onChange={(event) => rxForm.setData('jumlah', Math.max(1, Number(event.target.value) || 1))}
                                                            type="number"
                                                            value={rxForm.data.jumlah}
                                                        />
                                                    )}
                                                </Field>
                                            </div>

                                            <div className="md:col-span-4">
                                                <Field error={rxForm.errors.aturan_pakai} htmlFor="dental-rx-signa" label="Aturan pakai (Signa)" required>
                                                    <Input
                                                        id="dental-rx-signa"
                                                        onChange={(event) => rxForm.setData('aturan_pakai', event.target.value)}
                                                        placeholder="Contoh: 3 x 1 tablet sesudah makan"
                                                        value={rxForm.data.aturan_pakai}
                                                    />
                                                </Field>
                                            </div>
                                        </div>

                                        <div className="flex justify-end">
                                            <Button
                                                disabled={
                                                    rxForm.processing ||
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

                                <section className="space-y-3">
                                    <h4 className="text-sm font-semibold text-neutral-900">Resep tercatat</h4>
                                    <div className="overflow-hidden rounded-xl border border-neutral-200">
                                        <TableScroll className="overflow-x-auto">
                                            <Table aria-label="Tabel resep tercatat" className="min-w-[38rem] table-fixed">
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead className="w-[34%] text-left">Nama obat</TableHead>
                                                        <TableHead className="w-[14%] text-center">Sumber</TableHead>
                                                        <TableHead className="w-[14%] text-center">Jumlah</TableHead>
                                                        <TableHead className="w-[28%] text-left">Aturan pakai</TableHead>
                                                        <TableHead className="w-[10%] text-center">Aksi</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {visit.prescription.items.length > 0 ? (
                                                        visit.prescription.items.map((item) => (
                                                            <TableRow key={item.id}>
                                                                <TableCell className="align-top whitespace-normal text-left font-medium [overflow-wrap:anywhere]">
                                                                    {item.name}
                                                                </TableCell>
                                                                <TableCell className="align-top text-center">
                                                                    <Badge variant="secondary">{item.external ? 'Resep luar' : 'Klinik'}</Badge>
                                                                </TableCell>
                                                                <TableCell className="align-top text-center tabular-nums">
                                                                    {item.quantity} {item.unit ?? ''}
                                                                </TableCell>
                                                                <TableCell className="align-top text-left text-xs text-neutral-700">
                                                                    {item.instructions || '—'}
                                                                </TableCell>
                                                                <TableCell className="px-2 align-top text-center">
                                                                    {editable && (
                                                                        <ActionButton
                                                                            action="delete"
                                                                            label={`Hapus obat ${item.name}`}
                                                                            onClick={() =>
                                                                                router.delete(`/pelayanan/pemeriksaan/resep/${item.id}`, {
                                                                                    preserveScroll: true,
                                                                                })
                                                                            }
                                                                            type="button"
                                                                        />
                                                                    )}
                                                                </TableCell>
                                                            </TableRow>
                                                        ))
                                                    ) : (
                                                        <TableRow className="hover:bg-transparent">
                                                            <TableCell colSpan={5}>
                                                                <Empty size="compact" title="Belum ada obat dalam resep." />
                                                            </TableCell>
                                                        </TableRow>
                                                    )}
                                                </TableBody>
                                            </Table>
                                        </TableScroll>
                                    </div>
                                </section>
                            </CardContent>
                        </Card>

                        {/* 6. Tindak Lanjut & Edukasi */}
                        <Card className="scroll-mt-32" id="section-tindak-lanjut">
                            <CardHeader>
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                                        <ClipboardCheck aria-hidden="true" className="size-5" />
                                    </span>
                                    <div className="min-w-0 space-y-1">
                                        <CardTitle>Tindak lanjut &amp; edukasi</CardTitle>
                                        <CardDescription>
                                            Tentukan rencana tindak lanjut Poli Gigi (Selesai, Kontrol / Lanjutan, atau Rujuk Foto) serta edukasi pasien.
                                        </CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="space-y-2">
                                    <span className="text-sm font-medium text-neutral-900">Tindakan perawatan selanjutnya</span>
                                    <div className="grid gap-2.5 sm:grid-cols-3">
                                        {(dentalOptions.catalog?.follow_up_options ?? [
                                            { code: 'selesai', label: 'Selesai' },
                                            { code: 'kontrol', label: 'Kontrol / Lanjutan' },
                                            { code: 'rujuk_foto', label: 'Rujuk Foto' },
                                        ]).map((opt) => {
                                            const active = examForm.data.dental_follow_up === opt.code;
                                            return (
                                                <button
                                                    key={opt.code}
                                                    disabled={!editable}
                                                    onClick={() => examForm.setData('dental_follow_up', opt.code)}
                                                    type="button"
                                                    className={cn(
                                                        'flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors',
                                                        active
                                                            ? 'border-neutral-900 bg-neutral-900 text-white'
                                                            : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50',
                                                    )}
                                                >
                                                    {active && <CheckCircle2 className="size-4" />}
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {examForm.data.dental_follow_up !== 'selesai' && (
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {examForm.data.dental_follow_up === 'kontrol' && (
                                            <Field error={examForm.errors.kontrol_berikutnya} htmlFor="dental-control-date" label="Tanggal kontrol / lanjutan">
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
                                            label={examForm.data.dental_follow_up === 'rujuk_foto' ? 'Jenis foto & catatan rujukan' : 'Rencana perawatan lanjutan'}
                                        >
                                            <Input
                                                disabled={!editable}
                                                id="dental-followup-notes"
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

                                <div className="grid gap-4 md:grid-cols-2">
                                    <Field error={examForm.errors.edukasi} htmlFor="dental-education" label="Edukasi kesehatan gigi & mulut">
                                        <Textarea
                                            disabled={!editable}
                                            id="dental-education"
                                            onChange={(event) => examForm.setData('edukasi', event.target.value)}
                                            placeholder="Instruksi pasca tindakan, kebersihan mulut, pola makan"
                                            rows={2}
                                            value={examForm.data.edukasi}
                                        />
                                    </Field>
                                    <Field error={examForm.errors.catatan} htmlFor="dental-notes" label="Catatan dokter">
                                        <Textarea
                                            disabled={!editable}
                                            id="dental-notes"
                                            onChange={(event) => examForm.setData('catatan', event.target.value)}
                                            placeholder="Catatan klinis tambahan"
                                            rows={2}
                                            value={examForm.data.catatan}
                                        />
                                    </Field>
                                </div>

                                {Boolean(visit.attachments?.length || visit.attachmentArchive?.length) && (
                                    <VisitAttachments archive={visit.attachmentArchive} attachments={visit.attachments} disabled />
                                )}
                            </CardContent>
                        </Card>
                    </>
                )}
            </div>

            {/* Sticky Footer Bar — persis sama dengan Poli Umum & Perawat */}
            {editable && (
                <footer className="mt-6 rounded-xl bg-surface p-4 sm:sticky sm:bottom-3 sm:z-10 sm:p-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="text-xs leading-5 text-neutral-600" role="status">
                            <p>{draftStatus || 'Simpan perubahan pemeriksaan sebagai draf sebelum meninggalkan halaman.'}</p>
                            {examForm.isDirty && <p className="font-medium text-amber-700">Ada perubahan formulir yang belum disimpan.</p>}
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                            <Button
                                disabled={examForm.processing || !examForm.isDirty}
                                onClick={() => saveDraft()}
                                type="button"
                                variant="secondary"
                            >
                                <Save className="size-4" />
                                Simpan draf
                            </Button>
                            <Button disabled={examForm.processing || finalizeForm.processing} onClick={requestFinish} type="button">
                                <Check className="size-4" />
                                Selesai pemeriksaan
                            </Button>
                        </div>
                    </div>
                </footer>
            )}

            {/* Modal Persetujuan Tindakan Tertulis — sama dengan Poli Umum */}
            <Dialog open={Boolean(consentUrl)} onOpenChange={(open) => { if (!open) setConsentUrl(null); }}>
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
                                            Saya mengonfirmasi seluruh tindakan dokter yang tercatat ({doctorProceduresCount}) telah benar-benar dilakukan.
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
