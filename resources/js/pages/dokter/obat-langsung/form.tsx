import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { useMemo, type FormEvent } from 'react';

interface Patient { id: number; name: string; medicalRecordNumber: string; allergies: string | null }
interface Medicine { id: number; name: string; unit: string; stock: number }

export default function DoctorDirectMedicineForm({ patients, medicines, search, selectedPatientId }: { patients: Patient[]; medicines: Medicine[]; search: string; selectedPatientId: number | null }) {
    const form = useForm({ pasien_id: selectedPatientId ? String(selectedPatientId) : '', obat_id: '', jumlah: '1', aturan_pakai: '', doctor_notes: '', doctor_clinical_checked: false, doctor_counseling_given: false });
    const patient = useMemo(() => patients.find((item) => String(item.id) === form.data.pasien_id), [patients, form.data.pasien_id]);
    const medicine = useMemo(() => medicines.find((item) => String(item.id) === form.data.obat_id), [medicines, form.data.obat_id]);
    const submit = (event: FormEvent) => { event.preventDefault(); form.post('/dokter/obat-langsung'); };
    const searchPatients = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const value = new FormData(event.currentTarget).get('search'); router.get('/dokter/obat-langsung/baru', { search: String(value ?? ''), ...(form.data.pasien_id ? { pasien_id: form.data.pasien_id } : {}) }, { preserveState: true }); };
    return <><Head title="Rekomendasikan obat langsung" /><div className="space-y-6">
        <div><Link className="text-sm text-neutral-600 underline-offset-4 hover:underline" href="/dokter/obat-langsung">← Obat langsung</Link><h2 className="mt-2 text-2xl font-semibold tracking-tight">Rekomendasikan obat langsung</h2><p className="text-sm text-neutral-500">Rekomendasi menunggu penyerahan oleh apoteker.</p></div>
        <Card><CardHeader><CardTitle>Pilih pasien</CardTitle></CardHeader><CardContent className="space-y-4">
            <form className="flex flex-wrap items-end gap-3" onSubmit={searchPatients}><Field htmlFor="direct-patient-search" label="Cari nama, No. RM, atau NIK"><Input defaultValue={search} id="direct-patient-search" name="search" /></Field><Button type="submit" variant="secondary">Cari pasien</Button></form>
            <Field error={form.errors.pasien_id} htmlFor="direct-patient" label="Pasien" required><Select id="direct-patient" onChange={(event) => form.setData('pasien_id', event.target.value)} value={form.data.pasien_id}><option value="">Pilih pasien</option>{patients.map((item) => <option key={item.id} value={item.id}>{item.medicalRecordNumber} · {item.name}</option>)}</Select></Field>
            {patient && <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-700"><strong>Riwayat alergi:</strong> {patient.allergies || 'Belum ada informasi alergi. Pastikan kembali kepada pasien.'}</p>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Obat dan verifikasi klinis</CardTitle></CardHeader><CardContent><form className="space-y-4" onSubmit={submit}>
            <div className="grid gap-4 md:grid-cols-2"><Field error={form.errors.obat_id} htmlFor="direct-medicine" label="Obat dari depo poli" required><Select id="direct-medicine" onChange={(event) => form.setData('obat_id', event.target.value)} value={form.data.obat_id}><option value="">Pilih obat</option>{medicines.map((item) => <option disabled={item.stock < 1} key={item.id} value={item.id}>{item.name} · stok {item.stock} {item.unit}</option>)}</Select></Field><Field error={form.errors.jumlah} htmlFor="direct-quantity" label="Jumlah" required><Input id="direct-quantity" max={medicine ? Math.floor(medicine.stock) : undefined} min="1" onChange={(event) => form.setData('jumlah', event.target.value)} type="number" value={form.data.jumlah} /></Field></div>
            <Field error={form.errors.aturan_pakai} htmlFor="direct-instruction" label="Aturan pakai" required><Input id="direct-instruction" maxLength={255} onChange={(event) => form.setData('aturan_pakai', event.target.value)} value={form.data.aturan_pakai} /></Field>
            <Field error={form.errors.doctor_notes} htmlFor="direct-notes" label="Catatan klinis dokter"><Textarea id="direct-notes" maxLength={2000} onChange={(event) => form.setData('doctor_notes', event.target.value)} value={form.data.doctor_notes} /></Field>
            <label className="flex gap-2 text-sm"><input checked={form.data.doctor_clinical_checked} onChange={(event) => form.setData('doctor_clinical_checked', event.target.checked)} type="checkbox" />Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa</label>{form.errors.doctor_clinical_checked && <p className="text-sm text-red-600">{form.errors.doctor_clinical_checked}</p>}
            <label className="flex gap-2 text-sm"><input checked={form.data.doctor_counseling_given} onChange={(event) => form.setData('doctor_counseling_given', event.target.checked)} type="checkbox" />Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan</label>{form.errors.doctor_counseling_given && <p className="text-sm text-red-600">{form.errors.doctor_counseling_given}</p>}
            <div className="flex justify-end border-t border-neutral-100 pt-4"><Button disabled={form.processing || !patient || !medicine || medicine.stock < 1 || !form.data.doctor_clinical_checked || !form.data.doctor_counseling_given} type="submit">Kirim rekomendasi</Button></div>
        </form></CardContent></Card>
    </div></>;
}
