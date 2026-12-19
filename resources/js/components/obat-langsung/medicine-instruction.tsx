import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const patterns = ['1 x 1', '2 x 1', '3 x 1', '1 x 2', '2 x 2'];

export function MedicineInstruction({ id, value, onChange, unit, disabled, required, label = 'Aturan pakai' }: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    unit?: string | null;
    disabled?: boolean;
    required?: boolean;
    label?: string;
}) {
    return <div className="min-w-0 space-y-2">
        <Input aria-label={label} id={id} maxLength={255} disabled={disabled} required={required} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Pilih pola atau tulis aturan pakai lengkap" />
        <div className="flex flex-wrap gap-1.5" aria-label="Pola aturan pakai">
            {patterns.map(pattern => <Button key={pattern} type="button" size="sm" variant="secondary" aria-pressed={value === `${pattern}${unit ? ` ${unit}` : ''}`} disabled={disabled} onClick={() => onChange(`${pattern}${unit ? ` ${unit}` : ''}`)}>{pattern}</Button>)}
        </div>
    </div>;
}
