import { FilePreviewButton } from '@/components/ui/file-preview';
import ProcedureSignaturePatient, { type SnapshotData } from './procedure-signature-patient';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
import { useEffect, type FormEvent } from 'react';
import { QrCodePreview } from '@/components/qr-code-preview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { FormActionFooter } from '@/components/ui/form-action-footer';
import { confirmReason } from '@/components/ui/confirm-dialog';

const descriptions = {
    waiting: 'Menunggu pasien atau wakil membubuhkan tanda tangan.',
    signed: 'Tanda tangan diterima. Perawat yang menyaksikan dapat membuka Saksi persetujuan tindakan di dasbor perawat.',
    complete: 'Konfirmasi saksi tercatat. PDF bukti tersedia.',
    expired: 'Sesi QR sudah berakhir. Dokter dapat membuka sesi baru.',
    cancelled: 'Sesi QR dibatalkan.',
};

const statusBadges: Record<keyof typeof descriptions, { label: string; variant: 'examination' | 'warning' | 'complete' | 'cancelled' | 'secondary' }> = {
    waiting: { label: 'Menunggu pasien', variant: 'examination' },
    signed: { label: 'Menunggu saksi', variant: 'warning' },
    complete: { label: 'Selesai', variant: 'complete' },
    expired: { label: 'Kedaluwarsa', variant: 'secondary' },
    cancelled: { label: 'Dibatalkan', variant: 'cancelled' },
};

export default function ProcedureSignature({ id, procedure, decision, signer, status, patientUrl, qr, code, canWitness, canCancel, workflowUrl, evidenceUrl, nurseSnapshot = null, returnToFinalization = false, returnUrl = null }: {
    id: string; procedure: string; decision: string; signer: string; status: keyof typeof descriptions;
    patientUrl: string | null; qr: string | null; code: string | null; canWitness: boolean; canCancel: boolean;
    nurseSnapshot?: SnapshotData | null;
    backUrl?: string; workflowUrl: string; evidenceUrl: string | null;
    returnToFinalization?: boolean; returnUrl?: string | null;
}) {
    const form = useForm({ witnessed: false });
    const url = `/persetujuan-tindakan/sesi/${id}`;

    useEffect(() => {
        if (status !== 'waiting' && status !== 'signed') return;
        const interval = window.setInterval(() => {
            if (document.visibilityState === 'visible') router.reload({
                only: ['status', 'patientUrl', 'qr', 'code', 'evidenceUrl'],
                preserveErrors: true,
            });
        }, 4000);
        return () => window.clearInterval(interval);
    }, [status]);

    useEffect(() => {
        if (!canCancel || status !== 'complete' || !returnToFinalization || !returnUrl) return;
        const timeout = window.setTimeout(() => router.visit(returnUrl, { replace: true }), 900);

        return () => window.clearTimeout(timeout);
    }, [canCancel, returnToFinalization, returnUrl, status]);

    function confirm(event: FormEvent) {
        event.preventDefault();
        form.post(`${url}/saksi`, { preserveScroll: true });
    }

    return <>
        <Head title="Sesi tanda tangan tindakan" />
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-neutral-700">Dokumentasi klinis</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Sesi tanda tangan tindakan</h2>
                    <p className="mt-1 max-w-3xl text-sm text-neutral-500">{procedure} · {signer} · {{ accepted: 'Setuju', refused: 'Menolak', withdrawn: 'Mencabut' }[decision]}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="secondary">
                        <Link href={workflowUrl}>
                            <ArrowLeft className="size-4" />{canWitness ? 'Kembali ke dasbor perawat' : 'Kembali ke pemeriksaan'}
                        </Link>
                    </Button>
                </div>
            </header>
            <Card>
                <CardHeader className="border-b border-neutral-100">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <CardTitle>Status sesi tanda tangan</CardTitle>
                            <CardDescription className="mt-1" role="status">
                                {canWitness && status === 'signed' ? 'Tanda tangan diterima. Konfirmasi kesaksian Anda untuk mengarsipkan dokumen.' : descriptions[status]}
                            </CardDescription>
                        </div>
                        <Badge className="shrink-0" variant={statusBadges[status].variant}>{statusBadges[status].label}</Badge>
                    </div>
                </CardHeader>
                <CardContent className="space-y-5 p-5 sm:p-6">
                    {canCancel && status === 'complete' && returnToFinalization && <p className="text-sm text-neutral-600">Bukti persetujuan tersimpan. Dialog penyelesaian pemeriksaan akan dibuka kembali.</p>}
                    {qr && <div className="flex flex-col items-start gap-4 rounded-xl border border-neutral-200 p-4 sm:flex-row sm:items-center">
                        <QrCodePreview
                            alt="QR sesi tanda tangan pasien"
                            companionCode={code}
                            dialogDescription="Pasien atau wakil memindai QR berikut, lalu memasukkan kode pendamping 6 digit."
                            dialogTitle="QR sesi tanda tangan tindakan"
                            imageSize={160}
                            sizeClassName="size-40"
                            src={qr}
                        />
                        <div className="space-y-2 text-sm">
                            <p>Pasien memindai QR dan memasukkan kode pendamping berikut.</p>
                            <p className="text-2xl font-semibold tracking-widest tabular-nums">{code}</p>
                            {patientUrl && <><Button asChild size="sm" variant="secondary"><a href={patientUrl} target="_blank" rel="noopener noreferrer">Tanda tangan di perangkat ini</a></Button><p className="text-xs text-neutral-500">Formulir dibuka di tab baru. Setelah selesai, tutup tab tersebut untuk kembali ke sesi ini.</p></>}
                        </div>
                    </div>}
                    {canWitness && status === 'waiting' && nurseSnapshot && <ProcedureSignaturePatient snapshot={nurseSnapshot} token={null} pairUrl={null} signUrl={`${url}/perangkat-perawat`} submitted={false} nurseDevice />}
                    {canWitness && status === 'signed' && <form className="space-y-3" onSubmit={confirm}>
                        <Field htmlFor="confirm-signature-witness" label="Konfirmasi saksi" error={form.errors.witnessed}>
                            <label className="flex items-start gap-2 text-sm">
                                <Checkbox id="confirm-signature-witness" checked={form.data.witnessed} onCheckedChange={(value) => form.setData('witnessed', value === true)} />
                                <span>Saya hadir, memeriksa identitas pasien atau wakil, dan menyaksikan pengambilan keputusan serta tanda tangan.</span>
                            </label>
                        </Field>
                        <FormActionFooter className="pt-3">
                            <Button type="submit" disabled={!form.data.witnessed || form.processing}>Konfirmasi dan arsipkan PDF</Button>
                        </FormActionFooter>
                    </form>}
                    {(evidenceUrl || (canCancel && ['waiting', 'signed'].includes(status))) && <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-100 pt-4">
                        {evidenceUrl && <FilePreviewButton url={evidenceUrl} />}{evidenceUrl && <Button asChild size="sm"><a href={evidenceUrl}>Unduh bukti PDF</a></Button>}
                        {canCancel && ['waiting', 'signed'].includes(status) && <Button size="sm" variant="secondary" onClick={() => confirmReason(
                            'Jelaskan alasan membatalkan sesi ini.',
                            (reason) => router.post(`${url}/batal`, { reason }),
                            'Batalkan sesi', 'Alasan pembatalan', 10,
                        )}>Batalkan sesi</Button>}
                    </div>}
                </CardContent>
            </Card>
        </div>
    </>;
}
