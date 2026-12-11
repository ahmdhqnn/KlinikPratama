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
    headerAction?: ReactNode;
    onSelectFinding?: (source: string) => void;
    onSearch: (term: string, source: string) => void;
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
            ['Tujuan konsultasi', counselingReason],
            ['Kondisi yang teramati', counselingObservation],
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

export function GeneralDiagnosisSuggestions({ counseling = false, anamnesis, counselingReason, counselingObservation, bodyMap, physicalExam, physicalSystems = {}, disabled, adult, codeSystem, headerAction, onReview, onSelectFinding, onSearch }: Props) {
    const findings = generalDiagnosisSources({ counseling, anamnesis, counselingReason, counselingObservation, bodyMap, physicalExam, physicalSystems });
    const [selection, setSelection] = useState<{ id: string; term: string } | null>(null);
    const allSelected = !counseling && selection?.id === 'all';
    const allContext = findings.map(finding => 'context' in finding ? finding.context : `${finding.label}: ${finding.value}`).join('\n');
    const selected = allSelected ? { id: 'all', label: counseling ? 'Semua catatan konsultasi' : 'Semua temuan pemeriksaan', value: findings.map(finding => finding.value).join('; '), context: allContext } : findings.find(finding => finding.id === selection?.id);
    const context = selected ? ('context' in selected && typeof selected.context === 'string' ? selected.context : `${selected.label}: ${selected.value}`) : '';
    const term = selected ? selection?.term ?? '' : '';

    return <section aria-labelledby="general-diagnosis-suggestions-title" className="min-w-0 space-y-3 rounded-xl border border-neutral-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 id="general-diagnosis-suggestions-title" className="flex items-center gap-2 text-sm font-semibold"><ClipboardPlus aria-hidden="true" className="size-4 shrink-0" />{counseling ? 'Usulan kode berdasarkan catatan' : 'Usulan kode berdasarkan temuan'}</h4>
            {headerAction}
        </div>
        {findings.length === 0 ? <p className="text-sm text-neutral-600">{counseling ? 'Simpan anamnesis atau catatan konseling untuk memulai pencarian. Kode tetap dapat dicari langsung di bawah.' : 'Simpan temuan pemeriksaan untuk memulai pencarian dari temuan.'}</p> : <>
            <p className="text-sm text-neutral-600">{counseling ? 'Pilih catatan konsultasi sebagai konteks. Tinjau istilah dan hasil katalog; tujuan konsultasi saja bukan dasar penetapan diagnosis.' : 'Pilih temuan tersimpan, lalu gunakan istilah yang sesuai dengan hasil pemeriksaan. Tinjau konteks dan hasil katalog sebelum memilih kode.'}</p>
            {!counseling && <Button type="button" size="sm" variant="secondary" disabled={disabled} aria-pressed={allSelected} onClick={() => {
                setSelection({ id: 'all', term: '' });
                onSelectFinding?.(allContext);
            }}>Pilih semua temuan dan isi keterangan</Button>}
            <TableScroll className="overflow-x-auto"><Table aria-label={counseling ? 'Catatan asal usulan diagnosis' : 'Temuan asal usulan diagnosis'} className="min-w-[32rem]">
                <TableHeader><TableRow><TableHead className="text-left">{counseling ? 'Sumber catatan' : 'Lokasi / sistem'}</TableHead><TableHead className="text-left">{counseling ? 'Catatan' : 'Temuan'}</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader>
                <TableBody>{findings.map(finding => <TableRow key={finding.id}>
                    <TableCell className="text-left">{finding.label}</TableCell><TableCell className="whitespace-pre-wrap break-words text-left">{finding.value}</TableCell>
                    <TableCell><Button type="button" size="sm" variant="secondary" disabled={disabled} aria-pressed={selected?.id === finding.id} onClick={() => {
                        setSelection({ id: finding.id, term: generalFindingSearch('searchValue' in finding ? finding.searchValue : finding.value) });
                        onSelectFinding?.('context' in finding ? finding.context : `${finding.label}: ${finding.value}`);
                    }}>{selected?.id === finding.id ? 'Terpilih' : counseling ? 'Pilih catatan' : 'Pilih temuan'}</Button></TableCell>
                </TableRow>)}</TableBody>
            </Table></TableScroll>
            {onReview && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-surface p-3"><div><p className="text-sm font-semibold">{selected?.label ?? (counseling ? 'Catatan konsultasi' : 'Pemeriksaan')}</p><p className="text-xs text-neutral-600">{counseling ? 'Tinjau anamnesis dan cakupan pemeriksaan sebelum menetapkan diagnosis.' : 'Lokasi dan uraian mengikuti temuan asal. Koreksi melalui Pemeriksaan.'}</p></div><Button size="sm" variant="secondary" type="button" onClick={() => onReview(selected?.id)}>Tinjau {counseling ? 'catatan' : 'pemeriksaan'}</Button></div>}

            {selected && <>
                <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-sm [overflow-wrap:anywhere]">{context}</p>
                <div className="flex flex-wrap gap-2">{generalFindingSearches('searchValue' in selected && typeof selected.searchValue === 'string' ? selected.searchValue : selected.value).map(query => <Button key={query} type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setSelection({ id: selected.id, term: query })}>{query}</Button>)}</div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <Field className="min-w-0" htmlFor="general-diagnosis-term" label="Istilah pencarian kode"><Input id="general-diagnosis-term" maxLength={100} value={term} disabled={disabled} onChange={event => setSelection({ id: selected.id, term: event.target.value })} /></Field>
                    <Button className="h-10" type="button" variant="secondary" disabled={disabled || term.trim().length < 2} onClick={() => onSearch(term.trim(), context ?? '')}><Search className="size-4" />Cari usulan kode</Button>
                </div>
            </>}
        </>}
        {!counseling && adult && codeSystem === 'icd10_cm' && <div className="space-y-2 border-t border-neutral-200 pt-3">
            <p className="text-sm font-semibold">Pemeriksaan kesehatan umum dewasa</p>
            <p className="text-sm text-neutral-600">Gunakan bila tujuan kunjungan adalah pemeriksaan rutin. Pilih sesuai ada atau tidaknya temuan abnormal.</p>
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onSearch('Z00.00', physicalExam?.trim() ?? '')}>Z00.00 · Tanpa temuan abnormal</Button>
                <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onSearch('Z00.01', physicalExam?.trim() ?? '')}>Z00.01 · Dengan temuan abnormal</Button>
            </div>
        </div>}
    </section>;
}
