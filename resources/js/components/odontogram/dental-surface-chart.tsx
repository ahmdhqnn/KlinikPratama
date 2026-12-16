import { safeDentalFindings } from '@/lib/dental-procedure-location';
import { toothSurfaces } from '@/lib/dental-surfaces';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { dentalDentitionOptions, isToothInDentition, type DentalDentition } from '@/lib/dental-dentition';
import { dentalSelectedControlClassName } from '@/components/odontogram/dental-selection-styles';
import type { DentalFinding } from './dental-types';
import { useState } from 'react';

export { toothSurfaceLabel, toothSurfaces } from '@/lib/dental-surfaces';

const ROWS = [
    { label: 'Gigi tetap · rahang atas', teeth: ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28'] },
    { label: 'Gigi sulung · rahang atas', teeth: ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65'] },
    { label: 'Gigi sulung · rahang bawah', teeth: ['85', '84', '83', '82', '81', '71', '72', '73', '74', '75'] },
    { label: 'Gigi tetap · rahang bawah', teeth: ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'] },
];

export const findingColors: Record<string, string> = {
    sound: 'color-mix(in srgb, #16a34a 30%, var(--clinic-surface))',
    caries: 'color-mix(in srgb, #ef4444 38%, var(--clinic-surface))',
    calculus: 'color-mix(in srgb, #b45309 38%, var(--clinic-surface))',
    sensitive: 'color-mix(in srgb, #8b5cf6 34%, var(--clinic-surface))',
    extracted: 'var(--clinic-neutral-900)',
    restored: 'color-mix(in srgb, #64748b 38%, var(--clinic-surface))',
    missing: 'color-mix(in srgb, #94a3b8 42%, var(--clinic-surface))',
    crown: 'color-mix(in srgb, #f59e0b 38%, var(--clinic-surface))',
    bridge_pontic: 'color-mix(in srgb, #6366f1 36%, var(--clinic-surface))',
    bridge_abutment: 'color-mix(in srgb, #818cf8 38%, var(--clinic-surface))',
    root_remnant: 'color-mix(in srgb, #92400e 42%, var(--clinic-surface))',
    fractured_crown: 'color-mix(in srgb, #f97316 38%, var(--clinic-surface))',
    non_vital: 'color-mix(in srgb, #475569 40%, var(--clinic-surface))',
    root_canal: 'color-mix(in srgb, #0f766e 38%, var(--clinic-surface))',
    unerupted: 'color-mix(in srgb, #64748b 28%, var(--clinic-surface))',
    partial_erupted: 'color-mix(in srgb, #64748b 36%, var(--clinic-surface))',
    impacted: 'color-mix(in srgb, #7c3aed 36%, var(--clinic-surface))',
    retained_primary: 'color-mix(in srgb, #0284c7 36%, var(--clinic-surface))',
    malposition: 'color-mix(in srgb, #c026d3 34%, var(--clinic-surface))',
    implant: 'color-mix(in srgb, #0284c7 42%, var(--clinic-surface))',
    removable_denture: 'color-mix(in srgb, #db2777 34%, var(--clinic-surface))',
    sealant: 'color-mix(in srgb, #16a34a 36%, var(--clinic-surface))',
    temporary_restoration: 'color-mix(in srgb, #78716c 38%, var(--clinic-surface))',
    anomaly: 'color-mix(in srgb, #c026d3 38%, var(--clinic-surface))',
};

export function DentalDentitionToggle({
    dentition,
    onDentitionChange,
    disabled = false,
    className,
}: {
    dentition: DentalDentition;
    onDentitionChange: (dentition: DentalDentition) => void;
    disabled?: boolean;
    className?: string;
}) {
    return (
        <div className={cn('flex flex-wrap items-center gap-1.5', className)} role="group" aria-label="Tampilan jenis gigi odontogram">
            {dentalDentitionOptions.map((option) => (
                <Button
                    key={option.value}
                    type="button"
                    size="sm"
                    variant={dentition === option.value ? 'default' : 'secondary'}
                    aria-label={option.label}
                    aria-pressed={dentition === option.value}
                    disabled={disabled}
                    title={option.label}
                    className="h-8 min-w-9 px-2 text-xs"
                    onClick={() => onDentitionChange(option.value)}
                >
                    {option.shortLabel}
                </Button>
            ))}
        </div>
    );
}

export function DentalSurfaceChart({
    findings: rawFindings,
    findingLabels,
    selectedTooth,
    disabled,
    printView = false,
    showLegend = true,
    onSelect,
    selectionMode = false,
    selectedTeeth = [],
    disabledTeeth = [],
    onToggleTooth,
    dentition,
    onDentitionChange,
    dentitionSwitchDisabled = false,
    showDentitionToggle = true,
}: {
    findings: DentalFinding[];
    findingLabels: Record<string, string>;
    selectedTooth: string;
    disabled?: boolean;
    printView?: boolean;
    showLegend?: boolean;
    onSelect: (tooth: string, surface: string) => void;
    selectionMode?: boolean;
    selectedTeeth?: string[];
    disabledTeeth?: string[];
    onToggleTooth?: (tooth: string) => void;
    dentition?: DentalDentition;
    onDentitionChange?: (dentition: DentalDentition) => void;
    dentitionSwitchDisabled?: boolean;
    showDentitionToggle?: boolean;
}) {
    const findings = safeDentalFindings(rawFindings);
    const [localDentition, setLocalDentition] = useState<DentalDentition>('all');
    const activeDentition = dentition ?? localDentition;
    const changeDentition = onDentitionChange ?? setLocalDentition;
    const hiddenFindingCount = findings.filter((finding) => !isToothInDentition(finding.toothFdi, activeDentition)).length;
    return (
        <div className="dental-surface-chart grid min-w-0 grid-cols-1 items-start gap-4">
            <div className="mx-auto w-full min-w-0 overflow-x-auto bg-surface py-3">
                <div className={cn('mx-auto w-full space-y-7', !printView && 'max-w-[76rem] min-w-[35rem]')}>
                    {!printView && showDentitionToggle && <DentalDentitionToggle dentition={activeDentition} onDentitionChange={changeDentition} disabled={dentitionSwitchDisabled} />}
                    {hiddenFindingCount > 0 && <p className="text-xs text-neutral-600" role="status">{hiddenFindingCount} temuan pada dentisi lain tetap tersimpan. Pilih “Semua gigi” untuk menampilkannya.</p>}
                    <div className="flex justify-between text-xs text-neutral-500">
                        <span>Kanan pasien</span>
                        <span>Kiri pasien</span>
                    </div>
                    {ROWS.filter((row) => row.teeth.some((tooth) => isToothInDentition(tooth, activeDentition))).map((row) => (
                        <section key={row.label} aria-label={row.label} className="space-y-2">
                            <p className="text-center text-xs text-neutral-500">{row.label}</p>
                            <div className="flex justify-center gap-0.5">
                                {row.teeth.filter((tooth) => isToothInDentition(tooth, activeDentition)).map((tooth) => {
                                    const recorded = findings.filter((item) => item.toothFdi === tooth);
                                    const global = recorded.find((item) => item.surface === 'W');
                                    const toothDisabled = selectionMode && disabledTeeth.includes(tooth);
                                    const selectionDisabled = disabled || toothDisabled;
                                    return (
                                        <div
                                            key={tooth}
                                            className={cn(
                                                'w-[calc((100%_-_1.875rem)/16)] max-w-12 shrink-0 rounded-md border border-transparent p-0.5',
                                                (selectionMode ? selectedTeeth.includes(tooth) : selectedTooth === tooth) && dentalSelectedControlClassName,
                                                toothDisabled && 'opacity-40',
                                            )}
                                        >
                                            <button
                                                type="button"
                                                disabled={selectionDisabled}
                                                onClick={() => (selectionMode ? onToggleTooth?.(tooth) : onSelect(tooth, 'W'))}
                                                aria-pressed={selectionMode ? selectedTeeth.includes(tooth) : selectedTooth === tooth}
                                                className={cn(
                                                    'mb-1 w-full rounded text-center text-xs font-semibold text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-600',
                                                    (selectionMode ? selectedTeeth.includes(tooth) : selectedTooth === tooth) && 'bg-neutral-100 text-neutral-950 dark:bg-neutral-100 dark:text-neutral-900',
                                                )}
                                                aria-label={selectionMode ? `Pilih elemen gigi ${tooth}` : `Pilih seluruh gigi ${tooth}`}
                                            >
                                                {tooth}
                                            </button>
                                            <svg viewBox="0 0 40 40" className="block w-full" aria-label={`Permukaan gigi ${tooth}`}>
                                                {toothSurfaces(tooth).map((part) => {
                                                    const condition = recorded.find((item) => item.surface === part.code) ?? global;
                                                    const label = `${part.label} gigi ${tooth} · ${condition ? (findingLabels[condition.findingCode] ?? condition.findingCode) : 'Belum dicatat'}`;
                                                    return (
                                                        <polygon
                                                            key={part.code}
                                                            points={part.points}
                                                            vectorEffect="non-scaling-stroke"
                                                            fill={condition ? (findingColors[condition.findingCode] ?? findingColors.sensitive) : 'var(--dental-chart-unrecorded)'}
                                                            className={cn(
                                                                'stroke-neutral-400 stroke-1 outline-none focus:stroke-neutral-700',
                                                                selectionMode && selectedTeeth.includes(tooth) && 'stroke-neutral-700 stroke-1',
                                                            )}
                                                            style={{ cursor: selectionDisabled ? 'default' : 'pointer' }}
                                                            role="button"
                                                            tabIndex={selectionDisabled ? -1 : 0}
                                                            aria-disabled={selectionDisabled}
                                                            aria-label={
                                                                selectionMode ? `Pilih elemen gigi ${tooth} melalui ${part.label}` : `Pilih ${label}`
                                                            }
                                                            aria-pressed={selectionMode ? selectedTeeth.includes(tooth) : undefined}
                                                            onClick={() =>
                                                                !selectionDisabled && (selectionMode ? onToggleTooth?.(tooth) : onSelect(tooth, part.code))
                                                            }
                                                            onKeyDown={(event) => {
                                                                if (!selectionDisabled && ['Enter', ' '].includes(event.key)) {
                                                                    event.preventDefault();
                                                                    selectionMode ? onToggleTooth?.(tooth) : onSelect(tooth, part.code);
                                                                }
                                                            }}
                                                        >
                                                            <title>{label}</title>
                                                        </polygon>
                                                    );
                                                })}
                                                {global &&
                                                    [
                                                        'missing',
                                                        'extracted',
                                                        'root_remnant',
                                                        'non_vital',
                                                        'root_canal',
                                                        'unerupted',
                                                        'impacted',
                                                        'partial_erupted',
                                                    ].includes(global.findingCode) && (
                                                        <text
                                                            x="20"
                                                            y="26"
                                                            textAnchor="middle"
                                                            className={cn(
                                                                'pointer-events-none text-[18px] font-bold',
                                                            global.findingCode === 'extracted' ? 'fill-neutral-50' : 'fill-neutral-950',
                                                            )}
                                                        >
                                                            {
                                                                {
                                                                    missing: '×',
                                                                    extracted: '×',
                                                                    root_remnant: '√',
                                                                    non_vital: '△',
                                                                    root_canal: '▲',
                                                                    unerupted: 'U',
                                                                    impacted: 'I',
                                                                    partial_erupted: 'P',
                                                                }[global.findingCode]
                                                            }
                                                        </text>
                                                    )}
                                            </svg>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                    {!disabled && (
                        <p className="text-center text-xs text-neutral-500">
                            {selectionMode
                                ? 'Klik gigi untuk memilih atau membatalkan elemen tindakan. Beberapa gigi dapat dipilih tanpa mengubah kondisi odontogram.'
                                : 'Klik nomor untuk seluruh gigi. Gigi depan berbentuk silang dengan tepi insisal di tengah; gigi belakang memiliki bidang oklusal.'}
                        </p>
                    )}
                </div>
            </div>
            <aside hidden={printView || !showLegend} aria-label="Legenda odontogram" className="space-y-3 rounded-xl bg-neutral-50/60 p-4">
                <h3 className="text-sm font-semibold">Keterangan odontogram</h3>
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {Object.entries(findingLabels).map(([code, label]) => (
                        <li key={code} className="flex items-start gap-2 text-xs text-neutral-600">
                            <span
                                style={{ backgroundColor: findingColors[code] ?? '#a78bfa' }}
                                className="mt-0.5 size-3 shrink-0 rounded-full border border-neutral-300"
                            />
                            <span>
                                {label}
                                {
                                    (
                                        {
                                            missing: ' (×)',
                                            extracted: ' (×)',
                                            root_remnant: ' (√)',
                                            non_vital: ' (△)',
                                            root_canal: ' (▲)',
                                            unerupted: ' (U)',
                                            impacted: ' (I)',
                                            partial_erupted: ' (P)',
                                        } as Record<string, string>
                                    )[code]
                                }
                            </span>
                        </li>
                    ))}
                </ul>
                <p className="text-xs text-neutral-600">
                    M: mesial · D: distal · V: labial/bukal · L: palatal/lingual. Bidang tengah: insisal pada gigi depan, oklusal pada gigi belakang.
                </p>
                <p className="text-xs text-neutral-500">Warna dasar tanpa catatan berarti belum dinilai. Kondisi sehat dicatat melalui pilihan Sehat.</p>
            </aside>
        </div>
    );
}
