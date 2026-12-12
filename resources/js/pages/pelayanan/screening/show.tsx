import { visitServiceContext } from '@/lib/visit-service-context';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { type ConsentSummary } from '../kunjungan/general-consent';
import { AssociatedSymptoms } from '@/components/kunjungan/associated-symptoms';
import { ChoiceGroup } from '@/components/kunjungan/assessment-choice-group';
import { ScreeningVersionHistory, type ScreeningVersionSummary } from '@/components/kunjungan/screening-version-history';
import { GeneralAssessmentNarrativeField, GeneralNursingAssessment, type GeneralNursingData } from '@/components/kunjungan/general-assessment';
import { additionalNarrative, assessmentNoteNarrative, complaintNarrative, composeNarrative, manualNarrative, systemsNarrative } from '@/lib/general-screening-narrative';
import { AssistanceReasonField } from '@/components/kunjungan/assistance-reason-field';
import { PatientContextBar } from '@/components/kunjungan/patient-context-bar';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { isNoAllergyReport } from '@/lib/allergy-status';
import { classifyAsiaPacificBmi, evaluateVitalsTriage } from '@/lib/prescribing-safety';
import { allTriageAnswersNormal, hasAbnormalTriageAnswer, quickNormalTriagePatch } from '@/lib/triage-quick-normal';
import type { Page } from '@inertiajs/core';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { handleBackNavigation } from '@/lib/navigation';
import { ArrowLeft, ChevronDown, ClipboardCheck, Copy, Play, Printer, Save, UserRound } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { VisitAttachments, type ClinicalAttachment } from '@/components/kunjungan/visit-attachments';
import { legacyClinicalWorkflow, resolveClinicalWorkflow, type ClinicalWorkflowConfig } from '@/lib/clinical-workflow';
import { toast } from 'sonner';

type ScreeningValues = Record<ScalarField, string> & {
    general_consent_emergency_reason: string;
    mukosa_mulut: MucosaAnswers;
    kebiasaan_gigi_opsi: string[];
    screening_revision?: string;
    dental_vitals_unmeasurable: boolean;
    dental_medication_categories: string[];
    dental_red_flags: string[];
    pemicu_nyeri_gigi: string[];
    risiko_medis_gigi: string[];
    riwayat_infeksi_gigi: string[];
    diagnosa_asuhan_gigi: string[];
    general_assessment: GeneralNursingData;
    vitals_unmeasurable: boolean;
    konfirmasi_riwayat: boolean;
    assistance_reason: string;
};
const mucosaSites = { lidah: 'Lidah', pipi: 'Pipi', bibir: 'Bibir', palatum: 'Palatum', gusi: 'Gusi' };
type MucosaSite = keyof typeof mucosaSites;
type MucosaAnswers = Partial<Record<MucosaSite, string>> & { catatan?: Partial<Record<MucosaSite, string>> };
const mucosaOptions: Option[] = [['normal', 'Normal'], ['abnormal', 'Abnormal'], ['belum_dinilai', 'Belum dapat dinilai']];
const mucosaEntries = Object.entries(mucosaSites) as [MucosaSite, string][];

const scalarFields = ['dhe_status', 'dhe_catatan', 'revision_reason', 'status_riwayat_obat', 'status_kehamilan', 'usia_kehamilan_minggu', 'hpht', 'status_menyusui', 'kelainan_mukosa',"dental_red_flags_other","risiko_medis_gigi_lainnya","pemicu_nyeri_gigi_lainnya","riwayat_infeksi_gigi_lainnya","dental_medication_categories_other","alergi_keparahan","alergi_verifikasi","nyeri_karakter","nyeri_pereda","nyeri_dampak","riwayat_kondisi_khusus","observasi_mulut","kebiasaan_perawatan_mulut",'riwayat_perawatan_gigi', 'kebiasaan_gigi', 'extraoral_symmetry', 'extraoral_swelling', 'extraoral_notes', 'petugas_id', 'keluhan', 'keluhan_tambahan', 'lama_keluhan', 'sumber_informasi', 'td_sistole', 'td_diastole', 'nadi', 'suhu', 'respirasi', 'spo2', 'berat_badan', 'tinggi_badan', 'lingkar_perut', 'alasan_pengukuran_tidak_lengkap', 'riwayat_alergi', 'status_alergi', 'alergi_jenis', 'alergi_reaksi', 'status_riwayat_penyakit', 'riwayat_penyakit', 'penyakit_nama', 'penyakit_keterangan', 'riwayat_obat', 'riwayat_penyakit_keluarga', 'skala_nyeri', 'skrining_gizi', 'pemeriksaan_fisik', 'nyeri_dada', 'kejang', 'nadi_teraba', 'pola_pernapasan', 'kesadaran', 'kondisi_psikiatri', 'risiko_jatuh_visual', 'catatan_triase', 'triase_perawat', 'lokasi_nyeri_gigi', 'durasi_keluhan_gigi', 'catatan_medis_gigi'] as const;
type ScalarField = typeof scalarFields[number];
const assessmentPlaceholders = {
    dhe_catatan: 'Materi edukasi, cara penyampaian, dan respons pasien',
    revision_reason: 'Jelaskan perubahan dan alasan revisi',
    alergi_keparahan: "Keparahan alergi jika diketahui",
    alergi_verifikasi: "Perbedaan alergi yang perlu diverifikasi",
    nyeri_karakter: "Karakter nyeri dan penjalarannya",
    nyeri_pereda: "Hal yang mengurangi nyeri",
    nyeri_dampak: "Dampak nyeri pada aktivitas atau tidur",
    riwayat_kondisi_khusus: "Kondisi khusus, operasi, atau rawat inap yang relevan",
    observasi_mulut: "Observasi awal mulut dan rahang",
    kebiasaan_perawatan_mulut: "Perawatan mulut dan kebiasaan sehari-hari",
    kelainan_mukosa: 'Lokasi, tampilan, dan kelainan yang terlihat saat observasi',
    keluhan: 'Keluhan utama yang disampaikan pasien',
    keluhan_tambahan: 'Keluhan lain yang menyertai keluhan utama',
    lama_keluhan: 'Contoh: sejak kemarin atau selama 3 hari',
    alasan_pengukuran_tidak_lengkap: 'Kendala pengukuran atau catatan pengkajian lainnya',
    riwayat_alergi: 'Obat, makanan, atau pemicu alergi yang diketahui',
    alergi_jenis: 'Nama obat, makanan, atau pemicu lainnya',
    alergi_reaksi: 'Reaksi yang dialami setelah terpapar pemicu',
    riwayat_penyakit: 'Penyakit yang pernah atau sedang dialami pasien',
    penyakit_nama: 'Nama penyakit yang telah diketahui',
    penyakit_keterangan: 'Sejak kapan, pengobatan, dan kondisi terakhir',
    riwayat_perawatan_gigi: 'Tambal, cabut, PSA, trauma, atau komplikasi anestesi. Catat waktu dan lokasi bila diketahui.',
    kebiasaan_gigi: 'Bruxism, merokok, mengunyah satu sisi, atau menggigit benda keras',
    riwayat_obat: 'Nama obat, dosis, dan frekuensi penggunaan yang diketahui',
    riwayat_penyakit_keluarga: 'Riwayat penyakit dan hubungan keluarga terkait',
    pemeriksaan_fisik: 'Temuan objektif yang diperiksa saat pengkajian',
    catatan_triase: 'Rincian temuan kondisi awal yang belum tercakup pada pilihan di atas',
    lokasi_nyeri_gigi: 'Lokasi gigi atau gusi serta sisi yang dikeluhkan',
    durasi_keluhan_gigi: 'Pola nyeri dan lama setiap episode',
    extraoral_notes: 'Lokasi, sisi, lama dan perkembangan pembengkakan / asimetri, kendala penilaian, serta komunikasi kepada dokter',
    catatan_medis_gigi: 'Informasi yang perlu dikonfirmasi kepada dokter gigi',
} satisfies Partial<Record<ScalarField, string>>;
const otherDetails = {"dental_red_flags": {"option": "other", "field": "dental_red_flags_other", "label": "Keterangan tanda bahaya lainnya"}, "risiko_medis_gigi": {"option": "lainnya", "field": "risiko_medis_gigi_lainnya", "label": "Keterangan kondisi sistemik lainnya"}, "pemicu_nyeri_gigi": {"option": "lainnya", "field": "pemicu_nyeri_gigi_lainnya", "label": "Keterangan pemicu lainnya"}, "riwayat_infeksi_gigi": {"option": "infeksi_lain", "field": "riwayat_infeksi_gigi_lainnya", "label": "Keterangan infeksi lainnya"}, "dental_medication_categories": {"option": "other", "field": "dental_medication_categories_other", "label": "Keterangan obat lainnya"}} as const;
type Option = [string, string];
interface Visit {
    historyPrefill?: { visitDate: string; values: Record<string, unknown>; measurements?: { weight: string | null; waist: string | null }; applied: boolean } | null;
    generalConsent?: ConsentSummary;
    signatureWitnessQueue?: { name: string; url: string }[];
    submittedAt?: string | null; submittedBy?: string | null; reviewedAt?: string | null;
    screeningRevision?: string;
    oralHabitOptions?: Record<string, string>;
    medicationCategories?: Record<string, string>;
    attachmentArchive?: ClinicalAttachment[]; attachments?: ClinicalAttachment[]; attachmentUploadUrl?: string;
    versions?: ScreeningVersionSummary[];
    id: number; number: string; status: string; examinationStarted: boolean; editable: boolean; submitted: boolean; clinic: string; serviceName?: string; serviceCode?: string | null; clinicType: 'umum' | 'gigi'; doctor: string;
    maternalApplicable?: boolean;
    patient: {
        name: string;
        medicalRecordNumber: string;
        gender: string | null;
        age: number | null;
        bloodType: string | null;
        allergyHistory: string | null;
        nip?: string | null;
        phone?: string | null;
        workUnit?: string | null;
        employeeStatusLabel?: string | null;
    };
    screening: Record<string, string | number | boolean | string[] | Record<string, string> | null>;
    vitalsRecordedAt?: string | null; triageRecordedAt?: string | null;
    triage: string | null; priority: string | null; printUrl: string | null; startedAt: string | null;
}
interface Props {
    visit: Visit;
    staff: { id: number; name: string; position: string }[];
    canSelectStaff: boolean;
    currentStaff: string | null;
    workflowSettings?: Partial<ClinicalWorkflowConfig>;
}
const sections = ['complaint', 'history', 'dental_history', 'vitals', 'anthropometry', 'nutrition', 'dental_pain', 'mucosa', 'systems', 'triage', 'assessment_note', 'diagnosis', 'ringkas', 'handover', 'attachments', 'dhe'] as const;
type Section = typeof sections[number];
const triageFields: { name: ScalarField; label: string; options: Option[] }[] = [
    { name: 'nyeri_dada', label: 'Nyeri dada', options: [['tidak', 'Tidak'], ['ya', 'Ya']] },
    { name: 'kejang', label: 'Kejang', options: [['tidak', 'Tidak'], ['ya', 'Ya']] },
    { name: 'nadi_teraba', label: 'Nadi', options: [['teraba', 'Teraba'], ['tidak_teraba', 'Tidak teraba']] },
    { name: 'pola_pernapasan', label: 'Pola pernapasan', options: [['normal', 'Normal'], ['tidak_normal', 'Tidak normal']] },
    { name: 'kesadaran', label: 'Kesadaran', options: [['sadar', 'Sadar'], ['menurun', 'Menurun'], ['tidak_sadar', 'Tidak sadar']] },
    { name: 'kondisi_psikiatri', label: 'Kondisi psikiatri', options: [['normal', 'Normal'], ['terganggu', 'Terganggu']] },
    { name: 'risiko_jatuh_visual', label: 'Risiko jatuh visual', options: [['rendah', 'Rendah'], ['sedang', 'Sedang'], ['tinggi', 'Tinggi']] },
];
const dentalRedFlagOptions: Option[] = [
    ['none', 'Tidak ditemukan setelah ditanyakan / diamati'],
    ['breathing', 'Sulit bernapas'],
    ['swallowing', 'Sulit menelan'],
    ['rapid_swelling', 'Pembengkakan cepat meluas / menutup mata'],
    ['severe_allergy', 'Dugaan reaksi alergi berat'],
    ['heavy_bleeding', 'Perdarahan hebat'],
    ['critical_vitals', 'TTV sangat abnormal menurut penilaian petugas'],
    ['trismus', 'Sulit membuka mulut'],
    ['fever', 'Demam / kondisi umum memburuk'],
    ['trauma', 'Trauma wajah atau rahang'],
    ['other', 'Lainnya'],
    ['unknown', 'Belum dapat dinilai'],
];
const historyOptions: Option[] = [['ada', 'Ada riwayat'], ['tidak_ada', 'Tidak ada, sudah ditanyakan'], ['belum_diketahui', 'Belum dapat diketahui']];
const dentalDiseaseOptions: Option[] = [
    ['penyakit_jantung', 'Jantung'], ['hipertensi', 'Darah tinggi / hipertensi'], ['diabetes', 'Diabetes'], ['gangguan_pembekuan', 'Kelainan pembekuan darah'],
    ['kanker', 'Kanker'], ['gastritis', 'Gastritis / maag / GERD'], ['hepatitis', 'Hepatitis'], ['lainnya', 'Lainnya'],
];
const dentalInfectionOptions: Option[] = [['hepatitis', 'Hepatitis'], ['hiv', 'HIV'], ['infeksi_lain', 'Infeksi lain'], ['tidak_ada', 'Tidak ada riwayat yang diketahui']];
const defaultOralHabitOptions = { merokok: 'Merokok', teh_kopi: 'Minum teh atau kopi', alkohol: 'Minum minuman beralkohol', tidak_ada: 'Tidak ada kebiasaan yang dilaporkan', belum_diketahui: 'Belum diketahui', lainnya: 'Lainnya' };
const dentalNursingDiagnoses: Option[] = [
    ['kesan_wajah', 'Tidak terpenuhinya kebutuhan akan kesan wajah yang sehat (abses, kista, gigi berjejal, perubahan bentuk wajah)'],
    ['bebas_cemas', 'Tidak terpenuhinya kebutuhan akan bebas dari kecemasan/stres (bruksisme, merokok)'],
    ['integritas_mukosa', 'Tidak terpenuhinya integritas jaringan mukosa (kalkulus, gigi goyang, gingivitis, sariawan, mukokel)'],
    ['integritas_tulang', 'Tidak terpenuhinya integritas jaringan tulang (ranula, kista palatum)'],
    ['perlindungan_risiko', 'Tidak terpenuhinya kebutuhan akan perlindungan dari risiko kesehatan gigi dan mulut (fraktur gigi dan rahang)'],
    ['nyeri_sendi_rahang', 'Tidak terpenuhinya kebutuhan akan bebas dari nyeri sendi rahang (TMJ)'],
    ['kondisi_gigi', 'Tidak terpenuhinya kondisi biologis gigi geligi yang baik (karies, tambalan rusak, impaksi, mahkota)'],
    ['tanggung_jawab', 'Tidak terpenuhinya kebutuhan untuk bertanggung jawab atas kesehatan gigi dan mulut (plak, kalkulus)'],
    ['pengetahuan', 'Tidak terpenuhinya kebutuhan akan pengetahuan kesehatan gigi dan mulut yang baik'],
];

const narrativeFields = ['catatan_triase', 'extraoral_notes', 'kelainan_mukosa', 'pemeriksaan_fisik', 'alasan_pengukuran_tidak_lengkap'] as const;
const narrativePrefix = 'Ringkasan otomatis. ';
const noDentalHistory = 'Tidak ada riwayat perawatan gigi atau komplikasi yang dilaporkan setelah dikonfirmasi.';
const noSpecialHistory = 'Tidak ada kondisi khusus, operasi, rawat inap yang relevan setelah dikonfirmasi.';
const previousNoSpecialHistory = 'Tidak ada kondisi khusus, operasi, rawat inap, atau kehamilan yang relevan setelah dikonfirmasi.';
const noFamilyHistory = 'Tidak ada riwayat penyakit keluarga yang relevan setelah dikonfirmasi.';

function assessmentNarratives(
    data: ScreeningValues,
    dental: boolean,
    includeSystems = true,
    bmi: string | null = null,
    bmiCategory: string | null = null,
) {
    const { general_condition, airway, circulation } = data.general_assessment;
    const generalLabels = { baik: 'Baik', cukup: 'Cukup', lemah: 'Lemah', belum_dinilai: 'Belum dinilai' };
    const airwayLabels = { bebas: 'Bebas', perlu_penilaian: 'Perlu penilaian lanjut', belum_dinilai: 'Belum dinilai' };
    const circulationLabels = { tanpa_kelainan: 'Tidak ditemukan kelainan', perlu_penilaian: 'Perlu penilaian lanjut', belum_dinilai: 'Belum dinilai' };
    const describe = (label: string, value: unknown, labels: Record<string, string>) => {
        const answer = typeof value === 'string' && Object.hasOwn(labels, value) ? labels[value] : '';
        return answer ? `${label}: ${answer}` : '';
    };
    const triage = [
        describe('Keadaan umum', general_condition, generalLabels),
        ...triageFields.map(({ name, label, options }) => describe(label, data[name], Object.fromEntries(options))),
        ...(!dental ? [describe('Jalan napas', airway, airwayLabels), describe('Sirkulasi', circulation, circulationLabels)] : []),
    ];
    const flags = dentalRedFlagOptions.filter(([key]) => data.dental_red_flags.includes(key)).map(([, label]) => label);
    const symmetry: Record<string, string> = { symmetric: 'Asimetri wajah (−)', asymmetric: 'Asimetri wajah (+)', unknown: 'Simetri wajah belum dapat dinilai' };
    const swelling: Record<string, string> = { none: 'Edema ekstraoral (−)', present: 'Edema ekstraoral (+)', unknown: 'Edema ekstraoral belum dapat dinilai' };
    const extraoral = [symmetry[data.extraoral_symmetry], swelling[data.extraoral_swelling], flags.length ? `Tanda bahaya gigi / mulut: ${flags.join(', ')}` : ''];
    const mucosa = mucosaEntries.map(([site, label]) => {
        const status = describe(label, data.mukosa_mulut[site], Object.fromEntries(mucosaOptions));
        const note = data.mukosa_mulut.catatan?.[site]?.trim().replace(/\s+/g, ' ');
        return note ? `${status || label} (${note})` : status;
    });
    const sentence = (parts: (string | undefined)[]) => parts.filter(Boolean).join('. ');
    return {
        catatan_triase: sentence(triage),
        extraoral_notes: dental ? sentence(extraoral) : '',
        kelainan_mukosa: dental ? sentence(mucosa) : '',
        pemeriksaan_fisik: dental ? '' : additionalNarrative(data, includeSystems),
        alasan_pengukuran_tidak_lengkap: assessmentNoteNarrative({ ...data, bmi, bmiCategory }),
    };
}

export function dentalNursingAssessment(assessment: GeneralNursingData): GeneralNursingData {
    const fields = ['arrival', 'companion', 'general_condition', 'progression', 'progression_notes', 'mobility', 'special_needs_status', 'special_needs', 'needs_status', 'needs',
        'initial_actions_status', 'initial_actions', 'handover_follow_up'] as const;

    return Object.fromEntries(fields.map((key) => [key, assessment[key]]).filter(([, value]) => value !== undefined));
}

export default function ScreeningForm({ visit, staff, canSelectStaff, currentStaff, workflowSettings }: Props) {
    const workflow = resolveClinicalWorkflow(workflowSettings, legacyClinicalWorkflow);
    const values = Object.fromEntries(scalarFields.map((key) => [key, visit.screening[key] == null ? '' : String(visit.screening[key])])) as Record<ScalarField, string>;
    if (visit.editable) {
        for (const key of narrativeFields) {
            if (key === 'pemeriksaan_fisik' && visit.clinicType === 'gigi') continue;
            if (values[key].startsWith(narrativePrefix) || values[key].startsWith('Ringkasan pilihan — ')) {
                values[key] = values[key].split('\n').slice(1).join('\n').trimStart();
            }
        }
    }
    const allergyHistory = visit.patient.allergyHistory?.trim() ?? '';
    const knownNoAllergy = isNoAllergyReport(allergyHistory);
    if (!values.status_alergi && allergyHistory) {
        values.status_alergi = knownNoAllergy ? 'tidak_ada' : 'ada';
    }
    if (!values.status_riwayat_penyakit && values.riwayat_penyakit) {
        values.status_riwayat_penyakit = /^(pasien menyangkal|tidak ada)/i.test(values.riwayat_penyakit.trim()) ? 'tidak_ada' : 'ada';
    }
    const savedDiseaseRisks = visit.screening.risiko_medis_gigi;
    if (!values.status_riwayat_penyakit && Array.isArray(savedDiseaseRisks) && savedDiseaseRisks.length > 0) {
        values.status_riwayat_penyakit = savedDiseaseRisks.some(value => !['tidak_ada', 'belum_diketahui'].includes(value))
            ? 'ada'
            : savedDiseaseRisks.includes('belum_diketahui') ? 'belum_diketahui' : 'tidak_ada';
    }
    if (values.status_riwayat_penyakit !== 'ada') {
        values.riwayat_penyakit = '';
        values.penyakit_nama = '';
        values.penyakit_keterangan = '';
    }
    if (values.riwayat_kondisi_khusus === previousNoSpecialHistory) values.riwayat_kondisi_khusus = noSpecialHistory;
    const list = (key: string): string[] => Array.isArray(visit.screening[key]) ? visit.screening[key].map(String) : [];
    const originalGeneral = (visit.screening.general_assessment as GeneralNursingData | null) ?? {};
    const savedGeneral = visit.editable ? {
        ...originalGeneral,
        complaint_notes: manualNarrative(String(originalGeneral.complaint_notes ?? '')),
        systems_notes: manualNarrative(String(originalGeneral.systems_notes ?? '')),
    } : originalGeneral;
    const dentalGeneral = dentalNursingAssessment(originalGeneral);
    const form = useForm<ScreeningValues>({ ...values, general_assessment: visit.clinicType === 'gigi' ? dentalGeneral : savedGeneral, vitals_unmeasurable: visit.screening.vitals_unmeasurable === true, status_riwayat_obat: values.status_riwayat_obat || (list('dental_medication_categories').includes('none') ? 'tidak_ada' : values.riwayat_obat || list('dental_medication_categories').some(v => !['unknown', 'none'].includes(v)) ? 'ada' : ''), mukosa_mulut: typeof visit.screening.mukosa_mulut === 'object' && !Array.isArray(visit.screening.mukosa_mulut) ? visit.screening.mukosa_mulut as MucosaAnswers ?? {} : {}, kebiasaan_gigi_opsi: list('kebiasaan_gigi_opsi'), dental_vitals_unmeasurable: visit.screening.dental_vitals_unmeasurable === true, dental_medication_categories: list('dental_medication_categories'), dental_red_flags: list('dental_red_flags'), pemicu_nyeri_gigi: list('pemicu_nyeri_gigi'), risiko_medis_gigi: list('risiko_medis_gigi'), riwayat_infeksi_gigi: list('riwayat_infeksi_gigi'), diagnosa_asuhan_gigi: list('diagnosa_asuhan_gigi'), konfirmasi_riwayat: visit.screening.konfirmasi_riwayat === true, general_consent_emergency_reason: '', assistance_reason: '' });
    const [historyCopied, setHistoryCopied] = useState(visit.historyPrefill?.applied === true);
    const [familyHistoryInherited, setFamilyHistoryInherited] = useState(visit.historyPrefill?.applied === true && visit.historyPrefill.values.riwayat_penyakit_keluarga === noFamilyHistory && values.riwayat_penyakit_keluarga === noFamilyHistory);
    const copyLastHistory = () => {
        if (!visit.historyPrefill) return;
        const previous = visit.historyPrefill.values;
        form.setData(data => {
            const next = { ...data };
            for (const key of scalarFields) {
                if (Object.hasOwn(previous, key) && previous[key] != null) next[key] = key === 'riwayat_kondisi_khusus' && previous[key] === previousNoSpecialHistory ? noSpecialHistory : String(previous[key]);
            }
            for (const key of ['kebiasaan_gigi_opsi', 'risiko_medis_gigi', 'riwayat_infeksi_gigi', 'dental_medication_categories'] as const) {
                if (Array.isArray(previous[key])) next[key] = previous[key].map(String);
            }
            if (previous.general_assessment && typeof previous.general_assessment === 'object' && !Array.isArray(previous.general_assessment)) {
                next.general_assessment = { ...data.general_assessment, ...previous.general_assessment as GeneralNursingData };
            }
            return next;
        });
        setHistoryCopied(true);
        setFamilyHistoryInherited(previous.riwayat_penyakit_keluarga === noFamilyHistory);
    };
    const [expanded, setExpanded] = useState<Record<Section, boolean>>({ complaint: true, history: true, dental_history: true, vitals: true, anthropometry: false, nutrition: false, dental_pain: false, mucosa: false, systems: false, triage: visit.clinicType !== 'gigi', assessment_note: true, ringkas: true, handover: false, attachments: false, dhe: false, diagnosis: false });
    const [handoverSaving, setHandoverSaving] = useState(false);
    const [attachmentPending, setAttachmentPending] = useState(false);
    const [starting, setStarting] = useState(false);
    const [otherSymptomsOpen, setOtherSymptomsOpen] = useState(false);
    const [otherHandoverOpen, setOtherHandoverOpen] = useState(false);
    const [maternalOpen, setMaternalOpen] = useState(false);
    const maternalRelevant = (visit.maternalApplicable ?? (visit.patient.gender === 'P' && (visit.patient.age == null || (visit.patient.age >= 10 && visit.patient.age <= 55))))
        || Boolean(form.data.status_kehamilan || form.data.status_menyusui || form.data.hpht || form.data.usia_kehamilan_minggu);
    const [mode, setMode] = useState('ringkas');
    const requestId = useRef<string | null>(null);
    const requestFingerprint = useRef('');
    const revision = useRef(visit.screeningRevision);
    const updateRevision = (page: Page) => {
        revision.current = (page.props.visit as Visit | undefined)?.screeningRevision;
    };
    const isDental = visit.clinicType === 'gigi';
    const associatedEnabled = (isDental ? workflow.gigi_associated_symptoms : workflow.umum_associated_symptoms) === 'perawat';
    const arrivalEnabled = (isDental ? workflow.gigi_arrival_condition : workflow.umum_arrival_condition) === 'perawat';
    const oralHabitOptions: Record<string, string> = visit.oralHabitOptions ?? defaultOralHabitOptions;
    const dentalDiseaseHistory = form.data.risiko_medis_gigi.filter(value => !['tidak_ada', 'belum_diketahui'].includes(value))
        .map(value => value === 'lainnya' ? form.data.risiko_medis_gigi_lainnya || 'Lainnya' : dentalDiseaseOptions.find(([key]) => key === value)?.[1] ?? value).join(', ');
    const dentalInfectionHistory = form.data.riwayat_infeksi_gigi
        .map(value => value === 'infeksi_lain' ? form.data.riwayat_infeksi_gigi_lainnya || 'Infeksi lain' : dentalInfectionOptions.find(([key]) => key === value)?.[1] ?? value).join(', ');
    const dentalHabitHistory = form.data.kebiasaan_gigi_opsi
        .map(value => value === 'lainnya' && form.data.kebiasaan_gigi ? form.data.kebiasaan_gigi : oralHabitOptions[value] ?? value).join(', ');
    const dentalMedicationHistory = form.data.dental_medication_categories.filter(value => !['none', 'unknown'].includes(value))
        .map(value => value === 'other' ? form.data.dental_medication_categories_other || 'Obat lain' : (visit.medicationCategories ?? {})[value] ?? value).join(', ');
    const editable = visit.editable;
    const assessmentStarted = Boolean(visit.startedAt) || visit.submitted;
    const canFill = editable && assessmentStarted;
    const hasGeneralComplaintDetails = !isDental && (
        Boolean(form.data.skala_nyeri)
        || ['location', 'character', 'pattern', 'triggers', 'relief', 'progression', 'progression_notes']
            .some((field) => Boolean(String(originalGeneral[field] ?? '').trim() || String(form.data.general_assessment[field] ?? '').trim()))
        || Boolean(manualNarrative(String(originalGeneral.complaint_notes ?? '')).trim() || manualNarrative(String(form.data.general_assessment.complaint_notes ?? '')).trim())
        || Object.keys(form.errors).some((key) => key === 'skala_nyeri' || key.startsWith('general_assessment.complaint') || key.startsWith('general_assessment.progression'))
    );
    const hasGeneralSystems = !isDental && (
        Object.values(originalGeneral.systems ?? {}).some((entry) => (entry?.status && entry.status !== 'not_assessed') || Boolean(entry?.notes?.trim()))
        || Object.values(form.data.general_assessment.systems ?? {}).some((entry) => (entry?.status && entry.status !== 'not_assessed') || Boolean(entry?.notes?.trim()))
        || Boolean(manualNarrative(String(originalGeneral.systems_notes ?? '')).trim() || manualNarrative(String(form.data.general_assessment.systems_notes ?? '')).trim())
        || Object.keys(form.errors).some((key) => key.startsWith('general_assessment.systems'))
    );
    const hasGeneralNutrition = !isDental && (
        Boolean(form.data.skrining_gizi)
        || ['mobility', 'special_needs_status', 'special_needs'].some((field) => Boolean(String(originalGeneral[field] ?? '').trim() || String(form.data.general_assessment[field] ?? '').trim()))
        || Object.keys(form.errors).some((key) => key === 'skrining_gizi' || key.startsWith('general_assessment.special_needs') || key === 'general_assessment.mobility')
    );
    const formErrors = form.errors as Record<string, string | undefined>;
    const hasDentalHistory = isDental && (
        Boolean(form.data.riwayat_perawatan_gigi.trim() || form.data.kebiasaan_gigi_opsi.length || form.data.kebiasaan_gigi.trim() || form.data.kebiasaan_perawatan_mulut.trim())
        || ['riwayat_perawatan_gigi', 'kebiasaan_gigi_opsi', 'kebiasaan_gigi', 'kebiasaan_perawatan_mulut'].some((key) => Boolean(formErrors[key]))
    );
    const hasDentalPainDetails = isDental && (
        Boolean(form.data.lokasi_nyeri_gigi || form.data.skala_nyeri || form.data.durasi_keluhan_gigi || form.data.pemicu_nyeri_gigi.length || form.data.nyeri_karakter || form.data.nyeri_pereda || form.data.nyeri_dampak)
        || ['progression', 'progression_notes'].some((field) => Boolean(String(originalGeneral[field] ?? '').trim() || String(form.data.general_assessment[field] ?? '').trim()))
        || ['lokasi_nyeri_gigi', 'skala_nyeri', 'durasi_keluhan_gigi', 'pemicu_nyeri_gigi', 'pemicu_nyeri_gigi_lainnya', 'nyeri_karakter', 'nyeri_pereda', 'nyeri_dampak'].some((key) => Boolean(formErrors[key]))
    );
    const hasDentalMucosa = isDental && (
        mucosaEntries.some(([site]) => Boolean(form.data.mukosa_mulut[site] || form.data.mukosa_mulut.catatan?.[site]?.trim()))
        || Boolean(manualNarrative(form.data.kelainan_mukosa).trim() || form.data.observasi_mulut.trim() || form.data.extraoral_symmetry || form.data.extraoral_swelling || form.data.extraoral_notes)
        || Object.keys(form.errors).some((key) => key.startsWith('mukosa_mulut') || ['kelainan_mukosa', 'observasi_mulut', 'extraoral_symmetry', 'extraoral_swelling', 'extraoral_notes'].includes(key))
    );
    const hasDentalAdditional = isDental && (
        Boolean(form.data.skrining_gizi || form.data.pemeriksaan_fisik.trim())
        || ['mobility', 'special_needs_status', 'special_needs'].some((field) => Boolean(String(originalGeneral[field] ?? '').trim() || String(form.data.general_assessment[field] ?? '').trim()))
        || ['skrining_gizi', 'pemeriksaan_fisik', 'general_assessment.mobility', 'general_assessment.special_needs_status', 'general_assessment.special_needs'].some((key) => Boolean(formErrors[key]))
    );
    const showGeneralComplaintDetails = !isDental && (workflow.umum_complaint_details === 'perawat' || hasGeneralComplaintDetails);
    const showGeneralSystems = !isDental && (['perawat', 'keduanya'].includes(workflow.umum_system_review) || hasGeneralSystems);
    const showGeneralNutrition = !isDental && (workflow.umum_nutrition_needs === 'perawat' || hasGeneralNutrition);
    const anthropometryMode = isDental ? workflow.gigi_anthropometry_mode : workflow.umum_anthropometry_mode;
    const showAnthropometry = anthropometryMode === 'ringkas' || mode === 'lengkap' || Boolean(
        form.data.berat_badan || form.data.tinggi_badan || form.data.lingkar_perut || form.data.alasan_pengukuran_tidak_lengkap
        || form.errors.berat_badan || form.errors.tinggi_badan || form.errors.lingkar_perut || form.errors.alasan_pengukuran_tidak_lengkap,
    );
    const showDentalHistory = isDental && (workflow.gigi_dental_history === 'perawat' || hasDentalHistory);
    const showDentalPainDetails = isDental && (workflow.gigi_pain_details === 'perawat' || hasDentalPainDetails);
    const showDentalMucosa = isDental && (['perawat', 'keduanya'].includes(workflow.gigi_mucosa_observation) || hasDentalMucosa);
    const showDentalAdditional = isDental && (workflow.gigi_additional_assessment === 'perawat' || hasDentalAdditional);
    const showDentalDiagnosis = isDental && (workflow.gigi_nursing_diagnosis === 'perawat' || form.data.diagnosa_asuhan_gigi.length > 0 || Boolean(formErrors.diagnosa_asuhan_gigi));
    const showDentalDhe = isDental && (workflow.gigi_dhe === 'perawat' || Boolean(form.data.dhe_status || form.data.dhe_catatan || formErrors.dhe_status || formErrors.dhe_catatan));
    const showNutrition = isDental ? showDentalAdditional : showGeneralNutrition;
    const bmi = Number(form.data.berat_badan) > 0 && Number(form.data.tinggi_badan) > 0 ? (Number(form.data.berat_badan) / (Number(form.data.tinggi_badan) / 100) ** 2).toFixed(2) : null;
    const bmiCategory = classifyAsiaPacificBmi(bmi ? Number(bmi) : null, visit.patient.age);
    const narratives = assessmentNarratives(form.data, isDental, showGeneralSystems, bmi, bmiCategory);
    const generalComplaintNarrative = showGeneralComplaintDetails && editable ? complaintNarrative(form.data) : '';
    const generalSystemsNarrative = showGeneralSystems && editable ? systemsNarrative(form.data.general_assessment.systems) : '';
    const narrativeLine = (name: typeof narrativeFields[number]) =>
        editable && narratives[name] ? `${narrativePrefix}${narratives[name].replace(/[.\s]+$/, '')}.` : '';
    const narrativeField = (name: typeof narrativeFields[number], label: string, required = false) => {
        const line = narrativeLine(name);
        const lead = line ? `${line}\n` : '';
        return <Field error={form.errors[name]} htmlFor={name} label={label} required={required}>
            <Textarea id={name} rows={4} maxLength={name === 'pemeriksaan_fisik' ? 5000 : name === 'kelainan_mukosa' ? 2000 + lead.length : 2000}
                placeholder={assessmentPlaceholders[name]} required={required} value={lead + form.data[name]}
                onFocus={event => {
                    const input = event.currentTarget;
                    if (input.selectionStart < lead.length && input.selectionStart === input.selectionEnd) {
                        input.setSelectionRange(lead.length, lead.length);
                    }
                }}
                onChange={event => {
                    const value = event.target.value;
                    if (value.startsWith(lead)) update(name, value.slice(lead.length));
                    else if (!value) update(name, '');
                }} />
        </Field>;
    };
    const numericTriage = evaluateVitalsTriage(form.data, isDental);
    const dentalEmergency = isDental && (form.data.dental_red_flags.some((flag) => ['breathing', 'swallowing', 'rapid_swelling', 'severe_allergy', 'heavy_bleeding', 'critical_vitals'].includes(flag)) || /Sulit menelan|Sulit bernapas/.test(form.data.keluhan_tambahan));
    const emergency = numericTriage.emergency || dentalEmergency || form.data.nyeri_dada === 'ya' || form.data.kejang === 'ya' || form.data.nadi_teraba === 'tidak_teraba' || form.data.kesadaran === 'tidak_sadar' || form.data.pola_pernapasan === 'tidak_normal';
    const normalGeneral = { general_condition: 'baik', ...(!isDental ? { airway: 'bebas', circulation: 'tanpa_kelainan' } : {}) };
    const triageAnswersNormal = allTriageAnswersNormal(form.data) && Object.entries(normalGeneral).every(([key, value]) => form.data.general_assessment[key] === value);
    const triageHasAbnormal = hasAbnormalTriageAnswer(form.data) || Object.entries(normalGeneral).some(([key, value]) => Boolean(form.data.general_assessment[key]) && form.data.general_assessment[key] !== value);
    const triage = form.data.triase_perawat || (visit.submitted ? visit.triage : null);
    const responseLabel = triage === 'merah' ? 'Merah · perlu respons segera' : triage === 'kuning' ? 'Kuning · perlu penilaian lanjut' : 'Hijau · prioritas rutin';
    useUnsavedChangesGuard(canFill && form.isDirty && !form.processing);
    const liveBloodPressure = form.data.td_sistole || form.data.td_diastole ? `${form.data.td_sistole || '?'} / ${form.data.td_diastole || '?'}` : null;
    const liveMaternalSummary = [
        form.data.status_kehamilan === 'hamil' ? `Sedang hamil${form.data.usia_kehamilan_minggu ? ` (${form.data.usia_kehamilan_minggu} mgg)` : ''}` : form.data.status_kehamilan === 'kemungkinan_hamil' ? 'Kemungkinan hamil' : null,
        form.data.status_menyusui === 'ya' ? 'Menyusui (ASI)' : null,
    ].filter(Boolean).join(' · ') || null;
    const quickNormalTriage = (id: string) => <label className={`flex items-center gap-2 text-sm leading-6 ${triageHasAbnormal ? 'cursor-not-allowed text-neutral-500' : 'cursor-pointer text-neutral-700'}`} htmlFor={id}>
        <Checkbox checked={triageAnswersNormal} className="shrink-0" disabled={triageHasAbnormal} id={id} onCheckedChange={(checked) => form.setData((data) => ({ ...data, ...quickNormalTriagePatch(checked === true), general_assessment: { ...data.general_assessment, ...Object.fromEntries(Object.entries(normalGeneral).map(([key, value]) => [key, checked === true ? value : ''])) } }))} />
        <span>Semua jawaban kondisi awal normal setelah diperiksa{triageHasAbnormal && <span className="text-neutral-500"> · ada temuan tidak normal</span>}</span>
    </label>;
    const update = (name: ScalarField, value: string) => {
        if (name === 'riwayat_penyakit_keluarga') setFamilyHistoryInherited(false);
        form.setData(data => ({
            ...data, [name]: value,
            ...(name === 'status_riwayat_penyakit' && value !== 'ada' ? { risiko_medis_gigi: value ? [value] : [], risiko_medis_gigi_lainnya: '', riwayat_penyakit: '', penyakit_nama: '', penyakit_keterangan: '' } : {}),
            ...(name === 'status_riwayat_penyakit' && value === 'ada' ? { risiko_medis_gigi: data.risiko_medis_gigi.filter(v => !['tidak_ada', 'belum_diketahui'].includes(v)) } : {}),
            ...(name === 'status_riwayat_obat' && value !== 'ada' ? { dental_medication_categories: value === 'tidak_ada' ? ['none'] : value ? ['unknown'] : [], dental_medication_categories_other: '', riwayat_obat: '' } : {}),
            ...(name === 'status_riwayat_obat' && value === 'ada' ? { dental_medication_categories: data.dental_medication_categories.filter(v => !['none', 'unknown'].includes(v)) } : {}),
            ...(name === 'dhe_status' && value !== 'ya' ? { dhe_catatan: '' } : {}),
        }));
    };
    const setChoices = (name: keyof typeof otherDetails, selected: string[]) => {
        const item = otherDetails[name];
        form.setData(data => ({
            ...data,
            [name]: selected,
            [item.field]: selected.includes(item.option) ? data[item.field] : '',
        }));
    };
    const otherInput = (name: keyof typeof otherDetails) => {
        const item = otherDetails[name];
        return form.data[name].includes(item.option) ? <Field htmlFor={item.field} label={item.label} required error={form.errors[item.field]}><Textarea placeholder={`Catat ${item.label.toLocaleLowerCase('id')}`} required id={item.field} maxLength={2000} value={form.data[item.field]} onChange={e => update(item.field, e.target.value)} /></Field> : null;
    };
    const allSections = (open: boolean) => setExpanded(Object.fromEntries(sections.map((key) => [key, open])) as Record<Section, boolean>);
    const onError = () => allSections(true);
    function save(action: 'draf' | 'kirim') {
        if (!canFill) return;
        if (attachmentPending) {
            setExpanded((state) => ({ ...state, attachments: true }));
            toast.warning('Unggah atau batalkan berkas di bagian Berkas pendukung sebelum menyimpan pengkajian.');
            return;
        }
        const payload = { ...form.data, tindakan: action, screening_revision: revision.current, handover_enabled: false };
        if (!isDental) payload.general_assessment = {
            ...form.data.general_assessment,
            ...(showGeneralComplaintDetails ? { complaint_notes: composeNarrative(generalComplaintNarrative, String(form.data.general_assessment.complaint_notes ?? '')) } : {}),
            ...(showGeneralSystems ? { systems_notes: composeNarrative(generalSystemsNarrative, String(form.data.general_assessment.systems_notes ?? '')) } : {}),
        };
        payload.general_assessment = { ...payload.general_assessment };
        for (const key of ['needs_status', 'needs', 'initial_actions_status', 'initial_actions', 'handover_follow_up']) delete payload.general_assessment[key];
        if (!isDental) delete (payload as Partial<typeof payload>).pemeriksaan_fisik;
        if (isDental && !form.data.risiko_medis_gigi.includes('belum_diketahui')) delete (payload as Partial<typeof payload>).catatan_medis_gigi;
        for (const key of narrativeFields) {
            if (key === 'pemeriksaan_fisik') continue;
            if (key === 'kelainan_mukosa' && !showDentalMucosa) continue;
            const line = narrativeLine(key);
            const note = form.data[key];
            if (line) payload[key] = [line, note].filter(Boolean).join('\n');
        }
        const fingerprint = JSON.stringify(payload);
        if (fingerprint !== requestFingerprint.current || !requestId.current) { requestId.current = crypto.randomUUID(); requestFingerprint.current = fingerprint; }
        form.transform(() => ({ ...payload, request_id: requestId.current }));
        form.post(`/pelayanan/screening/${visit.id}`, { preserveScroll: true, onError, onSuccess: (page) => { updateRevision(page); requestId.current = null; form.setDefaults(); } });
    }
    function saveHandover() {
        if (!canFill || handoverSaving) return;
        setHandoverSaving(true);
        router.post(`/pelayanan/screening/${visit.id}/serah-terima`, {
            screening_revision: revision.current,
            revision_reason: form.data.revision_reason,
            assistance_reason: form.data.assistance_reason,
            petugas_id: form.data.petugas_id,
            general_assessment: Object.fromEntries(['needs_status', 'needs', 'initial_actions_status', 'initial_actions', 'handover_follow_up'].map(key => [key, form.data.general_assessment[key] ?? null])),
            ...(isDental ? { catatan_medis_gigi: form.data.catatan_medis_gigi } : { pemeriksaan_fisik: [narrativeLine('pemeriksaan_fisik'), form.data.pemeriksaan_fisik].filter(Boolean).join('\n') }),
        }, { preserveScroll: true, preserveState: true, onSuccess: updateRevision, onError: (errors) => { form.setError(errors); }, onFinish: () => setHandoverSaving(false) });
    }
    function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); save('kirim'); }
    function start() {
        setStarting(true);
        router.post(`/pelayanan/screening/${visit.id}/mulai`, { petugas_id: form.data.petugas_id, assistance_reason: form.data.assistance_reason }, { preserveScroll: true, onFinish: () => setStarting(false), onSuccess: updateRevision, onError: (errors) => { form.setError(errors); onError(); } });
    }
    const section = (id: Section, title: string, description: string, children: ReactNode) =>
        <AssessmentSection key={id} id={id} title={title} description={description} open={expanded[id]} onToggle={() => setExpanded((state) => ({ ...state, [id]: !state[id] }))}>{children}</AssessmentSection>;
    const showOptional = (...names: (ScalarField | 'dental_red_flags' | 'pemicu_nyeri_gigi' | 'risiko_medis_gigi' | 'riwayat_infeksi_gigi')[]) => mode === 'lengkap' || names.some((name) => Boolean(form.errors[name]) || form.data[name].length > 0);
    const text = (name: keyof typeof assessmentPlaceholders, label: string, required = false, multiline = false, visibleInCompact = false) => (required || visibleInCompact || showOptional(name)) && <Field error={form.errors[name]} htmlFor={name} label={label} required={required}>{multiline ? <Textarea id={name} maxLength={name === 'alasan_pengukuran_tidak_lengkap' ? 2000 : 5000} onChange={(event) => update(name, event.target.value)} placeholder={assessmentPlaceholders[name]} required={required} value={form.data[name]} /> : <Input id={name} maxLength={255} onChange={(event) => update(name, event.target.value)} placeholder={assessmentPlaceholders[name]} required={required} value={form.data[name]} />}</Field>;
    const numeric = (name: ScalarField, label: string, unit: string, required = false, step = '1', max = 300, visibleInCompact = false) => (required || visibleInCompact || showOptional(name)) && <Field error={form.errors[name]} htmlFor={name} label={`${label} (${unit})`} required={required && !(isDental ? form.data.dental_vitals_unmeasurable : form.data.vitals_unmeasurable)}><Input id={name} inputMode="decimal" min="0" max={max} onChange={(event) => update(name, event.target.value)} placeholder="Hasil pengukuran" step={step} type="number" value={form.data[name]} /></Field>;
    const single = (name: ScalarField, label: string, options: Option[], required = true, compact = !required) => <ChoiceGroup error={form.errors[name]} label={label} name={name} options={options} required={required} compact={compact} selected={form.data[name] ? [form.data[name]] : []} onChange={(value) => update(name, value[0] ?? '')} single />;
    const bloodPressure = () => <Field htmlFor="td_sistole" label="Tekanan darah (mmHg)" required={!(isDental ? form.data.dental_vitals_unmeasurable : form.data.vitals_unmeasurable)} error={[form.errors.td_sistole, form.errors.td_diastole].filter(Boolean).join(' ')}>
        <div role="group" aria-label="Tekanan darah dalam milimeter raksa" className="flex h-10 min-w-0 items-center overflow-hidden rounded-lg border border-neutral-200 bg-surface focus-within:ring-2 focus-within:ring-neutral-400">
            <Input className="h-full min-w-0 rounded-none border-0 text-center shadow-none focus-visible:ring-0" aria-label="Tekanan sistole" id="td_sistole" inputMode="numeric" min="30" max="300" onChange={(event) => update('td_sistole', event.target.value)} placeholder="Sistole" step="1" type="number" value={form.data.td_sistole} />
            <span className="shrink-0 text-neutral-500" aria-hidden="true">/</span>
            <Input className="h-full min-w-0 rounded-none border-0 text-center shadow-none focus-visible:ring-0" aria-label="Tekanan diastole" id="td_diastole" inputMode="numeric" min="20" max="200" onChange={(event) => update('td_diastole', event.target.value)} placeholder="Diastole" step="1" type="number" value={form.data.td_diastole} />
        </div>
    </Field>;
    const anthropometry = <>
        <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {numeric('berat_badan', 'Berat badan', 'kg', false, '0.1', 500, true)}
            {numeric('tinggi_badan', 'Tinggi badan', 'cm', false, '0.1', 300, true)}
            {numeric('lingkar_perut', 'Lingkar perut', 'cm', false, '0.1', 300, true)}
            <Field htmlFor="bmi" label="IMT (kg/m²)"><Input id="bmi" readOnly value={bmi ? `${bmi}${bmiCategory ? ` · ${bmiCategory}` : ''}` : ''} placeholder="Belum dihitung" className="bg-neutral-50 tabular-nums" /></Field>
        </div>
        <p className="text-xs leading-5 text-neutral-500">IMT dihitung dari berat dan tinggi badan sesuai klasifikasi Kemenkes Asia-Pasifik (dewasa ≥18 tahun).</p>
    </>;
    const assistance = canSelectStaff && <Card><CardHeader><CardTitle>Bantuan pengkajian admin</CardTitle></CardHeader><CardContent className="space-y-4">
        <p className="text-sm text-neutral-600">Anda menginput sebagai operator bantuan admin. Pilih petugas yang melakukan pengkajian; tanda tangannya tidak ditambahkan otomatis pada hasil input admin.</p>
        <AssistanceReasonField error={form.errors.assistance_reason} id="assistance-reason" value={form.data.assistance_reason} onChange={(value) => form.setData('assistance_reason', value)} disabled={form.processing} />
    </CardContent></Card>;
    const historyConfirmation = <>
        <label className="flex cursor-pointer items-start gap-2 text-sm leading-6">
            <Checkbox className="mt-1 shrink-0" id="konfirmasi_riwayat" aria-invalid={Boolean(form.errors.konfirmasi_riwayat)} aria-describedby={form.errors.konfirmasi_riwayat ? "konfirmasi-riwayat-error" : undefined} checked={form.data.konfirmasi_riwayat} disabled={!canFill || form.processing} onCheckedChange={(checked) => form.setData('konfirmasi_riwayat', checked === true)} />
            <span>Saya sudah meninjau riwayat jangka panjang dan memperbarui perubahan yang diketahui. <span className="text-red-600">*</span></span>
        </label>
        {form.errors.konfirmasi_riwayat && <p className="text-xs text-red-600" id="konfirmasi-riwayat-error" role="alert">{form.errors.konfirmasi_riwayat}</p>}
    </>;
    const painScale = <Field error={form.errors.skala_nyeri} htmlFor="skala_nyeri" label="Skala nyeri (0–10)"><Select id="skala_nyeri" value={form.data.skala_nyeri} onChange={(event) => update('skala_nyeri', event.target.value)}><option value="">Belum dikaji</option>{Array.from({ length: 11 }, (_, value) => <option key={value} value={value}>{value}{value === 0 ? ' · Tidak nyeri' : ''}</option>)}</Select></Field>;
    const allergyDetails = <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <div className="min-w-0 col-span-full">{text('alergi_jenis', 'Jenis / pemicu alergi', false, false, true)}</div>
        <div className="min-w-0 col-span-full">{text('riwayat_alergi', 'Rincian alergi obat / makanan / lainnya', true, true)}</div>
        {text('alergi_reaksi', 'Reaksi alergi', true, true)}
        {text('alergi_keparahan', 'Keparahan alergi (jika diketahui)', false, true, true)}
    </div>;
    const generalExtra = (part: 'visit' | 'triage' | 'complaint' | 'history' | 'systems' | 'additional' | 'conclusion', nutritionField?: ReactNode) => (
        <GeneralNursingAssessment
            complaint={form.data.keluhan}
            complaintNarrative={generalComplaintNarrative}
            delegatedToDoctor={!isDental && (!showGeneralComplaintDetails || !showGeneralSystems)}
            dental={isDental}
            errors={form.errors}
            includeComplaintNote={part !== 'complaint'}
            informationSource={form.data.sumber_informasi}
            nutritionField={nutritionField}
            onChange={value => form.setData(data => ({ ...data, general_assessment: value, riwayat_kondisi_khusus: !isDental && data.riwayat_kondisi_khusus === noSpecialHistory && (['ada', 'belum_diketahui'].includes(String(value.hospitalization_status ?? '')) || ['ada', 'belum_diketahui'].includes(String(value.surgery_status ?? ''))) ? '' : data.riwayat_kondisi_khusus }))}
            onOtherHandoverOpenChange={setOtherHandoverOpen}
            otherHandoverOpen={otherHandoverOpen}
            section={part}
            showSystemSummary={showGeneralSystems}
            systemsNarrative={generalSystemsNarrative}
            value={form.data.general_assessment}
        />
    );
    const generalSafety = (
        <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 sm:p-5">
            <div className="grid min-w-0 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {triageFields.map((field) => <div key={field.name} className="min-w-0 rounded-lg border border-neutral-200 bg-surface p-3">{single(field.name, field.label, field.options, false)}</div>)}
                <div className="min-w-0 xl:col-span-2">{narrativeField('catatan_triase', 'Catatan kondisi awal / triase')}</div>
            </div>
            {isDental ? <ChoiceGroup label="Keadaan umum" name="general-general_condition" options={[["baik", "Baik"], ["cukup", "Cukup"], ["lemah", "Lemah"], ["belum_dinilai", "Belum dinilai"]]} selected={form.data.general_assessment.general_condition ? [String(form.data.general_assessment.general_condition)] : []} single compact onChange={items => form.setData('general_assessment', { ...form.data.general_assessment, general_condition: items[0] ?? '' })} /> : generalExtra('triage')}
            {quickNormalTriage('triage-quick-normal-compact')}
            <Field htmlFor="triase_perawat" label="Kebutuhan respons awal" error={form.errors.triase_perawat}>
                <Select id="triase_perawat" value={form.data.triase_perawat} onChange={event => form.setData('triase_perawat', event.target.value)} disabled={!canFill}>
                    <option value="">Belum dipilih</option>
                    <option value="hijau">Hijau · prioritas rutin</option>
                    <option value="kuning">Kuning · perlu penilaian lanjut</option>
                    <option value="merah">Merah · perlu respons segera</option>
                </Select>
                {!form.data.triase_perawat && <p className="text-xs text-neutral-600">Belum dipilih untuk penilaian saat ini.</p>}
                {visit.submitted && !visit.screening.triase_perawat && visit.triage && !form.data.triase_perawat && <p className="text-xs text-neutral-600">Kesimpulan triase lama: {visit.triage}. Pilih ulang hanya bila kondisi dinilai kembali.</p>}
            </Field>
            {emergency && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">Ada tanda bahaya yang memerlukan respons segera. Hubungi dokter dan ikuti prosedur kegawatdaruratan klinik; tinjau pilihan triase sebelum meneruskan pasien.</p>}
            {triage && <div role="status" className={`rounded-lg border p-3 text-sm ${triage === 'merah' ? 'border-red-200 bg-red-50 text-red-900' : triage === 'kuning' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}><strong>{form.data.triase_perawat ? 'Pilihan perawat' : 'Kesimpulan triase lama'}: {responseLabel}.</strong> {triage === 'merah' ? 'Segera hubungi dokter dan ikuti prosedur kegawatdaruratan klinik; jangan menunda pertolongan untuk melengkapi formulir.' : 'Catat sesuai penilaian klinis dan komunikasikan temuan penting kepada dokter.'}</div>}
        </div>
    );
    const assessmentNoteField = editable
        ? narrativeField(
            'alasan_pengukuran_tidak_lengkap',
            'Catatan pengkajian',
            isDental ? form.data.dental_vitals_unmeasurable : form.data.vitals_unmeasurable,
        )
        : text(
            'alasan_pengukuran_tidak_lengkap',
            'Catatan pengkajian',
            isDental ? form.data.dental_vitals_unmeasurable : form.data.vitals_unmeasurable,
            true,
            true,
        );
    const dentalExtraoralFields = <div className="grid min-w-0 gap-4 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 md:grid-cols-2 sm:p-5" aria-label="Observasi wajah dan mukosa mulut">
        <div className="space-y-4">
            {single('extraoral_symmetry', 'Simetri wajah', [['symmetric', 'Tampak simetris'], ['asymmetric', 'Tampak asimetris'], ['unknown', 'Belum dapat dinilai']], false)}
            {single('extraoral_swelling', 'Pembengkakan wajah / rahang', [['none', 'Tidak tampak'], ['present', 'Tampak pembengkakan'], ['unknown', 'Belum dapat dinilai']], false)}
        </div>
        {narrativeField('extraoral_notes', 'Catatan observasi wajah', form.data.extraoral_symmetry === 'asymmetric' || form.data.extraoral_swelling === 'present')}
        {dentalEmergency && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800 md:col-span-2">Perlu respons segera. Hubungi dokter gigi penanggung jawab atau petugas medis yang sedang bertugas. Dahulukan pertolongan awal sesuai SOP klinik.</p>}
    </div>;

    const dentalHealth = <div className="space-y-4 border-t border-neutral-200 pt-4">
        {single('status_riwayat_obat', 'Penggunaan obat saat ini', [['ada', 'Ada obat yang digunakan'], ['tidak_ada', 'Tidak menggunakan obat'], ['belum_diketahui', 'Belum diketahui']])}
        {form.data.status_riwayat_obat === 'ada' && <>
            <div className="space-y-3 md:col-span-2">
                {visit.medicationCategories && <ChoiceGroup
                    name="dental_medication_categories"
                    label="Kategori obat yang dilaporkan"
                    options={Object.entries(visit.medicationCategories).filter(([key]) => !['none', 'unknown'].includes(key))}
                    selected={form.data.dental_medication_categories}
                    error={form.errors.dental_medication_categories}
                    onChange={(value) => setChoices('dental_medication_categories', value)}
                />}{otherInput('dental_medication_categories')}
                {text('riwayat_obat', 'Obat yang sedang digunakan', false, true, true)}
                <p className="mt-1 text-xs text-neutral-600">Tanyakan antikoagulan, antiplatelet, obat diabetes dan antihipertensi. Catat nama dan dosis bila diketahui.</p>
            </div></>}
    </div>;
    const mucosa = form.data.mukosa_mulut;
    const allMucosaNormal = mucosaEntries.every(([site]) => mucosa[site] === 'normal');
    const hasProtectedMucosa = (answers: MucosaAnswers, note: string) => Boolean(note.trim()) || mucosaEntries.some(([site]) =>
        ['abnormal', 'belum_dinilai'].includes(answers[site] ?? '') || Boolean(answers.catatan?.[site]?.trim()),
    );
    const mucosaShortcutDisabled = hasProtectedMucosa(mucosa, form.data.kelainan_mukosa);
    const setAllMucosaNormal = (checked: boolean) => form.setData(data => {
        if (hasProtectedMucosa(data.mukosa_mulut, data.kelainan_mukosa)) return data;
        const statuses = Object.fromEntries(mucosaEntries.map(([site]) => [site, checked ? 'normal' : '']));
        return { ...data, mukosa_mulut: { ...data.mukosa_mulut, ...statuses } };
    });
    const dentalProgression = <GeneralNursingAssessment section="complaint" dental value={form.data.general_assessment} complaint="" errors={form.errors} onChange={value => form.setData('general_assessment', value)} />;
    const dentalHistoryFields = <>
        {text('riwayat_perawatan_gigi', 'Riwayat perawatan gigi', false, true, true)}
        <label className="flex items-start gap-2 text-sm leading-6">
            <Checkbox id="riwayat_perawatan_gigi-none" className="mt-1 shrink-0"
                checked={form.data.riwayat_perawatan_gigi === noDentalHistory}
                disabled={Boolean(form.data.riwayat_perawatan_gigi.trim() && form.data.riwayat_perawatan_gigi !== noDentalHistory)}
                onCheckedChange={checked => update('riwayat_perawatan_gigi', checked === true ? noDentalHistory : '')} />
            <span>Tidak ada riwayat perawatan gigi atau komplikasi setelah dikonfirmasi</span>
        </label>
        <ChoiceGroup name="kebiasaan_gigi_opsi" label="Kebiasaan yang dilaporkan pasien" options={Object.entries(oralHabitOptions).filter(([key]) => ['merokok', 'teh_kopi', 'alkohol', 'tidak_ada', 'belum_diketahui', 'lainnya'].includes(key) || form.data.kebiasaan_gigi_opsi.includes(key))} error={form.errors.kebiasaan_gigi_opsi} selected={form.data.kebiasaan_gigi_opsi} onChange={value => form.setData(data => ({ ...data, kebiasaan_gigi_opsi: value }))} />
        {text('kebiasaan_gigi', 'Keterangan kebiasaan', form.data.kebiasaan_gigi_opsi.includes('lainnya'), true, Boolean(form.data.kebiasaan_gigi))}
        {text('kebiasaan_perawatan_mulut', 'Perawatan dan kebersihan mulut sehari-hari', false, true)}
    </>;
    const dentalPainFields = <>
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="grid min-w-0 content-start gap-4">
                {text('lokasi_nyeri_gigi', 'Lokasi nyeri gigi / gusi', false, false, true)}
                {painScale}
            </div>
            <Field className="md:grid-rows-[auto_minmax(0,1fr)]" htmlFor="durasi_keluhan_gigi" label="Pola dan durasi episode nyeri" error={form.errors.durasi_keluhan_gigi}>
                <Textarea className="md:h-full md:min-h-16" id="durasi_keluhan_gigi" rows={2} maxLength={255} value={form.data.durasi_keluhan_gigi} placeholder={assessmentPlaceholders.durasi_keluhan_gigi} onChange={event => update('durasi_keluhan_gigi', event.target.value)} />
            </Field>
        </div>
        <ChoiceGroup error={form.errors.pemicu_nyeri_gigi} label="Pemicu nyeri gigi" name="pemicu_nyeri_gigi" options={[
            ['dingin', 'Dingin'], ['manis', 'Manis'], ['mengunyah', 'Mengunyah'], ['panas', 'Panas'], ['spontan', 'Spontan'], ['lainnya', 'Lainnya'], ['tidak_ada', 'Tidak ada pemicu'],
        ]} selected={form.data.pemicu_nyeri_gigi} onChange={(value) => setChoices('pemicu_nyeri_gigi', value)} />{otherInput('pemicu_nyeri_gigi')}
        {text('nyeri_karakter', 'Karakter nyeri dan penjalarannya', false, true)}
        {text('nyeri_pereda', 'Hal yang mengurangi nyeri', false, true)}
        {text('nyeri_dampak', 'Dampak nyeri pada aktivitas atau tidur', false, true)}
        {dentalProgression}
    </>;
    const dentalMucosaFields = <>
        {dentalExtraoralFields}
        <div className="grid min-w-0 items-start gap-4 md:grid-cols-2">
            {mucosaEntries.map(([site, label]) => {
                const status = mucosa[site];
                const notes = mucosa.catatan?.[site] ?? '';
                const notesError = form.errors[`mukosa_mulut.catatan.${site}`];
                const abnormal = status === 'abnormal';
                const notesLabel = abnormal ? 'Uraian temuan' : 'Catatan tambahan';
                return <section key={site} className="min-w-0 space-y-3 rounded-lg border border-neutral-200 p-4">
                    <ChoiceGroup name={`mukosa-${site}`} label={label} options={mucosaOptions} selected={status ? [status] : []} single compact
                        error={form.errors[`mukosa_mulut.${site}`]} onChange={items => form.setData(data => ({ ...data, mukosa_mulut: { ...data.mukosa_mulut, [site]: items[0] ?? '' } }))} />
                    <details open={abnormal || Boolean(notes || notesError)} className="space-y-2">
                        <summary className="cursor-pointer text-xs font-medium text-neutral-600">{notesLabel}</summary>
                        <Field htmlFor={`mukosa-${site}-notes`} label={`${notesLabel} - ${label}`} required={abnormal && !form.data.kelainan_mukosa.trim()} error={notesError}>
                            <Textarea id={`mukosa-${site}-notes`} rows={2} maxLength={2000} value={notes} onChange={event => {
                                const note = event.target.value;
                                form.setData(data => ({ ...data, mukosa_mulut: { ...data.mukosa_mulut, catatan: { ...data.mukosa_mulut.catatan, [site]: note } } }));
                            }} />
                        </Field>
                    </details>
                </section>;
            })}
        </div>
        <label className="flex items-start gap-2 text-sm leading-6">
            <Checkbox id="mukosa-quick-normal" className="mt-1 shrink-0" checked={allMucosaNormal} disabled={mucosaShortcutDisabled} onCheckedChange={checked => setAllMucosaNormal(checked === true)} />
            <span>Semua lokasi mukosa normal setelah diamati</span>
        </label>
        {mucosaShortcutDisabled && <p className="text-xs text-neutral-500">Pilihan cepat tidak tersedia jika ada temuan, catatan, atau lokasi yang belum dapat dinilai. Tinjau hasil per lokasi.</p>}
        {narrativeField('kelainan_mukosa', 'Catatan umum mukosa')}
        {text('observasi_mulut', 'Observasi awal mulut dan rahang', false, true)}
    </>;

    const associatedSymptoms = (associatedEnabled || Boolean(form.data.keluhan_tambahan)) && <AssociatedSymptoms dental={isDental} otherOpen={otherSymptomsOpen} onOtherOpenChange={setOtherSymptomsOpen} value={form.data.keluhan_tambahan} error={form.errors.keluhan_tambahan} onChange={value => update('keluhan_tambahan', value)} />;
    const delegatedSections = [
        ...(!isDental && !showGeneralComplaintDetails ? ['Rincian keluhan'] : []),
        ...(!isDental && !showGeneralSystems && workflow.umum_system_review === 'dokter' ? ['Pengkajian sistem tubuh'] : []),
        ...(isDental && !showDentalHistory ? ['Riwayat perawatan & kebiasaan gigi'] : []),
        ...(isDental && !showDentalPainDetails ? ['Rincian nyeri gigi'] : []),
        ...(isDental && !showDentalMucosa && workflow.gigi_mucosa_observation === 'dokter' ? ['Observasi mukosa mulut'] : []),
    ];
    const handover = <>
        <p className="text-xs leading-5 text-neutral-500">
            {delegatedSections.length > 0
                ? `Keluhan utama, riwayat kesehatan, tanda vital, dan triase awal diteruskan kepada dokter. Bagian ${delegatedSections.join(' dan ')} dilanjutkan pada tahap pemeriksaan dokter.`
                : 'Temuan dan riwayat yang tercatat diteruskan kepada dokter. Jika sudah melakukan tindakan, catat respons pasien. Untuk serah terima, catat penerima, waktu, dan tindak lanjut bila ada.'}
        </p>
        {isDental ? (!form.data.risiko_medis_gigi.includes('belum_diketahui') && text('catatan_medis_gigi', 'Hal yang perlu dikonfirmasi dokter gigi', false, true, true)) : narrativeField('pemeriksaan_fisik', 'Catatan temuan tambahan')}
        {generalExtra('conclusion')}
    </>;
    const informationSource = <Field error={form.errors.sumber_informasi} htmlFor="sumber_informasi" label="Sumber informasi" required={!isDental}>
        <Select id="sumber_informasi" value={form.data.sumber_informasi} onChange={event => update('sumber_informasi', event.target.value)}>
            <option value="">Pilih sumber informasi</option>
            <option value="pasien">Pasien sendiri</option>
            <option value="keluarga">Keluarga</option>
            <option value="pendamping">Pendamping</option>
            <option value="tidak_dapat_diperoleh">Belum dapat diperoleh</option>
        </Select>
    </Field>;
    const complaintFields = <>
        {text('keluhan', 'Keluhan utama / alasan kunjungan', true, true)}
        {associatedSymptoms}
        <div className="grid min-w-0 items-start gap-4 md:grid-cols-2">
            {text('lama_keluhan', 'Sejak kapan / lama keluhan', !isDental)}
            {informationSource}
        </div>
        {(arrivalEnabled || Boolean(form.data.general_assessment.arrival || form.data.general_assessment.companion)) && generalExtra('visit')}
    </>;
    const specialHistoryFields = <>
        {text('riwayat_kondisi_khusus', 'Kondisi khusus, operasi, atau rawat inap yang relevan', false, true, true)}
        <label className="flex items-start gap-2 text-sm leading-6"><Checkbox id="no-special-history" className="mt-1 shrink-0" checked={form.data.riwayat_kondisi_khusus === noSpecialHistory} disabled={Boolean(form.data.riwayat_kondisi_khusus.trim() && form.data.riwayat_kondisi_khusus !== noSpecialHistory) || ['ada', 'belum_diketahui'].includes(String(form.data.general_assessment.hospitalization_status ?? '')) || ['ada', 'belum_diketahui'].includes(String(form.data.general_assessment.surgery_status ?? ''))} onCheckedChange={checked => update('riwayat_kondisi_khusus', checked === true ? noSpecialHistory : '')} /><span>Tidak ada kondisi khusus, operasi, rawat inap yang relevan setelah dikonfirmasi</span></label>
    </>;
    const dentalSupportivePregnant = form.data.status_kehamilan === 'hamil';
    const dentalSupportiveLactating = form.data.status_menyusui === 'ya';
    const dentalSupportiveBloodThinner = form.data.dental_medication_categories.some((item) => ['anticoagulant', 'antiplatelet'].includes(item));
    const dentalSupportiveNone = !dentalSupportivePregnant && !dentalSupportiveLactating && !dentalSupportiveBloodThinner && (form.data.status_riwayat_obat === 'tidak_ada' || form.data.dental_medication_categories.includes('none'));

    const toggleDentalDiseaseDirect = (next: string[]) => {
        const cleaned = next.includes('tidak_ada') && !form.data.risiko_medis_gigi.includes('tidak_ada')
            ? ['tidak_ada']
            : next.includes('belum_diketahui') && !form.data.risiko_medis_gigi.includes('belum_diketahui')
                ? ['belum_diketahui']
                : next.filter((item) => !['tidak_ada', 'belum_diketahui'].includes(item));
        const derivedStatus = cleaned.includes('tidak_ada')
            ? 'tidak_ada'
            : cleaned.includes('belum_diketahui')
                ? 'belum_diketahui'
                : cleaned.length > 0
                    ? 'ada'
                    : '';
        form.setData((data) => ({
            ...data,
            status_riwayat_penyakit: derivedStatus,
            risiko_medis_gigi: cleaned,
            risiko_medis_gigi_lainnya: cleaned.includes('lainnya') ? data.risiko_medis_gigi_lainnya : '',
        }));
    };

    const toggleDentalSupportive = (key: 'hamil' | 'menyusui' | 'pengencer' | 'tidak_ada', checked: boolean) => {
        form.setData((data) => {
            if (key === 'tidak_ada' && checked) {
                return {
                    ...data,
                    status_kehamilan: visit.patient.gender === 'P' ? 'tidak_hamil' : data.status_kehamilan,
                    usia_kehamilan_minggu: '',
                    hpht: '',
                    status_menyusui: visit.patient.gender === 'P' ? 'tidak' : data.status_menyusui,
                    status_riwayat_obat: 'tidak_ada',
                    dental_medication_categories: ['none'],
                    dental_medication_categories_other: '',
                    riwayat_obat: '',
                };
            }
            if (key === 'hamil') {
                return {
                    ...data,
                    status_kehamilan: checked ? 'hamil' : 'tidak_hamil',
                    usia_kehamilan_minggu: checked ? data.usia_kehamilan_minggu : '',
                    hpht: checked ? data.hpht : '',
                };
            }
            if (key === 'menyusui') {
                return { ...data, status_menyusui: checked ? 'ya' : 'tidak' };
            }
            if (key === 'pengencer') {
                const withoutNone = data.dental_medication_categories.filter((item) => !['none', 'unknown', 'anticoagulant'].includes(item));
                const nextCategories = checked ? [...withoutNone, 'anticoagulant'] : withoutNone;
                return {
                    ...data,
                    dental_medication_categories: nextCategories,
                    status_riwayat_obat: nextCategories.length > 0 ? 'ada' : (data.riwayat_obat.trim() ? 'ada' : 'tidak_ada'),
                };
            }
            return data;
        });
    };

    const dentalSupportiveCard = (
        <div className="space-y-3 border-t border-neutral-100 pt-5">
            <AssessmentHeading
                title="Keterangan penunjang"
                description="Status kehamilan, menyusui, dan konsumsi pengencer darah diteruskan otomatis sebagai peringatan keselamatan ke layar dokter gigi dan farmasi."
            />
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {visit.patient.gender === 'P' && (
                    <>
                        <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${dentalSupportivePregnant ? 'border-amber-300 bg-amber-50 font-medium text-amber-950' : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'}`}>
                            <Checkbox checked={dentalSupportivePregnant} onCheckedChange={(checked) => toggleDentalSupportive('hamil', checked === true)} />
                            <span>Hamil</span>
                        </label>
                        <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${dentalSupportiveLactating ? 'border-amber-300 bg-amber-50 font-medium text-amber-950' : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'}`}>
                            <Checkbox checked={dentalSupportiveLactating} onCheckedChange={(checked) => toggleDentalSupportive('menyusui', checked === true)} />
                            <span>Menyusui</span>
                        </label>
                    </>
                )}
                <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${dentalSupportiveBloodThinner ? 'border-red-300 bg-red-50 font-medium text-red-950' : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'}`}>
                    <Checkbox checked={dentalSupportiveBloodThinner} onCheckedChange={(checked) => toggleDentalSupportive('pengencer', checked === true)} />
                    <span>Minum Pengencer Darah</span>
                </label>
                <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${dentalSupportiveNone ? 'border-emerald-300 bg-emerald-50 font-medium text-emerald-950' : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'}`}>
                    <Checkbox checked={dentalSupportiveNone} onCheckedChange={(checked) => toggleDentalSupportive('tidak_ada', checked === true)} />
                    <span>Tidak Ada</span>
                </label>
            </div>
            {dentalSupportivePregnant && (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                    <Field error={form.errors.usia_kehamilan_minggu} htmlFor="usia_kehamilan_minggu" label="Usia kehamilan (minggu, opsional)">
                        <Input id="usia_kehamilan_minggu" min="1" max="45" type="number" placeholder="Contoh: 12" value={form.data.usia_kehamilan_minggu} onChange={(event) => update('usia_kehamilan_minggu', event.target.value)} />
                    </Field>
                    <Field error={form.errors.hpht} htmlFor="hpht" label="HPHT (opsional)">
                        <Input id="hpht" type="date" value={form.data.hpht} onChange={(event) => update('hpht', event.target.value)} />
                    </Field>
                </div>
            )}
        </div>
    );

    const historyFields = <>
        <div className="space-y-4">
            {text('alergi_verifikasi', 'Perbedaan alergi yang perlu diverifikasi', false, true)}{single('status_alergi', 'Konfirmasi alergi pada kunjungan ini', [['ada', 'Ada alergi'], ['tidak_ada', 'Tidak ada alergi'], ['belum_diketahui', 'Belum diketahui'], ['belum_dikonfirmasi', 'Belum dapat dikonfirmasi']])}
            {form.data.status_alergi === 'ada' && allergyDetails}
        </div>
        <div className="space-y-4 border-t border-neutral-100 pt-5">
            {isDental ? (
                <>
                    <ChoiceGroup
                        error={form.errors.risiko_medis_gigi || form.errors.status_riwayat_penyakit}
                        label="Riwayat penyakit"
                        name="risiko_medis_gigi"
                        required
                        options={[
                            ...dentalDiseaseOptions,
                            ['tidak_ada', 'Tidak Ada'] as Option,
                            ['belum_diketahui', 'Belum diketahui'] as Option,
                            ...(form.data.risiko_medis_gigi.includes('antikoagulan') ? [['antikoagulan', 'Penggunaan antikoagulan (riwayat tersimpan)'] as Option] : []),
                        ]}
                        selected={form.data.risiko_medis_gigi}
                        onChange={toggleDentalDiseaseDirect}
                    />
                    {otherInput('risiko_medis_gigi')}
                    {form.data.status_riwayat_penyakit === 'ada' && <div className="min-w-0 col-span-full">{text('riwayat_penyakit', 'Rincian riwayat penyakit (opsional)', false, true, true)}</div>}
                    {(mode === 'lengkap' || form.data.riwayat_infeksi_gigi.length > 0) && (
                        <>
                            <ChoiceGroup error={form.errors.riwayat_infeksi_gigi} label="Riwayat infeksi tambahan (opsional)" name="riwayat_infeksi_gigi" options={dentalInfectionOptions} selected={form.data.riwayat_infeksi_gigi} onChange={(value) => setChoices('riwayat_infeksi_gigi', value)} />
                            {otherInput('riwayat_infeksi_gigi')}
                        </>
                    )}
                    {form.data.risiko_medis_gigi.includes('belum_diketahui') && text('catatan_medis_gigi', 'Kendala pengkajian riwayat penyakit untuk dokter gigi', true, true, true)}
                </>
            ) : (
                <>
                    {single('status_riwayat_penyakit', 'Riwayat penyakit yang pernah atau sedang dialami', historyOptions)}
                    {form.data.status_riwayat_penyakit === 'ada' && <div className="grid min-w-0 gap-4 md:grid-cols-2"><div className="min-w-0 md:col-span-2">{text('penyakit_nama', 'Nama penyakit spesifik', false, false, true)}</div>{text('riwayat_penyakit', 'Rincian penyakit yang dilaporkan', true, true)}{text('penyakit_keterangan', 'Keterangan riwayat penyakit', false, true, true)}</div>}
                </>
            )}
        </div>
        {!isDental && generalExtra('history')}
        {!isDental && (form.data.general_assessment.hospitalization_status === 'ada' || form.data.general_assessment.surgery_status === 'ada') && specialHistoryFields}
        {isDental && dentalSupportiveCard}
        {!isDental && visit.patient.gender === 'P' && !maternalRelevant && <label className="flex items-start gap-2 text-sm leading-6">
            <Checkbox className="mt-1 shrink-0" checked={maternalOpen} onCheckedChange={checked => setMaternalOpen(checked === true)} />
            <span>Catat status kehamilan dan menyusui bila relevan</span>
        </label>}
        {!isDental && (maternalRelevant || maternalOpen) && (
            <div className="min-w-0 space-y-4 border-t border-neutral-100 pt-5">
                <AssessmentHeading title="Status kehamilan dan menyusui (keamanan peresepan)" description="Informasi ini diteruskan otomatis ke layar peresepan dokter dan telaah klinis apoteker." />
                <div className="grid min-w-0 gap-4 md:grid-cols-2">
                    {single('status_kehamilan', 'Status kehamilan', [['tidak_hamil', 'Tidak hamil'], ['hamil', 'Sedang hamil'], ['kemungkinan_hamil', 'Kemungkinan hamil'], ['belum_diketahui', 'Belum diketahui']], false)}
                    {single('status_menyusui', 'Status menyusui (ASI)', [['tidak', 'Tidak menyusui'], ['ya', 'Sedang menyusui'], ['belum_diketahui', 'Belum diketahui']], false)}
                </div>
                {form.data.status_kehamilan === 'hamil' && (
                    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                        <Field error={form.errors.usia_kehamilan_minggu} htmlFor="usia_kehamilan_minggu" label="Usia kehamilan (minggu)">
                            <Input id="usia_kehamilan_minggu" min="1" max="45" type="number" placeholder="Contoh: 12" value={form.data.usia_kehamilan_minggu} onChange={(event) => update('usia_kehamilan_minggu', event.target.value)} />
                        </Field>
                        <Field error={form.errors.hpht} htmlFor="hpht" label="Hari pertama haid terakhir (HPHT)">
                            <Input id="hpht" type="date" value={form.data.hpht} onChange={(event) => update('hpht', event.target.value)} />
                        </Field>
                    </div>
                )}
            </div>
        )}
        {isDental && (mode === 'lengkap' || Boolean(form.data.riwayat_obat.trim()) || form.data.dental_medication_categories.some((item) => !['none', 'unknown', 'anticoagulant'].includes(item))) && dentalHealth}
        {!isDental && <div className="space-y-4 border-t border-neutral-100 pt-5">{single('status_riwayat_obat', 'Status penggunaan obat', [['ada', 'Ada obat yang digunakan'], ['tidak_ada', 'Tidak menggunakan obat'], ['belum_diketahui', 'Belum diketahui']], false, false)}{form.data.status_riwayat_obat === 'ada' && text('riwayat_obat', 'Obat rutin / sedang digunakan', true, true, true)}</div>}
        {(!isDental || mode === 'lengkap' || Boolean(form.data.riwayat_penyakit_keluarga.trim())) && (
            <>
                {text('riwayat_penyakit_keluarga', 'Riwayat penyakit keluarga yang relevan', false, true, true)}
                <label className="flex items-start gap-2 text-sm leading-6"><Checkbox id="no-family-history" className="mt-1 shrink-0" checked={form.data.riwayat_penyakit_keluarga === noFamilyHistory} disabled={familyHistoryInherited || Boolean(form.data.riwayat_penyakit_keluarga.trim() && form.data.riwayat_penyakit_keluarga !== noFamilyHistory)} onCheckedChange={checked => update('riwayat_penyakit_keluarga', checked === true ? noFamilyHistory : '')} /><span>Tidak ada riwayat penyakit keluarga yang relevan setelah dikonfirmasi{familyHistoryInherited && ' · tersalin dari kunjungan sebelumnya; ubah rincian di atas bila ada perubahan'}</span></label>
            </>
        )}
        {!visit.historyPrefill && historyConfirmation}
    </>;
    const vitalException = isDental ? 'dental_vitals_unmeasurable' : 'vitals_unmeasurable';
    const vitalsFields = <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 sm:p-5">
        <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={form.data[vitalException]} onCheckedChange={checked => form.setData(vitalException, checked === true)} />
            <span>Sebagian atau seluruh tanda vital belum dapat diukur</span>
        </label>
        {form.data[vitalException] && <div className="space-y-1 text-xs leading-5 text-neutral-600">
            <p>Isi hasil yang berhasil diukur. Jelaskan alasan pengukuran belum lengkap pada bagian Catatan pengkajian.</p>
            {isDental && <p>Catat kondisi kesadaran dan pernapasan, serta komunikasi dengan dokter gigi pada bagian serah terima. Ulangi pengukuran saat kondisi memungkinkan.</p>}
        </div>}
        <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {bloodPressure()}
            {numeric('suhu', 'Suhu tubuh', '°C', true, '0.1', 45)}
            {numeric('nadi', isDental ? 'Denyut nadi (opsional)' : 'Denyut nadi', 'kali/menit', !isDental)}
            {numeric('respirasi', isDental ? 'Frekuensi napas (opsional)' : 'Frekuensi napas', 'kali/menit', !isDental, '1', 100)}
            {numeric('spo2', 'SpO₂', '%', false, '1', 100, true)}
        </div>
        {numericTriage.alerts.length > 0 && (
            <div role="status" className={`rounded-lg border p-3 text-sm ${numericTriage.emergency ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                <strong>Peringatan otomatis nilai tanda vital:</strong>
                <ul className="mt-1 list-inside list-disc text-xs leading-5">
                    {numericTriage.alerts.map((alert) => <li key={alert}>{alert}</li>)}
                </ul>
            </div>
        )}
    </div>;
    const nutrition = single('skrining_gizi', 'Hasil pengkajian gizi', [['normal', 'Tidak ditemukan masalah'], ['kurang', 'Gizi kurang'], ['lebih', 'Gizi lebih']], false);
    const parts: Array<{ id: Section; title: string; description: string; content: ReactNode }> = [
        { id: 'complaint', title: 'Keluhan dan informasi pasien', description: 'Catat alasan kunjungan, sejak kapan keluhan dirasakan, dan siapa yang menyampaikan informasi.', content: complaintFields },
        { id: 'history', title: 'Riwayat kesehatan umum', description: 'Tinjau riwayat yang tersimpan, konfirmasi yang masih berlaku, dan perbarui bila berubah.', content: historyFields },
    ];
    if (isDental && showDentalHistory) {
        parts.push({ id: 'dental_history', title: 'Riwayat perawatan dan kebiasaan gigi', description: 'Konfirmasi perawatan gigi dan kebiasaan yang tersimpan; perbarui bila berubah.', content: dentalHistoryFields });
    }
    parts.push({ id: 'vitals', title: 'Tanda vital', description: 'Catat hasil pengukuran pada kunjungan ini.', content: vitalsFields });
    if (showAnthropometry) {
        parts.push({ id: 'anthropometry', title: 'Berat, tinggi, dan lingkar perut', description: 'Ukur berat dan lingkar perut pada kunjungan ini. Tinggi terakhir boleh dikonfirmasi atau diukur ulang; IMT dihitung dari nilai yang terisi.', content: anthropometry });
    }
    if (showNutrition) {
        parts.push({
            id: 'nutrition',
            title: 'Nutrisi dan kebutuhan pasien',
            description: 'Konfirmasi kebutuhan jangka panjang yang tersimpan, lalu nilai kembali kondisi gizi dan kebutuhan kunjungan ini.',
            content: <>{generalExtra('additional', nutrition)}{isDental && text('pemeriksaan_fisik', 'Catatan pemeriksaan awal', false, true)}</>,
        });
    }
    if (isDental) {
        if (showDentalPainDetails) {
            parts.push({ id: 'dental_pain', title: 'Rincian nyeri gigi dan gusi', description: 'Catat lokasi, skala, pola, dan perkembangan nyeri yang dilaporkan pasien.', content: dentalPainFields });
        }
        if (showDentalMucosa) {
            parts.push({ id: 'mucosa', title: 'Observasi wajah dan mukosa mulut', description: 'Amati simetri wajah dan setiap lokasi mukosa. Jelaskan temuan abnormal.', content: dentalMucosaFields });
        }
    } else {
        if (showGeneralComplaintDetails) {
            parts.push({ id: 'dental_pain', title: 'Rincian keluhan', description: 'Lengkapi ciri keluhan dan skala nyeri sesuai informasi pasien.', content: <>{generalExtra('complaint')}{painScale}<GeneralAssessmentNarrativeField field="complaint_notes" label="Catatan rincian keluhan" generated={generalComplaintNarrative} value={String(form.data.general_assessment.complaint_notes ?? '')} error={form.errors['general_assessment.complaint_notes']} onChange={value => form.setData('general_assessment', { ...form.data.general_assessment, complaint_notes: value })} /></> });
        }
        if (showGeneralSystems) {
            parts.push({ id: 'systems', title: 'Pengkajian sistem tubuh', description: 'Pilih hasil setelah dikaji dan jelaskan temuan abnormal.', content: generalExtra('systems') });
        }
    }
    if (showDentalDiagnosis) parts.push({ id: 'diagnosis', title: 'Diagnosis asuhan kesehatan gigi dan mulut', description: 'Pilih diagnosis asuhan berdasarkan hasil pengkajian; dokter gigi menetapkan diagnosis medis.', content: <ChoiceGroup name="diagnosa_asuhan_gigi" label="Diagnosis asuhan kesehatan gigi dan mulut" options={dentalNursingDiagnoses} selected={form.data.diagnosa_asuhan_gigi} error={form.errors.diagnosa_asuhan_gigi} onChange={value => form.setData('diagnosa_asuhan_gigi', value)} /> });
    parts.push({
        id: 'triage',
        title: 'Kondisi awal dan triase',
        description: isDental ? 'Opsional untuk kunjungan gigi rutin; buka bila pasien memiliki tanda bahaya atau perlu prioritas khusus.' : 'Catat kondisi umum dan tanda bahaya yang sudah dinilai. Jawaban kosong berarti belum dinilai.',
        content: isDental ? (
            <details open={emergency || triage === 'merah' || triage === 'kuning' || mode === 'lengkap'} className="rounded-xl border border-neutral-200 bg-neutral-50/40 p-4">
                <summary className="cursor-pointer text-sm font-medium text-neutral-800">
                    Buka penilaian kondisi awal &amp; triase {triage ? `(Status: ${triage})` : '(Default rutin / hijau)'}
                </summary>
                <div className="mt-4">{generalSafety}</div>
            </details>
        ) : generalSafety,
    });
    parts.push({
        id: 'assessment_note',
        title: 'Catatan pengkajian',
        description: 'Ringkasan naratif otomatis berdasarkan keluhan, tanda vital, dan antropometri. Catat temuan atau kendala pengukuran yang perlu disampaikan.',
        content: assessmentNoteField,
    });

    const assessment = mode === 'ringkas'
        ? section('ringkas', 'Pengkajian awal', 'Isi bagian yang sesuai dengan kunjungan ini. Buka tab Lengkap untuk melihat seluruh isian.', parts.filter(({ id }) => !isDental || id !== 'nutrition').map(({ id, title, description, content }) =>
            <section key={id} aria-labelledby={`compact-${id}-title`} className="min-w-0 space-y-4 border-t border-neutral-100 pt-5 first:border-t-0 first:pt-0">
                <AssessmentHeading id={`compact-${id}-title`} title={title} description={description} />
                {content}
            </section>,
        ))
        : parts.map(({ id, title, description, content }, index) => section(id, `${index + 1}. ${title}`, description, content));
    const storedStatus = (value: unknown) => value === 'ada' ? 'Ada' : value === 'tidak_ada' ? 'Tidak ada' : value === 'belum_diketahui' ? 'Belum diketahui' : 'Belum tercatat';

    return <><Head title={`Pengkajian awal ${isDental ? 'gigi' : 'umum'} - ${visit.patient.name}`} />
        <form className="space-y-6" noValidate onSubmit={submit}>
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-neutral-700">{visit.clinic}</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Pengkajian awal {isDental ? 'gigi dan mulut' : 'poli umum'}</h2>
                    <p className="mt-1 max-w-3xl text-sm text-neutral-500">Catat keluhan utama, tanda vital, triase, dan riwayat kesehatan pasien sebelum pemeriksaan dokter.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="secondary">
                        <Link href="/pelayanan/screening" onClick={(event) => handleBackNavigation(event, '/pelayanan/screening')}><ArrowLeft className="size-4" />Kembali</Link>
                    </Button>
                </div>
            </header>
            {assistance}

            <Card aria-label="Profil pasien" className="overflow-hidden">
                <CardContent className="p-0 sm:p-0">
                    <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                                <UserRound aria-hidden="true" className="size-6" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-xs font-medium text-neutral-500">Pasien</p>
                                <h3 className="mt-1 break-words text-lg font-semibold leading-snug text-neutral-950">{visit.patient.name}</h3>
                                <p className="mt-1 break-words text-sm text-neutral-600">No. RM <span className="font-medium tabular-nums">{visit.patient.medicalRecordNumber}</span></p>
                            </div>
                        </div>
                        <div className="shrink-0 self-start sm:self-center"><StatusBadge context="nurse" examinationStarted={visit.examinationStarted} status={visit.status} /></div>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-5 gap-y-4 border-t border-neutral-100 bg-neutral-50/60 px-5 py-4 sm:grid-cols-3 sm:px-6">
                        <ProfileDetail label="Jenis kelamin">{visit.patient.gender === 'L' ? 'Laki-laki' : visit.patient.gender === 'P' ? 'Perempuan' : 'Belum dicatat'}</ProfileDetail>
                        <ProfileDetail label="Usia">{visit.patient.age == null ? 'Belum diketahui' : `${visit.patient.age} tahun`}</ProfileDetail>
                        <ProfileDetail label="Golongan darah">{visit.patient.bloodType || 'Belum diketahui'}</ProfileDetail>
                        {visit.patient.nip && <ProfileDetail label="NIP">{visit.patient.nip}</ProfileDetail>}
                        {visit.patient.employeeStatusLabel && <ProfileDetail label="Status pegawai">{visit.patient.employeeStatusLabel}</ProfileDetail>}
                        {visit.patient.workUnit && <ProfileDetail label="Satuan kerja / Deputi">{visit.patient.workUnit}</ProfileDetail>}
                        {visit.patient.phone && <ProfileDetail label="No. WA / Telepon">{visit.patient.phone}</ProfileDetail>}
                        <ProfileDetail label="No. kunjungan">{visit.number}</ProfileDetail>
                        <ProfileDetail label="Dokter">{visit.doctor || 'Belum ditentukan'}</ProfileDetail>
                        <ProfileDetail label="Mulai pengkajian">{visit.startedAt || 'Belum dimulai'}</ProfileDetail><ProfileDetail label="TTV terakhir dicatat">{visit.vitalsRecordedAt || 'Waktu belum tercatat'}</ProfileDetail><ProfileDetail label="Triase terakhir dicatat">{visit.triageRecordedAt || 'Waktu belum tercatat'}</ProfileDetail>
                    </dl>
                    <div className="flex flex-col gap-4 border-t border-neutral-100 p-5 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-4">
                        <div className="min-w-0 sm:w-full sm:max-w-md">
                            {canSelectStaff
                                ? <Field error={form.errors.petugas_id} htmlFor="petugas_id" label={isDental ? 'Perawat Gigi / TGM' : 'Petugas pengkajian'} required>
                                    <Select disabled={!editable || starting || form.processing} id="petugas_id" value={form.data.petugas_id} onChange={(event) => update('petugas_id', event.target.value)}>
                                        <option value="">Pilih petugas</option>
                                        {staff.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.position}</option>)}
                                    </Select>
                                </Field>
                                : <dl><ProfileDetail label={isDental ? 'Perawat Gigi / TGM' : 'Petugas pengkajian'}>{currentStaff ?? 'Mengikuti akun perawat'}</ProfileDetail></dl>}
                        </div>
                        {!assessmentStarted && <Button className="w-full shrink-0 sm:w-auto" disabled={starting || form.processing} type="button" onClick={start}>
                            <Play className="size-4" />{starting ? 'Memulai…' : 'Mulai pengkajian'}
                        </Button>}
                    </div>
                </CardContent>
            </Card>
            {visit.submitted && <div className="rounded-xl bg-surface p-4 text-sm"><strong>{visit.reviewedAt ? 'Telah ditinjau dokter' : 'Menunggu evaluasi dokter'}</strong><p>Dikirim: {visit.submittedAt ?? 'Waktu tidak tercatat'} · {visit.submittedBy ?? currentStaff ?? 'Petugas pengkajian'} · Penerima: {visit.doctor}</p>{visit.reviewedAt && <p>Ditinjau dan ditandatangani dokter: {visit.reviewedAt}</p>}</div>}
            {visit.submitted && <Alert autoDismissMs={10000} dismissLabel="Tutup pesan pengkajian" key={visit.id}><AlertDescription><strong>Pengkajian sudah dikirim.</strong> {editable ? 'Anda dapat memperbarui catatan sebelum dokter mulai.' : 'Pengkajian tersedia untuk dibaca dan dicetak.'}</AlertDescription></Alert>}
            {visit.patient.allergyHistory && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>Riwayat alergi tersimpan:</strong> {visit.patient.allergyHistory}<p className="mt-1 text-xs">Konfirmasi kembali dengan pasien. Riwayat sebelumnya tetap tersedia untuk membantu pengkajian.</p></div>}
            {Object.keys(form.errors).length > 0 && <div data-validation-summary tabIndex={-1} role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><strong>Pengkajian belum dapat disimpan.</strong><ul className="mt-2 list-inside list-disc">{Object.entries(form.errors).map(([name, error]) => <li key={name}>{error}</li>)}</ul></div>}
            <ScreeningVersionHistory versions={visit.versions} />
            {!assessmentStarted && <p role="status" className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm">Klik Mulai pengkajian untuk membuka formulir pengkajian awal pasien.</p>}
            {assessmentStarted && (
                <PatientContextBar
                    serviceName={visit.serviceName}
                    nip={visit.patient.nip}
                    phone={visit.patient.phone}
                    workUnit={visit.patient.workUnit}
                    employeeStatusLabel={visit.patient.employeeStatusLabel}
                    age={visit.patient.age}
                    allergyText={form.data.status_alergi === 'ada' ? (form.data.riwayat_alergi || visit.patient.allergyHistory) : form.data.status_alergi === 'tidak_ada' ? 'Tidak ada alergi' : visit.patient.allergyHistory}
                    bloodPressure={liveBloodPressure}
                    gender={visit.patient.gender}
                    maternalRisk={Boolean(liveMaternalSummary)}
                    maternalSummary={liveMaternalSummary}
                    medicalRecordNumber={visit.patient.medicalRecordNumber}
                    oxygenSaturation={form.data.spo2}
                    patientName={visit.patient.name}
                    pulse={form.data.nadi}
                    temperature={form.data.suhu}
                    triage={triage}
                    unsavedCount={form.isDirty ? 1 : 0}
                    visitNumber={visit.number}
                    weight={form.data.berat_badan}
                />
            )}
            {assessmentStarted && visit.serviceCode && <Alert autoDismissMs={10000} dismissLabel="Tutup panduan layanan" key={`${visit.id}-${visit.serviceCode}`}><AlertDescription>{visitServiceContext(visit.serviceCode).nurse}</AlertDescription></Alert>}
            {assessmentStarted && <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><CardTitle>Riwayat tersimpan</CardTitle><CardDescription>Tinjau dan perbarui riwayat bila berubah. Keluhan, tanda vital, kondisi awal, triase, catatan, dan berkas dicatat baru setiap kunjungan.</CardDescription></div><Button className="shrink-0 self-start" disabled={!canFill || !visit.historyPrefill || !Object.keys(visit.historyPrefill.values).length || form.processing} onClick={copyLastHistory} size="sm" type="button" variant="secondary"><Copy className="size-4" />Salin dari Kunjungan Terakhir</Button></CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-neutral-700">{visit.historyPrefill
                            ? historyCopied ? `Terisi dari kunjungan ${visit.historyPrefill.visitDate} — Konfirmasi bila berubah` : `Riwayat tersimpan dari kunjungan ${visit.historyPrefill.visitDate}`
                            : 'Belum ada pengkajian kunjungan sebelumnya yang dapat disalin.'}</p>
                    </div>
                    <div className="grid gap-2 text-sm text-neutral-700 sm:grid-cols-2">
                        <p>Alergi: {form.data.status_alergi === 'ada' ? form.data.riwayat_alergi || 'Perlu dilengkapi' : form.data.status_alergi === 'tidak_ada' ? 'Tidak ada' : 'Belum dikonfirmasi'}</p>
                        <p>Riwayat penyakit: {form.data.status_riwayat_penyakit === 'ada' ? (isDental ? dentalDiseaseHistory || form.data.riwayat_penyakit || 'Perlu dilengkapi' : form.data.riwayat_penyakit || 'Perlu dilengkapi') : form.data.status_riwayat_penyakit === 'tidak_ada' ? 'Tidak ada' : 'Belum dikonfirmasi'}</p>
                        {!isDental && <><p>Rawat inap: {storedStatus(form.data.general_assessment.hospitalization_status)}{form.data.general_assessment.hospitalization_status === 'ada' && form.data.general_assessment.hospitalization ? ` · ${form.data.general_assessment.hospitalization}` : ''}</p><p>Pernah menjalani operasi: {storedStatus(form.data.general_assessment.surgery_status)}{form.data.general_assessment.surgery_status === 'ada' && form.data.general_assessment.surgery ? ` · ${form.data.general_assessment.surgery}` : ''}</p></>}
                        {!isDental && <p>Kondisi khusus: {form.data.riwayat_kondisi_khusus === noSpecialHistory ? 'Tidak ada' : form.data.riwayat_kondisi_khusus || 'Belum tercatat'}</p>}
                        <p>Riwayat penyakit keluarga: {form.data.riwayat_penyakit_keluarga === noFamilyHistory ? 'Tidak ada' : form.data.riwayat_penyakit_keluarga || 'Belum tercatat'}</p>
                        {isDental && <>
                            <p>Riwayat infeksi: {dentalInfectionHistory || 'Belum tercatat'}</p>
                            <p>Penggunaan obat: {form.data.status_riwayat_obat === 'ada' ? form.data.riwayat_obat || dentalMedicationHistory || 'Ada, rincian belum tercatat' : form.data.status_riwayat_obat === 'tidak_ada' ? 'Tidak menggunakan obat' : 'Belum dikonfirmasi'}</p>
                            <p>Riwayat perawatan gigi: {form.data.riwayat_perawatan_gigi === noDentalHistory ? 'Tidak ada' : form.data.riwayat_perawatan_gigi || 'Belum tercatat'}</p>
                            <p>Kebiasaan: {dentalHabitHistory || form.data.kebiasaan_gigi || 'Belum tercatat'}</p>
                            {form.data.kebiasaan_perawatan_mulut && <p>Perawatan mulut sehari-hari: {form.data.kebiasaan_perawatan_mulut}</p>}
                        </>}
                        <p className="sm:col-span-2">Antropometri terakhir: BB {visit.screening.berat_badan || visit.historyPrefill?.measurements?.weight ? `${visit.screening.berat_badan || visit.historyPrefill?.measurements?.weight} kg` : '—'} · TB {visit.screening.tinggi_badan || visit.historyPrefill?.values.tinggi_badan ? `${visit.screening.tinggi_badan || visit.historyPrefill?.values.tinggi_badan} cm` : '—'} · LP {visit.screening.lingkar_perut || visit.historyPrefill?.measurements?.waist ? `${visit.screening.lingkar_perut || visit.historyPrefill?.measurements?.waist} cm` : '—'}</p>
                        <p>Golongan darah: {visit.patient.bloodType || 'Belum tercatat'}</p>
                    </div>
                    {visit.historyPrefill && historyConfirmation}
                </CardContent>
            </Card>}
            <Tabs value={mode} onValueChange={value => { setMode(value); setExpanded({ complaint: true, history: true, dental_history: value === 'lengkap', vitals: true, anthropometry: value === 'lengkap', nutrition: false, dental_pain: value === 'lengkap', mucosa: value === 'lengkap', systems: value === 'lengkap', triage: !isDental, assessment_note: true, ringkas: true, handover: false, attachments: false, dhe: false, diagnosis: false }); }} className="space-y-4">
                <div className="rounded-xl bg-surface">
                    <div className="flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                        <div>
                            <h3 className="text-sm font-semibold text-neutral-900">Pengkajian pasien</h3>
                    <p className="mt-1 text-xs leading-5 text-neutral-500"><span className="font-semibold text-red-600">*</span> Lengkapi isian bertanda wajib sebelum mengirim pengkajian.</p>
                        </div>
                    </div>
                    <TabsList aria-label="Tingkat detail pengkajian" className="mt-3 px-2 sm:px-3">
                        <TabsTrigger aria-controls="screening-assessment" value="ringkas">Ringkas</TabsTrigger>
                        <TabsTrigger aria-controls="screening-assessment" value="lengkap">Lengkap</TabsTrigger>
                    </TabsList>
                    <p className="px-4 py-3 text-xs leading-5 text-neutral-500 sm:px-5">
                        {mode === 'ringkas' ? 'Isian utama untuk pengkajian pada kunjungan ini.' : 'Seluruh bagian pengkajian dapat dibuka sesuai kebutuhan pasien.'}
                        {(() => {
                            const disabledSections = [
                                ...(!isDental && !showGeneralSystems && workflow.umum_system_review === 'nonaktif' ? ['Pengkajian sistem tubuh'] : []),
                                ...(isDental && !showDentalMucosa && workflow.gigi_mucosa_observation === 'nonaktif' ? ['Observasi mukosa mulut'] : []),
                            ];

                            return <>
                                {delegatedSections.length > 0 && (
                                    <span className="mt-1 block text-neutral-600">
                                        Sesuai pengaturan alur klinik, bagian lanjutan ({delegatedSections.join(' dan ')}) dicatat langsung pada tahap pemeriksaan dokter.
                                    </span>
                                )}
                                {disabledSections.length > 0 && (
                                    <span className="mt-1 block text-neutral-600">
                                        Bagian {disabledSections.join(' dan ')} dinonaktifkan sesuai pengaturan alur klinik.
                                    </span>
                                )}
                            </>;
                        })()}
                    </p>
                </div>
                <TabsContent id="screening-assessment" value={mode} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400">
                <fieldset disabled={!canFill || form.processing || starting} className="min-w-0 space-y-4">
                    {assessment}
                </fieldset>
                </TabsContent>
            </Tabs>
            {Boolean(visit.signatureWitnessQueue?.length) && <Card>
                <CardHeader>
                    <CardTitle>Saksi persetujuan tindakan</CardTitle>
                    <CardDescription>Buka sesi jika Anda menyaksikan tanda tangan pasien atau wakil.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="warning">Menunggu saksi</Badge>
                    <div className="flex flex-wrap gap-2">{visit.signatureWitnessQueue?.map((item) => <Button key={item.url} asChild size="sm" variant="secondary"><Link href={item.url}>{item.name}</Link></Button>)}</div>
                </CardContent>
            </Card>}
            {visit.generalConsent && visit.generalConsent.required && !(['accepted', 'refused'].includes(visit.generalConsent.status) && visit.generalConsent.versionCurrent) && <Card><CardHeader><CardTitle>Dokumentasi persetujuan umum</CardTitle><CardDescription>Persetujuan umum belum lengkap atau sudah dicabut. Petugas pendaftaran mencatat keputusan pasien sebelum pengkajian dikirim.</CardDescription></CardHeader><CardContent className="space-y-4">{(form.errors as Record<string, string>).general_consent && <p role="alert" className="text-sm text-red-600">{(form.errors as Record<string, string>).general_consent}</p>}<div className="flex justify-end"><Button asChild variant="secondary"><Link href={visit.generalConsent.url}>Tinjau persetujuan umum</Link></Button></div><Field label="Alasan penundaan administrasi pada kondisi darurat" htmlFor="general-consent-emergency" error={form.errors.general_consent_emergency_reason}><Textarea id="general-consent-emergency" value={form.data.general_consent_emergency_reason} minLength={20} maxLength={2000} onChange={(event) => form.setData('general_consent_emergency_reason', event.target.value)} placeholder="Hanya berlaku bila penilaian klinis menunjukkan kondisi darurat. Catat alasan dan tindak lanjut administrasi." /></Field><p className="text-xs text-neutral-500">Draf tetap dapat disimpan. Penundaan tidak membuat persetujuan fiktif dan dicatat dalam audit.</p></CardContent></Card>}
            {section('handover', 'Ringkasan dan serah terima', 'Catat informasi tambahan jika perlu disampaikan kepada dokter.', <div className="space-y-4"><fieldset disabled={!canFill || form.processing || starting || handoverSaving} className="space-y-4">{handover}</fieldset><div className="flex justify-end"><Button type="button" size="sm" variant="secondary" disabled={!canFill || form.processing || starting || handoverSaving} onClick={saveHandover}><Save className="size-4" />{handoverSaving ? 'Menyimpan…' : 'Simpan serah terima'}</Button></div></div>)}
            {showDentalDhe && <fieldset disabled={!canFill || form.processing || starting}>{section('dhe', 'Pelaksanaan DHE', 'Catat edukasi kesehatan gigi dan mulut yang diberikan pada kunjungan ini.', <div className="space-y-4">{single('dhe_status', 'Dental Health Education dilaksanakan', [['ya', 'Ya'], ['tidak', 'Tidak']], false)}{form.data.dhe_status === 'ya' && text('dhe_catatan', 'Materi dan respons pasien', false, true, true)}</div>)}</fieldset>}
            {section('attachments', 'Berkas pendukung', 'Tambahkan hasil pemeriksaan atau dokumen lain yang membantu dokter.', <VisitAttachments archive={visit.attachmentArchive} attachments={visit.attachments} uploadUrl={canFill ? visit.attachmentUploadUrl : undefined} disabled={!canFill || form.processing || starting} onPendingChange={setAttachmentPending} />)}
            {visit.submitted && <div className="rounded-xl bg-surface p-4">{text('revision_reason', 'Alasan revisi pengkajian terkirim', true, true)}</div>}
            <footer className="rounded-xl bg-surface p-4 sm:sticky sm:bottom-3 sm:z-10 sm:p-5">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                    <div className="min-w-0 text-xs leading-5 text-neutral-500" aria-live="polite">
                        <p>{visit.submitted ? (editable ? 'Simpan perubahan pengkajian sebelum dokter memulai pemeriksaan.' : 'Pengkajian terkunci.') : 'Kirim pengkajian awal kepada dokter setelah semua isian wajib lengkap.'}</p>
                        {form.isDirty && <p className="font-medium text-amber-700">Perubahan belum disimpan.</p>}
                        {attachmentPending && <p className="font-medium text-amber-700">Unggah atau batalkan berkas di bagian Berkas pendukung terlebih dahulu.</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                        <Button disabled={!visit.printUrl || form.isDirty || form.processing || starting || attachmentPending} onClick={() => visit.printUrl && router.visit(visit.printUrl)} title={form.isDirty ? 'Simpan perubahan sebelum mencetak' : !visit.printUrl ? 'Simpan pengkajian sebelum mencetak' : 'Cetak pengkajian tersimpan'} type="button" variant="secondary">
                            <Printer className="size-4" />Cetak pengkajian
                        </Button>
                        {!visit.submitted && <Button disabled={form.processing || starting || !canFill || attachmentPending} onClick={() => save('draf')} type="button" variant="secondary">
                            <Save className="size-4" />Simpan draf
                        </Button>}
                        <Button className="col-span-2" disabled={form.processing || starting || !canFill || attachmentPending} type="submit">
                            <ClipboardCheck className="size-4" />{form.processing ? 'Menyimpan…' : visit.submitted ? 'Simpan perubahan' : 'Simpan & kirim ke dokter'}
                        </Button>
                    </div>
                </div>
            </footer>
        </form>
    </>;
}

function ProfileDetail({ label, children }: { label: string; children: ReactNode }) {
    return <div className="min-w-0">
        <dt className="text-xs text-neutral-500">{label}</dt>
        <dd className="mt-1 break-words text-sm font-medium leading-6 text-neutral-800">{children}</dd>
    </div>;
}

function AssessmentHeading({ id, title, description, level = 4 }: { id?: string; title: string; description: string; level?: 3 | 4 }) {
    const Heading = level === 3 ? 'h3' : 'h4';

    return <div className="min-w-0">
        <Heading id={id} className="text-sm font-semibold text-neutral-900">{title}</Heading>
        <p className="mt-1 text-xs leading-5 text-neutral-500">{description}</p>
    </div>;
}

function AssessmentSection({ id, title, description, open, onToggle, children }: { id: string; title: string; description: string; open: boolean; onToggle: () => void; children: ReactNode }) {
    return <details className="min-w-0 overflow-hidden rounded-xl bg-surface" open={open} id={`section-${id}`}>
        <summary
            className="flex cursor-pointer list-none items-start justify-between gap-4 rounded-xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 sm:px-5 [&::-webkit-details-marker]:hidden"
            onClick={(event) => { event.preventDefault(); onToggle(); }}
            aria-expanded={open}
        >
            <AssessmentHeading title={title} description={description} level={3} />
            <span className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}>
                <span>{open ? 'Tutup' : 'Buka'}</span>
                <ChevronDown aria-hidden="true" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
            </span>
        </summary>
        <div className="space-y-5 border-t border-neutral-100 p-4 sm:p-5">{children}</div>
    </details>;
}
