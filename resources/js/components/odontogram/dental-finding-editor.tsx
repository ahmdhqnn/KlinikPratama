import { Button, buttonVariants } from '@/components/ui/button';
import { ChevronDown } from 'lucide-react';
import { DentalClinicalControls } from '@/components/odontogram/dental-clinical-controls';
import { DentalConditionChoices } from '@/components/odontogram/dental-condition-choices';
import { toothSurfaceLabel } from '@/lib/dental-surfaces';
import { DentalToothFindings } from '@/components/odontogram/dental-tooth-findings';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { DentalFinding } from '@/components/odontogram/dental-types';

type DetailOptions = Record<string, Record<string, string>>;

const detailLabels: Record<string, string> = {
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
};

function conditionDetailKeys(findingCode: string, details: Record<string, string>): string[] {
    const byFinding: Record<string, string[]> = {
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
    };
    const keys = findingCode === 'caries'
        ? ['site', 'activity', 'icdas', 'depth', ...(details.site === 'root' ? ['root_severity'] : []), 'pulpal', 'periapical', 'black_class']
        : [...(byFinding[findingCode] ?? [])];
    const related = ['eruption', 'position', 'morphology', 'endodontic', 'prosthesis', 'prosthesis_region', 'material', 'restoration_state', 'pulpal', 'periapical'];

    return [...new Set([...keys, ...related.filter((key) => Boolean(details[key]))])];
}

export function dentalFindingAssessmentSummary({
    tooth,
    findingCode,
    selectedSurfaces,
    details,
    findingLabels,
    detailOptions,
}: {
    tooth: string;
    findingCode: string;
    selectedSurfaces: string[];
    details: Record<string, string>;
    findingLabels: Record<string, string>;
    detailOptions: DetailOptions;
}): string {
    if (!tooth || !findingCode) return '';
    const label = (key: string) => detailOptions[key]?.[details[key] ?? ''];
    const surfaces = ['M', 'O', 'D', 'V', 'L', 'W']
        .filter((surface) => selectedSurfaces.includes(surface))
        .map((surface) => toothSurfaceLabel(tooth, surface))
        .filter(Boolean)
        .join('–');
    const findings = [
        findingCode === 'caries' ? 'karies' : findingLabels[findingCode],
        ...(['activity', 'site', 'depth', 'root_severity', 'pulpal', 'periapical', 'eruption', 'position', 'morphology', 'endodontic', 'prosthesis', 'material', 'restoration_state'] as const)
            .map(label)
            .filter(Boolean),
    ];
    const tests = [
        ['vitality', 'Tes termal'], ['percussion', 'perkusi'], ['palpation', 'palpasi'], ['mobility', 'mobilitas'],
    ].flatMap(([key, name]) => details[key] && details[key] !== 'unknown'
        ? [`${name} ${key === 'mobility' ? details[key] : details[key] === 'positive' ? '(+)' : '(-)'}`]
        : []);

    return `Pemeriksaan klinis gigi ${tooth} menunjukkan ${findings.filter(Boolean).join(', ')}${surfaces ? ` pada permukaan ${surfaces}` : ''}${details.icdas && details.icdas !== 'na' ? ` (ICDAS ${details.icdas})` : ''}. ${tests.length ? `${tests.join(', ')}.` : ''}`.trim();
}

export function DentalFindingEditor({
    tooth,
    surface,
    selectedSurfaces,
    findingCode,
    details,
    notes,
    findings,
    findingLabels,
    detailOptions,
    wholeToothFindings,
    selectedFinding,
    disabled,
    requiredCariesDetails = false,
    errors = {},
    onSelectExisting,
    onFindingChange,
    onCalculusCoverage,
    onSurfaceChange,
    onDetailsChange,
    onNotesChange,
}: {
    tooth: string;
    surface: string;
    selectedSurfaces: string[];
    findingCode: string;
    details: Record<string, string>;
    notes: string;
    findings: DentalFinding[];
    findingLabels: Record<string, string>;
    detailOptions: DetailOptions;
    wholeToothFindings: string[];
    selectedFinding?: DentalFinding;
    disabled: boolean;
    requiredCariesDetails?: boolean;
    errors?: Record<string, string | undefined>;
    onSelectExisting: (finding: DentalFinding) => void;
    onFindingChange: (code: string) => void;
    onCalculusCoverage?: () => void;
    onSurfaceChange: (surface: string) => void;
    onDetailsChange: (details: Record<string, string>) => void;
    onNotesChange: (notes: string) => void;
}) {
    const wholeTooth = wholeToothFindings.includes(findingCode);
    const naturalTooth = !['implant', 'bridge_pontic', 'removable_denture', 'missing', 'extracted', 'unerupted'].includes(findingCode);
    const detailKeys = conditionDetailKeys(findingCode, details).filter((key) => Boolean(detailOptions[key]));
    const summary = dentalFindingAssessmentSummary({ tooth, findingCode, selectedSurfaces, details, findingLabels, detailOptions });
    const assessmentManual = (details.assessment ?? '').split('\n')
        .filter((line) => !line.startsWith('Pemeriksaan klinis gigi ') && !line.startsWith('Tes klinis: '))
        .join('\n')
        .trimStart();
    const assessmentLead = summary ? `${summary}\n` : '';
    const hasClinicalDetails = detailKeys.some((key) => Boolean(details[key])) || Boolean(errors.details);
    const pulpalConflictsWithPsa = ['treated', 'in_progress'].includes(details.endodontic ?? '')
        && Boolean(details.pulpal)
        && !['previously_treated', 'uncertain'].includes(details.pulpal);

    return (
        <div className="space-y-4">
            <DentalToothFindings
                findingLabels={findingLabels}
                findings={findings}
                onSelect={onSelectExisting}
                selectedFinding={selectedFinding}
                tooth={tooth}
            />
            <DentalConditionChoices
                disabled={disabled || !tooth}
                findingCode={findingCode}
                findings={findingLabels}
                wholeToothFindings={wholeToothFindings}
                onSelect={onFindingChange}
                onCalculusCoverage={onCalculusCoverage}
            />
            {!wholeTooth && tooth && (
                <div className="border-t border-neutral-200 pt-3">
                    <DentalClinicalControls
                        mode="surface"
                        tooth={tooth}
                        surface={surface}
                        selectedSurfaces={selectedSurfaces}
                        finding={findingCode}
                        details={details}
                        disabled={disabled}
                        onSurface={onSurfaceChange}
                        onChange={onDetailsChange}
                    />
                </div>
            )}
            {detailKeys.length > 0 && (
                <details
                    className="group/disclosure space-y-3 border-t border-neutral-200 pt-3"
                    open={hasClinicalDetails || (findingCode === 'caries' && requiredCariesDetails)}
                >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                        <span>Rincian kondisi {findingCode === 'caries' && requiredCariesDetails ? '(diperlukan sebelum finalisasi)' : ''}</span>
                        <span className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })} aria-hidden="true">
                            <span className="group-open/disclosure:hidden">Buka</span>
                            <span className="hidden group-open/disclosure:inline">Tutup</span>
                            <ChevronDown className="size-4 transition-transform group-open/disclosure:rotate-180" />
                        </span>
                    </summary>
                    {pulpalConflictsWithPsa && (
                        <div className="space-y-2 text-sm" role="status">
                            <p>Diagnosis pulpa yang masih terpilih: {detailOptions.pulpal?.[details.pulpal] ?? details.pulpal}. Tinjau pilihan tersebut. Jika hanya mencatat riwayat PSA, kosongkan diagnosis pulpa pada temuan ini.</p>
                            <div className="flex justify-end">
                                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onDetailsChange({ ...details, pulpal: '' })}>
                                    Kosongkan diagnosis pulpa
                                </Button>
                            </div>
                        </div>
                    )}
                    {errors.details && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{errors.details}</p>}
                    <div className="grid gap-3 sm:grid-cols-2">
                        {detailKeys.map((key) => (
                            <Field key={key} htmlFor={`dental-finding-${key}`} label={detailLabels[key] ?? key} error={errors[`details.${key}`]}>
                                <Select
                                    disabled={disabled}
                                    id={`dental-finding-${key}`}
                                    value={details[key] ?? ''}
                                    onChange={(event) => onDetailsChange({ ...details, [key]: event.target.value })}
                                >
                                    <option value="">Belum dinilai</option>
                                    {Object.entries(detailOptions[key]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </Select>
                            </Field>
                        ))}
                    </div>
                    <Field error={errors['details.assessment']} htmlFor="dental-finding-assessment" label="Hasil pemeriksaan dan rencana perawatan">
                        <Textarea
                            disabled={disabled}
                            id="dental-finding-assessment"
                            maxLength={3000}
                            rows={3}
                            value={assessmentLead + assessmentManual}
                            onChange={(event) => onDetailsChange({
                                ...details,
                                assessment: event.target.value.startsWith(assessmentLead) ? event.target.value.slice(assessmentLead.length) : event.target.value,
                            })}
                            placeholder="Catat hasil tes, kondisi gigi dan jaringan sekitar, serta rencana perawatan. Tambahkan hasil radiograf bila tersedia."
                        />
                    </Field>
                </details>
            )}
            {naturalTooth && tooth && (
                <details className="group/disclosure space-y-3 border-t border-neutral-200 pt-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                        <span>Tes klinis</span>
                        <span className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })} aria-hidden="true">
                            <span className="group-open/disclosure:hidden">Buka</span>
                            <span className="hidden group-open/disclosure:inline">Tutup</span>
                            <ChevronDown className="size-4 transition-transform group-open/disclosure:rotate-180" />
                        </span>
                    </summary>
                    <DentalClinicalControls
                        mode="tests"
                        tooth={tooth}
                        surface={surface}
                        selectedSurfaces={selectedSurfaces}
                        finding={findingCode}
                        details={details}
                        disabled={disabled}
                        onSurface={() => undefined}
                        onChange={onDetailsChange}
                    />
                </details>
            )}
            <div className="border-t border-neutral-200 pt-3">
                <Field error={errors.notes} htmlFor="dental-finding-notes" label="Catatan temuan">
                    <Input disabled={disabled || !tooth} id="dental-finding-notes" maxLength={2000} placeholder="Keterangan klinis tambahan untuk gigi ini" value={notes} onChange={(event) => onNotesChange(event.target.value)} />
                </Field>
            </div>
        </div>
    );
}
