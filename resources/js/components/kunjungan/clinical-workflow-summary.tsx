import { RecordedTableNote } from '@/components/kunjungan/recorded-table-note';
import { OdontogramRecord } from '@/components/odontogram/odontogram-record';
import { toothSurfaceLabel } from '@/lib/dental-surfaces';
import { dentalDiagnosisDescription, dentalSurfaceLabel } from '@/lib/dental-diagnosis';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { BodyExaminationRecord } from '@/components/anatomy/body-examination-record';
import { hasBodyMapContent, recordedAnnotationNote, type BodyMapData } from '@/lib/body-map';
import { ChevronDown, ClipboardPlus, Stethoscope } from 'lucide-react';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';
import { optionalAnswers } from '@/lib/optional-answers';

interface SummaryProps {
    hasUnsavedChanges: boolean;
    onReview: () => void;
}

interface DentalExaminationSummaryProps extends SummaryProps {
    id?: string;
    anamnesis: string | null | undefined;
    intraoralExam: string | null | undefined;
    odontogramSummary?: string | null;
    extraoralExam: string | null | undefined;
    findings: Array<{ toothFdi: string; surface: string; findingCode: string; detailSummary?: string | null; notes: string | null }>;
    options: { surfaces: Record<string, string>; findings: Record<string, string> };
}

interface DiagnosisSummaryProps extends SummaryProps {
    id?: string;
    diagnoses: Array<{ diseaseCategory?: string | null; toothFdi?: string | null; surfaces?: string[]; id: number; code: string | null; codeSystem?: string; name: string; note?: string | null; type: string }>;
    differentialDiagnosis: string | null | undefined;
    codeSystems: Array<{ value: string; label: string }>;
}

export function DentalExaminationSummary({ id = 'dental-examination-summary', anamnesis, intraoralExam, odontogramSummary, extraoralExam, findings, options, hasUnsavedChanges, onReview }: DentalExaminationSummaryProps) {
    return (
        <WorkflowSummary
            collapsible
            counts={<><Badge>{new Set(findings.map((finding) => finding.toothFdi)).size} gigi</Badge><Badge>{findings.length} temuan</Badge></>}
            description="Hasil pemeriksaan tersimpan pada kunjungan ini sebagai acuan penetapan diagnosis."
            hasUnsavedChanges={hasUnsavedChanges}
            icon={Stethoscope}
            id={id}
            onReview={onReview}
            reviewLabel="Tinjau pemeriksaan dan odontogram"
            title="Ringkasan pemeriksaan & odontogram"
            unsavedMessage="Ada isian anamnesis atau pemeriksaan gigi yang belum disimpan. Simpan di tab Anamnesis atau Pemeriksaan & odontogram agar masuk ke ringkasan ini."
        >
            {(normalizeClinicalAnswer(anamnesis) || normalizeClinicalAnswer(intraoralExam) || normalizeClinicalAnswer(odontogramSummary) || normalizeClinicalAnswer(extraoralExam)) && <dl className="grid gap-4 sm:grid-cols-2">
                {normalizeClinicalAnswer(anamnesis) && <SummaryValue className="sm:col-span-2" label="Keluhan utama" value={anamnesis} />}
                {normalizeClinicalAnswer(intraoralExam) && <SummaryValue label="Pemeriksaan intraoral" value={intraoralExam} />}
                {normalizeClinicalAnswer(odontogramSummary) && <SummaryValue label="Ringkasan odontogram kunjungan" value={odontogramSummary} />}
                {normalizeClinicalAnswer(extraoralExam) && <SummaryValue label="Pemeriksaan ekstraoral" value={extraoralExam} />}
            </dl>}
            {findings.length > 0 ? (
                <OdontogramRecord compact findings={findings}><TableScroll className="overflow-x-auto rounded-xl border border-neutral-100">
                    <Table aria-label="Ringkasan temuan odontogram" className="min-w-[26rem] table-fixed">
                        <TableHeader><TableRow>
                            <TableHead className="w-[14%] px-4 py-3.5 text-center">Gigi FDI</TableHead>
                            <TableHead className="w-[20%] px-4 py-3.5 text-center">Permukaan</TableHead>
                            <TableHead className="w-[24%] px-4 py-3.5 text-left">Temuan</TableHead>
                            <TableHead className="w-[42%] px-4 py-3.5 text-left">Catatan</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>{findings.map((finding) => (
                            <TableRow key={finding.toothFdi + '-' + finding.surface}>
                                <TableCell className="px-4 py-3.5 text-center align-top font-sans tabular-nums font-semibold">{finding.toothFdi}</TableCell>
                                <TableCell className="break-words px-4 py-3.5 text-center align-top">{toothSurfaceLabel(finding.toothFdi, finding.surface)}</TableCell>
                                <TableCell className="break-words px-4 py-3.5 text-left align-top">{options.findings[finding.findingCode] ?? finding.findingCode}</TableCell>
                                <TableCell className="align-top text-left"><RecordedTableNote parts={[finding.detailSummary, normalizeClinicalAnswer(finding.notes)]} /></TableCell>
                            </TableRow>
                        ))}</TableBody>
                    </Table>
                </TableScroll></OdontogramRecord>
            ) : <Empty size="compact" title="Belum ada temuan odontogram tersimpan" description="Lengkapi temuan pada tab Pemeriksaan & odontogram sebagai acuan diagnosis." />}
        </WorkflowSummary>
    );
}

interface GeneralExaminationSummaryProps extends SummaryProps {
    id?: string;
    counseling?: boolean;
    counselingReason?: string | null;
    counselingObservation?: string | null;
    anamnesis: string | null | undefined;
    physicalExam: string | null | undefined;
    physicalSystems: Record<string, string>;
    bodyMap?: BodyMapData | null;
}

export function GeneralExaminationSummary({ id = 'general-examination-summary', counseling = false, counselingReason, counselingObservation, anamnesis, physicalExam, physicalSystems, bodyMap, hasUnsavedChanges, onReview }: GeneralExaminationSummaryProps) {
    const recordedSystems = Object.entries(physicalSystems)
        .map(([system, value]) => ({ system, value: normalizeClinicalAnswer(value) }))
        .filter(({ value }) => value !== null);
    const findingCount = (bodyMap?.findings.length ?? 0) + recordedSystems.length;
    const hasAnnotation = Boolean(bodyMap?.annotation.strokes.length || bodyMap?.findings.some(finding => finding.annotationNote?.trim()) || recordedAnnotationNote(bodyMap));

    return (
        <WorkflowSummary
            collapsible
            counts={!counseling && (findingCount || hasAnnotation) ? <>{findingCount > 0 && <Badge>{findingCount} temuan dicatat</Badge>}{hasAnnotation && <Badge>Anotasi tersimpan</Badge>}</> : null}
            description={counseling ? 'Catatan konsultasi tersimpan sebagai acuan penetapan diagnosis.' : 'Hasil pemeriksaan tersimpan pada kunjungan ini sebagai acuan penetapan diagnosis.'}
            hasUnsavedChanges={hasUnsavedChanges}
            icon={Stethoscope}
            id={id}
            onReview={onReview}
            reviewLabel={counseling ? 'Tinjau konsultasi' : 'Tinjau pemeriksaan fisik'}
            title={counseling ? 'Ringkasan konsultasi' : 'Ringkasan pemeriksaan fisik'}
            unsavedMessage="Ada isian anamnesis atau pemeriksaan yang belum disimpan. Simpan di tab Anamnesis atau Pemeriksaan agar masuk ke ringkasan ini."
        >
            {(normalizeClinicalAnswer(anamnesis) || normalizeClinicalAnswer(counseling ? counselingReason : physicalExam) || (counseling && normalizeClinicalAnswer(counselingObservation))) && <dl className="grid gap-4 sm:grid-cols-2">
                {normalizeClinicalAnswer(anamnesis) && <SummaryValue label={counseling ? 'Tujuan konsultasi / keluhan utama' : 'Keluhan utama'} value={anamnesis} />}
                {counseling ? <>
                    {normalizeClinicalAnswer(counselingReason) && <SummaryValue label="Tujuan konsultasi dan pertimbangan klinis" value={counselingReason} />}
                    {normalizeClinicalAnswer(counselingObservation) && <SummaryValue label="Kondisi yang teramati saat konsultasi" value={counselingObservation} />}
                </> : normalizeClinicalAnswer(physicalExam) && <SummaryValue label="Ringkasan pemeriksaan fisik" value={physicalExam} />}
            </dl>}
            {!counseling && hasBodyMapContent(bodyMap) && <BodyExaminationRecord data={bodyMap} diagnosisSummary />}
            {!counseling && recordedSystems.length > 0 && <div className="space-y-3 border-t border-neutral-100 pt-4">
                <h3 className="text-sm font-semibold text-neutral-900">Temuan per sistem</h3>
                <TableScroll className="rounded-xl border border-neutral-200">
                    <Table aria-label="Temuan pemeriksaan per sistem" className="min-w-[27rem] table-fixed">
                        <TableHeader><TableRow><TableHead className="w-40 text-left">Sistem</TableHead><TableHead className="text-left">Temuan</TableHead></TableRow></TableHeader>
                        <TableBody>{recordedSystems.map(({ system, value }) => <TableRow key={system}>
                            <TableCell className="align-top text-left font-medium [overflow-wrap:anywhere]">{system}</TableCell>
                            <TableCell className="align-top text-left"><RecordedTableNote parts={[value]} /></TableCell>
                        </TableRow>)}</TableBody>
                    </Table>
                </TableScroll>
            </div>}
            {counseling ? !normalizeClinicalAnswer(anamnesis) && !normalizeClinicalAnswer(counselingReason) && !normalizeClinicalAnswer(counselingObservation) && <Empty size="compact" title="Belum ada catatan konsultasi tersimpan" /> : !normalizeClinicalAnswer(physicalExam) && !hasBodyMapContent(bodyMap) && recordedSystems.length === 0 && <Empty size="compact" title="Belum ada temuan fisik tersimpan" description="Catat temuan pada tab Pemeriksaan." />}
        </WorkflowSummary>
    );
}

export function DiagnosisSummary({ id = 'diagnosis-summary', diagnoses, differentialDiagnosis, codeSystems, hasUnsavedChanges, onReview }: DiagnosisSummaryProps) {
    const primaryCount = diagnoses.filter((diagnosis) => diagnosis.type === 'utama').length;
    const orderedDiagnoses = [...diagnoses].sort((first, second) => Number(second.type === 'utama') - Number(first.type === 'utama'));

    return (
        <WorkflowSummary
            counts={<><Badge>{primaryCount} utama</Badge><Badge>{diagnoses.filter((diagnosis) => diagnosis.type !== 'utama').length} tambahan</Badge></>}
            description="Diagnosis tersimpan pada kunjungan ini sebagai acuan pencatatan tindakan."
            hasUnsavedChanges={hasUnsavedChanges}
            icon={ClipboardPlus}
            id={id}
            onReview={onReview}
            reviewLabel="Tinjau diagnosis"
            title="Ringkasan diagnosis"
            unsavedMessage="Ada isian diagnosis yang belum disimpan. Simpan di tab Diagnosis agar masuk ke ringkasan ini."
        >
            {orderedDiagnoses.length > 0 ? (
                <TableScroll className="rounded-xl border border-neutral-200">
                    <Table aria-label="Ringkasan diagnosis tercatat" className="min-w-[42rem] table-fixed">
                        <TableHeader><TableRow>
                            <TableHead className="w-[18%] text-center">Kode / sistem</TableHead>
                            <TableHead className="w-[36%] text-left">Diagnosis</TableHead>
                            <TableHead className="w-[14%] text-center">Kategori</TableHead>
                            <TableHead className="w-[32%] text-left">Catatan</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>{orderedDiagnoses.map((diagnosis) => (
                            <TableRow key={diagnosis.id}>
                                <TableCell className="align-top whitespace-normal [overflow-wrap:anywhere]">
                                    <span className="font-sans font-semibold tabular-nums">{diagnosis.code || 'Manual'}</span>
                                    {diagnosis.code && <span className="mt-1 block text-xs text-neutral-500">{diagnosis.codeSystem === 'manual' ? 'Manual' : codeSystems.find((system) => system.value === diagnosis.codeSystem)?.label ?? diagnosis.codeSystem ?? optionalAnswers.notRecorded}</span>}
                                </TableCell>
                                <TableCell className="align-top whitespace-normal text-left font-medium [overflow-wrap:anywhere]">
                                    {diagnosis.name}
                                    {diagnosis.diseaseCategory && <span className="mt-1 block text-xs font-normal text-neutral-600">Kategori penyakit: {diagnosis.diseaseCategory}</span>}
                                    {diagnosis.toothFdi && <span className="mt-1 block text-xs font-normal text-neutral-600">Gigi {diagnosis.toothFdi} · {dentalSurfaceLabel(diagnosis.surfaces ?? []) || 'Tanpa permukaan spesifik'}</span>}
                                </TableCell>
                                <TableCell className="align-top"><Badge variant={diagnosis.type === 'utama' ? 'examination' : 'default'}>{diagnosis.type === 'utama' ? 'Utama' : 'Tambahan'}</Badge></TableCell>
                                <TableCell className="align-top text-left"><RecordedTableNote parts={[dentalDiagnosisDescription(diagnosis)]} /></TableCell>
                            </TableRow>
                        ))}</TableBody>
                    </Table>
                </TableScroll>
            ) : <Empty size="compact" title="Belum ada diagnosis tersimpan" description="Catat diagnosis pada tab Diagnosis sebelum melanjutkan pencatatan tindakan." />}
            {primaryCount !== 1 && diagnoses.length > 0 && <p className="text-sm text-amber-700" role="status">Pastikan tepat satu diagnosis utama tercatat sebelum finalisasi pemeriksaan.</p>}
            <dl><SummaryValue label="Diagnosis banding" value={differentialDiagnosis} /></dl>
        </WorkflowSummary>
    );
}

function WorkflowSummary({ id, title, description, icon: Icon, counts, reviewLabel, onReview, hasUnsavedChanges, unsavedMessage, children, collapsible = false }: SummaryProps & {
    id: string;
    title: string;
    description: string;
    icon: typeof Stethoscope;
    counts: ReactNode;
    reviewLabel: string;
    unsavedMessage: string;
    children: ReactNode;
    collapsible?: boolean;
}) {
    const [open, setOpen] = useState(true);

    return (
        <Card aria-labelledby={id + '-title'} id={id}>
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600"><Icon aria-hidden="true" className="size-5" /></span>
                        <div className="min-w-0 space-y-1.5">
                            <CardTitle id={id + '-title'}>{title}</CardTitle>
                            <CardDescription>{description}</CardDescription>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        <ActionButton action="detail" label={reviewLabel} onClick={onReview} />
                        {collapsible && <Button aria-controls={id + '-content'} aria-expanded={open} aria-label={`${open ? 'Tutup' : 'Buka'} ${title.toLocaleLowerCase('id')}`} onClick={() => setOpen(value => !value)} size="sm" type="button" variant="secondary">
                            {open ? 'Tutup' : 'Buka'}<ChevronDown aria-hidden="true" className={open ? 'size-4 rotate-180' : 'size-4'} />
                        </Button>}
                    </div>
                </div>
                {(counts || hasUnsavedChanges) && <div className="flex flex-wrap gap-2 pt-2">{counts}{hasUnsavedChanges && <Badge variant="warning">Ada perubahan belum disimpan</Badge>}</div>}
            </CardHeader>
            <CardContent className="space-y-4" id={id + '-content'} hidden={collapsible && !open}>
                {hasUnsavedChanges && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700" role="status">{unsavedMessage}</p>}
                {children}
            </CardContent>
        </Card>
    );
}

function SummaryValue({ label, value, className }: { label: string; value: string | null | undefined; className?: string }) {
    const answer = normalizeClinicalAnswer(value);

    return (
        <div className={'min-w-0 ' + (className ?? '')}>
            <dt className="text-xs font-medium text-neutral-500">{label}</dt>
            <dd className={'mt-1 whitespace-pre-wrap break-words text-sm leading-6 ' + (answer ? 'text-neutral-900' : 'text-neutral-500')}>{answer ?? optionalAnswers.notRecorded}</dd>
        </div>
    );
}
