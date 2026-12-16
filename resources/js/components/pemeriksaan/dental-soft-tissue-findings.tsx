import { ActionButton } from '@/components/ui/action-button';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { confirmReason } from '@/components/ui/confirm-dialog';
import { router, useForm } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

export interface DentalSoftTissueFindingRecord {
    id?: number | string;
    findingCode: string;
    findingLabel: string;
    location: string;
    notes: string | null;
}

export function DentalSoftTissueFindingList({
    visitId,
    findings,
    editable,
    onEdit,
}: {
    visitId: number;
    findings: DentalSoftTissueFindingRecord[];
    editable: boolean;
    onEdit: (finding: DentalSoftTissueFindingRecord) => void;
}) {
    const remove = (finding: DentalSoftTissueFindingRecord) => {
        if (typeof finding.id !== 'number') return;
        confirmReason(
            `Batalkan temuan “${finding.findingLabel}”${finding.location ? ` pada ${finding.location}` : ''}? Riwayat temuan tetap tersimpan.`,
            (reason) => router.delete(`/pelayanan/pemeriksaan/${visitId}/temuan-gusi-mukosa/${finding.id}`, {
                data: { reason },
                preserveScroll: true,
            }),
            'Hapus temuan',
            'Alasan pembatalan',
            1,
        );
    };

    return findings.length ? <ul className="grid grid-cols-1 gap-3">
        {findings.map((finding) => <li className="min-w-0 rounded-lg border border-neutral-200 bg-neutral-50/60 p-3" key={finding.id}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-neutral-900">{finding.findingLabel}</p>
                    {finding.location && <p className="text-sm text-neutral-700">Lokasi/area: {finding.location}</p>}
                    {finding.notes && <p className="whitespace-pre-wrap break-words text-sm text-neutral-600">{finding.notes}</p>}
                </div>
                {editable && typeof finding.id === 'number' && <div className="flex shrink-0 gap-1">
                    <ActionButton action="edit" label={`Edit ${finding.findingLabel}`} onClick={() => onEdit(finding)} />
                    <ActionButton action="delete" label={`Hapus ${finding.findingLabel}`} onClick={() => remove(finding)} />
                </div>}
            </div>
        </li>)}
    </ul> : <Empty className="min-h-0 px-3 py-5" description="Belum ada temuan gusi atau mukosa yang dicatat pada pemeriksaan ini. Kondisi kosong tidak berarti jaringan telah dinilai normal." title="Belum ada temuan jaringan lunak" />;
}

export function DentalSoftTissueFindingDialog({
    visitId,
    options = {},
    open,
    onOpenChange,
    finding,
}: {
    visitId: number;
    options: Record<string, string>;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    finding: DentalSoftTissueFindingRecord | null;
}) {
    const editingId = typeof finding?.id === 'number' ? finding.id : null;
    const form = useForm({
        finding_code: Object.keys(options)[0] ?? 'sariawan',
        location: '',
        notes: '',
    });

    useEffect(() => {
        if (!open) return;
        form.clearErrors();
        if (finding && editingId !== null) {
            form.setData({
                finding_code: finding.findingCode,
                location: finding.location,
                notes: finding.notes ?? '',
            });
            return;
        }
        form.reset();
    }, [open, finding?.id]);

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const requestOptions = {
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                form.reset();
            },
        };

        if (editingId !== null) {
            form.put(`/pelayanan/pemeriksaan/${visitId}/temuan-gusi-mukosa/${editingId}`, requestOptions);
        } else {
            form.post(`/pelayanan/pemeriksaan/${visitId}/temuan-gusi-mukosa`, requestOptions);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => { if (!form.processing) onOpenChange(nextOpen); }}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>Temuan gusi &amp; mukosa oral</DialogTitle>
                    <DialogDescription>Catat temuan klinis sesuai hasil pemeriksaan.</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={submit}>
                    <Field error={form.errors.finding_code} htmlFor="dental-soft-tissue-code" label="Jenis temuan" required>
                        <Select id="dental-soft-tissue-code" value={form.data.finding_code} onChange={(event) => {
                            form.setData('finding_code', event.target.value);
                            if (event.target.value === 'sariawan') form.clearErrors('location');
                        }} required>
                            {Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </Select>
                    </Field>
                    {form.data.finding_code !== 'sariawan' && <Field error={form.errors.location} htmlFor="dental-soft-tissue-location" label="Lokasi/area" required>
                        <Input id="dental-soft-tissue-location" autoComplete="off" maxLength={255} placeholder="Contoh: mukosa bukal regio 46 atau gingiva anterior rahang bawah" value={form.data.location} onChange={(event) => form.setData('location', event.target.value)} required />
                    </Field>}
                    <Field error={form.errors.notes} htmlFor="dental-soft-tissue-notes" label="Catatan singkat">
                        <Textarea id="dental-soft-tissue-notes" maxLength={2000} placeholder="Keterangan klinis tambahan bila diperlukan" rows={3} value={form.data.notes} onChange={(event) => form.setData('notes', event.target.value)} />
                    </Field>
                    <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-200 pt-4">
                        <Button type="button" variant="ghost" disabled={form.processing} onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={form.processing || (form.data.finding_code !== 'sariawan' && !form.data.location.trim())}>{form.processing ? 'Menyimpan…' : editingId === null ? 'Simpan temuan' : 'Simpan perubahan'}</Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function DentalSoftTissueFindings({
    visitId,
    findings = [],
    options = {},
    editable,
}: {
    visitId: number;
    findings: DentalSoftTissueFindingRecord[];
    options: Record<string, string>;
    editable: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [editingFinding, setEditingFinding] = useState<DentalSoftTissueFindingRecord | null>(null);

    const beginCreate = () => {
        setEditingFinding(null);
        setOpen(true);
    };

    const beginEdit = (finding: DentalSoftTissueFindingRecord) => {
        if (typeof finding.id !== 'number') return;
        setEditingFinding(finding);
        setOpen(true);
    };

    return <>
        <section aria-labelledby="dental-soft-tissue-title" className="scroll-mt-32 space-y-4 rounded-xl border border-neutral-200 bg-surface p-4 sm:p-5" id="section-dental-soft-tissue">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <h2 className="text-base font-semibold text-neutral-900" id="dental-soft-tissue-title">Temuan Gusi &amp; Mukosa Oral</h2>
                    <p className="max-w-3xl text-sm text-neutral-600">Catat lokasi dan temuan jaringan lunak secara terpisah dari odontogram dan kalkulus/scaling. Observasi awal perawat tetap tersimpan pada pengkajian; temuan pemeriksaan tampil sebagai bagian tersendiri pada RME.</p>
                </div>
                {editable && <Button type="button" size="sm" onClick={beginCreate}><Plus className="size-4" />Tambah temuan</Button>}
            </header>
            <DentalSoftTissueFindingList visitId={visitId} findings={findings} editable={editable} onEdit={beginEdit} />
        </section>
        <DentalSoftTissueFindingDialog visitId={visitId} options={options} open={open} onOpenChange={setOpen} finding={editingFinding} />
    </>;
}
