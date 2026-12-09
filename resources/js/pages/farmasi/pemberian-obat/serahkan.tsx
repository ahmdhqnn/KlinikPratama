import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Head, Link, useForm } from '@inertiajs/react';
import { type FormEvent } from 'react';

interface RecordData {
    id: number; number: string; patient: string; medicalRecordNumber: string; allergies: string | null;
    medicine: string; quantity: number; unit: string; instruction: string; source: string;
    doctor: string; verifiedAt: string | null; doctorClinicalChecked: boolean; doctorCounselingGiven: boolean;
    doctorNotes: string | null; adjustedFrom: { jumlah: number; aturan_pakai: string } | null;
}
type Check = 'administrative_review' | 'pharmaceutical_review' | 'clinical_review' | 'recipient_verified' | 'counseling_completed';
interface Data extends Record<Check, boolean> { recipient_name: string; recipient_relationship: string; counseling_notes: string; status?: string; obat_id?: string }
const checks: [Check, string][] = [
    ['administrative_review', 'Identitas pasien dan permintaan telah diperiksa'],
    ['pharmaceutical_review', 'Bentuk, kekuatan, jumlah dan aturan pakai telah diperiksa'],
    ['clinical_review', 'Indikasi, dosis, alergi, interaksi dan kontraindikasi telah ditelaah'],
    ['recipient_verified', 'Identitas penerima telah diperiksa'],
    ['counseling_completed', 'Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan'],
];

export default function Handover({ record }: { record: RecordData }) {
    const form = useForm<Data>({ administrative_review: false, pharmaceutical_review: false, clinical_review: false, recipient_verified: false, counseling_completed: false, recipient_name: record.patient, recipient_relationship: 'Pasien sendiri', counseling_notes: '' });
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(`/farmasi/pemberian-obat/${record.id}/serahkan`, { preserveScroll: 'errors' });
    }
    return <><Head title={`Serahkan obat ${record.number}`} /><div className="space-y-6">
        <header><Link className="text-sm text-neutral-600 underline" href="/farmasi/pemberian-obat">Kembali ke obat langsung</Link><h1 className="mt-2 text-2xl font-semibold">Siapkan &amp; Serahkan</h1><p className="text-sm text-neutral-600">{record.number} · {record.source}</p></header>
        <Card><CardHeader><CardTitle>Verifikasi dokter</CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p><strong>{record.doctor}</strong> · {record.verifiedAt}</p><p className="text-emerald-700">✓ Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa</p><p className="text-emerald-700">✓ Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan</p>{record.doctorNotes && <p className="whitespace-pre-wrap">Catatan: {record.doctorNotes}</p>}{record.adjustedFrom && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Dokter menyesuaikan dari {record.adjustedFrom.jumlah} {record.unit} · {record.adjustedFrom.aturan_pakai} menjadi {record.quantity} {record.unit} · {record.instruction}.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Pasien dan obat</CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p>{record.patient} · No. RM {record.medicalRecordNumber}</p><p><strong>Riwayat alergi:</strong> {record.allergies || 'Belum ada informasi alergi. Periksa kembali sebelum menyerahkan.'}</p><p><strong>Obat:</strong> {record.medicine} · {record.quantity} {record.unit}</p><p><strong>Aturan pakai:</strong> {record.instruction}</p></CardContent></Card>
        <Card><CardHeader><CardTitle>Telaah dan penyerahan apoteker</CardTitle></CardHeader><CardContent><form className="space-y-5" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2"><Field error={form.errors.recipient_name} htmlFor="recipient-name" label="Nama penerima"><Input id="recipient-name" onChange={(event) => form.setData('recipient_name', event.target.value)} value={form.data.recipient_name} /></Field><Field error={form.errors.recipient_relationship} htmlFor="recipient-relationship" label="Hubungan dengan pasien"><Input id="recipient-relationship" onChange={(event) => form.setData('recipient_relationship', event.target.value)} value={form.data.recipient_relationship} /></Field></div>
            <div className="space-y-3">{checks.map(([key, label]) => <div key={key}><label className="flex items-start gap-2 text-sm" htmlFor={key}><Checkbox checked={form.data[key]} id={key} onCheckedChange={(checked) => form.setData(key, checked === true)} /><span>{label}</span></label>{form.errors[key] && <p className="text-xs text-red-600">{form.errors[key]}</p>}</div>)}</div>
            <Field error={form.errors.counseling_notes} htmlFor="counseling-notes" label="Catatan konseling dan pemahaman penerima" required><Textarea id="counseling-notes" maxLength={2000} minLength={10} onChange={(event) => form.setData('counseling_notes', event.target.value)} required value={form.data.counseling_notes} /></Field>
            {form.errors.status && <p role="alert" className="text-sm text-red-600">{form.errors.status}</p>}{form.errors.obat_id && <p role="alert" className="text-sm text-red-600">{form.errors.obat_id}</p>}
            <Button disabled={form.processing} type="submit">{form.processing ? 'Memproses…' : 'Konfirmasi Penyerahan & Potong Stok'}</Button>
        </form></CardContent></Card>
    </div></>;
}
