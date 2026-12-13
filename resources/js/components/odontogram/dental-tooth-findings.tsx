import { Button } from '@/components/ui/button';
import { toothSurfaceLabel } from './dental-surface-chart';
import { dentalSelectedButtonClassName } from './dental-selection-styles';
import type { DentalFinding } from './dental-types';

export function DentalToothFindings({
    tooth,
    findings,
    findingLabels,
    selectedFinding,
    onSelect,
}: {
    tooth: string;
    findings: DentalFinding[];
    findingLabels: Record<string, string>;
    selectedFinding?: DentalFinding;
    onSelect: (finding: DentalFinding) => void;
}) {
    const recorded = findings.filter((finding) => finding.toothFdi === tooth);
    const detail = selectedFinding?.toothFdi === tooth
        ? [selectedFinding.detailSummary, selectedFinding.notes].filter(Boolean).join(' · ')
        : '';

    if (!tooth || recorded.length === 0) return null;

    return (
        <section className="space-y-2 border-t border-neutral-200 pt-3" aria-label={`Temuan tercatat pada gigi ${tooth}`}>
            <h3 className="text-sm font-semibold">Temuan tercatat pada gigi {tooth}</h3>
            <div className="flex flex-wrap gap-2">
                {recorded.map((finding) => {
                    const selected = selectedFinding?.toothFdi === finding.toothFdi
                        && selectedFinding.surface === finding.surface
                        && selectedFinding.findingCode === finding.findingCode;

                    return (
                        <Button
                            key={`${finding.toothFdi}-${finding.surface}-${finding.findingCode}`}
                            type="button"
                            size="sm"
                            variant="secondary"
                            aria-pressed={selected}
                            className={`h-auto min-h-8 max-w-full rounded-full px-3 py-1 text-left text-xs whitespace-normal ${selected ? dentalSelectedButtonClassName : ''}`}
                            onClick={() => onSelect(finding)}
                        >
                            {toothSurfaceLabel(finding.toothFdi, finding.surface)} · {findingLabels[finding.findingCode] ?? finding.findingCode}
                        </Button>
                    );
                })}
            </div>
            {detail && <p className="text-xs break-words text-neutral-600" aria-live="polite">{detail}</p>}
        </section>
    );
}
