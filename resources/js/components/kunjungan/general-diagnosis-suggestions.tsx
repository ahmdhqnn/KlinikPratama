import { describeGeneralFinding, generalFindingSearch, generalFindingSearches } from '@/lib/general-diagnosis';
import { useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Pagination } from '@/components/dashboard/pagination';
import { findingLocation, type BodyMapData } from '@/lib/body-map';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';

interface Props {
    counseling?: boolean;
    anamnesis?: string | null;
    counselingReason?: string | null;
    counselingObservation?: string | null;
    bodyMap?: BodyMapData | null;
    physicalExam?: string | null;
    physicalSystems?: Record<string, string>;
    disabled: boolean;
    adult?: boolean;
    codeSystem?: string;
    onReview?: (sourceId?: string) => void;
    findingsOpen: boolean;
    onSearch: (term: string, source: string, sourceFindingId: string | null) => void;
}

export function generalDiagnosisSources({
    counseling = false,
    anamnesis,
    counselingReason,
    counselingObservation,
    bodyMap,
    physicalExam,
    physicalSystems = {},
}: Pick<Props, 'counseling' | 'anamnesis' | 'counselingReason' | 'counselingObservation' | 'bodyMap' | 'physicalExam' | 'physicalSystems'>) {
    if (counseling) {
        const context = [
            ['Anamnesis', anamnesis],
            ['Tujuan konsultasi dan pertimbangan klinis', counselingReason],
            ['Kondisi yang teramati saat konsultasi', counselingObservation],
        ].flatMap(([label, answer]) => {
            const value = normalizeClinicalAnswer(answer);
            return value ? [`${label}: ${value}`] : [];
        }).join('\n');

        return context ? [{ id: 'counseling-note', label: 'Catatan konsultasi', value: context, context, searchValue: normalizeClinicalAnswer(anamnesis) ?? '' }] : [];
    }

    return ([
        ...bodyMap?.findings.map(finding => ({
            id: 'map-' + finding.id,
            label: findingLocation(finding)?.label ?? finding.locationLabel ?? 'Pemeriksaan fisik',
            value: finding.finding,
            context: describeGeneralFinding(finding),
        })) ?? [],
        ...Object.entries(physicalSystems).map(([label, value]) => ({ id: 'system-' + label, label, value })),
        { id: 'summary', label: 'Ringkasan pemeriksaan fisik', value: physicalExam },
    ]).flatMap(finding => {
        const value = normalizeClinicalAnswer(finding.value);
        return value ? [{ ...finding, value }] : [];
    });
}

export function GeneralDiagnosisSuggestions({ counseling = false, anamnesis, counselingReason, counselingObservation, bodyMap, physicalExam, physicalSystems = {}, disabled, adult, codeSystem, findingsOpen, onReview, onSearch }: Props) {
    const findings = generalDiagnosisSources({ counseling, anamnesis, counselingReason, counselingObservation, bodyMap, physicalExam, physicalSystems });
    const [selection, setSelection] = useState<{ id: string; term: string } | null>(null);
    const [page, setPage] = useState(1);
    const lastPage = Math.max(1, Math.ceil(findings.length / 5));
    const currentPage = Math.min(page, lastPage);
    const start = (currentPage - 1) * 5;
    const allSelected = !counseling && selection?.id === 'all';
    const allContext = findings.map(finding => 'context' in finding ? finding.context : `${finding.label}: ${finding.value}`).join('\n');
    const selected = allSelected ? { id: 'all', label: counseling ? 'Semua catatan konsultasi' : 'Semua temuan pemeriksaan', value: findings.map(finding => finding.value).join('; '), context: allContext } : findings.find(finding => finding.id === selection?.id);
    const context = selected ? ('context' in selected && typeof selected.context === 'string' ? selected.context : `${selected.label}: ${selected.value}`) : '';
    const term = selected ? selection?.term ?? '' : '';

    return <section aria-labelledby="general-diagnosis-suggestions-title" className="min-w-0 space-y-3">
        <h4 id="general-diagnosis-suggestions-title" className="sr-only">Acuan diagnosis dari catatan klinis</h4>
        {findings.length === 0 ? <p className="text-xs text-neutral-600">{counseling ? 'Belum ada catatan tersimpan. Cari diagnosis langsung pada katalog.' : 'Belum ada temuan tersimpan. Cari diagnosis langsung pada katalog.'}</p> : <div id="general-diagnosis-findings" hidden={!findingsOpen} className="space-y-3 rounded-xl border border-neutral-200 p-3">
            {!counseling && <Button type="button" size="sm" variant="secondary" disabled={disabled} aria-pressed={allSelected} onClick={() => {
                setSelection({ id: 'all', term: '' });
            }}>Pilih semua temuan</Button>}
            <div className="overflow-hidden rounded-xl border border-neutral-200"><TableScroll className="overflow-x-auto"><Table aria-label={counseling ? 'Catatan asal usulan diagnosis' : 'Temuan asal usulan diagnosis'} className="min-w-[32rem]">
                <TableHeader><TableRow><TableHead className="text-left">{counseling ? 'Sumber catatan' : 'Lokasi / sistem'}</TableHead><TableHead className="text-left">{counseling ? 'Catatan' : 'Temuan'}</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader>
                <TableBody>{findings.slice(start, start + 5).map(finding => <TableRow key={finding.id}>
                    <TableCell className="text-left">{finding.label}</TableCell><TableCell className="whitespace-pre-wrap break-words text-left">{finding.value}</TableCell>
                    <TableCell><Button type="button" size="sm" variant="secondary" disabled={disabled} aria-pressed={selected?.id === finding.id} onClick={() => {
                        setSelection({ id: finding.id, term: generalFindingSearch('searchValue' in finding && typeof finding.searchValue === 'string' ? finding.searchValue : finding.value) });
                    }}>{selected?.id === finding.id ? 'Terpilih' : counseling ? 'Pilih catatan' : 'Pilih temuan'}</Button></TableCell>
                </TableRow>)}</TableBody>
            </Table></TableScroll><Pagination pagination={{ currentPage, lastPage, total: findings.length, from: start + 1, to: Math.min(start + 5, findings.length), previousUrl: null, nextUrl: null }} onPageChange={setPage} /></div>
            {onReview && selected && <div className="flex justify-end"><Button size="sm" variant="secondary" type="button" onClick={() => onReview(selected.id)}>Tinjau {counseling ? 'catatan' : 'pemeriksaan'}</Button></div>}

            {selected && <>
                <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-sm [overflow-wrap:anywhere]">{context}</p>
                <div className="flex flex-wrap gap-2">{generalFindingSearches('searchValue' in selected && typeof selected.searchValue === 'string' ? selected.searchValue : selected.value).map(query => <Button key={query} type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setSelection({ id: selected.id, term: query })}>{query}</Button>)}</div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <Field className="min-w-0" htmlFor="general-diagnosis-term" label="Istilah pencarian kode"><Input id="general-diagnosis-term" maxLength={100} value={term} disabled={disabled} onChange={event => setSelection({ id: selected.id, term: event.target.value })} /></Field>
                    <Button className="h-10" type="button" variant="secondary" disabled={disabled || term.trim().length < 2} onClick={() => onSearch(term.trim(), context ?? '', selected.id.startsWith('map-') ? selected.id.slice(4) : null)}><Search className="size-4" />Cari usulan kode</Button>
                </div>
            </>}
        </div>}
        {!counseling && adult && codeSystem === 'icd10_cm' && <details className="group/disclosure rounded-xl border border-neutral-200 p-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">Pemeriksaan kesehatan rutin <ChevronDown className="size-4 text-neutral-500 transition-transform group-open/disclosure:rotate-180" /></summary>
            <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onSearch('Z00.00', physicalExam?.trim() ?? '', null)}>Z00.00 · Tanpa temuan abnormal</Button>
                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onSearch('Z00.01', physicalExam?.trim() ?? '', null)}>Z00.01 · Dengan temuan abnormal</Button>
            </div>
        </details>}
    </section>;
}
