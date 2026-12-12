import type { DentalFinding } from '@/components/odontogram/odontogram-fdi';

export type ToothSurfaces = Record<string, string[]>;
export const procedureSurfaces = ['M', 'O', 'D', 'V', 'L'];

export function safeDentalFindings<T extends DentalFinding>(findings: T[] | null | undefined): T[] {
    return (Array.isArray(findings) ? findings : []).filter((item) => item && typeof item.toothFdi === 'string' && typeof item.surface === 'string' && typeof item.findingCode === 'string');
}

// An explicitly empty array is the doctor's choice, and must not be prefilled again.
export function syncProcedureTeeth(teeth: string[], previous: ToothSurfaces, findings?: DentalFinding[] | null): ToothSurfaces {
    const recorded = safeDentalFindings(findings);
    return Object.fromEntries([...new Set(teeth)].map((tooth) => [tooth, previous[tooth] ?? procedureSurfaces.filter((surface) => recorded.some((item) => item.toothFdi === tooth && item.surface === surface && item.findingCode !== 'sound'))]));
}


export interface DentalProcedurePlanLocation {
    tooth?: string | null;
    tooth_fdis?: string[] | null;
    dental_region?: string | null;
    tooth_surfaces?: ToothSurfaces | null;
}

export function procedurePlanLocation(plan: DentalProcedurePlanLocation): string {
    const teeth = plan.tooth_fdis?.length ? plan.tooth_fdis : plan.tooth ? [plan.tooth] : [];
    const elements = teeth.map((tooth) => {
        const surfaces = plan.tooth_surfaces?.[tooth] ?? [];
        return `${tooth}${surfaces.length ? `(${surfaces.join('')})` : ''}`;
    });
    return [plan.dental_region, elements.length ? `Gigi ${elements.join(', ')}` : null].filter(Boolean).join(' · ');
}
