import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function FilePreview({ url, title }: { url: string; title: string }) {
    const [file, setFile] = useState<{ url: string; mime: string } | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();
        let objectUrl: string | null = null;
        setFile(null);
        setError('');
        void fetch(`${url}${url.includes('?') ? '&' : '?'}preview=1`, { credentials: 'same-origin', signal: controller.signal, headers: { Accept: 'application/pdf,image/*' } })
            .then(async (response) => {
                if (!response.ok) throw new Error(response.status === 409 ? 'Integritas berkas tidak cocok (SHA-256). Hubungi petugas untuk memeriksa arsip asli.' : response.status === 403 || response.status === 404 ? 'Berkas tidak tersedia atau Anda tidak memiliki akses.' : 'Berkas belum dapat dimuat. Coba kembali.');
                const blob = await response.blob();
                if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('Format berkas tidak dapat dipratinjau atau sesi Anda telah berakhir.');
                if (controller.signal.aborted) return;
                objectUrl = URL.createObjectURL(blob);
                setFile({ url: objectUrl, mime: blob.type });
            })
            .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
        return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
    }, [url]);
    if (error) return <p className="p-4 text-sm text-red-700" role="alert">{error}</p>;
    if (!file) return <p className="p-4 text-sm text-neutral-600" role="status">Memuat pratinjau…</p>;
    return file.mime === 'application/pdf' ? <iframe className="h-[65vh] w-full" src={file.url} title={`Pratinjau ${title}`} /> : <img className="mx-auto max-h-[65vh] max-w-full object-contain" src={file.url} alt={title} />;
}

export function FilePreviewButton({ url, title = 'Bukti dokumen' }: { url: string; title?: string }) {
    const [open, setOpen] = useState(false);
    return <><Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>Pratinjau</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="sm:max-w-4xl"><DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>{open && <FilePreview url={url} title={title} />}</DialogContent></Dialog></>;
}
