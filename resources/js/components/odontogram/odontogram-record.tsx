import { DentalSurfaceChart, toothSurfaceLabel } from './dental-surface-chart';
import { buttonVariants } from '@/components/ui/button';
import { formatDentalToothRanges, groupDentalFindings } from '@/lib/dental-calculus-group';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { type DentalFinding } from './dental-types';

export function OdontogramRecord({
    findings,
    children,
    findingLabels,
    compact = false,
    grouped = false,
}: {
    findings: DentalFinding[];
    findingLabels?: Record<string, string>;
    children?: ReactNode;
    compact?: boolean;
    grouped?: boolean;
}) {
    const findingCard = (finding: DentalFinding, key: string) => (
        <div className="rounded-xl border border-neutral-200 p-3 text-sm" key={key}>
            <p className="font-semibold text-neutral-900">Gigi {finding.toothFdi} · {toothSurfaceLabel(finding.toothFdi, finding.surface)}</p>
            <p className="mt-1 text-neutral-700">{findingLabels?.[finding.findingCode] ?? finding.findingCode}</p>
            {finding.detailSummary && <p className="mt-1 whitespace-pre-wrap text-neutral-700">{finding.detailSummary}</p>}
            {finding.notes && <p className="mt-1 whitespace-pre-wrap text-neutral-600">{finding.notes}</p>}
        </div>
    );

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
                {grouped ? (findings.length ? <div className="grid gap-3">
                    {groupDentalFindings(findings).map((entry, index) => entry.kind === 'finding'
                        ? findingCard(entry.finding, `finding-${index}`)
                        : <details key={entry.id} className="group/disclosure rounded-xl border border-neutral-200 p-3 text-sm">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-neutral-900 [&::-webkit-details-marker]:hidden">
                                <span className="min-w-0">Kalkulus / karang gigi · {formatDentalToothRanges(entry.findings.map((finding) => finding.toothFdi))} ({entry.findings.length} gigi)</span>
                                <span aria-hidden="true" className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}>
                                    <span className="group-open/disclosure:hidden">Buka</span>
                                    <span className="hidden group-open/disclosure:inline">Tutup</span>
                                    <ChevronDown className="size-4 transition-transform group-open/disclosure:rotate-180" />
                                </span>
                            </summary>
                            <div className="mt-3 grid gap-2">{entry.findings.map((finding, toothIndex) => findingCard(finding, `${entry.id}-${toothIndex}`))}</div>
                        </details>)}
                </div> : <p className="text-sm text-neutral-500">Tidak terdapat temuan per gigi yang terdokumentasi pada kunjungan ini.</p>) : children}
            </section>
        </div>
    );
}
