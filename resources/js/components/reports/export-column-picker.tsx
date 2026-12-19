import { buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChevronDown, Columns3 } from 'lucide-react';

export interface ExportColumn {
    key: string;
    label: string;
}

export function exportUrlWithColumns(url: string, selected: string[]): string {
    const [path, query = ''] = url.split('?');
    const params = new URLSearchParams(query);
    params.delete('kolom[]');
    selected.forEach((key) => params.append('kolom[]', key));
    return `${path}?${params.toString()}`;
}

export function ExportColumnPicker({ columns, selected, onChange, compact, featured }: {
    columns: ExportColumn[];
    selected: string[];
    onChange: (value: string[]) => void;
    compact?: string[];
    featured?: string[];
}) {
    if (!columns?.length) return null;
    const coreColumns = featured ? columns.filter((column) => featured.includes(column.key)) : columns;
    const otherColumns = featured ? columns.filter((column) => !featured.includes(column.key)) : [];

    const choices = (items: ExportColumn[]) => items.map((column) => <label className="flex items-center gap-2 text-sm text-neutral-700" key={column.key}>
        <Checkbox checked={selected.includes(column.key)} onCheckedChange={(checked) => {
            if (checked) onChange(columns.map((item) => item.key).filter((key) => key === column.key || selected.includes(key)));
            else if (selected.length > 1) onChange(selected.filter((key) => key !== column.key));
        }} />
        {column.label}
    </label>);

    return <details className="group relative">
        <summary className={buttonVariants({ variant: 'secondary', className: 'cursor-pointer list-none [&::-webkit-details-marker]:hidden' })}><Columns3 aria-hidden="true" className="size-4" />Kolom dalam file Excel<span className="text-xs font-normal">({selected.length})</span><ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" /></summary>
        <div className="absolute right-0 top-full z-30 mt-2 max-h-[min(28rem,70vh)] w-[min(22rem,calc(100vw-3rem))] overflow-y-auto rounded-xl border border-neutral-200 bg-surface p-4 shadow-xl">
            <div className="flex flex-wrap gap-2">
                {compact && <button className="rounded-lg border border-neutral-200 px-3 py-1 text-xs hover:bg-neutral-50" onClick={() => onChange(compact)} type="button">Nama dan jumlah</button>}
                {featured && <button className="rounded-lg border border-neutral-200 px-3 py-1 text-xs hover:bg-neutral-50" onClick={() => onChange(coreColumns.map((column) => column.key))} type="button">Kolom inti</button>}
                <button className="rounded-lg border border-neutral-200 px-3 py-1 text-xs hover:bg-neutral-50" onClick={() => onChange(columns.map((column) => column.key))} type="button">Semua kolom</button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">{choices(coreColumns)}</div>
            {otherColumns.length > 0 && <details className="mt-4 border-t border-neutral-200 pt-3">
                <summary className="cursor-pointer text-sm font-medium text-neutral-700">Kolom klinis lainnya ({otherColumns.length})</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">{choices(otherColumns)}</div>
            </details>}
            <p className="mt-3 text-xs text-neutral-500">Pilihan kolom berlaku untuk unduhan berikutnya. Minimal satu kolom.</p>
        </div>
    </details>;
}
