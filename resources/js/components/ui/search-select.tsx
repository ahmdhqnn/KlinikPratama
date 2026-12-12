import * as Popover from '@radix-ui/react-popover';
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
    return <Popover.Root open={open && !disabled} onOpenChange={(value) => { setOpen(value); if (!value) { setQuery(''); setActive(-1); } }}><Popover.Anchor asChild><div className="relative min-w-0">
        <Input id={inputId} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${inputId}-options`} aria-activedescendant={open && active >= 0 ? `${inputId}-option-${active}` : undefined} autoComplete="off" disabled={disabled} required={required} placeholder={placeholder} value={open ? query : selected?.label ?? ''}
            onFocus={() => { setOpen(true); setActive(-1); }} onClick={() => setOpen(true)}
            onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(-1); }}
            onKeyDown={(event) => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); setQuery(''); }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive((index) => Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))); }
                if (event.key === 'Enter' && open) { event.preventDefault(); if (matches[active]) choose(matches[active]); }
            }} />
        </div></Popover.Anchor>
        {open && !disabled && <Popover.Portal><Popover.Content side="bottom" align="start" sideOffset={6} collisionPadding={16} onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()} onInteractOutside={event => { if ((event.target as HTMLElement)?.id === inputId) event.preventDefault(); }} id={`${inputId}-options`} ref={list} role="listbox" aria-label="Hasil pencarian" className="z-[100] max-h-[min(20rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] min-w-0 overflow-y-auto overscroll-contain rounded-lg border border-neutral-200 bg-surface p-1 shadow-lg outline-none">
            {matches.length ? matches.map((option, index) => <div key={option.value} id={`${inputId}-option-${index}`} role="option" aria-selected={index === active} aria-disabled={option.disabled || undefined} className={`cursor-pointer rounded-md px-3 py-2 text-sm ${index === active ? 'bg-neutral-100 text-neutral-950' : 'text-neutral-700 hover:bg-neutral-50'} ${option.disabled ? 'opacity-50' : ''}`} onMouseDown={(event) => event.preventDefault()} onMouseMove={() => setActive(index)} onClick={() => choose(option)}>{option.label}</div>) : <p className="p-3 text-sm text-neutral-500" role="status">Tidak ada hasil yang sesuai.</p>}
        </Popover.Content></Popover.Portal>}
    </Popover.Root>;
}
