import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';

export interface NurseCandidate { id: number; name: string; position: string; clinicId: number }

interface Props {
    clinicId: string;
    serviceId: string;
    clinicServices: { id: number; clinicId: number; name: string; code?: string }[];
    clinics: { id: number; type?: string }[];
    candidates: NurseCandidate[];
    first: string;
    second: string;
    errors?: { perawat_1_id?: string; perawat_2_id?: string };
    onChange: (values: { perawat_1_id?: string; perawat_2_id?: string }) => void;
    disabled?: boolean;
}

export function VisitNurseFields({ clinicId, serviceId, clinicServices, clinics, candidates, first, second, errors, onChange, disabled = false }: Props) {
    const service = clinicServices.find((item) => String(item.id) === serviceId && String(item.clinicId) === clinicId);
    if (service && ['PU-OBAT', 'PG-OBAT'].includes(service.code ?? '')) return null;
    const type = clinics.find((item) => String(item.id) === clinicId)?.type;
    const positions = type === 'gigi' ? ['perawat', 'terapis_gigi'] : type === 'umum' ? ['perawat', 'bidan'] : [];
    const eligible = service ? candidates.filter((item) => String(item.clinicId) === clinicId && positions.includes(item.position)) : [];
    const label = (position: string) => position === 'terapis_gigi' ? 'TGM / perawat gigi' : position === 'bidan' ? 'Bidan' : 'Perawat';

    return <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
        <Field error={errors?.perawat_1_id} htmlFor="perawat_1_id" label="Perawat 1">
            <Select id="perawat_1_id" value={first} disabled={disabled || !service} onChange={(event) => onChange({ perawat_1_id: event.target.value, perawat_2_id: event.target.value ? second : '' })}>
                <option value="">Ditentukan saat pengkajian</option>
                {eligible.filter((item) => String(item.id) !== second).map((item) => <option key={item.id} value={item.id}>{item.name} · {label(item.position)}</option>)}
            </Select>
        </Field>
        <Field error={errors?.perawat_2_id} htmlFor="perawat_2_id" label="Perawat 2">
            <Select id="perawat_2_id" value={second} disabled={disabled || !service || !first} onChange={(event) => onChange({ perawat_2_id: event.target.value })}>
                <option value="">Tanpa pendamping tambahan</option>
                {eligible.filter((item) => String(item.id) !== first).map((item) => <option key={item.id} value={item.id}>{item.name} · {label(item.position)}</option>)}
            </Select>
        </Field>
    </div>;
}
