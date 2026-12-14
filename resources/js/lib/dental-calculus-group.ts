import type { DentalFinding } from '@/components/odontogram/dental-types';

export type DentalFindingEntry =
    | { kind: 'finding'; finding: DentalFinding }
    | { kind: 'calculus-group'; id: string; findings: DentalFinding[] };

export function groupDentalFindings(findings: DentalFinding[]): DentalFindingEntry[] {
    const groups = new Map<string, DentalFinding[]>();
    for (const finding of findings) {
        const id = finding.findingCode === 'calculus' && finding.surface === 'W' ? finding.details?.coverage_group_id : null;
        if (id) groups.set(id, [...(groups.get(id) ?? []), finding]);
    }

    const seen = new Set<string>();
    return findings.flatMap((finding): DentalFindingEntry[] => {
        const id = finding.findingCode === 'calculus' && finding.surface === 'W' ? finding.details?.coverage_group_id : null;
        const group = id ? groups.get(id) : null;
        if (!id || !group || group.length < 2) return [{ kind: 'finding', finding }];
        if (seen.has(id)) return [];
        seen.add(id);
        return [{ kind: 'calculus-group', id, findings: group }];
    });
}

export function formatDentalToothRanges(teeth: string[]): string {
    const sorted = [...new Set(teeth)].sort((a, b) => Number(a) - Number(b));
    const ranges: string[] = [];
    let first = '';
    let last = '';
    const flush = () => {
        if (first) ranges.push(first === last ? first : `${first}–${last}`);
    };
    for (const tooth of sorted) {
        if (last && tooth[0] === last[0] && Number(tooth[1]) === Number(last[1]) + 1) {
            last = tooth;
        } else {
            flush();
            first = tooth;
            last = tooth;
        }
    }
    flush();
    return ranges.join(', ');
}
