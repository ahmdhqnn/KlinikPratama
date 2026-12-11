import { useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';

interface Option { value: string; label: string; keywords?: string; disabled?: boolean; }
interface Props { id?: string; value: string; options: Option[]; onChange: (value: string) => void; placeholder?: string; required?: boolean; disabled?: boolean; }

export function SearchSelect({ id, value, options, onChange, placeholder = 'Cari dan pilih', required, disabled }: Props) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(-1);
    const list = useRef<HTMLDivElement>(null);
    const selected = options.find((option) => option.value === value);
    const matches = options.filter((option) => `${option.label} ${option.keywords ?? ''}`.toLocaleLowerCase('id').includes(query.trim().toLocaleLowerCase('id')));
    useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);
    function choose(option: Option) { if (!option.disabled) { onChange(option.value); setOpen(false); setQuery(''); setActive(-1); } }
    return <div className="relative min-w-0" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(''); setActive(-1); } }}>
        <Input id={inputId} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${inputId}-options`} aria-activedescendant={open && active >= 0 ? `${inputId}-option-${active}` : undefined} autoComplete="off" disabled={disabled} required={required} placeholder={placeholder} value={open ? query : selected?.label ?? ''}
            onFocus={() => { setOpen(true); setActive(-1); }} onClick={() => setOpen(true)}
            onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(-1); }}
            onKeyDown={(event) => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); setQuery(''); }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive((index) => Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))); }
                if (event.key === 'Enter' && open) { event.preventDefault(); if (matches[active]) choose(matches[active]); }
            }} />
        {open && !disabled && <div id={`${inputId}-options`} ref={list} role="listbox" aria-label="Hasil pencarian" className="absolute z-[100] mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-neutral-200 bg-surface p-1 shadow-lg">
            {matches.length ? matches.map((option, index) => <div key={option.value} id={`${inputId}-option-${index}`} role="option" aria-selected={index === active} aria-disabled={option.disabled || undefined} className={`cursor-pointer rounded-md px-3 py-2 text-sm ${index === active ? 'bg-neutral-100' : 'hover:bg-neutral-50'} ${option.disabled ? 'opacity-50' : ''}`} onMouseDown={(event) => event.preventDefault()} onMouseMove={() => setActive(index)} onClick={() => choose(option)}>{option.label}</div>) : <p className="p-3 text-sm text-neutral-500" role="status">Tidak ada hasil yang sesuai.</p>}
        </div>}
    </div>;
}
