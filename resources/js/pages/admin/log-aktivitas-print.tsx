import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { ClinicalDocumentFooter } from '@/components/clinical-document-footer';
import { Button } from '@/components/ui/button';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { printWithFonts } from '@/lib/print-typography';
import { Head } from '@inertiajs/react';
import { Printer } from 'lucide-react';

interface AuditPrintEvent {
    id: number;
    occurredAt: string;
    activity: string;
    actorName: string;
    actorRole: string;
    outcome: string;
    ipAddress: string;
    visitNumber: string;
}

interface Props {
    clinic: ClinicProfile;
    printedAt: string;
    backUrl: string;
    events: AuditPrintEvent[];
}

export default function ActivityLogPrint({ clinic, printedAt, backUrl, events }: Props) {
    return (
        <>
            <Head title="Cetak log aktivitas" />
            <style>{`
                @media print {
                    @page { size: A4 landscape; margin: 12mm; }
                    html, body { background: #ffffff !important; }
                }
            `}</style>
            <div className="space-y-6 print:space-y-0">
                <div className="print:hidden">
                    <PageHeaderWithActions
                        actions={
                            <Button onClick={() => void printWithFonts()} type="button">
                                <Printer className="size-4" />
                                Cetak / Simpan PDF
                            </Button>
                        }
                        backHref={backUrl}
                        backLabel="Kembali ke log aktivitas"
                        eyebrow="Administrasi dan akuntabilitas · Log aktivitas"
                        subtitle={`Disiapkan ${printedAt} WIB · ${events.length.toLocaleString('id-ID')} kegiatan sesuai filter`}
                        title="Cetak log aktivitas klinik"
                    />
                </div>

                <article className="print-preview-paper mx-auto w-full max-w-[297mm] p-6 sm:p-10 print:max-w-none print:p-0">
                    <ClinicalDocumentHeader clinic={clinic} />

                    <div className="mt-5 text-center">
                        <h1 className="text-lg font-bold uppercase tracking-tight text-neutral-950">Log Aktivitas Klinik</h1>
                        <p className="mt-1 text-xs text-neutral-600">
                            Disiapkan {printedAt} WIB · {events.length.toLocaleString('id-ID')} kegiatan. Permintaan cetak dicatat; keberhasilan printer tidak dapat diverifikasi aplikasi.
                        </p>
                    </div>

                    <div className="mt-5 overflow-x-auto print:overflow-visible">
                        <table className="w-full table-fixed border-collapse text-xs">
                            <colgroup>
                                <col className="w-[16%]" />
                                <col className="w-[24%]" />
                                <col className="w-[22%]" />
                                <col className="w-[12%]" />
                                <col className="w-[12%]" />
                                <col className="w-[14%]" />
                            </colgroup>
                            <thead className="table-header-group">
                                <tr>
                                    <th className="border border-neutral-400 bg-neutral-100 px-2.5 py-2 text-left font-bold text-neutral-900">Waktu</th>
                                    <th className="border border-neutral-400 bg-neutral-100 px-2.5 py-2 text-left font-bold text-neutral-900">Kegiatan</th>
                                    <th className="border border-neutral-400 bg-neutral-100 px-2.5 py-2 text-left font-bold text-neutral-900">Operator / peran</th>
                                    <th className="border border-neutral-400 bg-neutral-100 px-2.5 py-2 text-left font-bold text-neutral-900">Hasil</th>
                                    <th className="border border-neutral-400 bg-neutral-100 px-2.5 py-2 text-left font-bold text-neutral-900">IP</th>
                                    <th className="border border-neutral-400 bg-neutral-100 px-2.5 py-2 text-left font-bold text-neutral-900">No. kunjungan</th>
                                </tr>
                            </thead>
                            <tbody>
                                {events.length > 0 ? events.map((event) => (
                                    <tr className="break-inside-avoid" key={event.id}>
                                        <td className="border border-neutral-300 px-2.5 py-2 align-top font-sans tabular-nums text-neutral-900 [overflow-wrap:anywhere]">{event.occurredAt}</td>
                                        <td className="border border-neutral-300 px-2.5 py-2 align-top font-medium text-neutral-900 [overflow-wrap:anywhere]">{event.activity}</td>
                                        <td className="border border-neutral-300 px-2.5 py-2 align-top text-neutral-900 [overflow-wrap:anywhere]">
                                            <span className="block font-medium">{event.actorName}</span>
                                            <span className="block text-[11px] text-neutral-600">{event.actorRole}</span>
                                        </td>
                                        <td className="border border-neutral-300 px-2.5 py-2 align-top text-neutral-900 [overflow-wrap:anywhere]">{event.outcome}</td>
                                        <td className="border border-neutral-300 px-2.5 py-2 align-top font-sans tabular-nums text-neutral-800 [overflow-wrap:anywhere]">{event.ipAddress}</td>
                                        <td className="border border-neutral-300 px-2.5 py-2 align-top font-sans tabular-nums text-neutral-800 [overflow-wrap:anywhere]">{event.visitNumber}</td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td className="border border-neutral-300 px-3 py-6 text-center text-neutral-600" colSpan={6}>
                                            Tidak ada kegiatan pada filter ini.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    <ClinicalDocumentFooter reference="Log aktivitas klinik" printedAt={printedAt} confidential={false} description="Salinan kegiatan sesuai filter yang dipilih; permintaan cetak dicatat dalam log." />
                </article>
            </div>
        </>
    );
}
