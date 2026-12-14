import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { Button } from '@/components/ui/button';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { printWithFonts } from '@/lib/print-typography';
import { Head } from '@inertiajs/react';
import { Printer } from 'lucide-react';

interface Ticket {
    isReservation: boolean;
    queueNumber: number;
    visitNumber: string;
    date: string;
    estimatedArrivalTime?: string | null;
    patient: string;
    medicalRecordNumber: string;
    clinic: string;
    serviceName?: string;
    doctor: string;
}

export default function QueueTicket({
    ticket,
    clinic,
    backUrl,
}: {
    ticket: Ticket;
    clinic: ClinicProfile;
    backUrl: string;
}) {
    const heading = ticket.isReservation ? 'Bukti reservasi kunjungan' : 'Tiket antrean kunjungan';

    return (
        <>
            <Head title={`Tiket Kunjungan ${ticket.visitNumber}`} />
            <div className="space-y-6 pb-8 print:space-y-0 print:pb-0">
                <div className="print:hidden">
                    <PageHeaderWithActions
                        actions={
                            <Button onClick={() => void printWithFonts()} size="sm" type="button">
                                <Printer className="size-4" />
                                Cetak tiket
                            </Button>
                        }
                        backHref={backUrl}
                        backLabel="Kembali"
                        eyebrow={`Pelayanan pendaftaran · ${ticket.clinic}`}
                        subtitle={`${ticket.patient} · No. RM ${ticket.medicalRecordNumber} · ${ticket.visitNumber}`}
                        title={`Cetak ${heading.toLowerCase()}`}
                    />
                </div>

                <article className="clinical-sheet print-preview-paper mx-auto w-full max-w-[210mm] min-h-[250mm] p-6 sm:p-10 print:min-h-0 print:p-0">
                    <div className="queue-ticket mx-auto w-full max-w-[80mm]">
                    <ClinicalDocumentHeader clinic={clinic} />
                    <section className="py-5 text-center">
                        <h1 className="text-sm font-semibold uppercase tracking-wide text-neutral-950">{heading}</h1>
                        <p className="mt-4 text-xs text-neutral-500">Nomor antrean · {ticket.clinic}</p>
                        <p className="mt-1 font-sans text-6xl leading-none font-bold tracking-tight tabular-nums text-neutral-950">
                            {String(ticket.queueNumber).padStart(3, '0')}
                        </p>
                        <p className="mt-4 font-sans text-xs tabular-nums text-neutral-600">{ticket.visitNumber}</p>
                    </section>
                    <dl className="divide-y divide-neutral-200 border-y border-neutral-200">
                        <TicketField label="Tanggal kunjungan" value={ticket.date} />
                        {ticket.estimatedArrivalTime && <TicketField label="Perkiraan kedatangan" value={ticket.estimatedArrivalTime} />}
                        <TicketField label="Nama pasien" value={ticket.patient} />
                        <TicketField label="No. rekam medis" value={ticket.medicalRecordNumber} />
                        <TicketField label="Poliklinik" value={ticket.clinic} />
                        <TicketField label="Jenis layanan" value={ticket.serviceName ?? 'Belum diisi'} />
                        <TicketField label="Dokter" value={ticket.doctor} />
                    </dl>
                    <footer className="mt-4 space-y-2 text-xs leading-relaxed text-neutral-600">
                        <p>
                            {ticket.isReservation
                                ? 'Datang sesuai tanggal reservasi dan konfirmasikan kehadiran kepada petugas pendaftaran.'
                                : 'Tunjukkan tiket ini kepada petugas dan tunggu panggilan pengkajian awal.'}
                        </p>
                        <p>Bawa kartu identitas dan dokumen pemeriksaan sebelumnya. Urutan pelayanan mengikuti penilaian kondisi pasien oleh petugas.</p>
                    </footer>
                    </div>
                </article>
            </div>
        </>
    );
}

function TicketField({ label, value }: { label: string; value: string }) {
    return (
        <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-2.5 text-sm">
            <dt className="text-neutral-500">{label}</dt>
            <dd className="break-words font-medium text-neutral-950">{value}</dd>
        </div>
    );
}
