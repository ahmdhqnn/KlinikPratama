import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function MedicineQuantity({ id, value, onChange, unit, quantities = [], disabled, maximum }: { id: string; value: string; onChange: (value: string) => void; unit?: string | null; quantities?: number[]; disabled?: boolean; maximum?: number }) {
    return <div className="space-y-2">
        <Input id={id} type="number" required min="1" step="1" max={maximum} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} />
        {quantities.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Pilihan jumlah obat">{quantities.map((quantity) => <Button key={quantity} type="button" size="sm" variant="secondary" aria-pressed={Number(value) === quantity} disabled={disabled || (maximum !== undefined && quantity > maximum)} onClick={() => onChange(String(quantity))}>{quantity} {unit}</Button>)}</div>}
    </div>;
}
