import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { ClinicalDocumentFooter } from '@/components/clinical-document-footer';
import { Button } from '@/components/ui/button';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { printWithFonts } from '@/lib/print-typography';
import { Head } from '@inertiajs/react';
import { Printer } from 'lucide-react';

interface DirectDispensingRecord {
    number: string;
    date: string;
    patient: string;
    medicalRecordNumber: string;
    medicine: string;
    quantity: number;
    unit: string;
    instruction: string;
    recipientName: string;
    recipientRelationship: string;
    counselingNotes: string | null;
    pharmacist: string;
    source: string;
    doctor: string;
    verifiedAt: string | null;
    doctorClinicalChecked: boolean;
    doctorCounselingGiven: boolean;
}

export default function DirectDispensingPrint({
    record,
    clinic,
    backUrl,
}: {
    record: DirectDispensingRecord;
    clinic: ClinicProfile;
    backUrl: string;
}) {
    return (
        <>
            <Head title={`Bukti pemberian obat ${record.number}`} />
            <div className="space-y-6 pb-8 print:space-y-0 print:pb-0">
                <div className="print:hidden">
                    <PageHeaderWithActions
                        actions={
                            <Button onClick={() => void printWithFonts()} size="sm" type="button">
                                <Printer className="size-4" />
                                Cetak bukti
                            </Button>
                        }
                        backHref={backUrl}
                        backLabel="Kembali"
                        eyebrow="Pelayanan farmasi · Obat langsung"
                        subtitle={`${record.patient} · No. RM ${record.medicalRecordNumber} · ${record.number}`}
                        title="Cetak bukti pemberian obat langsung"
                    />
                </div>

                <article className="clinical-sheet print-preview-paper mx-auto w-full max-w-[210mm] p-6 sm:p-10 print:max-w-none print:p-0">
                    <ClinicalDocumentHeader clinic={clinic} />

                    <div className="mt-6 text-center">
                        <h1 className="text-base font-bold uppercase tracking-wide text-neutral-950">
                            Bukti Pemberian Obat Langsung
                        </h1>
                        <p className="mt-1 text-xs text-neutral-600">
                            Nomor: {record.number} · Tanggal penyerahan: {record.date}
                        </p>
                    </div>

                    <dl className="mt-6 grid gap-4 rounded-xl border border-neutral-300 p-5 sm:grid-cols-2">
                        <Info label="Nama pasien" value={`${record.patient} · No. RM ${record.medicalRecordNumber}`} />
                        <Info label="Tanggal penyerahan" value={record.date} />
                        <Info label="Penerima obat" value={record.recipientName} />
                        <Info label="Hubungan dengan pasien" value={record.recipientRelationship} />
                        <Info label="Obat diserahkan" value={record.medicine} />
                        <Info label="Jumlah" value={`${record.quantity} ${record.unit}`} />
                        <Info label="Aturan pakai" value={record.instruction} />
                        <Info label="Petugas farmasi" value={record.pharmacist} />
                        <Info label="Sumber" value={record.source} />
                        <Info label="Dokter verifikator" value={record.doctor} />
                        <Info label="Waktu verifikasi" value={record.verifiedAt ?? 'Catatan lama'} />
                    </dl>

                    {(record.doctorClinicalChecked || record.doctorCounselingGiven) && <section className="mt-5 rounded-xl border border-neutral-300 p-4 text-sm">
                        <h2 className="font-semibold">Pemeriksaan klinis dokter</h2>
                        {record.doctorClinicalChecked && <p>✓ Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa.</p>}
                        {record.doctorCounselingGiven && <p>✓ Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan.</p>}
                    </section>}

                    {record.counselingNotes && (
                        <section className="mt-5 rounded-xl border border-neutral-300 p-4">
                            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-600">
                                Catatan konseling dan pemahaman penerima
                            </h2>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-900">
                                {record.counselingNotes}
                            </p>
                        </section>
                    )}

                    <p className="mt-8 border-t border-neutral-300 pt-4 text-center text-xs leading-relaxed text-neutral-600">
                        {record.doctorClinicalChecked && record.doctorCounselingGiven
                            ? 'Pengeluaran obat langsung telah diverifikasi secara medis oleh dokter sebelum penyerahan oleh apoteker.'
                            : 'Bukti ini berasal dari catatan lama; data verifikasi dokter tidak tersedia pada catatan tersebut.'}
                    </p>
                    <ClinicalDocumentFooter reference={record.number} description="Bukti ini memuat penyerahan obat langsung yang tercatat pada pelayanan farmasi." />
                </article>
            </div>
            <style>{'@media print { body { background: white !important; } @page { margin: 16mm; } }'}</style>
        </>
    );
}

function Info({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-600">{label}</dt>
            <dd className="mt-1 text-sm font-medium text-neutral-950">{value}</dd>
        </div>
    );
}
