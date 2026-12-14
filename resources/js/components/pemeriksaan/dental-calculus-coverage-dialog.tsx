import { Button } from '@/components/ui/button';
import { DentalSurfaceChart } from '@/components/odontogram/dental-surface-chart';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { DentalFinding } from '@/components/odontogram/dental-types';
import { router } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';

type Scope = 'ra' | 'rb' | 'ra_rb' | 'selected';
const scopes: Array<{ value: Scope; label: string; quadrants: number[] }> = [
    { value: 'ra', label: 'RA', quadrants: [1, 2, 5, 6] },
    { value: 'rb', label: 'RB', quadrants: [3, 4, 7, 8] },
    { value: 'ra_rb', label: 'RA & RB', quadrants: [1, 2, 3, 4, 5, 6, 7, 8] },
    { value: 'selected', label: 'Pilih beberapa gigi', quadrants: [] },
];

export function DentalCalculusCoverageDialog({
    open,
    onOpenChange,
    visitId,
    teeth,
    findings,
    findingLabels,
    currentTooth,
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
    editGroup?: { id: string; teeth: string[] } | null;
    onSaved?: () => void;
}) {
    const [scope, setScope] = useState<Scope>('ra');
    const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reason, setReason] = useState('');
    const blockedTeeth = useMemo(() => new Set(findings.filter((item) => item.surface === 'W' && (item.findingCode !== 'sound' && (item.findingCode !== 'calculus' || item.details?.coverage_group_id !== editGroup?.id))).map((item) => item.toothFdi)), [editGroup?.id, findings]);
    const removedTeeth = editGroup?.teeth.filter((tooth) => !selectedTeeth.includes(tooth)) ?? [];

    useEffect(() => {
        if (!open) return;
        if (editGroup) {
            setScope('selected');
            setSelectedTeeth(editGroup.teeth);
            setReason('');
            setError(null);
            return;
        }
        const initialScope: Scope = [3, 4, 7, 8].includes(Number(currentTooth[0])) ? 'rb' : 'ra';
        const quadrants = initialScope === 'rb' ? [3, 4, 7, 8] : [1, 2, 5, 6];
        setScope(initialScope);
        setSelectedTeeth(teeth.filter((tooth) => quadrants.includes(Number(tooth[0])) && !blockedTeeth.has(tooth)));
        setReason('');
        setError(null);
    }, [blockedTeeth, currentTooth, editGroup, open, teeth]);

    const chooseScope = (next: Scope) => {
        setScope(next);
        setError(null);
        setSelectedTeeth(next === 'selected'
            ? currentTooth && !blockedTeeth.has(currentTooth) ? [currentTooth] : []
            : teeth.filter((tooth) => scopes.find((item) => item.value === next)?.quadrants.includes(Number(tooth[0])) && !blockedTeeth.has(tooth)));
    };

    const save = () => {
        if (saving || selectedTeeth.length === 0 || (removedTeeth.length > 0 && !reason.trim())) return;
        setSaving(true);
        setError(null);
        router.post(`/pelayanan/pemeriksaan/${visitId}/odontogram/cakupan-kalkulus`, {
            scope: editGroup ? 'selected' : scope,
            ...(editGroup ? { group_id: editGroup.id, teeth: selectedTeeth, reason: reason.trim() } : scope === 'selected' ? { teeth: selectedTeeth } : {}),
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
                {!editGroup && <div className="flex flex-wrap gap-2" role="group" aria-label="Pilih cakupan kalkulus">
                    {scopes.map((item) => <Button key={item.value} type="button" variant={scope === item.value ? 'default' : 'secondary'} aria-pressed={scope === item.value} onClick={() => chooseScope(item.value)}>{item.label}</Button>)}
                </div>}
                {scope === 'selected' && <DentalSurfaceChart
                    disabled={saving}
                    disabledTeeth={[...blockedTeeth]}
                    findings={findings}
                    findingLabels={findingLabels}
                    selectedTooth=""
                    onSelect={() => undefined}
                    onToggleTooth={(tooth) => setSelectedTeeth((current) => current.includes(tooth) ? current.filter((item) => item !== tooth) : [...current, tooth])}
                    printView
                    selectedTeeth={selectedTeeth}
                    selectionMode
                    showLegend={false}
                />}
                <div className="space-y-1 text-sm text-neutral-600" role="status">
                    <p>{selectedTeeth.length} gigi dipilih{scope === 'ra' ? ' pada RA' : scope === 'rb' ? ' pada RB' : scope === 'ra_rb' ? ' pada RA & RB' : ''}.</p>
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
