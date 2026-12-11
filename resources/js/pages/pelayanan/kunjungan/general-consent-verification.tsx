import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { ClinicalDocumentFooter } from '@/components/clinical-document-footer';
import { QrCodePreview } from '@/components/qr-code-preview';
import { Button } from '@/components/ui/button';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { printWithFonts } from '@/lib/print-typography';
import { Head } from '@inertiajs/react';
import { Printer } from 'lucide-react';

interface ConsentData {
    decision: string;
    decisionLabel: string;
    signerName: string;
    relationshipLabel: string;
    representativeVerification?: string | null;
    recorder: string;
    recordedAt: string;
    reason?: string | null;
    textVersion: string;
    textSnapshot: string;
}

interface Props {
    valid: boolean;
    current: boolean;
    clinic: ClinicProfile;
    backUrl: string;
    visit: {
        number: string;
        patientName: string;
        medicalRecordNumber: string;
    };
    consent: ConsentData | null;
    qrDataUrl: string | null;
}

export default function GeneralConsentVerification({ valid, current, clinic, backUrl, visit, consent, qrDataUrl }: Props) {
    return (
        <>
            <Head title="Verifikasi Persetujuan Umum" />
            <div className="space-y-6 print:space-y-0">
                <div className="print:hidden">
                    <PageHeaderWithActions
                        actions={valid ? (
                            <Button onClick={() => void printWithFonts()} type="button">
                                <Printer className="size-4" />
                                Cetak bukti
                            </Button>
                        ) : undefined}
                        backHref={backUrl}
                        backLabel="Kembali ke Persetujuan Umum"
                        eyebrow="Administrasi pelayanan · Persetujuan umum"
                        subtitle={`${visit.patientName} · No. RM ${visit.medicalRecordNumber} · Kunjungan ${visit.number}`}
                        title="Bukti verifikasi persetujuan umum"
                    />
                </div>

                <article className="clinical-sheet print-preview-paper mx-auto w-full max-w-[210mm] p-6 sm:p-10 print:max-w-none print:p-0">
                    <ClinicalDocumentHeader clinic={clinic} />

                    <h1 className="mt-6 text-center text-lg font-bold uppercase tracking-tight text-neutral-950">
                        Bukti Verifikasi Persetujuan Umum
                    </h1>

                    {valid && consent ? (
                        <div className="mt-5 space-y-5">
                            <div className="space-y-1.5 text-center">
                                <span className="inline-block rounded-full border border-neutral-300 bg-neutral-50 px-3.5 py-1 text-xs font-semibold text-neutral-900">
                                    {current ? 'Catatan terverifikasi' : 'Catatan historis terverifikasi'}
                                </span>
                                {!current && (
                                    <p className="text-xs text-neutral-600">Keputusan atau versi penjelasan telah diperbarui.</p>
                                )}
                            </div>

                            <dl className="grid gap-x-6 gap-y-4 rounded-xl border border-neutral-300 p-4 text-sm sm:grid-cols-2">
                                <div className="break-inside-avoid">
                                    <dt className="text-xs font-semibold text-neutral-600">Pasien dan nomor rekam medis</dt>
                                    <dd className="mt-1 font-medium text-neutral-950 [overflow-wrap:anywhere]">{visit.patientName} · {visit.medicalRecordNumber}</dd>
                                </div>
                                <div className="break-inside-avoid">
                                    <dt className="text-xs font-semibold text-neutral-600">Keputusan</dt>
                                    <dd className="mt-1 font-medium text-neutral-950 [overflow-wrap:anywhere]">{consent.decisionLabel}</dd>
                                </div>
                                <div className="break-inside-avoid">
                                    <dt className="text-xs font-semibold text-neutral-600">Pemberi keputusan</dt>
                                    <dd className="mt-1 font-medium text-neutral-950 [overflow-wrap:anywhere]">{consent.signerName} ({consent.relationshipLabel})</dd>
                                </div>
                                <div className="break-inside-avoid">
                                    <dt className="text-xs font-semibold text-neutral-600">Petugas dan waktu pencatatan</dt>
                                    <dd className="mt-1 font-medium text-neutral-950 [overflow-wrap:anywhere]">{consent.recorder} · {consent.recordedAt}</dd>
                                </div>
                                {consent.representativeVerification && (
                                    <div className="break-inside-avoid sm:col-span-2">
                                        <dt className="text-xs font-semibold text-neutral-600">Dasar kewenangan wakil</dt>
                                        <dd className="mt-1 whitespace-pre-wrap text-neutral-900 [overflow-wrap:anywhere]">{consent.representativeVerification}</dd>
                                    </div>
                                )}
                                {consent.reason && (
                                    <div className="break-inside-avoid sm:col-span-2">
                                        <dt className="text-xs font-semibold text-neutral-600">Alasan / catatan</dt>
                                        <dd className="mt-1 whitespace-pre-wrap text-neutral-900 [overflow-wrap:anywhere]">{consent.reason}</dd>
                                    </div>
                                )}
                                <div className="sm:col-span-2">
                                    <dt className="text-xs font-semibold text-neutral-600">Penjelasan ({consent.textVersion})</dt>
                                    <dd className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-neutral-800 [overflow-wrap:anywhere]">{consent.textSnapshot}</dd>
                                </div>
                            </dl>

                            {qrDataUrl && (
                                <div className="flex break-inside-avoid items-center gap-4 border-t border-neutral-300 pt-4">
                                    <QrCodePreview
                                        alt="QR verifikasi"
                                        dialogDescription="Pindai untuk memeriksa status catatan persetujuan umum."
                                        dialogTitle="QR verifikasi persetujuan umum"
                                        imageSize={120}
                                        sizeClassName="size-28"
                                        src={qrDataUrl}
                                    />
                                    <div className="space-y-1 text-sm">
                                        <p className="font-semibold text-neutral-950">Verifikasi catatan klinik</p>
                                        <p className="text-xs leading-relaxed text-neutral-600">
                                            Pindai QR untuk memeriksa status catatan. Masuk dengan akun klinik yang berwenang.
                                        </p>
                                    </div>
                                </div>
                            )}

                            <ClinicalDocumentFooter reference={`Kunjungan pencatatan ${visit.number}`} description="Bukti ini memuat keputusan persetujuan umum yang tercatat pada kunjungan ini." />
                        </div>
                    ) : (
                        <div className="mt-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-900" role="alert">
                            Integritas catatan gagal diverifikasi. Periksa catatan melalui pengelola sistem klinik.
                        </div>
                    )}
                </article>
            </div>
        </>
    );
}
