import { safeDentalFindings } from '@/lib/dental-procedure-location';
import { cn } from '@/lib/utils';
import type { DentalFinding } from './odontogram-fdi';

const ROWS = [
    { label: 'Gigi tetap · rahang atas', teeth: ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28'] },
    { label: 'Gigi sulung · rahang atas', teeth: ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65'] },
    { label: 'Gigi sulung · rahang bawah', teeth: ['85', '84', '83', '82', '81', '71', '72', '73', '74', '75'] },
    { label: 'Gigi tetap · rahang bawah', teeth: ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'] },
];

export const findingColors: Record<string, string> = {
    sound: '#ffffff',
    caries: '#ef4444',
    calculus: '#b45309',
    sensitive: '#8b5cf6',
    extracted: '#27272a',
    restored: '#6b7280',
    missing: '#d1d5db',
    crown: '#f59e0b',
    bridge_pontic: '#6366f1',
    bridge_abutment: '#818cf8',
    root_remnant: '#78350f',
    fractured_crown: '#fb7185',
    non_vital: '#475569',
    root_canal: '#14b8a6',
    unerupted: '#e2e8f0',
    partial_erupted: '#cbd5e1',
    impacted: '#a78bfa',
    retained_primary: '#38bdf8',
    malposition: '#e879f9',
    implant: '#0ea5e9',
    removable_denture: '#f472b6',
    sealant: '#34d399',
    temporary_restoration: '#a3a3a3',
    anomaly: '#d946ef',
};

export function toothSurfaces(tooth: string) {
    const quadrant = Number(tooth[0]);
    const right = [1, 4, 5, 8].includes(quadrant);
    const upper = [1, 2, 5, 6].includes(quadrant);
    const anterior = Number(tooth[1]) <= 3;
    const inner = anterior ? '20,20' : null;
    return [
        { code: right ? 'D' : 'M', label: right ? 'Distal' : 'Mesial', points: inner ? `1,1 ${inner} 1,39` : '1,1 12,12 12,28 1,39' },
        { code: right ? 'M' : 'D', label: right ? 'Mesial' : 'Distal', points: inner ? `39,1 ${inner} 39,39` : '39,1 28,12 28,28 39,39' },
        {
            code: upper ? 'V' : 'L',
            label: upper ? (anterior ? 'Labial' : 'Bukal') : 'Lingual',
            points: inner ? `1,1 39,1 ${inner}` : '1,1 39,1 28,12 12,12',
        },
        {
            code: upper ? 'L' : 'V',
            label: upper ? 'Palatal' : anterior ? 'Labial' : 'Bukal',
            points: inner ? `1,39 39,39 ${inner}` : '1,39 39,39 28,28 12,28',
        },
        // O is the existing combined occlusal/incisal storage code. Keep historical findings compatible.
        { code: 'O', label: anterior ? 'Insisal' : 'Oklusal', points: anterior ? '8,18 32,18 32,22 8,22' : '12,12 28,12 28,28 12,28' },
    ];
}

export function toothSurfaceLabel(tooth: string, surface: string): string {
    return surface === 'W' ? 'Seluruh gigi' : (toothSurfaces(tooth).find((part) => part.code === surface)?.label ?? surface);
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
    onToggleTooth,
}: {
    findings: DentalFinding[];
    findingLabels: Record<string, string>;
    surfaceLabels: Record<string, string>;
    selectedTooth: string;
    disabled?: boolean;
    printView?: boolean;
    showLegend?: boolean;
    onSelect: (tooth: string, surface: string) => void;
    selectionMode?: boolean;
    selectedTeeth?: string[];
    onToggleTooth?: (tooth: string) => void;
}) {
    const findings = safeDentalFindings(rawFindings);
    return (
        <div className={cn('grid min-w-0 items-start gap-6', !printView && showLegend && 'lg:grid-cols-[minmax(0,1fr)_13rem]')}>
            <div className="min-w-0 overflow-x-auto bg-surface py-4">
                <div className={cn('space-y-7', !printView && 'min-w-[35rem]')}>
                    <div className="flex justify-between text-xs text-neutral-500">
                        <span>Kanan pasien</span>
                        <span>Kiri pasien</span>
                    </div>
                    {ROWS.map((row) => (
                        <section key={row.label} aria-label={row.label} className="space-y-2">
                            <p className="text-center text-xs text-neutral-500">{row.label}</p>
                            <div className="flex justify-center gap-0.5">
                                {row.teeth.map((tooth) => {
                                    const recorded = findings.filter((item) => item.toothFdi === tooth);
                                    const global = recorded.find((item) => item.surface === 'W');
                                    return (
                                        <div
                                            key={tooth}
                                            className={cn(
                                                'w-[calc((100%_-_1.875rem)/16)] max-w-12 shrink-0 rounded-md p-0.5',
                                                (selectionMode ? selectedTeeth.includes(tooth) : selectedTooth === tooth) && 'bg-neutral-100 ring-2 ring-inset ring-neutral-500 dark:bg-neutral-800',
                                            )}
                                        >
                                            <button
                                                type="button"
                                                disabled={disabled}
                                                onClick={() => (selectionMode ? onToggleTooth?.(tooth) : onSelect(tooth, 'W'))}
                                                aria-pressed={selectionMode ? selectedTeeth.includes(tooth) : undefined}
                                                className="mb-1 w-full rounded text-center text-xs font-semibold text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-600"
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
                                                            fill={condition ? (findingColors[condition.findingCode] ?? '#a78bfa') : '#fff'}
                                                            className="stroke-neutral-400 stroke-1 outline-none focus:stroke-neutral-900 focus:stroke-2"
                                                            style={{ cursor: disabled ? 'default' : 'pointer' }}
                                                            role="button"
                                                            tabIndex={disabled ? -1 : 0}
                                                            aria-disabled={disabled}
                                                            aria-label={
                                                                selectionMode ? `Pilih elemen gigi ${tooth} melalui ${part.label}` : `Pilih ${label}`
                                                            }
                                                            aria-pressed={selectionMode ? selectedTeeth.includes(tooth) : undefined}
                                                            onClick={() =>
                                                                !disabled && (selectionMode ? onToggleTooth?.(tooth) : onSelect(tooth, part.code))
                                                            }
                                                            onKeyDown={(event) => {
                                                                if (!disabled && ['Enter', ' '].includes(event.key)) {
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
                                                                global.findingCode === 'extracted' ? 'fill-white' : 'fill-neutral-950',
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
            <aside hidden={printView || !showLegend} aria-label="Legenda odontogram" className="space-y-3 bg-neutral-50/60 p-4 rounded-xl">
                <h3 className="text-sm font-semibold">Keterangan odontogram</h3>
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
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
                <p className="text-xs text-neutral-500">Putih tanpa catatan berarti belum dinilai. Kondisi sehat dicatat melalui pilihan Sehat.</p>
            </aside>
        </div>
    );
}
