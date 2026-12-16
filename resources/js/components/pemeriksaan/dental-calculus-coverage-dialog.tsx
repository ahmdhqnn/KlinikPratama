import { Button } from '@/components/ui/button';
import { DentalDentitionToggle, DentalSurfaceChart } from '@/components/odontogram/dental-surface-chart';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { teethForArchDentition, teethForDentition, type DentalDentition } from '@/lib/dental-dentition';
import type { DentalFinding } from '@/components/odontogram/dental-types';
import { router } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';

type Scope = 'ra' | 'rb' | 'ra_rb' | 'selected';
const scopes: Array<{ value: Scope; label: string; quadrants: number[] }> = [
    { value: 'ra', label: 'RA', quadrants: [1, 2, 5, 6] },
    { value: 'rb', label: 'RB', quadrants: [3, 4, 7, 8] },
    { value: 'ra_rb', label: 'RA & RB', quadrants: [1, 2, 3, 4, 5, 6, 7, 8] },
    { value: 'selected', label: 'Pilih beberapa gigi', quadrants: [] },
];

const initialScopeForTooth = (tooth: string): 'ra' | 'rb' => [3, 4, 7, 8].includes(Number(tooth[0])) ? 'rb' : 'ra';

export function DentalCalculusCoverageDialog({
    open,
    onOpenChange,
    visitId,
    teeth,
    findings,
    findingLabels,
    currentTooth,
    initialDentition = 'all',
    onDentitionChange,
    editGroup,
    onSaved,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    visitId: number;
    teeth: string[];
    findings: DentalFinding[];
    findingLabels: Record<string, string>;
    currentTooth: string;
    initialDentition?: DentalDentition;
    onDentitionChange?: (dentition: DentalDentition) => void;
    editGroup?: { id: string; teeth: string[] } | null;
    onSaved?: () => void;
}) {
    const [scope, setScope] = useState<Scope>('ra');
    const [dentition, setDentition] = useState<DentalDentition>(initialDentition);
    const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reason, setReason] = useState('');
    const initializedForOpen = useRef(false);
    const blockedTeeth = useMemo(() => new Set(findings.filter((item) => item.surface === 'W' && (item.findingCode !== 'sound' && (item.findingCode !== 'calculus' || item.details?.coverage_group_id !== editGroup?.id))).map((item) => item.toothFdi)), [editGroup?.id, findings]);
    const removedTeeth = editGroup?.teeth.filter((tooth) => !selectedTeeth.includes(tooth)) ?? [];
    const visibleSelectedTeeth = teethForDentition(selectedTeeth, dentition);
    const inScopeTeeth = scope === 'selected' ? teethForDentition(teeth, dentition) : teethForArchDentition(teeth, scope, dentition);
    const disabledForSelection = [...blockedTeeth, ...teeth.filter((tooth) => !inScopeTeeth.includes(tooth))];

    useEffect(() => {
        if (!open) {
            initializedForOpen.current = false;
            return;
        }
        if (initializedForOpen.current) return;
        initializedForOpen.current = true;

        if (editGroup) {
            setScope('selected');
            setDentition('all');
            setSelectedTeeth(editGroup.teeth);
            setReason('');
            setError(null);
            return;
        }
        const initialScope = initialScopeForTooth(currentTooth);
        setScope(initialScope);
        setDentition(initialDentition);
        setSelectedTeeth(teethForArchDentition(teeth, initialScope, initialDentition).filter((tooth) => !blockedTeeth.has(tooth)));
        setReason('');
        setError(null);
    }, [blockedTeeth, currentTooth, editGroup, initialDentition, open, teeth]);

    const chooseScope = (next: Scope) => {
        setScope(next);
        setError(null);
        setSelectedTeeth(next === 'selected'
            ? currentTooth && !blockedTeeth.has(currentTooth) ? [currentTooth] : []
            : teethForArchDentition(teeth, next, dentition).filter((tooth) => !blockedTeeth.has(tooth)));
    };

    const chooseDentition = (next: DentalDentition) => {
        setDentition(next);
        onDentitionChange?.(next);
        setError(null);
        if (scope !== 'selected') {
            setSelectedTeeth(teethForArchDentition(teeth, scope, next).filter((tooth) => !blockedTeeth.has(tooth)));
        }
    };

    const save = () => {
        if (saving || visibleSelectedTeeth.length === 0 || (removedTeeth.length > 0 && !reason.trim())) return;
        setSaving(true);
        setError(null);
        router.post(`/pelayanan/pemeriksaan/${visitId}/odontogram/cakupan-kalkulus`, {
            scope: editGroup ? 'selected' : scope,
            dentition,
            ...(editGroup ? { group_id: editGroup.id, teeth: visibleSelectedTeeth, reason: reason.trim() } : scope === 'selected' ? { teeth: visibleSelectedTeeth } : {}),
        }, {
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                onSaved?.();
            },
            onError: (errors) => setError(Object.values(errors)[0] ?? 'Cakupan kalkulus belum dapat disimpan.'),
            onFinish: () => setSaving(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle>{editGroup ? 'Ubah cakupan kalkulus' : 'Cakupan kalkulus / karang gigi'}</DialogTitle>
                    <DialogDescription>{editGroup ? 'Sesuaikan elemen kelompok ini. Temuan gigi lain tetap terpisah.' : 'Pilih rahang atau beberapa gigi. Gigi hilang, dicabut, belum erupsi, atau dengan temuan seluruh gigi lain dikecualikan otomatis agar catatan sebelumnya tetap aman.'}</DialogDescription>
                </DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                    {!editGroup && <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Pilih cakupan kalkulus">
                        {scopes.map((item) => <Button key={item.value} type="button" size="sm" variant={scope === item.value ? 'default' : 'secondary'} aria-pressed={scope === item.value} onClick={() => chooseScope(item.value)}>{item.label}</Button>)}
                    </div>}
                    <DentalDentitionToggle className="sm:ml-auto" dentition={dentition} onDentitionChange={chooseDentition} disabled={Boolean(editGroup) || saving} />
                </div>
                <section className="space-y-2" aria-label="Elemen gigi untuk cakupan kalkulus">
                    <DentalSurfaceChart
                        dentition={dentition}
                        dentitionSwitchDisabled={Boolean(editGroup)}
                        showDentitionToggle={false}
                        disabled={saving}
                        disabledTeeth={disabledForSelection}
                        findings={findings}
                        findingLabels={findingLabels}
                        selectedTooth=""
                        onSelect={() => undefined}
                        onDentitionChange={chooseDentition}
                        onToggleTooth={(tooth) => setSelectedTeeth((current) => current.includes(tooth) ? current.filter((item) => item !== tooth) : [...current, tooth])}
                        selectedTeeth={selectedTeeth}
                        selectionMode
                        showLegend={false}
                    />
                </section>
                <div className="space-y-1 text-sm text-neutral-600" role="status">
                    <p>{visibleSelectedTeeth.length} elemen gigi ditampilkan dan dipilih{scope === 'ra' ? ' pada RA' : scope === 'rb' ? ' pada RB' : scope === 'ra_rb' ? ' pada RA & RB' : ''}.</p>
                    {scope === 'selected' && selectedTeeth.length > visibleSelectedTeeth.length && <p>{selectedTeeth.length - visibleSelectedTeeth.length} pilihan pada dentisi yang disembunyikan tetap tersimpan di draf dan tidak ikut dikirim. Pilih kembali jenis gigi tersebut untuk menampilkannya.</p>}
                    <p>Temuan pada gigi lain tetap dipertahankan. Setelah disimpan, setiap gigi tetap dapat diedit atau dibatalkan satuan.</p>
                </div>
                {removedTeeth.length > 0 && <label className="block space-y-2 text-sm font-medium text-neutral-800">Alasan mengeluarkan {removedTeeth.length} gigi dari kelompok
                    <Input value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} placeholder="Contoh: gigi tersebut tidak terkena kalkulus" required />
                </label>}
                {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
                <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-200 pt-4">
                    <Button type="button" variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="button" disabled={saving || selectedTeeth.length === 0 || (removedTeeth.length > 0 && !reason.trim())} onClick={save}>{saving ? 'Menyimpan…' : editGroup ? `Simpan cakupan ${selectedTeeth.length} gigi` : `Simpan kalkulus pada ${selectedTeeth.length} gigi`}</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
