import { fieldControlInvalidClassName, useFieldControl } from '@/components/ui/field';
import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Input({ className, type = 'text', ...props }: InputHTMLAttributes<HTMLInputElement>) {
    const accessibility = useFieldControl(props);
    const [visible, setVisible] = useState(false);
    const passwordControl = type === 'password' && !('data-password-toggle' in props);
    useEffect(() => { if (!props.value || props.disabled) setVisible(false); }, [props.value, props.disabled]);
    const input = (
        <input
            type={passwordControl && visible ? 'text' : type}
            className={cn(
                'clinic-canvas-control flex h-10 min-w-0 w-full rounded-lg border border-neutral-200 bg-surface px-3.5 py-2 text-sm text-neutral-950 outline-none transition placeholder:text-neutral-500 focus-visible:border-neutral-500 focus-visible:ring-4 focus-visible:ring-neutral-500/10 disabled:cursor-not-allowed disabled:opacity-50',
                fieldControlInvalidClassName,
                passwordControl && 'pr-12', className,
            )}
            {...props}
            placeholder={props.placeholder ?? (['text', 'email', 'tel', 'url', 'search', 'number', 'password'].includes(type) && !props.readOnly ? (type === 'number' ? 'Masukkan angka' : type === 'search' ? 'Cari data' : type === 'password' ? 'Masukkan kata sandi' : type === 'email' ? 'Contoh: nama@instansi.go.id' : 'Masukkan ' + (props['aria-label']?.toLocaleLowerCase('id-ID') ?? 'data')) : undefined)}
            {...accessibility}
        />
    );
    if (!passwordControl) return input;
    return <span className="relative block min-w-0 w-full" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setVisible(false); }}>
        {input}
        <button type="button" className="absolute right-1 top-1 flex size-8 items-center justify-center rounded-md text-neutral-500 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 disabled:opacity-50" disabled={props.disabled} aria-label={visible ? 'Sembunyikan kata sandi atau PIN' : 'Tampilkan kata sandi atau PIN'} aria-pressed={visible} aria-controls={props.id} onMouseDown={(event) => event.preventDefault()} onClick={(event) => { (event.currentTarget.previousElementSibling as HTMLInputElement | null)?.focus(); setVisible((value) => !value); }}>
            {visible ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
    </span>;
}
