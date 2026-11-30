import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { printWithFonts } from '@/lib/print-typography';
import { handleBackNavigation } from '@/lib/navigation';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Record { number: string; date: string; patient: string; medicalRecordNumber: string; medicine: string; quantity: number; unit: string; instruction: string; basis: string; notes: string | null; pharmacist: string }

export default function DirectDispensingPrint({ record, clinic, backUrl }: { record: Record; clinic: ClinicProfile; backUrl: string }) {
    return <><Head title={`Bukti pemberian obat ${record.number}`} /><div className="mx-auto w-full max-w-[210mm] space-y-4 print:max-w-none">
        <div className="flex flex-wrap justify-between gap-3 print:hidden"><Button asChild variant="secondary"><Link href={backUrl} onClick={(event) => handleBackNavigation(event, backUrl)}><ArrowLeft className="size-4" />Kembali</Link></Button><Button type="button" onClick={() => void printWithFonts()}><Printer className="size-4" />Cetak bukti</Button></div>
        <Card className="print-preview-paper"><CardHeader className="border-b border-neutral-100 text-center"><ClinicalDocumentHeader clinic={clinic} /><CardTitle>Bukti pemberian obat langsung</CardTitle><CardDescription>{record.number}</CardDescription></CardHeader><CardContent className="space-y-6 p-6 sm:p-8">
            <div className="grid gap-4 sm:grid-cols-2"><Info label="Tanggal penyerahan" value={record.date} /><Info label="Pasien" value={`${record.patient} · ${record.medicalRecordNumber}`} /><Info label="Obat" value={record.medicine} /><Info label="Jumlah" value={`${record.quantity} ${record.unit}`} /><Info label="Aturan pakai" value={record.instruction} /><Info label="Petugas farmasi" value={record.pharmacist} /></div>
            <div className="rounded-xl border border-neutral-200 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Alasan pemberian langsung</p><p className="mt-2 whitespace-pre-wrap text-sm">{record.basis}</p></div>
            {record.notes && <div className="rounded-xl border border-neutral-200 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Catatan tambahan</p><p className="mt-2 whitespace-pre-wrap text-sm">{record.notes}</p></div>}
            <p className="text-center text-xs text-neutral-500">Catatan pemberian obat langsung ini tidak menggantikan pemeriksaan dokter dan tersimpan terpisah dari resep kunjungan.</p>
        </CardContent></Card>
    </div><style>{'@media print { body { background: white !important; } @page { margin: 16mm; } }'}</style></>;
}

function Info({ label, value }: { label: string; value: string }) {
    return <div><p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">{label}</p><p className="mt-1 text-sm font-medium text-neutral-950">{value}</p></div>;
}

