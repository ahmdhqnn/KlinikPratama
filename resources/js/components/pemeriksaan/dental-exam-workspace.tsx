import { PatientContextBar } from '@/components/kunjungan/patient-context-bar';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { VisitAttachments, type ClinicalAttachment } from '@/components/kunjungan/visit-attachments';
import { MedicineQuantity } from '@/components/obat-langsung/medicine-quantity';
import { DentalClinicalControls } from '@/components/odontogram/dental-clinical-controls';
import { OdontogramFdi } from '@/components/odontogram/odontogram-fdi';
import { DentalLocationPicker, type DentalLocationValue } from '@/components/pemeriksaan/dental-location-picker';
import { DentalQuickDiagnosis, type DentalCatalogDiagnosis, type RecordedDentalDiagnosis } from '@/components/pemeriksaan/dental-quick-diagnosis';
import { DentalQuickProcedure, type DentalCatalogProcedureMeta, type MasterDentalTreatment, type RecordedDentalProcedure } from '@/components/pemeriksaan/dental-quick-procedure';
import { ActionButton } from '@/components/ui/action-button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SearchSelect } from '@/components/ui/search-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { legacyClinicalWorkflow, resolveClinicalWorkflow, type ClinicalWorkflowConfig } from '@/lib/clinical-workflow';
import { handleBackNavigation } from '@/lib/navigation';
import { signingCredentialFieldConfig } from '@/lib/signing-credential';
import { cn } from '@/lib/utils';
import type { SharedProps } from '@/types';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    ChevronDown,
    ClipboardCheck,
    FileText,
    Pill,
    Play,
    Plus,
    Save,
    Stethoscope,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';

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
    visit: {
        id: number;
        number: string;
        status: string;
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
        patient: {
            id: number;
            name: string;
            medicalRecordNumber: string;
            gender: string | null;
            age: number | null;
            bloodType: string | null;
            allergies: string | null;
            nip?: string | null;
            phone?: string | null;
            workUnit?: string | null;
            employeeStatusLabel?: string | null;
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
    { id: 'section-tgm', label: 'Ringkasan TGM' },
    { id: 'section-anamnesis', label: 'Anamnesis & Klinis' },
    { id: 'section-odontogram', label: 'Odontogram' },
    { id: 'section-diagnosa', label: 'Diagnosa' },
    { id: 'section-tindakan', label: 'Tindakan' },
    { id: 'section-resep', label: 'Resep' },
    { id: 'section-tindak-lanjut', label: 'Tindak Lanjut' },
];

export function DentalExamWorkspace({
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
    const signingConfig = signingCredentialFieldConfig(auth?.user);

    const isFinalized = visit.examination?.status === 'selesai' || Boolean(visit.examination?.signedAt);
    const hasStarted = Boolean(visit.examination?.startedAt || visit.examination?.status);
    const editable = visit.status === 'pemeriksaan' && visit.screeningSubmitted && hasStarted && !isFinalized;

    const [dentition, setDentition] = useState<'adult' | 'primary'>(visit.patient.age !== null && visit.patient.age < 12 ? 'primary' : 'adult');
    const [activeLocation, setActiveLocation] = useState<DentalLocationValue>({ region: null, toothFdis: [], surfaces: [] });
    const [selectedTooth, setSelectedTooth] = useState('');
    const [findingSurfaces, setFindingSurfaces] = useState<string[]>(['W']);
    const [findingCode, setFindingCode] = useState('caries');
    const [findingNotes, setFindingNotes] = useState('');
    const [findingDetails, setFindingDetails] = useState<Record<string, string>>({});
    const [showExternalPrescription, setShowExternalPrescription] = useState(false);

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
        review_dental_assessment: true,
        review_performed_procedures: true,
        review_final_plan: true,
        screening_revision: visit.screeningRevision ?? '',
        dental_follow_up: visit.examination?.dentalFollowUp ?? 'selesai',
        dental_follow_up_notes: visit.examination?.dentalFollowUpNotes ?? '',
        dental_escalation_decision: 'reassessed',
        dental_escalation_note: '',
        signature_password: '',
    });

    const selectedMedicine = useMemo(
        () => medicines.find((item) => String(item.id) === String(rxForm.data.obat_id)) ?? null,
        [medicines, rxForm.data.obat_id],
    );

    const bloodPressure =
        visit.screening?.systolic && visit.screening?.diastolic
            ? `${visit.screening.systolic}/${visit.screening.diastolic}`
            : null;

    const clinicalAlerts = useMemo(() => {
        const list: Array<{ tone: 'danger' | 'warning'; text: string }> = [];
        if (visit.patient.allergies && !/^tidak ada/i.test(visit.patient.allergies)) {
            list.push({ tone: 'danger', text: `Alergi: ${visit.patient.allergies}` });
        }
        if (visit.patient.maternal?.hasRisk && visit.patient.maternal.summaryText) {
            list.push({ tone: 'warning', text: visit.patient.maternal.summaryText });
        }
        if (visit.screening?.dentalHypertensionAlert && bloodPressure) {
            list.push({ tone: 'danger', text: `Tekanan darah tinggi (${bloodPressure} mmHg) — waspada anestesi & tindakan invasif` });
        }
        const medCategoryNote = visit.screening?.summary?.['Kategori obat yang dilaporkan'];
        if (medCategoryNote && /antikoagulan|antiplatelet/i.test(medCategoryNote)) {
            list.push({ tone: 'danger', text: `Pengencer darah: ${medCategoryNote}` });
        }
        return list;
    }, [visit, bloodPressure]);

    const saveDraft = (event?: FormEvent) => {
        event?.preventDefault();
        if (!editable) return;
        examForm.post(`/pelayanan/pemeriksaan/${visit.id}`, { preserveScroll: true });
    };

    const handleToothSelect = (fdi: string) => {
        setSelectedTooth(fdi);
        if (!fdi) {
            setActiveLocation((prev) => ({ ...prev, toothFdis: [], surfaces: [] }));
            return;
        }
        setActiveLocation((prev) => ({
            ...prev,
            toothFdis: [fdi],
            surfaces: findingSurfaces,
        }));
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
        if (!editable) return;

        // Save draft fields first if dirty, then finalize
        const runFinalize = () => {
            finalizeForm.transform((data) => ({
                ...data,
                dental_follow_up: examForm.data.dental_follow_up,
                dental_follow_up_notes: examForm.data.dental_follow_up_notes,
            }));
            finalizeForm.post(`/pelayanan/pemeriksaan/${visit.id}/selesai`, { preserveScroll: true });
        };

        if (examForm.isDirty) {
            examForm.post(`/pelayanan/pemeriksaan/${visit.id}`, {
                preserveScroll: true,
                onSuccess: runFinalize,
            });
        } else {
            runFinalize();
        }
    };

    const doctorProceduresCount = visit.treatments.filter((item) => item.executionRole === 'dokter').length;
    const screeningEntries = Object.entries(visit.screening?.summary ?? {}).filter(([, value]) => Boolean(value && value.trim()));

    return (
        <>
            <Head title={`Pemeriksaan Poli Gigi · ${visit.patient.name}`} />
            <div className="space-y-6 pb-10">
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-neutral-700">{visit.clinic}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2.5">
                            <h2 className="text-2xl font-semibold tracking-tight text-neutral-950">
                                Pemeriksaan Poli Gigi (1 Layar Terstruktur)
                            </h2>
                            <StatusBadge context="visit" status={visit.status} />
                        </div>
                        <p className="mt-1 text-sm text-neutral-500">
                            Seluruh alur anamnesis, odontogram, diagnosa, tindakan, resep, dan tindak lanjut dalam satu halaman tanpa pindah tab.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {visit.recordUrl && (
                            <Button asChild size="sm" variant="secondary">
                                <Link href={visit.recordUrl}>
                                    <FileText className="size-4" />
                                    Rekam medis
                                </Link>
                            </Button>
                        )}
                        <Button asChild size="sm" variant="secondary">
                            <Link href="/pelayanan/pemeriksaan" onClick={(event) => handleBackNavigation(event, '/pelayanan/pemeriksaan')}>
                                <ArrowLeft className="size-4" />
                                Kembali
                            </Link>
                        </Button>
                    </div>
                </header>

                <PatientContextBar
                    age={visit.patient.age}
                    allergyText={visit.patient.allergies}
                    bloodPressure={bloodPressure}
                    employeeStatusLabel={visit.patient.employeeStatusLabel}
                    gender={visit.patient.gender}
                    maternalRisk={Boolean(visit.patient.maternal?.hasRisk)}
                    maternalSummary={visit.patient.maternal?.summaryText}
                    medicalRecordNumber={visit.patient.medicalRecordNumber}
                    nip={visit.patient.nip}
                    patientName={visit.patient.name}
                    phone={visit.patient.phone}
                    pulse={visit.screening?.pulse}
                    serviceName={visit.serviceName}
                    temperature={visit.screening?.temperature}
                    triage={visit.screening?.triage}
                    unsavedCount={examForm.isDirty ? 1 : 0}
                    visitNumber={visit.number}
                    workUnit={visit.patient.workUnit}
                />

                {clinicalAlerts.length > 0 && (
                    <div className="space-y-2" role="region" aria-label="Peringatan klinis pasien">
                        {clinicalAlerts.map((alert) => (
                            <div
                                key={alert.text}
                                className={cn(
                                    'flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-medium',
                                    alert.tone === 'danger'
                                        ? 'border-red-200 bg-red-50 text-red-900'
                                        : 'border-amber-200 bg-amber-50 text-amber-900',
                                )}
                            >
                                <AlertTriangle className="size-4 shrink-0" />
                                <span>{alert.text}</span>
                            </div>
                        ))}
                    </div>
                )}

                {!hasStarted && visit.status === 'pemeriksaan' && (
                    <Card>
                        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                            <div>
                                <h3 className="text-base font-semibold text-neutral-950">Mulai pemeriksaan Poli Gigi</h3>
                                <p className="mt-1 text-sm text-neutral-600">
                                    Klik tombol mulai untuk membuka formulir pemeriksaan 1 layar bagi pasien ini.
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                {visit.canClaim && (
                                    <Button onClick={() => router.post(`/pelayanan/pemeriksaan/${visit.id}/ambil`)} type="button" variant="secondary">
                                        Ambil kunjungan
                                    </Button>
                                )}
                                <Button onClick={() => router.post(`/pelayanan/pemeriksaan/${visit.id}/mulai`)} type="button">
                                    <Play className="size-4" />
                                    Mulai pemeriksaan
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {isFinalized && (
                    <Alert>
                        <AlertDescription>
                            <strong>Pemeriksaan sudah difinalisasi</strong> pada {visit.examination?.signedAt ?? '—'} oleh {visit.examination?.signedBy ?? 'Dokter Gigi'}. Dokumen kini bersifat baca-saja.
                        </AlertDescription>
                    </Alert>
                )}

                {hasStarted && (
                    <>
                        <nav
                            aria-label="Navigasi cepat bagian pemeriksaan gigi"
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-surface px-4 py-2.5"
                        >
                            <div className="flex flex-wrap items-center gap-1.5">
                                {ANCHOR_LINKS.map((link) => (
                                    <a
                                        key={link.id}
                                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-950"
                                        href={`#${link.id}`}
                                    >
                                        {link.label}
                                    </a>
                                ))}
                            </div>
                            {editable && (
                                <Button disabled={examForm.processing} onClick={() => saveDraft()} size="sm" type="button" variant="secondary">
                                    <Save className="size-3.5" />
                                    {examForm.processing ? 'Menyimpan…' : 'Simpan draf'}
                                </Button>
                            )}
                        </nav>

                        {/* 1. Ringkasan Pengkajian Perawat Gigi / TGM */}
                        <Card id="section-tgm" className="scroll-mt-36">
                            <details open>
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 sm:px-6">
                                    <div>
                                        <CardTitle className="text-base">Ringkasan Pengkajian Perawat Gigi / TGM</CardTitle>
                                        <CardDescription className="mt-0.5">
                                            TD {bloodPressure ?? '—'} mmHg · Suhu {visit.screening?.temperature ?? '—'} °C · Keluhan: {visit.screening?.complaint ?? '—'}
                                        </CardDescription>
                                    </div>
                                    <ChevronDown className="size-4 text-neutral-500" />
                                </summary>
                                <CardContent className="border-t border-neutral-100 p-5 sm:p-6">
                                    {screeningEntries.length > 0 ? (
                                        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                                            {screeningEntries.map(([label, value]) => (
                                                <div key={label} className="min-w-0">
                                                    <dt className="text-xs font-medium text-neutral-500">{label}</dt>
                                                    <dd className="mt-0.5 break-words font-medium text-neutral-900">{value}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                    ) : (
                                        <p className="text-sm text-neutral-500">Belum ada ringkasan pengkajian perawat yang tercatat.</p>
                                    )}
                                </CardContent>
                            </details>
                        </Card>

                        {/* 2. Anamnesis & Pemeriksaan Klinis Gigi */}
                        <Card id="section-anamnesis" className="scroll-mt-36">
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                            <Stethoscope className="size-5" />
                                        </span>
                                        <div>
                                            <CardTitle>Anamnesis &amp; Pemeriksaan Klinis Gigi</CardTitle>
                                            <CardDescription className="mt-1">
                                                Catat keluhan klinis dokter serta pemeriksaan ekstraoral &amp; intraoral (tersedia tombol preset normal 1-klik).
                                            </CardDescription>
                                        </div>
                                    </div>
                                    {editable && (
                                        <Button disabled={examForm.processing} onClick={() => saveDraft()} size="sm" type="button" variant="secondary">
                                            <Save className="size-3.5" />
                                            Simpan draf
                                        </Button>
                                    )}
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4 p-5 sm:p-6">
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
                                                    Isi Normal / DBN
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
                                                    Isi Normal / DBN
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

                        {/* 3. Odontogram Interaktif & Pemilih Lokasi RA/RB/Kuadran/Gigi */}
                        <Card id="section-odontogram" className="scroll-mt-36">
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <CardTitle>Odontogram &amp; Pemilih Lokasi Gigi / Rahang</CardTitle>
                                        <CardDescription className="mt-1">
                                            Pilih cepat Rahang Atas (RA), Rahang Bawah (RB), kuadran, atau klik gigi spesifik pada peta FDI.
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
                            <CardContent className="space-y-5 p-5 sm:p-6">
                                <DentalLocationPicker
                                    allowMultipleTeeth
                                    allowedTeeth={dentalOptions.teeth}
                                    disabled={!editable}
                                    onChange={(next) => {
                                        setActiveLocation(next);
                                        setSelectedTooth(next.toothFdis[0] ?? '');
                                    }}
                                    value={activeLocation}
                                />

                                <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                                    <OdontogramFdi
                                        dentition={dentition}
                                        disabled={!editable}
                                        findingLabels={dentalOptions.findings}
                                        findings={visit.odontogram}
                                        highlightedRegion={activeLocation.region}
                                        onSelect={handleToothSelect}
                                        selectedTeeth={activeLocation.toothFdis}
                                        selectedTooth={selectedTooth}
                                        surfaceLabels={dentalOptions.surfaces}
                                    />

                                    <div className="space-y-4">
                                        {editable && (
                                            <form className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4" onSubmit={saveOdontogramFinding}>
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
                                                            const normalized = nextSurfaces.length > 0 ? nextSurfaces : ['W'];
                                                            setFindingSurfaces(normalized);
                                                            setActiveLocation((prev) => ({ ...prev, surfaces: normalized }));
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

                                                <Button className="w-full" disabled={!selectedTooth} size="sm" type="submit">
                                                    <Plus className="size-4" />
                                                    Simpan temuan odontogram
                                                </Button>
                                            </form>
                                        )}

                                        <div className="space-y-2">
                                            <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                                                Temuan odontogram tercatat ({visit.odontogram.length})
                                            </h4>
                                            {visit.odontogram.length === 0 ? (
                                                <p className="rounded-xl border border-dashed border-neutral-200 px-3.5 py-3 text-xs text-neutral-500">
                                                    Belum ada temuan gigi spesifik. Kunjungan scaling atau konsultasi rutin tetap dapat difinalisasi tanpa temuan gigi tunggal.
                                                </p>
                                            ) : (
                                                <div className="max-h-60 space-y-1.5 overflow-y-auto">
                                                    {visit.odontogram.map((finding) => (
                                                        <div
                                                            key={`${finding.toothFdi}-${finding.surface}-${finding.findingCode}`}
                                                            className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs"
                                                        >
                                                            <div>
                                                                <span className="font-semibold text-neutral-900">Gigi {finding.toothFdi}</span>
                                                                <span className="mx-1.5 text-neutral-400">·</span>
                                                                <span>{dentalOptions.findings[finding.findingCode] ?? finding.findingCode}</span>
                                                                {finding.surface !== 'W' && (
                                                                    <span className="ml-1 text-neutral-500">({finding.surface})</span>
                                                                )}
                                                                {finding.notes && <p className="mt-0.5 text-neutral-500">{finding.notes}</p>}
                                                            </div>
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
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* 4. Diagnosa Kedokteran Gigi */}
                        <DentalQuickDiagnosis
                            activeLocation={activeLocation}
                            allowManualCoding={workflow.gigi_allow_manual_coding !== false}
                            allowedTeeth={dentalOptions.teeth}
                            catalogDiagnoses={dentalOptions.catalog?.diagnoses ?? []}
                            editable={editable}
                            recordedDiagnoses={visit.diagnoses}
                            visitId={visit.id}
                        />

                        {/* 5. Tindakan / Layanan Poli Gigi */}
                        <DentalQuickProcedure
                            activeLocation={activeLocation}
                            allowedTeeth={dentalOptions.teeth}
                            catalogProcedures={dentalOptions.catalog?.procedures ?? []}
                            editable={editable}
                            inlineConsentEnabled={workflow.gigi_inline_consent !== false}
                            masterTreatments={treatments}
                            procedureSearchUrl={procedureSearchUrl}
                            recordedProcedures={visit.treatments}
                            serviceCode={visit.serviceCode}
                            visitId={visit.id}
                        />

                        {/* 6. Terapi Obat Minum (Resep Klinik & Resep Luar) */}
                        <Card id="section-resep" className="scroll-mt-36">
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                            <Pill className="size-5" />
                                        </span>
                                        <div>
                                            <CardTitle>Terapi Obat Minum (Resep)</CardTitle>
                                            <CardDescription className="mt-1">
                                                Tambahkan obat klinik atau resep luar langsung dari layar pemeriksaan yang sama.
                                            </CardDescription>
                                        </div>
                                    </div>
                                    <Badge variant={visit.prescription.items.length > 0 ? 'complete' : 'secondary'}>
                                        {visit.prescription.items.length} item obat
                                    </Badge>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4 p-5 sm:p-6">
                                {editable && (
                                    <form className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/50 p-4" onSubmit={submitPrescription}>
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

                                {visit.prescription.items.length === 0 ? (
                                    <p className="rounded-xl border border-dashed border-neutral-200 px-4 py-3 text-sm text-neutral-500">
                                        Belum ada terapi obat minum ditambahkan.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {visit.prescription.items.map((item) => (
                                            <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm">
                                                <div>
                                                    <span className="font-semibold text-neutral-950">{item.name}</span>
                                                    <span className="ml-2 text-neutral-600">
                                                        {item.quantity} {item.unit ?? ''} · {item.instructions}
                                                    </span>
                                                    {item.external && (
                                                        <Badge className="ml-2" variant="secondary">
                                                            Resep luar
                                                        </Badge>
                                                    )}
                                                </div>
                                                {editable && (
                                                    <ActionButton
                                                        action="delete"
                                                        label={`Hapus obat ${item.name}`}
                                                        onClick={() => router.delete(`/pelayanan/pemeriksaan/resep/${item.id}`, { preserveScroll: true })}
                                                        type="button"
                                                    />
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* 7. Tindak Lanjut Perawatan & Finalisasi */}
                        <Card id="section-tindak-lanjut" className="scroll-mt-36">
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                        <ClipboardCheck className="size-5" />
                                    </span>
                                    <div>
                                        <CardTitle>Tindak Lanjut Perawatan &amp; Finalisasi</CardTitle>
                                        <CardDescription className="mt-1">
                                            Tentukan rencana tindak lanjut Poli Gigi (Selesai, Kontrol / Lanjutan, atau Rujuk Foto), edukasi pasien, lalu finalisasi.
                                        </CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5 p-5 sm:p-6">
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
                                                        'flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors',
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

                                    {examForm.data.dental_follow_up !== 'selesai' && (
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
                                    )}
                                </div>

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
                                    <Field error={examForm.errors.catatan} htmlFor="dental-notes" label="Catatan tambahan">
                                        <Textarea
                                            disabled={!editable}
                                            id="dental-notes"
                                            onChange={(event) => examForm.setData('catatan', event.target.value)}
                                            placeholder="Catatan internal atau tindak lanjut lainnya"
                                            rows={2}
                                            value={examForm.data.catatan}
                                        />
                                    </Field>
                                </div>

                                {Boolean(visit.attachments?.length || visit.attachmentArchive?.length) && (
                                    <VisitAttachments archive={visit.attachmentArchive} attachments={visit.attachments} disabled />
                                )}

                                {editable && (
                                    <form className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4" onSubmit={submitFinalize}>
                                        {Object.keys(finalizeForm.errors).length > 0 && (
                                            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
                                                <strong className="font-semibold">Finalisasi belum dapat diproses:</strong>
                                                <ul className="mt-1 list-inside list-disc">
                                                    {Object.entries(finalizeForm.errors).map(([key, msg]) => (
                                                        <li key={key}>{msg}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        <div className="space-y-2 text-sm">
                                            <label className="flex items-start gap-2.5">
                                                <Checkbox
                                                    checked={finalizeForm.data.review_dental_assessment}
                                                    className="mt-1"
                                                    onCheckedChange={(checked) => finalizeForm.setData('review_dental_assessment', checked === true)}
                                                />
                                                <span>Saya telah meninjau pengkajian Perawat Gigi / TGM dan hasil pemeriksaan klinis gigi.</span>
                                            </label>
                                            {doctorProceduresCount > 0 && (
                                                <label className="flex items-start gap-2.5">
                                                    <Checkbox
                                                        checked={finalizeForm.data.review_performed_procedures}
                                                        className="mt-1"
                                                        onCheckedChange={(checked) => finalizeForm.setData('review_performed_procedures', checked === true)}
                                                    />
                                                    <span>Seluruh tindakan dokter yang dicatat ({doctorProceduresCount}) telah dikonfirmasi persetujuannya dan dilaksanakan.</span>
                                                </label>
                                            )}
                                        </div>

                                        {visit.dentalEscalationRequired && (
                                            <div className="grid gap-3 md:grid-cols-2">
                                                <Field htmlFor="dental-esc-decision" label="Keputusan kondisi darurat / TTV tidak terukur" required>
                                                    <Select
                                                        id="dental-esc-decision"
                                                        onChange={(event) => finalizeForm.setData('dental_escalation_decision', event.target.value)}
                                                        value={finalizeForm.data.dental_escalation_decision}
                                                    >
                                                        <option value="reassessed">Dinilai ulang &amp; stabil</option>
                                                        <option value="stabilized">Distabilkan di klinik</option>
                                                        <option value="deferred">Tindakan ditunda</option>
                                                        <option value="referred">Dirujuk</option>
                                                    </Select>
                                                </Field>
                                                <Field htmlFor="dental-esc-note" label="Catatan keputusan klinis" required>
                                                    <Input
                                                        id="dental-esc-note"
                                                        onChange={(event) => finalizeForm.setData('dental_escalation_note', event.target.value)}
                                                        placeholder="Jelaskan evaluasi dan tindakan pengamanan"
                                                        value={finalizeForm.data.dental_escalation_note}
                                                    />
                                                </Field>
                                            </div>
                                        )}

                                        <div className="grid gap-3 md:grid-cols-[minmax(0,18rem)_auto] md:items-end md:justify-between">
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
                                                    type="password"
                                                    value={finalizeForm.data.signature_password}
                                                />
                                            </Field>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Button disabled={examForm.processing} onClick={() => saveDraft()} type="button" variant="secondary">
                                                    <Save className="size-4" />
                                                    Simpan draf
                                                </Button>
                                                <Button disabled={finalizeForm.processing || examForm.processing} type="submit">
                                                    <CheckCircle2 className="size-4" />
                                                    {finalizeForm.processing ? 'Memfinalisasi…' : 'Finalisasi pemeriksaan'}
                                                </Button>
                                            </div>
                                        </div>
                                    </form>
                                )}
                            </CardContent>
                        </Card>
                    </>
                )}
            </div>
        </>
    );
}
