import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useState } from 'react';

export interface DentalLocationValue {
    region: string | null;
    toothFdis: string[];
    surfaces: string[];
}

export interface DentalLocationPickerProps {
    value: DentalLocationValue;
    onChange: (next: DentalLocationValue) => void;
    allowedTeeth?: string[];
    allowMultipleTeeth?: boolean;
    showSurfaces?: boolean;
    disabled?: boolean;
    compact?: boolean;
}

const REGION_CHIPS: Array<{ code: string; short: string; label: string }> = [
    { code: 'RA', short: 'RA', label: 'Rahang Atas' },
    { code: 'RB', short: 'RB', label: 'Rahang Bawah' },
    { code: 'RA+RB', short: 'RA + RB', label: 'Seluruh Rahang' },
    { code: 'Q1', short: 'Q1', label: 'Kanan Atas' },
    { code: 'Q2', short: 'Q2', label: 'Kiri Atas' },
    { code: 'Q3', short: 'Q3', label: 'Kiri Bawah' },
    { code: 'Q4', short: 'Q4', label: 'Kanan Bawah' },
];

const SURFACE_CHIPS: Array<{ code: string; label: string }> = [
    { code: 'W', label: 'Seluruh' },
    { code: 'M', label: 'M' },
    { code: 'O', label: 'O' },
    { code: 'D', label: 'D' },
    { code: 'V', label: 'V' },
    { code: 'L', label: 'L' },
];

const DEFAULT_ADULT_TEETH = [
    '18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28',
    '48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38',
    '55', '54', '53', '52', '51', '61', '62', '63', '64', '65',
    '85', '84', '83', '82', '81', '71', '72', '73', '74', '75',
];

export function formatDentalLocationSummary(value: DentalLocationValue): string {
    const parts: string[] = [];
    if (value.region) {
        const match = REGION_CHIPS.find((item) => item.code === value.region);
        parts.push(match ? `${match.label} (${match.code})` : value.region);
    }
    if (value.toothFdis.length > 0) {
        const surfaceText = value.surfaces.filter((s) => s !== 'W').join(', ');
        parts.push(`Gigi ${value.toothFdis.join(', ')}${surfaceText ? ` (${surfaceText})` : ''}`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Umum / Tanpa lokasi spesifik';
}

export function DentalLocationPicker({
    value,
    onChange,
    allowedTeeth = DEFAULT_ADULT_TEETH,
    allowMultipleTeeth = true,
    showSurfaces = true,
    disabled = false,
    compact = false,
}: DentalLocationPickerProps) {
    const [toothInput, setToothInput] = useState('');

    const toggleRegion = (code: string) => {
        if (disabled) return;
        const nextRegion = value.region === code ? null : code;
        onChange({ ...value, region: nextRegion });
    };

    const addToothFromInput = () => {
        if (disabled) return;
        const tokens = toothInput
            .split(/[\s,;]+/)
            .map((item) => item.trim())
            .filter((item) => allowedTeeth.includes(item));

        if (tokens.length === 0) return;

        const nextTeeth = allowMultipleTeeth
            ? Array.from(new Set([...value.toothFdis, ...tokens]))
            : [tokens[tokens.length - 1]];

        onChange({ ...value, toothFdis: nextTeeth });
        setToothInput('');
    };

    const removeTooth = (fdi: string) => {
        if (disabled) return;
        const nextTeeth = value.toothFdis.filter((item) => item !== fdi);
        onChange({
            ...value,
            toothFdis: nextTeeth,
            surfaces: nextTeeth.length === 0 ? [] : value.surfaces,
        });
    };

    const toggleSurface = (code: string) => {
        if (disabled || value.toothFdis.length === 0) return;
        if (code === 'W') {
            onChange({ ...value, surfaces: value.surfaces.includes('W') ? [] : ['W'] });
            return;
        }
        const withoutWhole = value.surfaces.filter((item) => item !== 'W');
        const nextSurfaces = withoutWhole.includes(code)
            ? withoutWhole.filter((item) => item !== code)
            : [...withoutWhole, code];
        onChange({ ...value, surfaces: nextSurfaces });
    };

    const clearAll = () => {
        if (disabled) return;
        onChange({ region: null, toothFdis: [], surfaces: [] });
        setToothInput('');
    };

    const hasSelection = Boolean(value.region || value.toothFdis.length > 0);

    return (
        <div className={cn('space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50/70', compact ? 'p-3' : 'p-3.5')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-neutral-700">Lokasi gigi / rahang</span>
                {hasSelection && (
                    <button
                        className="text-xs font-medium text-neutral-500 hover:text-neutral-900 disabled:opacity-50"
                        disabled={disabled}
                        onClick={clearAll}
                        type="button"
                    >
                        Reset lokasi
                    </button>
                )}
            </div>

            <div className="flex flex-wrap gap-1.5">
                {REGION_CHIPS.map((chip) => {
                    const active = value.region === chip.code;
                    return (
                        <button
                            key={chip.code}
                            type="button"
                            disabled={disabled}
                            onClick={() => toggleRegion(chip.code)}
                            title={chip.label}
                            className={cn(
                                'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                                active
                                    ? 'border-neutral-900 bg-neutral-900 text-white'
                                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-100',
                            )}
                        >
                            {chip.short}
                        </button>
                    );
                })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <div className="flex min-w-[12rem] flex-1 items-center gap-1.5">
                    <Input
                        className="h-8 bg-white text-xs"
                        disabled={disabled}
                        onChange={(event) => setToothInput(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                addToothFromInput();
                            }
                        }}
                        placeholder={allowMultipleTeeth ? 'Ketik FDI (mis. 16, 17) lalu Enter' : 'Ketik FDI (mis. 16) lalu Enter'}
                        value={toothInput}
                    />
                    <Button disabled={disabled || !toothInput.trim()} onClick={addToothFromInput} size="sm" type="button" variant="secondary">
                        Pilih gigi
                    </Button>
                </div>

                {showSurfaces && value.toothFdis.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[11px] font-medium text-neutral-500">Permukaan:</span>
                        {SURFACE_CHIPS.map((chip) => {
                            const active = value.surfaces.includes(chip.code);
                            return (
                                <button
                                    key={chip.code}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => toggleSurface(chip.code)}
                                    className={cn(
                                        'rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                                        active
                                            ? 'border-neutral-900 bg-neutral-900 text-white'
                                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100',
                                    )}
                                >
                                    {chip.label}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {value.toothFdis.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                    {value.toothFdis.map((fdi) => (
                        <Badge className="gap-1 bg-white text-neutral-800" key={fdi} variant="secondary">
                            Gigi {fdi}
                            {!disabled && (
                                <button aria-label={`Hapus gigi ${fdi}`} onClick={() => removeTooth(fdi)} type="button">
                                    <X className="size-3" />
                                </button>
                            )}
                        </Badge>
                    ))}
                </div>
            )}

            <p className="text-[11px] text-neutral-500">
                Terpilih: <span className="font-medium text-neutral-800">{formatDentalLocationSummary(value)}</span>
            </p>
        </div>
    );
}
