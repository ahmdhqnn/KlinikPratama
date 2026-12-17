import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

interface Props {
    value: string;
    reason: string;
    errors: { urgent_registration?: string; urgent_reason?: string };
    onChange: (field: 'urgent_registration' | 'urgent_reason', value: string) => void;
}

export function UrgentRegistrationFields({ value, reason, errors, onChange }: Props) {
    return <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
        <Field error={errors.urgent_registration} htmlFor="urgent-registration" label="Kategori operasional pendaftaran">
            <Select id="urgent-registration" value={value || '0'} onChange={(event) => onChange('urgent_registration', event.target.value)}>
                <option value="0">Reguler</option>
                <option value="1">Urgent (perlu penanganan segera)</option>
            </Select>
            <p className="text-xs leading-5 text-neutral-600">Penanda untuk petugas pendaftaran. Prioritas klinis tetap dinilai saat screening.</p>
        </Field>
        {value === '1' && <Field error={errors.urgent_reason} htmlFor="urgent-reason" label="Alasan urgent">
            <Textarea id="urgent-reason" maxLength={500} rows={2} value={reason} onChange={(event) => onChange('urgent_reason', event.target.value)} placeholder="Catat alasan singkat tanpa menetapkan diagnosis" />
        </Field>}
    </div>;
}
