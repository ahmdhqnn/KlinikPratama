import { DentalSurfaceChart } from './dental-surface-chart';
import type { ReactNode } from 'react';
import { type DentalFinding } from './dental-types';

export function OdontogramRecord({
    findings,
    children,
    findingLabels,
    compact = false,
}: {
    findings: DentalFinding[];
    findingLabels?: Record<string, string>;
    children: ReactNode;
    compact?: boolean;
}) {
    return (
        <div className={`grid min-w-0 items-stretch  ${compact ? 'gap-4' : 'gap-5'}`}>
            <DentalSurfaceChart
                findings={findings}
                findingLabels={findingLabels ?? {}}
                selectedTooth=""
                disabled
                onSelect={() => undefined}
            />
            <section className={`min-w-0 space-y-3 rounded-xl border border-neutral-200 bg-surface p-4 sm:p-5`}>
                <h4 className="text-sm font-semibold text-neutral-900">Temuan pemeriksaan ({findings.length})</h4>
                {children}
            </section>
        </div>
    );
}
