import { ChevronDown } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import type { ReactNode } from 'react';

export function NurseAssessmentSummary({ id = 'nurse-assessment-summary', preview, defaultOpen, tone = 'plain', children }: { id?: string; preview: string; defaultOpen: boolean; tone?: 'plain' | 'card'; children: ReactNode }) {
    const card = tone === 'card';
    return (
        <details id={id} className={card ? 'group/disclosure min-w-0 rounded-lg bg-neutral-50' : 'group/disclosure min-w-0'} open={defaultOpen}>
            <summary className={card ? 'grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden' : 'grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-neutral-200 py-3 [&::-webkit-details-marker]:hidden'}>
                <div className="min-w-0 space-y-1 text-sm leading-6">
                    <p className="font-semibold">Ringkasan pengkajian awal perawat</p>
                    <p className="line-clamp-2 text-neutral-600">{preview}</p>
                </div>
                <span className={card ? buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' }) : 'inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-neutral-600'} aria-hidden="true">
                    <span className="group-open/disclosure:hidden">Buka</span>
                    <span className="hidden group-open/disclosure:inline">Tutup</span>
                    <ChevronDown className="size-4 transition-transform group-open/disclosure:rotate-180" />
                </span>
            </summary>
            <div className={card ? 'space-y-5 border-t border-neutral-200 p-4 sm:p-5' : 'space-y-5 py-4'}>{children}</div>
        </details>
    );
}
