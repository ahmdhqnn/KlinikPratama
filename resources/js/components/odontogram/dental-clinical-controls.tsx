import { findingColors, toothSurfaces } from './dental-surface-chart';
import { Button } from '@/components/ui/button';
import { dentalSelectedButtonClassName } from '@/components/odontogram/dental-selection-styles';

export const clinicalTests: Record<string, { label: string; options: Record<string, string> }> = {
    vitality: { label: 'Termal / sensibilitas pulpa', options: { positive: '+ Respons', negative: '− Tidak respons', unknown: 'Belum dinilai' } },
    percussion: { label: 'Perkusi', options: { positive: '+', negative: '−', unknown: 'Belum dinilai' } },
    palpation: { label: 'Palpasi', options: { positive: '+', negative: '−', unknown: 'Belum dinilai' } },
    mobility: { label: 'Mobilitas', options: { M0: 'M0', M1: 'M1', M2: 'M2', M3: 'M3', unknown: 'Belum dinilai' } },
};

export function clinicalTestSummary(details: Record<string, string>): string {
    return Object.entries(clinicalTests)
        .flatMap(([key, test]) => {
            const value = details[key];
            if (!value || value === 'unknown') return [];
            return [`${test.label} (${key === 'mobility' ? value : value === 'positive' ? '+' : '−'})`];
        })
        .join(', ');
}

export function updateClinicalTest(details: Record<string, string>, key: string, value: string): Record<string, string> {
    const oldSummary = clinicalTestSummary(details);
    const next = { ...details, [key]: details[key] === value ? '' : value };
    const summary = clinicalTestSummary(next);
    const manual = (details.assessment ?? '').replace(oldSummary ? `Tes klinis: ${oldSummary}.` : '\u0000', '').trim();
    return { ...next, assessment: [summary ? `Tes klinis: ${summary}.` : '', manual].filter(Boolean).join('\n') };
}

export function DentalClinicalControls({
    tooth,
    surface,
    selectedSurfaces = [],
    finding,
    details,
    disabled,
    onSurface,
    onChange,
    mode = 'all',
}: {
    mode?: 'all' | 'surface' | 'tests';
    tooth: string;
    surface: string;
    selectedSurfaces?: string[];
    finding: string;
    details: Record<string, string>;
    disabled: boolean;
    onSurface: (surface: string) => void;
    onChange: (details: Record<string, string>) => void;
}) {
    const surfaces = toothSurfaces(tooth).map((part) => ({ ...part, name: part.label }));
    const allToothSelected = (selectedSurfaces.length ? selectedSurfaces : [surface]).includes('W');
    return (
        <section className="w-full min-w-0 space-y-4" aria-label="Permukaan dan tes klinis gigi aktif">
            {mode !== 'tests' && (
                <div className="flex flex-wrap items-center gap-4">
                    <svg aria-label={`Permukaan gigi ${tooth || 'belum dipilih'}`} viewBox="0 0 40 40" className="size-32 shrink-0">
                        {surfaces.map((part) => {
                            const isSelected = (selectedSurfaces.length ? selectedSurfaces : [surface]).includes(part.code);
                            return (
                                <polygon
                                    key={part.code}
                                    points={part.points}
                                    vectorEffect="non-scaling-stroke"
                                    style={isSelected ? { fill: findingColors[finding] ?? findingColors.sensitive } : undefined}
                                    role="button"
                                    aria-label={`Pilih ${part.name} gigi ${tooth}`}
                                    aria-pressed={isSelected}
                                    aria-disabled={disabled}
                                    tabIndex={disabled ? -1 : 0}
                                    onClick={() => !disabled && onSurface(part.code)}
                                    onKeyDown={(event) => {
                                        if (!disabled && ['Enter', ' '].includes(event.key)) {
                                            event.preventDefault();
                                            onSurface(part.code);
                                        }
                                    }}
                                    className={`cursor-pointer stroke-neutral-400 stroke-1 focus:outline-none focus:stroke-neutral-700 ${isSelected ? 'stroke-neutral-700 stroke-1' : 'fill-neutral-100 hover:fill-neutral-200'}`}
                                >
                                    <title>{part.name}</title>
                                </polygon>
                            );
                        })}
                    </svg>
                    <p className="min-w-0 flex-1 text-sm text-neutral-600">
                        Klik permukaan yang diperiksa. Gigi depan memiliki tepi insisal, gigi belakang memiliki bidang oklusal. Beberapa permukaan
                        dapat dipilih bersama.
                    </p>
                </div>
            )}
            {mode !== 'surface' && (
                <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
                    {Object.entries(clinicalTests).map(([key, test]) => (
                        <div key={key} className="space-y-2">
                            <p className="text-sm font-medium">{test.label}</p>
                            <div className="flex flex-wrap gap-2">
                                {Object.entries(test.options).map(([value, label]) => (
                                    <Button
                                        key={value}
                                        type="button"
                                        size="sm"
                                        disabled={disabled}
                                        aria-pressed={details[key] === value}
                                        variant={details[key] === value ? 'default' : 'secondary'}
                                        onClick={() => onChange(updateClinicalTest(details, key, value))}
                                    >
                                        {label}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {mode !== 'tests' && (
                <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className={allToothSelected ? dentalSelectedButtonClassName : undefined}
                    aria-pressed={allToothSelected}
                    disabled={disabled}
                    onClick={() => onSurface('W')}
                >
                    Seluruh gigi
                </Button>
            )}
            {mode !== 'surface' && (
                <p className="text-xs text-neutral-500">
                    Hasil tes disimpan bersama temuan gigi ini dan ditampilkan dalam RME setelah Simpan temuan.
                </p>
            )}
        </section>
    );
}
