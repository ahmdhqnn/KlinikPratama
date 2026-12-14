import { Button, buttonVariants } from '@/components/ui/button';
import { ChevronDown } from 'lucide-react';
import { findingColors } from './dental-surface-chart';
import { dentalSelectedButtonClassName } from './dental-selection-styles';

export function toggleDentalCondition(current: string, clicked: string): string {
    return current === clicked ? '' : clicked;
}

export function DentalConditionChoices({
    findings,
    wholeToothFindings = [],
    findingCode,
    disabled,
    onSelect,
    onCalculusCoverage,
}: {
    findings: Record<string, string>;
    wholeToothFindings?: string[];
    findingCode: string;
    disabled: boolean;
    onSelect: (code: string) => void;
    onCalculusCoverage?: () => void;
}) {
    const renderChoices = (whole: boolean) => (
        <div role="group" aria-label={whole ? 'Kondisi seluruh gigi' : 'Kondisi permukaan gigi'} className="grid gap-2 sm:grid-cols-2">
            {Object.entries(findings)
                .filter(([code]) => wholeToothFindings.includes(code) === whole)
                .map(([code, label]) => (
                    <Button
                        key={code}
                        type="button"
                        aria-pressed={findingCode === code}
                        disabled={disabled}
                        variant="secondary"
                        className={`h-auto min-h-11 w-full justify-start whitespace-normal px-3 py-2.5 text-left font-medium ${findingCode === code ? dentalSelectedButtonClassName : ''}`}
                        onClick={() => {
                            if (code === 'calculus' && onCalculusCoverage) {
                                onCalculusCoverage();
                                return;
                            }
                            onSelect(toggleDentalCondition(findingCode, code));
                        }}
                    >
                        <span className="size-3 shrink-0 rounded-full border border-neutral-300" style={{ backgroundColor: findingColors[code] ?? 'var(--clinic-surface)' }} />
                        {label}
                    </Button>
                ))}
        </div>
    );

    return (
        <div className="space-y-3 border-t border-neutral-200 pt-3">
            {renderChoices(false)}
            <details open={wholeToothFindings.includes(findingCode)} className="group/disclosure space-y-3 border-t border-neutral-200 pt-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <span>Kondisi seluruh gigi</span>
                    <span className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}>
                        <span className="group-open/disclosure:hidden">Buka</span>
                        <span className="hidden group-open/disclosure:inline">Tutup</span>
                        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/disclosure:rotate-180" />
                    </span>
                </summary>
                {renderChoices(true)}
            </details>
        </div>
    );
}
