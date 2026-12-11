import { ChoiceGroup } from '@/components/kunjungan/assessment-choice-group';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

export const symptomOptions: Array<[string, string]> = [['mual', 'Mual'], ['muntah', 'Muntah'], ['demam', 'Demam'], ['pusing', 'Pusing'], ['lemas', 'Lemas'], ['bengkak', 'Bengkak'], ['perdarahan', 'Perdarahan'], ['tidak_ada', 'Tidak ada gejala penyerta'], ['lainnya', 'Lainnya']];
export const dentalSymptomOptions: Array<[string, string]> = [['bengkak_gusi', 'Bengkak gusi'], ['perdarahan_gusi', 'Perdarahan gusi'], ['sulit_mengunyah', 'Sulit mengunyah'], ['sulit_membuka_mulut', 'Sulit membuka mulut'], ['sulit_menelan', 'Sulit menelan'], ['sulit_bernapas', 'Sulit bernapas'], ['demam', 'Demam'], ['tidak_ada', 'Tidak ada gejala penyerta'], ['lainnya', 'Lainnya']];
export function parseSymptoms(value: string, options = symptomOptions) {
    const parts = value.split('; ').filter(Boolean);
    const known = options.filter(([key, label]) => key !== 'lainnya' && parts.includes(label)).map(([key]) => key);
    const other = parts.filter(part => !options.some(([key, label]) => key !== 'lainnya' && label === part)).join('; ');
    return { selected: [...known, ...(other ? ['lainnya'] : [])], other };
}
export function formatSymptoms(selected: string[], other: string, options = symptomOptions): string {
    return [...options.filter(([key]) => key !== 'lainnya' && selected.includes(key)).map(([, label]) => label), ...(selected.includes('lainnya') && other ? [other] : [])].join('; ');
}
export function AssociatedSymptoms({ value, onChange, error, otherOpen, onOtherOpenChange, dental = false }: { value: string; onChange: (value: string) => void; error?: string; otherOpen: boolean; onOtherOpenChange: (open: boolean) => void; dental?: boolean }) {
    const options = dental ? dentalSymptomOptions : symptomOptions;
    const parsed = parseSymptoms(value, options);
    // Keep an empty “Lainnya” choice visible while its detail is being entered.
    const selected = [...parsed.selected.filter(key => key !== 'lainnya'), ...(otherOpen || parsed.other ? ['lainnya'] : [])];
    return <div className="space-y-4">
        <ChoiceGroup name="associated-symptoms" label="Gejala penyerta" options={options} selected={selected} error={error} onChange={items => { onOtherOpenChange(items.includes('lainnya')); onChange(formatSymptoms(items, parsed.other, options)); }} />
        {selected.includes('lainnya') && <Field htmlFor="keluhan_tambahan" label="Gejala penyerta lainnya" error={error}>
            <Textarea id="keluhan_tambahan" maxLength={4000} placeholder="Catat gejala lain yang menyertai keluhan utama, sejak kapan, dan frekuensinya" value={parsed.other} onChange={event => onChange(formatSymptoms(selected, event.target.value, options))} />
        </Field>}
    </div>;
}
