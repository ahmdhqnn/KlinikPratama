import { PharmacyRecord, pharmacyNoteRows, type PharmacyRecordData } from '@/components/pasien/pharmacy-record';
import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { ClinicalDocumentFooter } from '@/components/clinical-document-footer';
import { flushSync } from 'react-dom';
import { printWithFonts } from '@/lib/print-typography';
import { DentalSurfaceChart, toothSurfaceLabel } from '@/components/odontogram/dental-surface-chart';
import type { DentalFinding } from '@/components/odontogram/dental-types';
import { HumanBodyModel } from '@/components/anatomy/human-body-model';
import { OdontogramRecord } from '@/components/odontogram/odontogram-record';
import { BodyExaminationRecord } from '@/components/anatomy/body-examination-record';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatusBadge, visitStatusFilterLabels } from '@/components/dashboard/status-badge';
import { AllergyHistory } from '@/components/kunjungan/allergy-history';
import { VisitAttachments, type ClinicalAttachment } from '@/components/kunjungan/visit-attachments';
import {
    DocumentArchiveModal,
    DocumentFileIcon,
    DocumentPreviewModal,
    DocumentUploadModal,
    formatDocumentSize,
    type DocumentPermissions,
    type PatientDocumentItem,
} from '@/components/pasien/document-uploader-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { BodyAnnotationView } from '@/components/anatomy/body-annotation';
import { findingLocation, recordedAnnotationNote, type BodyMapData } from '@/lib/body-map';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';
import { clinicalCodeSystemLabel } from '@/lib/clinical-code-display';
import { paginateItems } from '@/lib/client-pagination';
import { dentalDiagnosisDescription, dentalSurfaceLabel } from '@/lib/dental-diagnosis';
import { formatNumber } from '@/lib/format';
import { returnToPreviousScreen } from '@/lib/navigation';
import { displayOptionalValue } from '@/lib/optional-answers';
import { Head, Link, router } from '@inertiajs/react';
import { Archive, ArrowDown, ArrowLeft, ArrowUp, Download, Eye, FilePlus2, FolderOpen, Printer, Search } from 'lucide-react';
import { generalFollowUpLabel } from '@/lib/clinical-follow-up';
import { useEffect, useState, type FormEvent } from 'react';

interface Diagnosis { diseaseCategory?: string | null; sourceBodyFindingId?: string | null; locationLabel?: string | null; dentalRegion?: string | null; toothFdi?: string | null; surfaces?: string[]; code: string | null; codeSystem?: string | null; name: string; note?: string | null; type: string }
interface Screening { waist?: number | null; bmiCategory?: string | null; historyConfirmed?: boolean; signatureDataUrl?: string | null; submittedAt?: string | null; recordedBy?: string | null; nurseNip?: string | null; nurseSip?: string | null; nurseStr?: string | null; summary?: Record<string, string | null>; systolic: number | null; diastolic: number | null; pulse: number | null; temperature: number | null; oxygenSaturation: number | null; weight: number | null; height: number | null; bmi: number | null; respiration: number | null; complaint: string | null; medicalHistory: string | null; familyHistory: string | null; allergyHistory: string | null; fallRisk: string | null; painScale: number | null; dentalPainLocation: string | null; dentalPainTriggers: string[]; dentalPainDuration: string | null; dentalMedicalRisks: string[]; dentalInfectionHistory: string[]; dentalNotes: string | null }
export interface OralSoftTissueFinding { findingCode: string; findingLabel: string; location: string; notes: string | null }
export interface Examination { encounterScopeMode?: 'selective' | 'counseling' | null; generalClinicalSummary?: Record<string, string | null>; dentalScope?: { dental_scope?: string; dental_scope_reason?: string; dental_focus?: string; dental_follow_up_plan?: string; dental_prior_chart?: string } | null; dentalEscalation?: { dental_escalation_decision: string; dental_escalation_note: string } | null; riwayat_obat?: string | null; riwayat_perawatan_gigi?: string | null; kebiasaan_gigi?: string | null;  nonPharmacological: string | null; anamnesis: string | null; localComplaint?: string | null; currentHistory: string | null; pastHistory: string | null; familyHistory: string | null; allergyHistory: string | null; physicalExamination: string | null; odontogramSummary?: string | null; physicalSystems: Record<string, string>; bodyMap?: BodyMapData | null; extraoralExamination: string | null;  differentialDiagnosis: string | null; education: string | null; notes: string | null; nextControl: string | null; dentalFollowUp?: string | null; dentalFollowUpNotes?: string | null; signedAt: string | null; signedBy: string | null; signatureDataUrl?: string | null; integrityValid: boolean | null; versions: Array<{ encounterScopeMode?: 'selective' | 'counseling' | null; generalClinicalSummary?: Record<string, string | null>; oralSoftTissueFindings?: OralSoftTissueFinding[]; nonPharmacological?: string | null; education?: string | null; version: number; kind: string; reason: string | null; actor: string | null; recordedAt: string | null; anamnesis: string | null; localComplaint?: string | null; currentHistory: string | null; pastHistory: string | null; familyHistory: string | null; allergyHistory: string | null; physicalExamination: string | null; odontogramSummary?: string | null; dentalFollowUp?: string | null; dentalFollowUpNotes?: string | null; nextControl?: string | null; notes?: string | null; physicalSystems: Record<string, string>; bodyMap?: BodyMapData | null; extraoralExamination: string | null;  differentialDiagnosis: string | null; odontogram: DentalFinding[] }>; diagnoses: Diagnosis[] }
interface Prescription { note?: string | null; external?: boolean; allergyOverrideReason?: string | null; id: number; name: string; quantity: string | number; unit: string | null; instructions: string | null }
interface Treatment { locationLabel?: string | null; dentalRegion?: string | null; toothFdis?: string[]; surfaces?: string | null; id: number; name: string; code: string | null; codeSystem: string | null; codeRelease: string | null; quantity: number; toothFdi: string | null; note: string | null }
export interface Visit { directMedicine?: { decision: string | null; note: string | null; decidedAt: string | null; medicine: string | null; quantity: number | null; unit: string | null; instructions: string | null; status: string | null } | null; pharmacy?: PharmacyRecordData | null; externalPrescriptions?: Array<{ id: number; name: string; reason: string; recordedBy: string | null }>; issuedDocuments?: Array<{ name: string; type: string }>; doctorNip?: string | null; doctorSip?: string | null; doctorStr?: string | null; linkedDocuments?: Array<{ name: string; type: string }>; supplyUsage?: Array<{ name: string; quantity: number; unit: string | null }>; documents?: Array<{ name: string; type: string; printUrl: string }>;  procedureExecutions: Array<{ id: number; name: string; role: string; status: string; result: string | null; performedBy: string | null; performedAt: string | null }>; id: number; number: string; clinic: string; serviceName?: string; clinicType: string | null; doctor: string; date: string | null; status: string; examinationStarted?: boolean; isReservation?: boolean; screening: Screening | null; examination: Examination | null; prescriptions: Prescription[]; treatments: Treatment[]; odontogram: DentalFinding[]; oralSoftTissueFindings: OralSoftTissueFinding[]; attachmentArchive?: ClinicalAttachment[]; attachments?: ClinicalAttachment[] }
export interface Patient { id: number; name: string; medicalRecordNumber: string; nik: string | null; gender: string | null; age: number | null; bloodType: string | null; birthPlace: string | null; birthDate: string | null; address: string | null; religion: string | null; unit: string | null; allergies: string | null }
interface Props { odontogramFindingLabels?: Record<string, string>; clinicProfile?: ClinicProfile; patient: Patient; visits: Visit[]; backUrl: string; profileUrl?: string; focusedVisitId?: number | null; canSelectClinic: boolean; filters: { search: string; poliklinik_id: string | number; status: string; dari: string; sampai: string }; clinics: Array<{ id: number; name: string }>; pagination: PaginationData; externalDocuments?: PatientDocumentItem[]; documentPermissions?: DocumentPermissions | null }

export default function PatientMedicalRecord({ odontogramFindingLabels, clinicProfile, patient, visits, backUrl, profileUrl, focusedVisitId, canSelectClinic, filters, clinics, pagination, externalDocuments = [], documentPermissions = null }: Props) {
    const [search, setSearch] = useState(filters.search);
    const [clinicId, setClinicId] = useState(String(filters.poliklinik_id));
    const [status, setStatus] = useState(filters.status);
    const [from, setFrom] = useState(filters.dari);
    const [to, setTo] = useState(filters.sampai);
    const [expandedVisitId, setExpandedVisitId] = useState<number | null>(focusedVisitId ?? null);
    useEffect(() => { setExpandedVisitId(focusedVisitId ?? null); }, [focusedVisitId]);
    useEffect(() => {
        if (!expandedVisitId || !window.location.hash) return;
        document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'start' });
    }, [expandedVisitId]);
    const [uploadOpen, setUploadOpen] = useState(false);
    const [previewDoc, setPreviewDoc] = useState<PatientDocumentItem | null>(null);
    const [archiveDoc, setArchiveDoc] = useState<PatientDocumentItem | null>(null);
    const [externalDocPage, setExternalDocPage] = useState(1);
    const pagedExternalDocs = paginateItems(externalDocuments, externalDocPage, 5);

    const [printVisitId, setPrintVisitId] = useState<number | null>(null);
    const [printedAt, setPrintedAt] = useState('');
    const canPrintVisit = (visit: Visit) => visit.examination?.integrityValid === true;
    const canPrintPage = visits.length > 0 && visits.some(canPrintVisit);
    async function printVisits(visitId: number | null = null): Promise<void> {
        if (visitId === null ? !canPrintPage : !visits.some(visit => visit.id === visitId && canPrintVisit(visit))) return;
        flushSync(() => {
            setPrintVisitId(visitId);
            setPrintedAt(new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(', ', ' ').replace(/(\d{2})\.(\d{2})$/, '$1:$2'));
        });
        try {
            await printWithFonts();
        } finally {
            flushSync(() => setPrintVisitId(null));
        }
    }

    function applyFilters(event: FormEvent<HTMLFormElement>): void {
        event.preventDefault();
        router.get(`/pelayanan/pasien/${patient.id}/rekam-medis`, {
            search,
            poliklinik_id: clinicId,
            status,
            dari: from,
            sampai: to,
        }, { preserveState: true, preserveScroll: true, replace: true });
    }

    function returnToPreviousPage(): void {
        returnToPreviousScreen(backUrl);
    }

    const printVisitsList = visits.filter((visit) => canPrintVisit(visit) && (printVisitId === null || visit.id === printVisitId));

    return <><Head title={`Rekam medis ${patient.name}`} />{printVisitsList.length > 0 && <MedicalRecordPrint findingLabels={odontogramFindingLabels} clinic={clinicProfile} patient={patient} visits={printVisitsList} printedAt={printedAt} />}
    <div className="min-w-0 w-full space-y-6 print:hidden"><header className="flex flex-wrap items-end justify-between gap-4 print:hidden"><div className="min-w-0 flex-1"><p className="text-sm font-medium text-neutral-700">Rekam medis elektronik</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Rekam medis pasien</h2><p className="mt-1 max-w-3xl text-sm text-neutral-500">{patient.name} · No. RM {patient.medicalRecordNumber}</p></div><div className="flex flex-wrap items-center gap-2"><Button onClick={returnToPreviousPage} size="sm" variant="secondary"><ArrowLeft className="size-4" />Kembali</Button>{profileUrl && <Button asChild size="sm" variant="secondary"><Link href={profileUrl}>Profil pasien</Link></Button>}{documentPermissions?.canUpload && <Button onClick={() => setUploadOpen(true)} size="sm" variant="secondary"><FilePlus2 className="size-4" />Tambah RME eksternal (PDF)</Button>}<Button disabled={!canPrintPage} size="sm" title={!canPrintPage ? "Cetak tersedia untuk kunjungan yang final dan terverifikasi." : undefined} onClick={() => void printVisits()}><Printer className="size-4" />Cetak kunjungan final pada halaman ini</Button></div></header>
        <Card>
            <CardHeader className="items-start text-left">
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-700">Berkas rekam medis pasien</p>
                <CardTitle className="break-words text-2xl">{patient.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-0">
                <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <IdentityDetail label="Nomor rekam medis" value={patient.medicalRecordNumber} />
                    <IdentityDetail label="NIK" value={patient.nik || 'Belum diisi'} />
                    <IdentityDetail label="Jenis kelamin" value={patient.gender === 'L' ? 'Laki-laki' : patient.gender === 'P' ? 'Perempuan' : 'Belum diketahui'} />
                    <IdentityDetail label="Usia" value={patient.age === null ? 'Belum diketahui' : `${patient.age} tahun`} />
                    <IdentityDetail className="sm:col-span-2 xl:col-span-1" label="Golongan darah" value={patient.bloodType || 'Belum diketahui'} />
                    <IdentityDetail label="Tempat, tanggal lahir" value={[patient.birthPlace, patient.birthDate].filter(Boolean).join(', ') || 'Belum diisi'} />
                    <IdentityDetail label="Alamat" value={patient.address || 'Belum diisi'} />
                    <IdentityDetail label="Agama" value={patient.religion || 'Belum diisi'} />
                    <IdentityDetail label="Unit kerja" value={patient.unit || 'Belum diisi'} />
                </div>
                <AllergyHistory value={patient.allergies} />
            </CardContent>
        </Card>
        {(externalDocuments.length > 0 || documentPermissions?.canUpload) && (
            <div className="min-w-0 print:hidden">
                <Card className="min-w-0 overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                    <FolderOpen aria-hidden="true" className="size-5" />
                                </span>
                                <div className="min-w-0">
                                    <CardTitle>Riwayat medis & RME eksternal ({new Intl.NumberFormat('id-ID').format(externalDocuments.length)})</CardTitle>
                                    <CardDescription className="mt-1">
                                        Arsip rekam medis sebelumnya (PDF), resume medis fasyankes lain, serta hasil penunjang yang bukan merupakan kunjungan di aplikasi.
                                    </CardDescription>
                                </div>
                            </div>
                            {documentPermissions?.canUpload && (
                                <Button onClick={() => setUploadOpen(true)} size="sm">
                                    <FilePlus2 className="size-4" />
                                    Unggah RME / riwayat eksternal
                                </Button>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <TableScroll className="overflow-x-auto">
                            <Table className="min-w-[760px]">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Dokumen</TableHead>
                                        <TableHead>Kategori</TableHead>
                                        <TableHead>Tanggal & penerbit</TableHead>
                                        <TableHead>Sumber kunjungan</TableHead>
                                        <TableHead className="text-center">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {pagedExternalDocs.items.length > 0 ? pagedExternalDocs.items.map((doc) => (
                                        <TableRow key={doc.id}>
                                            <TableCell>
                                                <div className="flex items-start gap-2.5">
                                                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-600">
                                                        <DocumentFileIcon mimeType={doc.mimeType} />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="font-medium text-neutral-950">{doc.title}</p>
                                                        <p className="text-xs text-neutral-500">
                                                            {doc.originalName} · {formatDocumentSize(doc.fileSize)}
                                                            {doc.toothFdi ? ` · Gigi FDI ${doc.toothFdi}` : ''}
                                                        </p>
                                                        {doc.notes && <p className="mt-1 line-clamp-2 text-xs text-neutral-600">{doc.notes}</p>}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline">{doc.categoryLabel}</Badge>
                                            </TableCell>
                                            <TableCell>
                                                <p className="text-xs font-medium tabular-nums text-neutral-900">{doc.documentDate ?? 'Belum dicatat'}</p>
                                                {doc.issuerFacility && <p className="text-xs text-neutral-500">{doc.issuerFacility}</p>}
                                            </TableCell>
                                            <TableCell>
                                                {doc.visitNumber ? (
                                                    <span className="text-xs font-medium tabular-nums text-neutral-700">{doc.visitNumber}</span>
                                                ) : (
                                                    <Badge variant="secondary">Di luar kunjungan aplikasi</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center justify-center gap-1">
                                                    {doc.canPreview && doc.previewUrl && (
                                                        <Button onClick={() => setPreviewDoc(doc)} size="sm" variant="secondary">
                                                            <Eye className="size-3.5" />Pratinjau
                                                        </Button>
                                                    )}
                                                    {doc.canDownload && doc.downloadUrl && (
                                                        <Button asChild size="icon-sm" title="Unduh berkas" variant="ghost">
                                                            <a aria-label={`Unduh ${doc.title}`} href={doc.downloadUrl}>
                                                                <Download className="size-4" />
                                                            </a>
                                                        </Button>
                                                    )}
                                                    {doc.canArchive && doc.archiveUrl && (
                                                        <Button
                                                            aria-label={`Arsipkan ${doc.title}`}
                                                            onClick={() => setArchiveDoc(doc)}
                                                            size="icon-sm"
                                                            title="Arsipkan dokumen"
                                                            variant="ghost"
                                                        >
                                                            <Archive className="size-4" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )) : (
                                        <TableRow className="hover:bg-transparent">
                                            <TableCell colSpan={5}>
                                                <Empty
                                                    description="Unggah berkas PDF RME sebelumnya atau resume medis fasyankes lain agar riwayat medis pasien tetap terintegrasi."
                                                    size="compact"
                                                    title="Belum ada arsip RME atau dokumen eksternal."
                                                />
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </TableScroll>
                        <Pagination onPageChange={setExternalDocPage} pagination={pagedExternalDocs} />
                    </CardContent>
                </Card>
            </div>
        )}
        <section className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2 print:hidden"><div><h2 className="text-lg font-semibold text-neutral-900">Riwayat kunjungan</h2><p className="text-sm text-neutral-500">{pagination.total ? `${pagination.total.toLocaleString('id-ID')} kunjungan ditemukan` : 'Tidak ada kunjungan pada filter ini'}. Buka detail hanya pada kunjungan yang diperlukan.</p></div></div>
            <div className="print:hidden"><FilterPanel><form className={canSelectClinic ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4' : 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'} onSubmit={applyFilters}>
                <Field htmlFor="medical-record-search" label="Kata kunci"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-500" /><Input className="pl-9" id="medical-record-search" onChange={(event) => setSearch(event.target.value)} placeholder="Cari nomor kunjungan, keluhan, atau diagnosis" value={search} /></div></Field>
                {canSelectClinic && <Field htmlFor="medical-record-clinic" label="Poliklinik"><Select id="medical-record-clinic" onChange={(event) => setClinicId(event.target.value)} value={clinicId}><option value="">Semua poliklinik</option>{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</Select></Field>}
                <Field htmlFor="medical-record-status" label="Status kunjungan"><Select id="medical-record-status" onChange={(event) => setStatus(event.target.value)} value={status}><option value="">Semua status</option>{Object.entries(visitStatusFilterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
                <Field htmlFor="medical-record-period" label="Periode kunjungan"><DateRangePicker id="medical-record-period" from={from} onChange={(range) => { setFrom(range.from); setTo(range.to); }} to={to} /></Field>
                <FilterSubmit className="col-span-full" />
            </form></FilterPanel></div>
        </section>
        {visits.length ? <div className="space-y-4">{visits.map((visit) => <Card className="min-w-0 w-full overflow-hidden" key={visit.id}><button aria-controls={`medical-record-visit-${visit.id}`} aria-expanded={expandedVisitId === visit.id} className="flex w-full flex-col gap-3 border-b border-neutral-100 bg-neutral-50 px-5 py-4 text-left transition hover:bg-neutral-100 sm:flex-row sm:items-center sm:justify-between" onClick={() => setExpandedVisitId((current) => current === visit.id ? null : visit.id)} type="button"><div className="min-w-0 space-y-2"><div className="flex flex-wrap items-center gap-2"><span className="font-sans tabular-nums text-sm font-bold text-neutral-900">{visit.number}</span><span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-neutral-700">{visit.clinic}</span><span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700">{visit.serviceName ?? "Belum diisi"}</span><StatusBadge examinationStarted={visit.examinationStarted} directMedicine={Boolean(visit.directMedicine)} reservation={visit.isReservation} status={visit.status} /></div><p className="text-sm text-neutral-600">{visit.date ?? 'Belum diisi'} <span aria-hidden="true">·</span> Dokter: <strong>{visit.doctor}</strong></p><p className="line-clamp-2 text-sm text-neutral-700">{visit.directMedicine?.note || visit.screening?.complaint || visit.examination?.anamnesis || visit.examination?.currentHistory || visit.examination?.diagnoses[0]?.name || 'Keluhan dan ringkasan klinis belum dicatat.'}</p><p className="text-xs text-neutral-500">{visit.directMedicine ? (visit.directMedicine.decision === 'no_medicine' ? 'Tanpa rekomendasi obat' : visit.directMedicine.medicine ? `Obat langsung: ${visit.directMedicine.medicine}` : 'Menunggu asesmen obat langsung') : `${visit.examination?.diagnoses.length ?? 0} diagnosis · ${visit.prescriptions.length} obat · ${visit.treatments.length} tindakan${visit.clinicType === 'gigi' ? ` · ${visit.odontogram.length} temuan odontogram` : ''}`}</p></div><span className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-neutral-700 print:hidden">{expandedVisitId === visit.id ? 'Tutup detail' : 'Lihat detail'}{expandedVisitId === visit.id ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}</span></button><div className="flex justify-end border-b border-neutral-100 px-4 py-2 print:hidden"><Button size="sm" variant="secondary" aria-label={`Cetak rekam medis kunjungan ${visit.number}`} disabled={!canPrintVisit(visit)} title={!canPrintVisit(visit) ? "Cetak tersedia jika catatan pemeriksaan final dan terverifikasi." : undefined} onClick={() => void printVisits(visit.id)}><Printer className="size-4" />Cetak kunjungan ini</Button></div><CardContent id={`medical-record-visit-${visit.id}`} className={`min-w-0 space-y-6 p-4 sm:p-6 ${expandedVisitId === visit.id ? 'block' : 'hidden'}`}>
            <VisitClinicalContent visit={visit} patient={patient} odontogramFindingLabels={odontogramFindingLabels} />
        </CardContent></Card>)}</div> : <Card><CardContent className="p-5 sm:p-6"><Empty className="border-0 bg-transparent" description={pagination.total === 0 ? 'Riwayat pemeriksaan, resep, dan tindakan pasien akan muncul setelah kunjungan tercatat.' : 'Ubah filter pencarian untuk melihat kunjungan lainnya.'} title={pagination.total === 0 ? 'Belum ada riwayat rekam medis' : 'Tidak ada kunjungan yang cocok'} /></CardContent></Card>}
        <div className="print:hidden"><Pagination pagination={pagination} /></div>
    </div>
    {documentPermissions?.canUpload && (
        <DocumentUploadModal
            defaultCategory="rme_lama"
            onOpenChange={setUploadOpen}
            open={uploadOpen}
            permissions={documentPermissions}
        />
    )}
    <DocumentPreviewModal document={previewDoc} onOpenChange={(open) => !open && setPreviewDoc(null)} />
    <DocumentArchiveModal document={archiveDoc} onOpenChange={(open) => !open && setArchiveDoc(null)} />
    </>;
}

type PrintRow = [string, string | null | undefined];

function recordedDoctorRows(summary?: Record<string, string | null>): [string, string][] {
    return Object.entries(summary ?? {}).flatMap(([label, value]) => {
        const answer = normalizeClinicalAnswer(value);
        return answer ? [[label, answer]] : [];
    });
}

function doctorSummaryRows(examination: Examination) {
    return recordedDoctorRows(examination.generalClinicalSummary).filter(([label]) => !['Riwayat sosial', 'Kondisi akhir', 'Status akhir'].includes(label));
}

function subjectiveDoctorRows(examination: Examination) {
    return doctorSummaryRows(examination).filter(([label]) => /^(Rincian keluhan|Nyeri gigi|Skala nyeri)/.test(label));
}

function socialHistoryRow(examination: Examination) {
    return recordedDoctorRows(examination.generalClinicalSummary).filter(([label]) => label === 'Riwayat sosial');
}

function finalEvaluationRows(examination: Examination) {
    const summary = examination.generalClinicalSummary ?? {};
    const disposition = normalizeClinicalAnswer(summary['Status akhir']);
    const condition = normalizeClinicalAnswer(summary['Kondisi akhir']);
    const followUp = generalFollowUpLabel(disposition, examination.nextControl);
    return [
        ...(followUp ? [['Tindak lanjut', followUp] as [string, string]] : []),
        ...(condition ? [['Kondisi akhir', condition] as [string, string]] : []),
    ];
}

function dentalFollowUpLabel(value?: string | null): string | null {
    if (!value) return null;
    return ({ selesai: 'Selesai', kontrol: 'Kontrol / Lanjutan', rujuk_foto: 'Rujuk foto' } as Record<string, string>)[value] ?? value;
}

function PrintTable({ title, rows }: { title: string; rows: PrintRow[] }) {
    const recorded = rows.filter(([, value]) => value != null && value.trim() !== '');
    if (!recorded.length) return null;

    return <table className="rme-print-table">
        <colgroup><col className="rme-print-label" /><col /></colgroup>
        <thead><tr><th colSpan={2} scope="colgroup">{title}</th></tr></thead>
        <tbody>{recorded.map(([label, value], index) => <tr key={index} className={value && (value.length > 1600 || value.split('\n').length > 20) ? 'rme-print-long-row' : undefined}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody>
    </table>;
}

function PrintIdentity({ patient, visit }: { patient: Patient; visit: Visit }) {
    const patientDetails: PrintRow[] = [
        ['NIK', patient.nik],
        ['Jenis kelamin', patient.gender === 'L' ? 'Laki-laki' : patient.gender === 'P' ? 'Perempuan' : null],
        ['Tempat dan tanggal lahir', [patient.birthPlace, patient.birthDate].filter(Boolean).join(', ')],
        ['Usia', patient.age == null ? null : `${patient.age} tahun`],
        ['Golongan darah', patient.bloodType], ['Agama', patient.religion], ['Unit kerja', patient.unit], ['Alamat', patient.address],
    ];
    return <section className="rme-print-identity" aria-label="Identitas pasien dan kunjungan">
        <header className="rme-print-identity-heading">
            <div><p>Identitas pasien</p><h2>{patient.name}</h2></div>
            <div><p>Nomor rekam medis</p><strong>{patient.medicalRecordNumber}</strong></div>
        </header>
        <dl className="rme-print-identity-grid">{patientDetails.filter(([, value]) => value).map(([label, value]) =>
            <div className={label === 'Alamat' ? 'rme-print-address' : undefined} key={label}><dt>{label}</dt><dd>{value}</dd></div>,
        )}</dl>
        <dl className="rme-print-identity-grid rme-print-visit-meta">
            <div><dt>Kunjungan</dt><dd>{visit.number}</dd></div>
            <div><dt>Tanggal</dt><dd>{visit.date}</dd></div>
            <div><dt>Poliklinik</dt><dd>{visit.clinic}</dd></div>
            <div><dt>Jenis layanan</dt><dd>{visit.serviceName ?? 'Belum diisi'}</dd></div>
            <div><dt>Dokter</dt><dd>{visit.doctor}</dd></div>
        </dl>
        {patient.allergies && <p className="rme-print-identity-allergy"><strong>Riwayat alergi:</strong> {patient.allergies}</p>}
    </section>;
}

function PrintBodyMaps({ data }: { data: BodyMapData }) {
    const groups = new Map<string, Array<{ finding: BodyMapData['findings'][number]; number: number }>>();
    data.findings.forEach((finding, index) => {
        if (!findingLocation(finding) || finding.locationId.startsWith('detail:')) return;
        const key = [finding.mode, finding.view, finding.model].join('-');
        const group = groups.get(key) ?? [];
        group.push({ finding, number: index + 1 });
        groups.set(key, group);
    });
    if (!groups.size) return null;

    return <section className="rme-print-maps" aria-label="Peta tubuh pemeriksaan">
        <h2>Peta tubuh pemeriksaan</h2>
        <div className="rme-print-map-grid">{[...groups].map(([key, items]) => {
            const { mode, view, model } = items[0].finding;
            const labels = new Map<string, number[]>();
            for (const { finding, number } of items) {
                labels.set(finding.locationId, [...(labels.get(finding.locationId) ?? []), number]);
            }
            const markers = [...labels].map(([locationId, numbers]) => ({ locationId, label: numbers.join(',') }));
            const modelName = model === 'female' ? 'perempuan' : 'laki-laki';
            const viewName = view === 'front' ? 'tampak depan' : 'tampak belakang';
            return <section className="rme-print-figure rme-print-map-card rme-print-body-map" key={key}>
                <header className="rme-print-map-heading">
                    <h3>{mode === 'organs' ? 'Peta organ' : 'Peta seluruh tubuh'}</h3>
                    <p>Model {modelName}, {viewName}. Kanan dan kiri mengikuti sisi pasien.</p>
                </header>
                <div className="rme-print-map-stage">
                    <HumanBodyModel mode={mode} view={view} model={model} selectedId="" highlightedIds={[...labels.keys()]} markers={markers} disabled onSelect={() => undefined} />
                </div>
                <p className="rme-print-map-detail">{items.length} temuan tercatat. Nomor pada peta sesuai dengan tabel temuan lokasi.</p>
            </section>;
        })}</div>
    </section>;
}

function MedicalRecordPrint({ clinic, patient, visits, findingLabels, printedAt }: { findingLabels?: Record<string, string>; clinic?: ClinicProfile; patient: Patient; visits: Visit[]; printedAt: string }) {
    return <article className="print-only rme-print-document" aria-label="Dokumen cetak rekam medis">
        {visits.map(visit => {
            const { examination: exam, screening, prescriptions, treatments } = visit;
            const counseling = visit.clinicType === 'umum' && exam?.encounterScopeMode === 'counseling';
            const bodyMap = exam?.bodyMap;
            const report = screening?.summary ?? {};
            return <section className="rme-print-episode" key={visit.id}>
                <ClinicalDocumentHeader clinic={clinic} />
                <h1>Rekam medis rawat jalan</h1>
                <p className="rme-print-confidential">Dokumen rahasia</p>
                <PrintIdentity patient={patient} visit={visit} />
                {!exam?.signedAt && <p className="rme-print-alert">Draf · belum difinalisasi dokter</p>}
                {exam?.integrityValid === false && <p className="rme-print-alert">Integritas riwayat catatan tidak valid. Gunakan sumber klinis terverifikasi.</p>}
                {screening && <>
                    <PrintTable title="Tanda vital dan pengukuran" rows={[
                        ['Tekanan darah', screening.systolic != null || screening.diastolic != null ? bloodPressure(screening.systolic, screening.diastolic) : null],
                        ['Nadi', screening.pulse == null ? null : withUnit(screening.pulse, 'kali/menit')],
                        ['Suhu', screening.temperature == null ? null : withUnit(screening.temperature, '°C')],
                        ['Frekuensi napas', screening.respiration == null ? null : withUnit(screening.respiration, 'kali/menit')],
                        ['SpO₂', screening.oxygenSaturation == null ? null : withUnit(screening.oxygenSaturation, '%')],
                        ['Berat badan', screening.weight == null ? null : withUnit(screening.weight, 'kg')],
                        ['Tinggi badan', screening.height == null ? null : withUnit(screening.height, 'cm')],
                        ['IMT', screening.bmi == null ? null : withUnit(screening.bmi, 'kg/m²')],
                        ['Kategori IMT', screening.bmiCategory], ['Lingkar perut', screening.waist == null ? null : withUnit(screening.waist, 'cm')],
                    ]} />
                    <PrintTable title="Pengkajian awal perawat" rows={[
                        ['Petugas', screening.recordedBy], ['Waktu dikirim', screening.submittedAt],
                        ['Konfirmasi riwayat', screening.historyConfirmed ? 'Riwayat telah dikonfirmasi' : null],
                        ['Keluhan utama', normalizeClinicalAnswer(screening.complaint)],
                        ['Riwayat kesehatan', normalizeClinicalAnswer(screening.medicalHistory)],
                        ['Riwayat keluarga', normalizeClinicalAnswer(screening.familyHistory)],
                        ['Riwayat alergi', normalizeClinicalAnswer(screening.allergyHistory)],
                        ['Risiko jatuh', screening.fallRisk], ['Skala nyeri', screening.painScale == null ? null : `${screening.painScale}/10`],
                        ...Object.entries(report).filter(([label, value]) => value != null && !['Keluhan utama', 'Keluhan', 'Riwayat penyakit', 'Riwayat penyakit keluarga', 'Riwayat alergi', 'Skala nyeri', 'Risiko jatuh'].includes(label)),
                    ]} />
                </>}
                {screening && visit.clinicType === 'gigi' && <PrintTable title="Keluhan dan riwayat gigi" rows={[
                    ['Lokasi nyeri', report['Lokasi keluhan / nyeri'] ? null : normalizeClinicalAnswer(screening.dentalPainLocation)],
                    ['Pemicu nyeri', report['Pemicu keluhan'] ? null : displayCodes(screening.dentalPainTriggers ?? [])],
                    ['Durasi keluhan', report['Pola / lama keluhan'] ? null : normalizeClinicalAnswer(screening.dentalPainDuration)],
                    ['Risiko medis', report['Kondisi kesehatan yang perlu diketahui dokter gigi'] ? null : displayCodes(screening.dentalMedicalRisks ?? [])],
                    ['Riwayat infeksi', report['Riwayat infeksi atau bengkak'] ? null : displayCodes(screening.dentalInfectionHistory ?? [])],
                    ['Catatan tambahan', report['Catatan untuk dokter gigi'] ? null : normalizeClinicalAnswer(screening.dentalNotes)],
                ]} />}
                {exam && <>
                    <PrintTable title="S · Subjektif — Anamnesis dokter" rows={[
                        [counseling ? 'Tujuan konsultasi / keluhan utama' : 'Keluhan utama', normalizeClinicalAnswer(exam.anamnesis)],
                        ['Anamnesa', normalizeClinicalAnswer(exam.currentHistory)],
                        ['Keluhan lokal', normalizeClinicalAnswer(exam.localComplaint)],
                        ['Riwayat penyakit dahulu', normalizeClinicalAnswer(exam.pastHistory)],
                        ['Riwayat keluarga', normalizeClinicalAnswer(exam.familyHistory)],
                        ['Riwayat alergi', normalizeClinicalAnswer(exam.allergyHistory)],
                        ['Obat yang digunakan', exam.riwayat_obat], ['Riwayat perawatan gigi di luar klinik.', exam.riwayat_perawatan_gigi],
                        ['Kebiasaan terkait gigi dan mulut', exam.kebiasaan_gigi], ...socialHistoryRow(exam), ...subjectiveDoctorRows(exam),
                    ]} />
                    <PrintTable title={visit.clinicType === 'gigi' ? 'O · Objektif — Pemeriksaan gigi dan mulut' : counseling ? 'O · Objektif — Konsultasi dokter' : 'O · Objektif — Pemeriksaan fisik dokter'} rows={[
                        [visit.clinicType === 'gigi' ? 'Objektif (O)' : 'Ringkasan pemeriksaan', normalizeClinicalAnswer(exam.physicalExamination)],
                        ...(visit.clinicType === 'gigi' ? [
                            ['Ringkasan odontogram', normalizeClinicalAnswer(exam.odontogramSummary)],
                            ['Fokus pemeriksaan gigi terbatas', exam.dentalScope?.dental_focus], ['Alasan pembatasan', exam.dentalScope?.dental_scope_reason],
                            ['Odontogram awal', exam.dentalScope?.dental_prior_chart], ['Rencana pemeriksaan gigi terbatas', exam.dentalScope?.dental_follow_up_plan],
                            ['Keputusan eskalasi DPJP', dentalEscalationLabels[exam.dentalEscalation?.dental_escalation_decision ?? '']],
                            ['Temuan dan tindak lanjut eskalasi', exam.dentalEscalation?.dental_escalation_note],
                            ...doctorSummaryRows(exam).filter(([label]) => !/^(Rincian keluhan|Nyeri gigi|Skala nyeri)/.test(label)),
                        ] as PrintRow[] : [
                            ...doctorSummaryRows(exam).filter(([label]) => !label.startsWith('Penunjang - ')), ...recordedDoctorRows(exam.physicalSystems),
                        ]),
                    ]} />
                    {visit.clinicType === 'umum' && bodyMap && <PrintBodyMaps data={bodyMap} />}
                    <PrintTable title="Temuan lokasi dan anotasi" rows={[
                        ...(bodyMap?.findings ?? []).map((finding, index): PrintRow => [
                            `${index + 1}. ${findingLocation(finding)?.label ?? finding.locationLabel ?? 'Pemeriksaan fisik'}`,
                            [
                                finding.side && `Sisi: ${finding.side}`, finding.detail && `Lokasi rinci: ${finding.detail}`,
                                finding.method && [finding.method, finding.methodDetail].filter(Boolean).join(' · '),
                                finding.symptom && `Keluhan lokal: ${finding.symptom}`, finding.finding,
                                finding.pain != null && `Nyeri: ${finding.pain}/10`,
                                finding.annotationNote && `Keterangan anotasi: ${finding.annotationNote}`,
                            ].filter(Boolean).join('\n'),
                        ]),
                        ['Keterangan anotasi', recordedAnnotationNote(bodyMap)],
                    ]} />
                    {!!bodyMap?.annotation.strokes.length && <section className="rme-print-figure rme-print-annotation">
                        <h2>Gambar anotasi pemeriksaan</h2>
                        <BodyAnnotationView value={{ strokes: bodyMap.annotation.strokes, note: '' }} />
                    </section>}
                    <PrintTable title="A · Asesmen — Diagnosis" rows={[
                        ...exam.diagnoses.map((item): PrintRow => [
                            [item.type === 'utama' ? 'Utama' : 'Tambahan', item.code && [clinicalCodeSystemLabel(item.codeSystem) ?? 'Kode diagnosis', item.code].join(' ')].filter(Boolean).join(' · '),
                            [item.name, item.diseaseCategory && `Kategori penyakit: ${item.diseaseCategory}`, item.sourceBodyFindingId && (() => { const source = exam.bodyMap?.findings.find((finding) => finding.id === item.sourceBodyFindingId); return source ? `Temuan asal: ${findingLocation(source)?.label ?? source.locationLabel ?? 'Pemeriksaan fisik'}` : null; })(), item.locationLabel || (item.toothFdi && `Gigi ${item.toothFdi} ${dentalSurfaceLabel(item.surfaces ?? [])}`), dentalDiagnosisDescription(item)].filter(Boolean).join('\n'),
                        ]),
                        [visit.clinicType === 'gigi' ? 'Asesmen (A)' : 'Diagnosis banding', normalizeClinicalAnswer(exam.differentialDiagnosis)],
                    ]} />
                    <PrintTable title={visit.clinicType === 'gigi' ? 'P · Rencana — Tindak lanjut dan edukasi' : 'P · Rencana — Tindak lanjut dan evaluasi akhir'} rows={[
                        ...(visit.clinicType !== 'gigi' ? [['Diagnosis banding', normalizeClinicalAnswer(exam.differentialDiagnosis)]] as PrintRow[] : []),
                        ['Terapi nonfarmakologis', exam.nonPharmacological], ['Edukasi', normalizeClinicalAnswer(exam.education)],
                        [visit.clinicType === 'gigi' ? 'Rencana dokter (P)' : 'Catatan dokter', normalizeClinicalAnswer(exam.notes)],
                        ...(visit.clinicType === 'gigi' ? [
                            ['Tindak lanjut', dentalFollowUpLabel(exam.dentalFollowUp)],
                            [exam.dentalFollowUp === 'rujuk_foto' ? 'Jenis foto & catatan rujukan' : 'Rencana perawatan lanjutan', exam.dentalFollowUpNotes],
                            ['Tanggal kontrol / lanjutan', exam.nextControl],
                        ] as PrintRow[] : ([['Tanggal kontrol / lanjutan', exam.nextControl], ...finalEvaluationRows(exam)] as PrintRow[])),
                    ]} />
                </>}
                {visit.clinicType === 'gigi' && visit.odontogram.length > 0 && <section className="rme-print-figure rme-print-odontogram"><DentalSurfaceChart findings={visit.odontogram} findingLabels={findingLabels ?? {}} selectedTooth="" disabled printView onSelect={() => undefined} /></section>}
                <PrintTable title="Odontogram" rows={visit.odontogram.map(item => [
                    `Gigi ${item.toothFdi} · ${dentalSurface(item.surface, item.toothFdi)}`,
                    [dentalFinding(item.findingCode, findingLabels), item.detailSummary, item.notes].filter(Boolean).join('\n'),
                ])} />
                <PrintTable title="Resep obat" rows={prescriptions.map(item => [
                    item.name, [`Jumlah: ${formatNumber(Number(item.quantity))} ${item.unit ?? ''}`.trim(), item.instructions, item.external ? 'Resep luar' : 'Resep klinik', item.note, item.allergyOverrideReason && `Alasan override alergi: ${item.allergyOverrideReason}`].filter(Boolean).join('\n'),
                ])} />
                <PrintTable title="Tindakan medis" rows={treatments.map(item => [
                    item.name, [item.code && [clinicalCodeSystemLabel(item.codeSystem) ?? 'ICD-9-CM', item.code].join(' '), item.locationLabel || (item.toothFdi && `Gigi ${item.toothFdi}`), item.surfaces && `Permukaan: ${item.surfaces}`, `Jumlah: ${item.quantity}`, item.note].filter(Boolean).join('\n'),
                ])} />
                {visit.pharmacy && <>
                    <PrintTable title="Penyerahan obat" rows={[
                        ['Status', visit.pharmacy.status === 'selesai' ? 'Sudah diserahkan' : 'Dalam proses farmasi'],
                        ['Waktu / apoteker', [visit.pharmacy.dispensedAt, visit.pharmacy.pharmacist].filter(Boolean).join(' · ')],
                        ['Penerima', [visit.pharmacy.recipient, visit.pharmacy.relationship].filter(Boolean).join(' · ')],
                        ['Konseling', visit.pharmacy.counselingCompleted ? 'Sudah diberikan' : 'Belum dikonfirmasi'],
                        ...pharmacyNoteRows(visit.pharmacy),
                    ]} />
                    <PrintTable title="Rincian obat yang disiapkan / diserahkan" rows={visit.pharmacy.items.map(item => [item.name ?? 'Obat', [`${formatNumber(Number(item.quantity))} ${item.unit ?? ''}`, item.instructions, item.notes].filter(Boolean).join('\n')])} />
                </>}
                <PrintTable title="Pelaksanaan tindakan" rows={(visit.procedureExecutions ?? []).map(item => [
                    item.name, [item.role === 'perawat' ? 'Perawat' : 'Dokter', item.status === 'completed' ? [item.performedBy, item.performedAt].filter(Boolean).join(' · ') : item.status === 'pending' ? 'Menunggu pelaksanaan' : 'Waktu dan petugas tidak tercatat', item.result].filter(Boolean).join('\n'),
                ])} />
                <PrintTable title="Pemakaian BHP tindakan" rows={(visit.supplyUsage ?? []).map(item => [item.name, `${formatNumber(item.quantity)} ${item.unit ?? ''}`])} />
                <PrintTable title="Rujukan internal dan surat medis" rows={(visit.issuedDocuments ?? visit.documents ?? []).map(item => [item.type, item.name])} />
                <PrintTable title="Arsip dokumen pada kunjungan" rows={(visit.linkedDocuments ?? []).map(item => [item.type, item.name])} />
                <PrintTable title="Daftar lampiran pasien" rows={(visit.attachments ?? []).map(item => [item.name, item.note || 'Berkas terlampir pada rekam medis'])} />
                {(screening?.signatureDataUrl || exam?.signedAt) && <div className="document-signatures">
                    {screening?.signatureDataUrl && <section><p>Perawat pengkaji,</p><img src={screening.signatureDataUrl} alt={`Tanda tangan ${screening.recordedBy ?? 'perawat'}`} /><strong>{screening.recordedBy ?? 'Petugas belum tercatat'}</strong><small>NIP: {screening.nurseNip || '—'}</small>{screening.nurseSip && <small>SIP: {screening.nurseSip}</small>}{screening.nurseStr && <small>STR: {screening.nurseStr}</small>}<small>{screening.submittedAt ? `Dikirim: ${screening.submittedAt}` : 'Pengkajian awal'}</small></section>}
                    {exam?.signedAt && <section><p>Dokter pemeriksa,</p>{exam.integrityValid === true && exam.signatureDataUrl ? <img src={exam.signatureDataUrl} alt={`Tanda tangan ${exam.signedBy ?? visit.doctor}`} /> : <div className="signature-image-space" />}<strong>{exam.signedBy ?? visit.doctor}</strong><small>NIP: {visit.doctorNip || '—'}</small>{visit.doctorSip && <small>SIP: {visit.doctorSip}</small>}{visit.doctorStr && <small>STR: {visit.doctorStr}</small>}<small>Final: {exam.signedAt}</small></section>}
                </div>}
                <ClinicalDocumentFooter reference={visit.number} printedAt={printedAt} description="Dokumen ini memuat data rekam medis rawat jalan yang tercatat pada kunjungan ini." />
            </section>;
        })}
    </article>;
}

const dentalEscalationLabels: Record<string, string> = {
    deferred: 'Tindakan ditunda',
    stabilized: 'Penanganan awal sesuai kemampuan klinik',
    referred: 'Koordinasi penilaian lanjutan atau rujukan',
    reassessed: 'Dinilai ulang dan dapat melanjutkan',
};

function SectionTitle({ children }: { children: string }) { return <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">{children}</h3>; }
function IdentityDetail({ label, value, className = '' }: { label: string; value: string; className?: string }) {
    return <div className={`min-w-0 rounded-xl bg-neutral-50 px-4 py-3 text-left ${className}`}>
        <p className="text-xs font-medium text-neutral-500">{label}</p>
        <p className="mt-1 break-words text-sm font-semibold text-neutral-900">{value}</p>
    </div>;
}
function Vital({ label, value }: { label: string; value: string }) { return <div className="min-w-0 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-center"><p className="text-xs text-neutral-500">{label}</p><p className="mt-1 break-words text-sm font-semibold text-neutral-800">{value}</p></div>; }
function MedicalNote({ label, value }: { label: string; value: string | null }) { return <div className="min-w-0 space-y-1.5"><p className="text-xs font-medium text-neutral-500">{label}</p><p className="whitespace-pre-wrap break-words text-sm text-neutral-800 [overflow-wrap:anywhere]">{displayOptionalValue(value)}</p></div>; }
function AssessmentGroup({ title, items, grouped = false }: { title: string; items: Array<[string, string | null]>; grouped?: boolean }) {
    const recordedItems = items.filter(([, value]) => value != null && !['', '-', '\u2014', 'belum dicatat', 'belum diisi'].includes(value.trim().toLocaleLowerCase('id-ID')));
    if (!recordedItems.length) return null;
    const categories = [
        { title: 'Keluhan dan nyeri', matches: /keluhan|nyeri|pemicu/i },
        { title: 'Riwayat kesehatan, alergi dan obat', matches: /riwayat|penyakit|alergi|obat|infeksi|kondisi sistemik|kondisi khusus|sumber informasi/i },
        { title: 'Observasi gigi dan mulut', matches: /mukosa|mulut|gigi|ekstraoral|kebiasaan/i },
        { title: 'Kondisi awal dan pengukuran', matches: /./ },
    ];
    const groups = grouped ? categories.map((category, index) => ({
        title: category.title,
        items: recordedItems.filter(([label]) => categories.findIndex(({ matches }) => matches.test(label)) === index),
    })).filter((group) => group.items.length > 0) : [{ title: '', items: recordedItems }];
    return <section className="min-w-0 w-full rounded-xl border border-neutral-200 p-4">
        <SectionTitle>{title}</SectionTitle>
        <div className="space-y-4">
            {groups.map((group) => <div className="min-w-0 space-y-3" key={group.title}>
                {group.title && <h4 className="border-b border-neutral-100 pb-2 text-sm font-semibold text-neutral-900">{group.title}</h4>}
                <dl className="grid min-w-0 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
                    {group.items.map(([label, value]) => <div className="min-w-0 break-inside-avoid" key={label}>
                        <dt className="text-xs font-medium text-neutral-500">{label}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-neutral-800 [overflow-wrap:anywhere]">{displayOptionalValue(value)}</dd>
                    </div>)}
                </dl>
            </div>)}
        </div>
    </section>;
}

function displayCodes(values: string[]): string | null {
    const labels: Record<string, string> = { dingin: 'Dingin', manis: 'Manis', mengunyah: 'Saat mengunyah', panas: 'Panas', spontan: 'Spontan', lainnya: 'Lainnya', hipertensi: 'Hipertensi', diabetes: 'Diabetes melitus', penyakit_jantung: 'Penyakit jantung', gangguan_pembekuan: 'Gangguan pembekuan darah', antikoagulan: 'Antikoagulan', hepatitis: 'Hepatitis', hiv: 'HIV', infeksi_lain: 'Infeksi lain', tidak_ada: 'Tidak ada, telah dikaji', belum_diketahui: 'Belum dapat diketahui' };
    return values.length ? values.map((value) => labels[value] ?? value).join(', ') : null;
}
function withUnit(value: number | null, unit: string): string { return value === null ? 'Belum diukur' : `${value} ${unit}`; }
function bloodPressure(systolic: number | null, diastolic: number | null): string {
    if (systolic === null && diastolic === null) {
        return 'Belum diukur';
    }

    return `${systolic ?? 'Belum diukur'}/${diastolic ?? 'Belum diukur'} mmHg`;
}
function bodyMetrics(weight: number | null, height: number | null, bmi: number | null): string {
    const weightValue = weight === null ? 'Belum diukur' : `${weight} kg`;
    const heightValue = height === null ? 'Belum diukur' : `${height} cm`;
    const bmiValue = bmi === null ? 'Belum dihitung' : String(bmi);

    return `${weightValue} / ${heightValue} · IMT ${bmiValue}`;
}
function dentalSurface(code: string, tooth: string): string { return toothSurfaceLabel(tooth, code); }
function dentalFinding(code: string, labels?: Record<string, string>): string { return labels?.[code] ?? ({ sound: 'Sehat', caries: 'Karies', missing: 'Hilang', unerupted: 'Belum erupsi', fractured_crown: 'Fraktur mahkota', root_remnant: 'Sisa akar', restored: 'Restorasi' } as Record<string, string>)[code] ?? code; }

export type ClinicalSection = 'catatan-medis' | 'odontogram' | 'jaringan-lunak' | 'penunjang' | 'tindakan' | 'obat';

export function VisitClinicalContent({ visit, patient, odontogramFindingLabels, section }: { visit: Visit; patient: Patient; odontogramFindingLabels?: Record<string, string>; section?: ClinicalSection }) {
    const nurseAssignments = (visit as Visit & { nurseAssignments?: Array<{ slot: number; name: string | null; historical: boolean }> }).nurseAssignments;
    const show = (name: ClinicalSection) => !section || section === name;
    if (section && visit.examination?.integrityValid === false) return <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">Integritas catatan belum valid. Isi catatan tidak ditampilkan sampai sumber rekam medis diverifikasi.</p>;
    return <div className="min-w-0 space-y-6">
            {visit.examination?.integrityValid === false && <p className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">Integritas riwayat catatan ini tidak valid. Gunakan sumber klinis terverifikasi sebelum mengambil keputusan.</p>}
            {visit.directMedicine && (show('catatan-medis') || show('obat')) && <section className="space-y-3">
                <SectionTitle>Asesmen obat langsung</SectionTitle>
                <div className="grid gap-3 rounded-xl bg-neutral-50 p-4 text-sm sm:grid-cols-2">
                    <MedicalNote label="Keputusan dokter" value={visit.directMedicine.decision === 'no_medicine' ? 'Tidak diperlukan obat' : visit.directMedicine.decision === 'recommended' ? 'Obat direkomendasikan' : 'Menunggu asesmen'} />
                    <MedicalNote label="Waktu keputusan" value={visit.directMedicine.decidedAt} />
                    {visit.directMedicine.note && <div className="sm:col-span-2"><MedicalNote label="Catatan klinis dokter" value={visit.directMedicine.note} /></div>}
                    {visit.directMedicine.medicine && <><MedicalNote label="Obat" value={`${visit.directMedicine.medicine} · ${visit.directMedicine.quantity ?? '—'} ${visit.directMedicine.unit ?? ''}`} /><MedicalNote label="Aturan pakai" value={visit.directMedicine.instructions} /><MedicalNote label="Status penyerahan" value={visit.directMedicine.status === 'diserahkan' ? 'Sudah diserahkan' : visit.directMedicine.status === 'siap_diserahkan' ? 'Menunggu penyerahan' : visit.directMedicine.status} /></>}
                </div>
            </section>}
            {!section && nurseAssignments?.some((item) => item.name) && <section className="space-y-2"><SectionTitle>Perawat pendamping kunjungan</SectionTitle><dl className="grid gap-3 sm:grid-cols-2">{nurseAssignments.map((item) => <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3" key={item.slot}><dt className="text-xs font-medium text-neutral-600">Perawat {item.slot}</dt><dd className="mt-1 text-sm font-semibold text-neutral-900">{item.name || 'Tidak ditugaskan'}{item.historical ? ' · riwayat pengkajian' : ''}</dd></div>)}</dl></section>}
            {!section && !!visit.documents?.length && <section className="space-y-3 print:hidden"><SectionTitle>Dokumen layanan</SectionTitle><div className="flex flex-wrap gap-2">{visit.documents.map((document) => <Button asChild key={document.printUrl} size="sm" variant="secondary"><Link href={document.printUrl}><Printer className="size-4" />{document.type} · {document.name}</Link></Button>)}</div></section>}
            {show('penunjang') && !!(visit.attachments?.length || visit.attachmentArchive?.length) && <section className="space-y-3"><SectionTitle>Lampiran pasien</SectionTitle><VisitAttachments archive={visit.attachmentArchive} attachments={visit.attachments} /></section>}

            {!section && visit.clinicType === 'gigi' && visit.examination?.signedAt && <section><SectionTitle>Riwayat versi odontogram</SectionTitle><div className="space-y-2">{visit.examination.versions.map((version) => <div className="rounded-xl bg-neutral-50 p-3 text-sm" key={version.version}><p className="font-semibold text-neutral-900">Versi {version.version} · {version.kind === 'addendum' ? 'Addendum' : 'Final'}</p><p className="mt-1 text-neutral-700">{version.odontogram.length ? version.odontogram.map((finding) => `${finding.toothFdi} ${dentalSurface(finding.surface, finding.toothFdi)}: ${dentalFinding(finding.findingCode, odontogramFindingLabels)}${finding.detailSummary ? ` — ${finding.detailSummary}` : ''}`).join('; ') : 'Temuan tidak tercatat'}</p></div>)}</div></section>}
            {!section && visit.screening && <section className="space-y-4"><div><SectionTitle>Tanda vital & pengkajian awal</SectionTitle>{(visit.screening.recordedBy || visit.screening.submittedAt) && <p className="mb-3 text-xs text-neutral-600">Petugas pengkajian: {visit.screening.recordedBy || 'Nama belum tercatat'} · Dikirim: {visit.screening.submittedAt || 'Belum dikirim'}</p>}<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"><Vital label="Tekanan darah" value={bloodPressure(visit.screening.systolic, visit.screening.diastolic)} /><Vital label="Nadi" value={withUnit(visit.screening.pulse, 'x/m')} /><Vital label="Suhu" value={withUnit(visit.screening.temperature, '°C')} /><Vital label="SpO₂" value={withUnit(visit.screening.oxygenSaturation, '%')} /><Vital label="Berat / tinggi" value={bodyMetrics(visit.screening.weight, visit.screening.height, visit.screening.bmi)} /><Vital label="Respirasi" value={withUnit(visit.screening.respiration, 'x/m')} /></div><p className="mt-3 whitespace-pre-wrap text-sm text-neutral-700"><strong>Keluhan utama:</strong> {displayOptionalValue(visit.screening.complaint, 'Tidak terdokumentasi pada catatan ini')}</p></div>
                <div className="min-w-0 space-y-4">
                    <p className="text-xs leading-5 text-neutral-500">Ringkasan memuat jawaban yang tercatat. Catatan opsional kosong tidak ditampilkan dan tidak berarti hasil normal atau telah dikaji. Jawaban yang belum dapat dikonfirmasi tetap ditampilkan sesuai sumber.</p><AssessmentGroup grouped title="Serah terima pengkajian awal" items={Object.entries(visit.screening.summary ?? {})} /><AssessmentGroup title={visit.clinicType === 'gigi' ? 'Riwayat medis' : 'Riwayat kesehatan'} items={[
                        ['Riwayat penyakit', visit.screening.medicalHistory], ['Riwayat alergi', visit.screening.allergyHistory],
                        ...(visit.clinicType === 'umum' ? [['Riwayat penyakit keluarga', visit.screening.familyHistory] as [string, string | null], ['Risiko jatuh', visit.screening.fallRisk] as [string, string | null]] : []),
                        ['Skala nyeri', visit.screening.painScale === null ? null : `${visit.screening.painScale} / 10`],
                    ]} />
                    {visit.clinicType === 'gigi' && <AssessmentGroup title="Pengkajian gigi dan mulut" items={[
                        ['Lokasi nyeri', visit.screening.dentalPainLocation], ['Pemicu nyeri', displayCodes(visit.screening.dentalPainTriggers)],
                        ['Durasi keluhan', visit.screening.dentalPainDuration], ['Risiko medis', displayCodes(visit.screening.dentalMedicalRisks)],
                        ['Riwayat infeksi', displayCodes(visit.screening.dentalInfectionHistory)], ['Catatan tambahan', visit.screening.dentalNotes],
                    ]} />}
                </div>
            </section>}
            {visit.examination && (show('catatan-medis') || show('penunjang')) && <div className="min-w-0 space-y-6">
                {show('catatan-medis') && <><section id={`catatan-medis-${visit.id}`} className="scroll-mt-24"><SectionTitle>{visit.clinicType === 'gigi' ? 'Subjektif (S)' : 'Anamnesis'}</SectionTitle><div className="grid min-w-0 gap-4 rounded-xl border border-neutral-200 p-4 text-sm sm:grid-cols-2 xl:grid-cols-3"><MedicalNote label={visit.clinicType === 'umum' && visit.examination.encounterScopeMode === 'counseling' ? 'Tujuan konsultasi / keluhan utama' : 'Keluhan utama'} value={visit.examination.anamnesis} />{(visit.clinicType !== 'gigi' || visit.examination.currentHistory?.trim()) && <MedicalNote label="Anamnesa" value={visit.examination.currentHistory} />}{(visit.clinicType !== 'gigi' || visit.examination.localComplaint?.trim()) && <MedicalNote label="Keluhan lokal" value={visit.examination.localComplaint ?? null} />}{(visit.clinicType !== 'gigi' || visit.examination.pastHistory?.trim()) && <MedicalNote label="Riwayat penyakit dahulu" value={visit.examination.pastHistory} />}{(visit.clinicType !== 'gigi' || visit.examination.familyHistory?.trim()) && <MedicalNote label="Riwayat keluarga" value={visit.examination.familyHistory} />}{(visit.clinicType !== 'gigi' || visit.examination.allergyHistory?.trim()) && <MedicalNote label="Riwayat alergi" value={visit.examination.allergyHistory} />}{socialHistoryRow(visit.examination).map(([label, value]) => <MedicalNote key={label} label={label} value={value} />)}{visit.examination.riwayat_obat && <MedicalNote label="Obat yang sedang digunakan" value={visit.examination.riwayat_obat} />}{visit.examination.riwayat_perawatan_gigi && <MedicalNote label="Riwayat perawatan gigi" value={visit.examination.riwayat_perawatan_gigi} />}{visit.examination.kebiasaan_gigi && <MedicalNote label="Kebiasaan terkait gigi dan mulut" value={visit.examination.kebiasaan_gigi} />}</div></section>
                <section className="space-y-4"><SectionTitle>{visit.clinicType === 'gigi' ? 'Pemeriksaan gigi & mulut' : visit.examination.encounterScopeMode === 'counseling' ? 'Konsultasi nonfisik' : 'Pemeriksaan fisik'}</SectionTitle>
                    {visit.examination.physicalExamination?.trim() && <div className="min-w-0 rounded-xl border border-neutral-200 bg-neutral-50 p-4"><MedicalNote label={visit.clinicType === 'gigi' ? 'Objektif (O)' : 'Ringkasan pemeriksaan fisik'} value={visit.examination.physicalExamination} /></div>}
                    {<AssessmentGroup title="Catatan pemeriksaan dokter" items={doctorSummaryRows(visit.examination).filter(([label]) => !label.startsWith('Penunjang - '))} />}
                    {visit.clinicType === 'umum' && <BodyExaminationRecord data={visit.examination.bodyMap} gender={patient.gender} />}
                    {visit.clinicType === 'umum' && <AssessmentGroup title="Temuan fisik per sistem yang tercatat" items={recordedDoctorRows(visit.examination.physicalSystems)} />}
                </section>
                </>}
                {show('penunjang') && <section id={`penunjang-${visit.id}`} className="scroll-mt-24"><AssessmentGroup title="Hasil pemeriksaan penunjang" items={doctorSummaryRows(visit.examination).filter(([label]) => label.startsWith('Penunjang - '))} /></section>}
                {show('catatan-medis') && <><section className="space-y-4"><SectionTitle>{visit.clinicType === 'gigi' ? 'Diagnosis & asesmen' : 'Diagnosis'}</SectionTitle><div className="space-y-2">{visit.examination.diagnoses.length ? visit.examination.diagnoses.map((diagnosis, index) => <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm" key={diagnosis.code + '-' + index}><p className="min-w-0 break-words"><span className="mr-2 font-sans tabular-nums font-bold text-neutral-700">{diagnosis.code || 'Manual'}</span><span className="font-medium text-neutral-800">{diagnosis.name}</span>{diagnosis.locationLabel && <span className="ml-2 text-neutral-500">{diagnosis.locationLabel}</span>}</p><span className="shrink-0 rounded-full bg-surface px-2 py-1 text-xs capitalize text-neutral-700">{diagnosis.type}</span>{diagnosis.diseaseCategory && <p className="w-full text-xs text-neutral-600">Kategori penyakit: {diagnosis.diseaseCategory}</p>}{diagnosis.sourceBodyFindingId && (() => { const source = visit.examination?.bodyMap?.findings.find((finding) => finding.id === diagnosis.sourceBodyFindingId); return source ? <p className="w-full text-xs text-neutral-600">Temuan asal: {findingLocation(source)?.label ?? source.locationLabel ?? 'Pemeriksaan fisik'}</p> : null; })()}{diagnosis.toothFdi && <p className="w-full font-medium">Gigi {diagnosis.toothFdi} · {dentalSurfaceLabel(diagnosis.surfaces ?? []) || 'Tanpa permukaan spesifik'}</p>}{dentalDiagnosisDescription(diagnosis) && <p className="w-full whitespace-pre-wrap break-words text-neutral-600">{dentalDiagnosisDescription(diagnosis)}</p>}</div>) : <Empty className="min-h-0 px-3 py-5" description="Diagnosis pada kunjungan ini akan ditampilkan di sini." title="Belum ada diagnosis" />}</div>{(visit.clinicType !== 'gigi' || visit.examination.differentialDiagnosis?.trim()) && <div className="rounded-xl border border-neutral-200 p-4"><MedicalNote label={visit.clinicType === 'gigi' ? 'Asesmen (A)' : 'Diagnosis banding'} value={visit.examination.differentialDiagnosis} /></div>}</section>
                <section><SectionTitle>{visit.clinicType === 'gigi' ? 'Rencana (P) & tindak lanjut' : 'Rencana tindak lanjut & edukasi'}</SectionTitle>
                    <div className="grid min-w-0 gap-4 rounded-xl border border-neutral-200 p-4 sm:grid-cols-2">
                        {(visit.clinicType !== 'gigi' || visit.examination.nonPharmacological?.trim()) && <MedicalNote label="Terapi nonfarmakologis" value={visit.examination.nonPharmacological} />}
                        {(visit.clinicType !== 'gigi' || visit.examination.education?.trim()) && <MedicalNote label={visit.clinicType === 'gigi' ? 'Edukasi pasien' : 'Edukasi'} value={visit.examination.education} />}
                        <MedicalNote label={visit.clinicType === 'gigi' ? 'Rencana dokter (P)' : 'Catatan dokter'} value={visit.examination.notes} />
                        {visit.clinicType !== 'gigi' && finalEvaluationRows(visit.examination).map(([label, value]) => <MedicalNote key={label} label={label} value={value} />)}
                        {visit.clinicType === 'gigi' && <MedicalNote label="Tindak lanjut" value={dentalFollowUpLabel(visit.examination.dentalFollowUp)} />}
                        {visit.clinicType === 'gigi' && visit.examination.dentalFollowUpNotes?.trim() && <MedicalNote label={visit.examination.dentalFollowUp === 'rujuk_foto' ? 'Jenis foto & catatan rujukan' : 'Rencana perawatan lanjutan'} value={visit.examination.dentalFollowUpNotes} />}
                        {visit.examination.nextControl && <MedicalNote label={visit.clinicType === 'gigi' ? 'Tanggal kontrol / lanjutan' : 'Kontrol berikutnya'} value={visit.examination.nextControl} />}
                    </div>
                </section>
                </>}
            </div>}
            {!visit.directMedicine && show('jaringan-lunak') && visit.clinicType === 'gigi' && <section id={`jaringan-lunak-${visit.id}`} className="scroll-mt-24 space-y-4"><SectionTitle>Temuan gusi &amp; mukosa oral</SectionTitle>{(visit.oralSoftTissueFindings ?? []).length ? <div className="grid gap-3">{(visit.oralSoftTissueFindings ?? []).map((finding, index) => <article className="rounded-xl border border-neutral-200 bg-surface p-4" key={`${finding.findingCode}-${index}`}><p className="text-sm font-semibold">{finding.findingLabel}</p>{finding.location && <p className="mt-1 text-sm text-neutral-700">Lokasi/area: {finding.location}</p>}{finding.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-600">{finding.notes}</p>}</article>)}</div> : <Empty className="min-h-0 px-3 py-5" description="Kondisi kosong tidak menyatakan jaringan telah dinilai normal." title="Belum ada temuan gusi atau mukosa oral" />}</section>}
            {!visit.directMedicine && show('odontogram') && visit.clinicType === 'gigi' && <section id={`odontogram-${visit.id}`} className="scroll-mt-24 space-y-4"><SectionTitle>Odontogram kunjungan (peta gigi FDI)</SectionTitle>{visit.examination?.odontogramSummary?.trim() && <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4"><MedicalNote label="Ringkasan odontogram kunjungan" value={visit.examination.odontogramSummary} /></div>}<OdontogramRecord grouped findingLabels={odontogramFindingLabels} findings={visit.odontogram} /></section>}
            <div className="min-w-0 space-y-6">{!visit.directMedicine && show('obat') && <section id={`obat-${visit.id}`} className="scroll-mt-24"><SectionTitle>Resep obat</SectionTitle>{visit.prescriptions.length ? <TableScroll className="overflow-x-auto rounded-xl border border-neutral-100"><Table><TableHeader><TableRow><TableHead>Nama obat</TableHead><TableHead>Jumlah</TableHead><TableHead>Aturan pakai</TableHead></TableRow></TableHeader><TableBody>{visit.prescriptions.map((item) => <TableRow key={item.id}><TableCell className="font-medium">{item.name}</TableCell><TableCell className="whitespace-nowrap font-sans tabular-nums">{formatNumber(Number(item.quantity))} {item.unit ?? ''}</TableCell><TableCell className="whitespace-pre-wrap">{item.instructions || 'Belum diisi'}{item.external && <p className="text-xs text-neutral-500">Resep luar</p>}{item.note && <p className="mt-1 text-xs">{item.note}</p>}{item.allergyOverrideReason && <p className="mt-1 text-xs">Pertimbangan alergi: {item.allergyOverrideReason}</p>}</TableCell></TableRow>)}</TableBody></Table></TableScroll> : <Empty className="min-h-0 px-3 py-5" description={visit.examination?.signedAt ? "Tidak terdapat resep obat yang tercatat pada kunjungan ini." : "Resep ditampilkan setelah dicatat oleh dokter."} title={visit.examination?.signedAt ? "Tidak ada obat yang diresepkan" : "Resep obat belum tersedia"} />}</section>}{!visit.directMedicine && show('tindakan') && <section id={`tindakan-${visit.id}`} className="scroll-mt-24"><SectionTitle>Tindakan medis</SectionTitle>{visit.treatments.length ? <div className="space-y-2">{visit.treatments.map((item) => <div className="flex justify-between gap-3 rounded-lg bg-neutral-50 px-3 py-2.5 text-sm" key={item.id}><div className="min-w-0"><p className="font-medium text-neutral-800">{item.name}{(item.locationLabel || item.toothFdi) && <span className="ml-2 text-neutral-500">{item.locationLabel || `Gigi ${item.toothFdi}`}</span>}</p><p className="mt-1 text-xs text-neutral-500">{item.code ? <><span className="font-sans tabular-nums">{item.code}</span> · {clinicalCodeSystemLabel(item.codeSystem) ?? 'ICD-9-CM'}</> : 'Tanpa kode ICD-9-CM'}</p>{item.note && <p className="mt-1 whitespace-pre-wrap text-xs text-neutral-600">{item.note}</p>}</div><span className="shrink-0 text-neutral-500">{item.quantity}×</span></div>)}</div> : <Empty className="min-h-0 px-3 py-5" description="Tidak terdapat pencatatan tindakan medis pada kunjungan ini." title="Tidak ada tindakan medis yang tercatat" />}</section>}</div>
            {!visit.directMedicine && show('obat') && <PharmacyRecord pharmacy={visit.pharmacy} external={visit.externalPrescriptions} />}
            {show('tindakan') && visit.procedureExecutions?.length > 0 && <section className="space-y-3"><SectionTitle>Pelaksanaan tindakan</SectionTitle>{visit.procedureExecutions.map((item) => <div className="space-y-1 rounded-xl border border-neutral-200 p-4" key={item.id}><p className="text-sm font-medium">{item.name} · {item.role === 'perawat' ? 'Perawat' : 'Dokter'}</p><p className="text-sm text-muted-foreground">{item.status === 'completed' ? `Dilaksanakan oleh ${item.performedBy} · ${item.performedAt}` : item.status === 'pending' ? 'Menunggu pelaksanaan' : 'Catatan lama; waktu dan petugas pelaksanaan belum tercatat'}</p>{item.result && <p className="whitespace-pre-wrap text-sm">{item.result}</p>}</div>)}</section>}
            {(show('catatan-medis') || show('odontogram')) && visit.examination?.dentalScope?.dental_scope && <section className="rounded-xl border border-neutral-200 p-4">
                <SectionTitle>Pemeriksaan gigi terbatas</SectionTitle>
                <MedicalNote label="Alasan pembatasan" value={visit.examination.dentalScope.dental_scope_reason ?? null} />
                <MedicalNote label="Fokus dan temuan" value={visit.examination.dentalScope.dental_focus ?? null} />
                <MedicalNote label="Rencana tindak lanjut" value={visit.examination.dentalScope.dental_follow_up_plan ?? null} />
                {visit.examination.dentalScope.dental_prior_chart && <MedicalNote label="Odontogram awal" value={visit.examination.dentalScope.dental_prior_chart} />}
            </section>}
            {show('catatan-medis') && visit.examination?.dentalEscalation && <section className="rounded-xl border border-neutral-200 p-4">
                <SectionTitle>Keputusan eskalasi DPJP</SectionTitle>
                <MedicalNote label="Keputusan" value={dentalEscalationLabels[visit.examination.dentalEscalation.dental_escalation_decision] ?? null} />
                <MedicalNote label="Temuan dan tindak lanjut" value={visit.examination.dentalEscalation.dental_escalation_note} />
            </section>}
            {visit.examination?.signedAt && <section className="rounded-xl border border-neutral-200 p-4">
                <SectionTitle>Finalisasi & riwayat koreksi</SectionTitle>
                <p className="text-sm text-neutral-700">Difinalisasi oleh {visit.examination.signedBy ?? 'dokter'} pada {visit.examination.signedAt}.</p>
                {visit.examination.integrityValid === true && visit.examination.signatureDataUrl && <div className="mt-4 flex break-inside-avoid flex-col items-end"><div className="text-center"><img alt={`Tanda tangan ${visit.examination.signedBy ?? visit.doctor}`} className="mx-auto h-20 max-w-48 bg-white object-contain" src={visit.examination.signatureDataUrl} /><p className="mt-1 text-sm font-medium">{visit.examination.signedBy ?? visit.doctor}</p><p className="text-xs">NIP: {visit.doctorNip || '—'}</p>{visit.doctorSip && <p className="text-xs">SIP: {visit.doctorSip}</p>}{visit.doctorStr && <p className="text-xs">STR: {visit.doctorStr}</p>}</div></div>}
                {(!section || section === 'catatan-medis') && <details className="mt-3 print:hidden">
                    <summary className="cursor-pointer text-sm font-semibold text-neutral-700">Lihat riwayat versi pemeriksaan</summary>
                    <div className="mt-3 space-y-3">{visit.examination.versions.map((version) => <div className="space-y-2 rounded-lg bg-neutral-50 p-3 text-sm" key={version.version}>
                        <p className="font-semibold text-neutral-900">Versi {version.version} · {version.kind === 'addendum' ? 'Addendum' : 'Final'} <span className="font-normal text-neutral-600">· {version.actor ?? 'Dokter'} · {version.recordedAt ?? 'Belum diisi'}</span></p>
                        {version.reason && <p className="text-neutral-700">Alasan: {version.reason}</p>}
                        {visit.clinicType === 'gigi' ? <>
                            <MedicalNote label="Subjektif (S)" value={version.anamnesis} />
                            <MedicalNote label="Objektif (O)" value={version.physicalExamination} />
                            <MedicalNote label="Ringkasan odontogram" value={version.odontogramSummary ?? null} />
                            <MedicalNote label="Temuan gusi & mukosa oral" value={version.oralSoftTissueFindings?.map((finding) => [finding.findingLabel, finding.location || null, finding.notes].filter(Boolean).join(' · ')).join('; ') ?? null} />
                            <MedicalNote label="Asesmen (A)" value={version.differentialDiagnosis} />
                            <MedicalNote label="Rencana (P)" value={version.notes ?? null} />
                            <MedicalNote label="Terapi nonfarmakologis" value={version.nonPharmacological ?? null} />
                            <MedicalNote label="Edukasi pasien" value={version.education ?? null} />
                            <MedicalNote label="Tindak lanjut" value={dentalFollowUpLabel(version.dentalFollowUp)} />
                            <MedicalNote label={version.dentalFollowUp === 'rujuk_foto' ? 'Jenis foto & catatan rujukan' : 'Rencana perawatan lanjutan'} value={version.dentalFollowUpNotes ?? null} />
                            <MedicalNote label="Tanggal kontrol / lanjutan" value={version.nextControl ?? null} />
                            {recordedDoctorRows(version.generalClinicalSummary).filter(([label]) => !['Kondisi akhir', 'Status akhir'].includes(label) && !label.endsWith('ulang dokter')).map(([label, value]) => <MedicalNote key={label} label={label} value={value} />)}
                            {!!version.odontogram?.length && <div className="mt-3 space-y-2 border-t border-neutral-200 pt-3"><p className="font-semibold">Temuan odontogram versi ini</p>{version.odontogram.map((finding) => <div className="rounded-lg border border-neutral-200 bg-surface p-3" key={`${finding.toothFdi}-${finding.surface}`}><p className="font-medium">Gigi {finding.toothFdi} · {dentalSurface(finding.surface, finding.toothFdi)}</p><p className="mt-1">{dentalFinding(finding.findingCode, odontogramFindingLabels)}{finding.detailSummary ? ` · ${finding.detailSummary}` : ''}</p>{finding.notes && <p className="mt-1 whitespace-pre-wrap text-neutral-600">{finding.notes}</p>}</div>)}</div>}
                        </> : <>
                            <MedicalNote label={version.encounterScopeMode === 'counseling' ? 'Tujuan konsultasi / keluhan utama' : 'Anamnesis'} value={version.anamnesis} />
                            <MedicalNote label="Keluhan lokal" value={version.localComplaint ?? null} />
                            <MedicalNote label="Anamnesa" value={version.currentHistory} />
                            <MedicalNote label="Riwayat penyakit dahulu" value={version.pastHistory} />
                            <MedicalNote label="Riwayat keluarga" value={version.familyHistory} />
                            <MedicalNote label="Riwayat alergi" value={version.allergyHistory} />
                            <MedicalNote label="Pemeriksaan fisik" value={version.physicalExamination} />
                            {recordedDoctorRows(version.generalClinicalSummary).map(([label, value]) => <MedicalNote key={label} label={label} value={value} />)}
                            {recordedDoctorRows(version.physicalSystems).map(([system, value]) => <MedicalNote key={system} label={system} value={value} />)}
                            {version.bodyMap && <BodyExaminationRecord data={version.bodyMap} gender={patient.gender} />}
                            <MedicalNote label="Diagnosis banding" value={version.differentialDiagnosis} />
                            <MedicalNote label="Terapi nonfarmakologis" value={version.nonPharmacological ?? null} />
                            <MedicalNote label="Edukasi / anjuran" value={version.education ?? null} />
                        </>}</div>)}
                    </div>
                </details>}
            </section>}
    </div>;
}
