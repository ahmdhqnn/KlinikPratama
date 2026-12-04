import { describeGeneralFinding, generalFindingSearch, generalFindingSearches } from '@/lib/general-diagnosis';
import { useState, type ReactNode } from 'react';
import { ClipboardPlus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { findingLocation, type BodyMapData } from '@/lib/body-map';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';

interface Props {
    bodyMap?: BodyMapData | null;
    physicalExam?: string | null;
    physicalSystems?: Record<string, string>;
    disabled: boolean;
    adult?: boolean;
    codeSystem?: string;
    onReview?: () => void;
    headerAction?: ReactNode;
    onSelectFinding?: (source: string) => void;
    onSearch: (term: string, source: string) => void;
}

export function generalDiagnosisSources({
    bodyMap,
    physicalExam,
    physicalSystems = {},
}: Pick<Props, 'bodyMap' | 'physicalExam' | 'physicalSystems'>) {
    return [
        ...bodyMap?.findings.map(finding => ({
            id: 'map-' + finding.id,
            label: findingLocation(finding)?.label ?? finding.locationLabel ?? 'Pemeriksaan fisik',
            value: finding.finding,
            context: describeGeneralFinding(finding),
        })) ?? [],
        ...Object.entries(physicalSystems).map(([label, value]) => ({ id: 'system-' + label, label, value })),
        { id: 'summary', label: 'Ringkasan pemeriksaan fisik', value: physicalExam },
    ].flatMap(finding => {
        const value = normalizeClinicalAnswer(finding.value);
        return value ? [{ ...finding, value }] : [];
    });
}

export function GeneralDiagnosisSuggestions({ bodyMap, physicalExam, physicalSystems = {}, disabled, adult, codeSystem, headerAction, onReview, onSelectFinding, onSearch }: Props) {
    const findings = generalDiagnosisSources({ bodyMap, physicalExam, physicalSystems });
    const [selection, setSelection] = useState<{ id: string; term: string } | null>(null);
    const allSelected = selection?.id === 'all';
    const allContext = findings.map(finding => 'context' in finding ? finding.context : `${finding.label}: ${finding.value}`).join('\n');
    const selected = allSelected ? { id: 'all', label: 'Semua temuan pemeriksaan', value: findings.map(finding => finding.value).join('; '), context: allContext } : findings.find(finding => finding.id === selection?.id);
    const context = selected ? ('context' in selected && typeof selected.context === 'string' ? selected.context : `${selected.label}: ${selected.value}`) : '';
    const term = selected ? selection?.term ?? '' : '';

    return <section aria-labelledby="general-diagnosis-suggestions-title" className="min-w-0 space-y-3 rounded-xl border border-neutral-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 id="general-diagnosis-suggestions-title" className="flex items-center gap-2 text-sm font-semibold"><ClipboardPlus aria-hidden="true" className="size-4 shrink-0" />Usulan kode berdasarkan temuan</h4>
            {headerAction}
        </div>
        {findings.length === 0 ? <p className="text-sm text-neutral-600">Simpan temuan pemeriksaan fisik untuk memulai pencarian dari temuan.</p> : <>
            <p className="text-sm text-neutral-600">Pilih temuan tersimpan, lalu gunakan istilah yang sesuai dengan hasil pemeriksaan. Tinjau konteks dan hasil katalog sebelum memilih kode.</p>
            <Button type="button" size="sm" variant="secondary" disabled={disabled} aria-pressed={allSelected} onClick={() => {
                setSelection({ id: 'all', term: '' });
                onSelectFinding?.(allContext);
            }}>Pilih semua temuan dan isi keterangan</Button>
            <TableScroll className="overflow-x-auto"><Table aria-label="Temuan asal usulan diagnosis" className="min-w-[32rem]">
                <TableHeader><TableRow><TableHead>Lokasi / sistem</TableHead><TableHead>Temuan</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader>
                <TableBody>{findings.map(finding => <TableRow key={finding.id}>
                    <TableCell>{finding.label}</TableCell><TableCell className="whitespace-pre-wrap break-words">{finding.value}</TableCell>
                    <TableCell><Button type="button" size="sm" variant="secondary" disabled={disabled} aria-pressed={selected?.id === finding.id} onClick={() => {
                        setSelection({ id: finding.id, term: generalFindingSearch(finding.value) });
                        onSelectFinding?.('context' in finding ? finding.context : `${finding.label}: ${finding.value}`);
                    }}>{selected?.id === finding.id ? 'Terpilih' : 'Pilih temuan'}</Button></TableCell>
                </TableRow>)}</TableBody>
            </Table></TableScroll>
            {onReview && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-surface p-3"><div><p className="text-sm font-semibold">{selected?.label ?? 'Pemeriksaan fisik'}</p><p className="text-xs text-neutral-600">Lokasi dan uraian mengikuti temuan asal. Koreksi melalui Pemeriksaan fisik.</p></div><Button size="sm" variant="secondary" type="button" onClick={onReview}>Tinjau pemeriksaan</Button></div>}

            {selected && <>
                <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-sm [overflow-wrap:anywhere]">{context}</p>
                <div className="flex flex-wrap gap-2">{generalFindingSearches(selected.value).map(query => <Button key={query} type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setSelection({ id: selected.id, term: query })}>{query}</Button>)}</div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <Field className="min-w-0" htmlFor="general-diagnosis-term" label="Istilah pencarian kode"><Input id="general-diagnosis-term" maxLength={100} value={term} disabled={disabled} onChange={event => setSelection({ id: selected.id, term: event.target.value })} /></Field>
                    <Button className="h-10" type="button" variant="secondary" disabled={disabled || term.trim().length < 2} onClick={() => onSearch(term.trim(), context ?? '')}><Search className="size-4" />Cari usulan kode</Button>
                </div>
            </>}
        </>}
        {adult && codeSystem === 'icd10_cm' && <div className="space-y-2 border-t border-neutral-200 pt-3">
            <p className="text-sm font-semibold">Pemeriksaan kesehatan umum dewasa</p>
            <p className="text-sm text-neutral-600">Gunakan bila tujuan kunjungan adalah pemeriksaan rutin. Pilih sesuai ada atau tidaknya temuan abnormal.</p>
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onSearch('Z00.00', physicalExam?.trim() ?? '')}>Z00.00 · Tanpa temuan abnormal</Button>
                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onSearch('Z00.01', physicalExam?.trim() ?? '')}>Z00.01 · Dengan temuan abnormal</Button>
            </div>
        </div>}
    </section>;
}
