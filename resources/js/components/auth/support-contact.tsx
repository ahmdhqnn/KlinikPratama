import { Check, Copy, Globe, Mail, MapPin, Phone } from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Link } from '@inertiajs/react';

export interface SupportContact {
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    website: string | null;
}

export type SupportTopic = 'lupa-sandi' | 'akun-baru' | 'lainnya';

const topicLabels: Record<SupportTopic, string> = {
    'lupa-sandi': 'Lupa kata sandi',
    'akun-baru': 'Permintaan akun baru',
    lainnya: 'Kendala akses lainnya',
};

/** Details the administrator needs to verify a staff member before restoring access. */
export const supportChecklist = [
    'Nama lengkap sesuai data kepegawaian',
    'Peran dan unit kerja (mis. Perawat, Poli Umum)',
    'Email akun yang digunakan untuk masuk',
    'Kendala yang dialami dan waktu kejadian',
];

function telHref(phone: string): string {
    return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export function supportMailHref(contact: SupportContact, topic: SupportTopic, accountEmail = ''): string | null {
    if (!contact.email) return null;
    const subject = `[Bantuan Akses] ${topicLabels[topic]}`;
    const body = [
        'Halo Administrator,',
        '',
        `Saya membutuhkan bantuan akses sistem ${contact.name}.`,
        '',
        'Nama lengkap: ',
        'Peran / unit kerja: ',
        `Email akun: ${accountEmail}`,
        `Kendala: ${topicLabels[topic]}`,
        'Waktu kejadian: ',
        '',
        'Terima kasih.',
    ].join('\n');

    return `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function CopyButton({ value, label }: { value: string; label: string }) {
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!copied) return;
        const timer = window.setTimeout(() => setCopied(false), 1800);
        return () => window.clearTimeout(timer);
    }, [copied]);

    async function copy() {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
        } catch {}
    }

    return (
        <Button type="button" variant="ghost" size="icon-sm" onClick={copy} aria-label={copied ? `${label} tersalin` : `Salin ${label.toLocaleLowerCase('id-ID')}`} title={copied ? 'Tersalin' : 'Salin'} className="shrink-0">
            {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
        </Button>
    );
}

function ContactRow({ icon: Icon, label, children, copyValue }: { icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; label: string; children: ReactNode; copyValue?: string }) {
    return (
        <li className="flex items-start gap-3 px-4 py-2.5">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-700">
                <Icon aria-hidden={true} className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-neutral-500">{label}</p>
                <div className="mt-0.5 break-words text-sm font-semibold text-neutral-950">{children}</div>
            </div>
            {copyValue && <CopyButton value={copyValue} label={label} />}
        </li>
    );
}

const linkClassName = 'rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-neutral-500';

/** Official clinic contact channels; falls back to an in-person instruction when Settings are empty. */
export function SupportContactList({ contact }: { contact: SupportContact }) {
    const hasChannel = Boolean(contact.phone || contact.email || contact.address || contact.website);

    if (!hasChannel) {
        return (
            <p className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-3 text-sm leading-6 text-neutral-700">
                Kontak resmi klinik belum diatur. Temui administrator sistem secara langsung di {contact.name}.
            </p>
        );
    }

    return (
        <ul className="divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-surface">
            {contact.phone && (
                <ContactRow icon={Phone} label="Telepon" copyValue={contact.phone}>
                    <a className={linkClassName} href={telHref(contact.phone)}>{contact.phone}</a>
                </ContactRow>
            )}
            {contact.email && (
                <ContactRow icon={Mail} label="Email" copyValue={contact.email}>
                    <a className={linkClassName} href={`mailto:${contact.email}`}>{contact.email}</a>
                </ContactRow>
            )}
            {contact.address && (
                <ContactRow icon={MapPin} label="Alamat">
                    <span className="font-medium leading-6">{contact.address}</span>
                </ContactRow>
            )}
            {contact.website && (
                <ContactRow icon={Globe} label="Situs resmi">
                    <a className={linkClassName} href={contact.website} rel="noopener noreferrer" target="_blank">{contact.website.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</a>
                </ContactRow>
            )}
        </ul>
    );
}

export function SupportChecklist() {
    return (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3">
            <p className="text-sm font-semibold text-neutral-950">Siapkan data berikut</p>
            <ul className="mt-2 space-y-1.5 text-sm leading-5 text-neutral-700">
                {supportChecklist.map((item) => (
                    <li key={item} className="flex gap-2">
                        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-neutral-500" />
                        {item}
                    </li>
                ))}
            </ul>
            <p className="mt-2.5 text-xs leading-5 text-neutral-500">Jangan pernah mengirimkan kata sandi atau data pasien kepada siapa pun.</p>
        </div>
    );
}

export function AdminContactDialog({
    accountEmail,
    contact,
    onOpenChange,
    open,
    topic,
}: {
    accountEmail?: string;
    contact: SupportContact;
    onOpenChange: (open: boolean) => void;
    open: boolean;
    topic: SupportTopic;
}) {
    const mailHref = supportMailHref(contact, topic, accountEmail);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg gap-4 p-5 sm:p-6">
                <DialogHeader>
                    <DialogTitle>{topic === 'lupa-sandi' ? 'Atur ulang kata sandi' : 'Hubungi administrator'}</DialogTitle>
                    <DialogDescription>
                        {topic === 'lupa-sandi'
                            ? 'Kata sandi hanya dapat diatur ulang oleh administrator sistem. Hubungi melalui kanal resmi berikut.'
                            : 'Akun dibuat dan diaktifkan oleh administrator sistem. Hubungi melalui kanal resmi berikut.'}
                    </DialogDescription>
                </DialogHeader>
                <SupportContactList contact={contact} />
                <SupportChecklist />
                <DialogFooter className="sm:items-center sm:justify-between">
                    <Link className={`whitespace-nowrap text-center text-xs font-medium text-neutral-700 ${linkClassName}`} href="/bantuan-akses">Panduan bantuan lengkap</Link>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        {contact.phone && (
                            <Button asChild variant="secondary">
                                <a href={telHref(contact.phone)}><Phone aria-hidden="true" className="size-4" />Telepon</a>
                            </Button>
                        )}
                        {mailHref && (
                            <Button asChild>
                                <a href={mailHref}><Mail aria-hidden="true" className="size-4" />Kirim email</a>
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
