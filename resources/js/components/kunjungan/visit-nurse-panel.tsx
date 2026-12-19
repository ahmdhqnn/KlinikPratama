import { Button, buttonVariants } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { useForm } from '@inertiajs/react';
import { ChevronDown } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { NurseCandidate } from './visit-nurse-fields';

export interface NurseAssignment { slot: number; id: number | null; name: string | null; position: string | null; historical: boolean }

interface Props {
    visitId: number;
    clinicType: string | null;
    assignments: NurseAssignment[];
    candidates: NurseCandidate[];
    revision: string;
    canEdit: boolean;
}

export function VisitNursePanel({ visitId, clinicType, assignments = [], candidates = [], revision = '', canEdit }: Props) {
    const [expanded, setExpanded] = useState(true);
    const first = assignments.find((item) => item.slot === 1);
    const second = assignments.find((item) => item.slot === 2);
    const form = useForm({
        perawat_1_id: first?.historical ? '' : String(first?.id ?? ''),
        perawat_2_id: String(second?.id ?? ''),
        nurse_assignment_revision: revision,
    });
    const positions = clinicType === 'gigi' ? ['perawat', 'terapis_gigi'] : ['perawat', 'bidan'];
    const options = candidates.filter((item) => positions.includes(item.position));
    const positionLabel = (position: string) => position === 'terapis_gigi' ? 'TGM / perawat gigi' : position === 'bidan' ? 'Bidan' : 'Perawat';

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.isDirty || form.processing) return;
        form.put(`/pelayanan/kunjungan/${visitId}/perawat`, { preserveScroll: true, onSuccess: () => form.setDefaults() });
    }

    return <details aria-label="Perawat pendamping kunjungan" className="visit-nurse-panel group/disclosure min-w-0 rounded-xl bg-neutral-50" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 [&::-webkit-details-marker]:hidden">
            <span><span className="block text-sm font-semibold text-neutral-950">Perawat pendamping kunjungan</span><span className="mt-1 block text-xs text-neutral-500">Perawat 1 dan maksimal satu pendamping tambahan.</span></span>
            <span aria-hidden="true" className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}><span className="group-open/disclosure:hidden">Buka</span><span className="hidden group-open/disclosure:inline">Tutup</span><ChevronDown className="size-4 transition-transform group-open/disclosure:rotate-180" /></span>
        </summary>
        <div className="border-t border-neutral-200 p-4">
        {first?.historical && <p className="mb-3 text-xs text-neutral-500">Riwayat pengkajian: {first.name}. Penugasan lama ditampilkan sebagai referensi.</p>}
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
            <Field error={form.errors.perawat_1_id} htmlFor={`visit-nurse-1-${visitId}`} label="Perawat 1">
                <Select id={`visit-nurse-1-${visitId}`} disabled={!canEdit || form.processing} value={form.data.perawat_1_id} onChange={(event) => form.setData((data) => ({ ...data, perawat_1_id: event.target.value, perawat_2_id: event.target.value ? data.perawat_2_id : '' }))}>
                    <option value="">{first?.historical ? `Riwayat: ${first.name}` : 'Belum ditentukan'}</option>
                    {first?.id && !options.some((item) => item.id === first.id) && <option disabled value={first.id}>{first.name} · tidak aktif</option>}
                    {options.filter((item) => String(item.id) !== form.data.perawat_2_id).map((item) => <option key={item.id} value={item.id}>{item.name} · {positionLabel(item.position)}</option>)}
                </Select>
            </Field>
            <Field error={form.errors.perawat_2_id} htmlFor={`visit-nurse-2-${visitId}`} label="Perawat 2">
                <Select id={`visit-nurse-2-${visitId}`} disabled={!canEdit || !form.data.perawat_1_id || form.processing} value={form.data.perawat_2_id} onChange={(event) => form.setData('perawat_2_id', event.target.value)}>
                    <option value="">Tanpa pendamping tambahan</option>
                    {second?.id && !options.some((item) => item.id === second.id) && <option disabled value={second.id}>{second.name} · tidak aktif</option>}
                    {options.filter((item) => String(item.id) !== form.data.perawat_1_id).map((item) => <option key={item.id} value={item.id}>{item.name} · {positionLabel(item.position)}</option>)}
                </Select>
            </Field>
            {form.errors.nurse_assignment_revision && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{form.errors.nurse_assignment_revision}</p>}
            {canEdit && <div className="flex justify-end sm:col-span-2"><Button disabled={form.processing || !form.isDirty} size="sm" type="submit">{form.processing ? 'Menyimpan…' : 'Simpan penugasan'}</Button></div>}
        </form>
        </div>
    </details>;
}
