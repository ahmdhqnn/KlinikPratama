import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { DentalSurfaceChart } from '@/components/odontogram/dental-surface-chart';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useState } from 'react';

export interface DentalLocationValue {
    region: string | null;
    toothFdis: string[];
    surfaces: string[];
}

interface DentalLocationPickerProps {
    value: DentalLocationValue;
    onChange: (next: DentalLocationValue) => void;
    disabled?: boolean;
    compact?: boolean;
    mode?: 'teeth' | 'arch';
    label?: string;
}

const REGIONS = [
    { code: 'RA', label: 'Rahang atas' },
    { code: 'RB', label: 'Rahang bawah' },
    { code: 'RA+RB', label: 'RA & RB' },
    ...['Q1', 'Q2', 'Q3', 'Q4'].map((code) => ({ code, label: `Kuadran ${code.slice(1)}` })),
];

export function formatDentalLocationSummary(value: DentalLocationValue): string {
    if (value.region) return REGIONS.find((item) => item.code === value.region)?.label ?? value.region;
    return value.toothFdis.length ? `Gigi ${value.toothFdis.join(', ')}` : 'Belum dipilih';
}

export function DentalLocationPicker({
    value,
    onChange,
    disabled = false,
    compact = false,
    mode = 'teeth',
    label = 'Elemen gigi',
}: DentalLocationPickerProps) {
    const [open, setOpen] = useState(false);
    const toggleTooth = (tooth: string) => {
        if (disabled) return;
        onChange({
            region: null,
            surfaces: [],
            toothFdis: value.toothFdis.includes(tooth) ? value.toothFdis.filter((item) => item !== tooth) : [...value.toothFdis, tooth],
        });
    };
    return (
        <div className={cn('space-y-3 rounded-xl bg-neutral-50/70', compact ? 'p-3' : 'p-3.5')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">{label}</span>
                {mode === 'teeth' && (
                    <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>
                        Pilih dari diagram
                    </Button>
                )}
            </div>
            {mode === 'arch' ? (
                <div className="flex flex-wrap gap-2">
                    {REGIONS.map((region) => (
                        <Button
                            key={region.code}
                            type="button"
                            size="sm"
                            disabled={disabled}
                            aria-pressed={value.region === region.code}
                            variant={value.region === region.code ? 'default' : 'secondary'}
                            onClick={() => onChange({ region: region.code, toothFdis: [], surfaces: [] })}
                        >
                            {region.label}
                        </Button>
                    ))}
                </div>
            ) : (
                <div className="flex flex-wrap gap-2">
                    {value.toothFdis.map((tooth) => (
                        <Badge key={tooth} variant="secondary" className="gap-1">
                            Gigi {tooth}
                            {!disabled && (
                                <button type="button" aria-label={`Hapus gigi ${tooth}`} onClick={() => toggleTooth(tooth)}>
                                    <X className="size-3" />
                                </button>
                            )}
                        </Badge>
                    ))}
                    {!value.toothFdis.length && <p className="text-sm text-neutral-500">Belum ada elemen dipilih.</p>}
                </div>
            )}
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>Elemen gigi yang ditangani</DialogTitle>
                        <DialogDescription>Pilih satu atau beberapa gigi pada diagram.</DialogDescription>
                    </DialogHeader>
                    <DentalSurfaceChart
                        findings={[]}
                        findingLabels={{}}
                        surfaceLabels={{}}
                        selectedTooth=""
                        onSelect={() => undefined}
                        selectionMode
                        showLegend={false}
                        selectedTeeth={value.toothFdis}
                        onToggleTooth={toggleTooth}
                        disabled={disabled}
                    />
                    <p className="text-sm">{formatDentalLocationSummary(value)}</p>
                    <div className="flex justify-end">
                        <Button type="button" onClick={() => setOpen(false)}>
                            Selesai memilih
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
