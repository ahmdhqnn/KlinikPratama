import { useState } from 'react';
import { ZoomIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface QrCodePreviewProps {
    src: string;
    alt: string;
    sizeClassName?: string;
    imageSize?: number;
    dialogTitle?: string;
    dialogDescription?: string;
    companionCode?: string | null;
}

export function QrCodePreview({
    src,
    alt,
    sizeClassName = 'size-32',
    imageSize,
    dialogTitle = 'Kode QR',
    dialogDescription = 'Pindai kode QR di bawah ini menggunakan kamera perangkat.',
    companionCode,
}: QrCodePreviewProps) {
    const [expanded, setExpanded] = useState(false);

    return (
        <>
            <div className="flex shrink-0 flex-col items-center gap-2">
                <div
                    className={cn(
                        'group relative shrink-0 cursor-zoom-in rounded-lg bg-white p-1 transition hover:ring-2 hover:ring-neutral-300 print:cursor-default print:p-0 print:hover:ring-0',
                        sizeClassName,
                    )}
                    onClick={() => setExpanded(true)}
                >
                    <img
                        alt={alt}
                        className="size-full object-contain"
                        height={imageSize}
                        src={src}
                        width={imageSize}
                    />
                    <img
                        alt=""
                        className="pointer-events-none absolute top-1/2 left-1/2 size-[12.5%] -translate-x-1/2 -translate-y-1/2 rounded-xs bg-white object-contain"
                        src="/logo_kemenpar.webp"
                    />
                </div>
                <Button
                    aria-label="Perbesar QR"
                    className="print:hidden"
                    onClick={() => setExpanded(true)}
                    size="icon"
                    title="Perbesar QR"
                    type="button"
                    variant="secondary"
                >
                    <ZoomIn aria-hidden="true" className="size-4" />
                </Button>
            </div>

            <Dialog onOpenChange={setExpanded} open={expanded}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{dialogTitle}</DialogTitle>
                        <DialogDescription>{dialogDescription}</DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col items-center gap-4 py-2">
                        <div className="relative size-72 max-w-full rounded-2xl border border-neutral-200 bg-white p-3 sm:size-80">
                            <img alt={alt} className="size-full object-contain" src={src} />
                            <img
                                alt=""
                                className="pointer-events-none absolute top-1/2 left-1/2 size-[12.5%] -translate-x-1/2 -translate-y-1/2 rounded-sm bg-white object-contain"
                                src="/logo_kemenpar.webp"
                            />
                        </div>
                        {companionCode && (
                            <div className="w-full rounded-xl bg-neutral-50 px-4 py-3 text-center">
                                <p className="text-xs font-medium text-neutral-500">Kode pendamping 6 digit</p>
                                <p className="mt-1 text-2xl font-semibold tracking-widest tabular-nums text-neutral-950">{companionCode}</p>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
