import { SearchSelect } from '@/components/ui/search-select';
import { MedicineQuantity } from '@/components/obat-langsung/medicine-quantity';
import { DirectMedicinePatientPicker, type DirectMedicinePatient } from '@/components/obat-langsung/direct-medicine-patient-picker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormActionFooter } from '@/components/ui/form-action-footer';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Textarea } from '@/components/ui/textarea';
import { Head, useForm } from '@inertiajs/react';
import { AlertTriangle, ClipboardCheck, Pill } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';

interface Medicine {
    quantityChoices?: number[]; code?: string; ingredients?: string | null;
    id: number;
    name: string;
    unit: string;
    stock: number;
}

export default function DoctorDirectMedicineForm({
    initialPatient = null,
    selectedPatientId = null,
    patients = [],
    searchUrls,
    medicines,
    visit = null,
    depoReady = true,
    requestKey = '',
}: {
    initialPatient?: DirectMedicinePatient | null;
    selectedPatientId?: number | null;
    patients?: DirectMedicinePatient[];
    searchUrls?: { patients: string; members: string };
    medicines: Medicine[];
    visit?: { id: number; number: string; date: string; service: string | null; allergies: string | null } | null;
    depoReady?: boolean;
    requestKey?: string;
}) {
    const resolvedInitialPatient =
        initialPatient ?? (selectedPatientId ? patients.find((item) => item.id === selectedPatientId) ?? null : null);
    const [selectedPatient, setSelectedPatient] = useState<DirectMedicinePatient | null>(resolvedInitialPatient);
    const [noMedicineOpen, setNoMedicineOpen] = useState(false);
    const noMedicineForm = useForm({ reason: '' });
    const form = useForm({
        request_key: requestKey,
        kunjungan_id: visit ? String(visit.id) : '',
        pasien_id: resolvedInitialPatient ? String(resolvedInitialPatient.id) : selectedPatientId ? String(selectedPatientId) : '',
        obat_id: '',
        jumlah: '1',
        aturan_pakai: '',
        doctor_notes: '',
        doctor_clinical_checked: false,
        doctor_counseling_given: false,
    });

    const medicine = useMemo(
        () => medicines.find((item) => String(item.id) === form.data.obat_id),
        [medicines, form.data.obat_id],
    );
    const availableMedicines = medicines.filter((item) => item.stock >= 1);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post('/dokter/obat-langsung', { preserveScroll: 'errors' });
    }

    return (
        <>
            <Head title={visit ? 'Asesmen obat langsung' : 'Rekomendasi obat langsung'} />
            <div className="space-y-6">
                <PageHeaderWithActions
                    backHref="/dokter/obat-langsung"
                    backLabel="Kembali ke obat langsung"
                    description={visit ? 'Nilai kebutuhan obat pada kunjungan terdaftar. Rekomendasikan obat atau tutup kunjungan dengan alasan klinis bila obat tidak diperlukan.' : 'Pilih pasien, tetapkan obat serta aturan pakai, dan konfirmasi pemeriksaan klinis sebelum diserahkan oleh apoteker.'}
                    eyebrow="Pelayanan dokter · Obat langsung"
                    title={visit ? 'Asesmen obat langsung' : 'Rekomendasi obat langsung'}
                />

                {visit && <Card><CardHeader><CardTitle>{selectedPatient?.name ?? 'Pasien tidak tersedia'}</CardTitle><CardDescription>{selectedPatient?.medicalRecordNumber} · {visit.number} · {visit.date} · {visit.service}</CardDescription></CardHeader>{visit.allergies && <CardContent><Alert dismissible={false} variant="warning"><AlertTriangle aria-hidden="true" /><AlertTitle>Riwayat alergi</AlertTitle><AlertDescription>{visit.allergies}</AlertDescription></Alert></CardContent>}</Card>}
                {!visit && <DirectMedicinePatientPicker
                    description="Pilih pasien yang menerima rekomendasi obat langsung dari daftar pasien terdaftar atau direktori kepesertaan."
                    error={form.errors.pasien_id}
                    onClear={() => {
                        setSelectedPatient(null);
                        form.setData('pasien_id', '');
                    }}
                    onSelect={(patient) => {
                        setSelectedPatient(patient);
                        form.setData('pasien_id', String(patient.id));
                        form.clearErrors('pasien_id');
                    }}
                    searchUrls={
                        searchUrls ?? {
                            patients: '/dokter/obat-langsung/pasien/search',
                            members: '/dokter/obat-langsung/kepesertaan/search',
                        }
                    }
                    selectedPatient={selectedPatient}
                />}

                {!depoReady && <Card><CardHeader><CardTitle>Depo obat belum ditetapkan</CardTitle><CardDescription>Hubungi admin untuk menyiapkan depo poli sebelum membuat rekomendasi obat.</CardDescription></CardHeader><CardContent><Alert dismissible={false} variant="default"><AlertTriangle aria-hidden="true" className="size-4" /><AlertTitle>Rekomendasi belum tersedia</AlertTitle><AlertDescription>Obat dan stok belum dapat dipilih untuk poli ini. Jika secara klinis obat tidak diperlukan, tutup kunjungan dengan alasan yang tercatat.</AlertDescription></Alert>{visit && <div className="mt-5 flex justify-end"><Button type="button" variant="secondary" onClick={() => setNoMedicineOpen(true)}>Tutup tanpa obat</Button></div>}</CardContent></Card>}
                {depoReady && <Card>
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                <Pill className="size-5" />
                            </span>
                            <div>
                                <CardTitle>Obat dan verifikasi klinis</CardTitle>
                                <CardDescription className="mt-1">
                                    Rekomendasi dokter yang lengkap akan langsung berstatus siap diserahkan pada antrean apoteker.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="pt-5 sm:pt-6">
                        <form className="space-y-6" onSubmit={submit}>
                            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                                <Field className="md:col-span-2" error={form.errors.obat_id} htmlFor="direct-medicine" label="Obat dari depo poli" required>
                                    <SearchSelect id="direct-medicine" value={form.data.obat_id} required placeholder="Cari nama, kode, atau kandungan obat" options={medicines.map((item) => ({ value: String(item.id), label: `${item.name} · stok ${item.stock} ${item.unit ?? ''}`, keywords: `${item.code ?? ''} ${item.ingredients ?? ''}`, disabled: item.stock < 1 || !item.unit }))} onChange={(id) => { if (id !== form.data.obat_id) form.setData((data) => ({ ...data, obat_id: id, jumlah: '', aturan_pakai: '' })); }} />
                                </Field>
                                <Field error={form.errors.jumlah} htmlFor="direct-quantity" label="Jumlah" required>
                                    <MedicineQuantity id="direct-quantity" value={form.data.jumlah} onChange={(value) => form.setData('jumlah', value)} unit={medicine?.unit} quantities={medicine?.quantityChoices} maximum={medicine ? Math.floor(medicine.stock) : undefined} />
                                </Field>
                                <Field htmlFor="direct-unit" label="Satuan">
                                    <Input id="direct-unit" placeholder="Terisi dari obat" readOnly value={medicine?.unit ?? ''} />
                                </Field>
                            </div>

                            <Field error={form.errors.aturan_pakai} htmlFor="direct-instruction" label="Aturan pakai" required>
                                <Input
                                    id="direct-instruction"
                                    maxLength={255}
                                    onChange={(event) => form.setData('aturan_pakai', event.target.value)}
                                    placeholder="Dosis, frekuensi, dan waktu penggunaan"
                                    required
                                    value={form.data.aturan_pakai}
                                />
                            </Field>

                            <Field error={form.errors.doctor_notes} htmlFor="direct-notes" label="Catatan klinis dokter" required={Boolean(visit)}>
                                <Textarea
                                    id="direct-notes"
                                    maxLength={2000}
                                    onChange={(event) => form.setData('doctor_notes', event.target.value)}
                                    placeholder={visit ? 'Catat indikasi obat dan rencana singkat untuk kunjungan ini' : 'Catatan indikasi, tindak lanjut, atau pesan khusus untuk apoteker'}
                                    required={Boolean(visit)}
                                    value={form.data.doctor_notes}
                                />
                            </Field>

                            <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4">
                                <div>
                                    <label className="flex items-start gap-2.5 text-sm leading-5 text-neutral-700" htmlFor="doctor-clinical-checked">
                                        <Checkbox
                                            checked={form.data.doctor_clinical_checked}
                                            className="mt-0.5"
                                            id="doctor-clinical-checked"
                                            onCheckedChange={(checked) => form.setData('doctor_clinical_checked', checked === true)}
                                        />
                                        <span>Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa</span>
                                    </label>
                                    {form.errors.doctor_clinical_checked && (
                                        <p className="mt-1 text-xs text-red-600">{form.errors.doctor_clinical_checked}</p>
                                    )}
                                </div>
                                <div>
                                    <label className="flex items-start gap-2.5 text-sm leading-5 text-neutral-700" htmlFor="doctor-counseling-given">
                                        <Checkbox
                                            checked={form.data.doctor_counseling_given}
                                            className="mt-0.5"
                                            id="doctor-counseling-given"
                                            onCheckedChange={(checked) => form.setData('doctor_counseling_given', checked === true)}
                                        />
                                        <span>Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan</span>
                                    </label>
                                    {form.errors.doctor_counseling_given && (
                                        <p className="mt-1 text-xs text-red-600">{form.errors.doctor_counseling_given}</p>
                                    )}
                                </div>
                            </div>

                            {availableMedicines.length === 0 && (
                                <Alert dismissible={false} variant="default">
                                    <AlertTriangle aria-hidden="true" className="size-4" />
                                    <AlertTitle>Obat dari depo poli belum tersedia</AlertTitle>
                                    <AlertDescription>
                                        {medicines.length === 0
                                            ? 'Belum ada obat aktif untuk poli ini.'
                                            : 'Stok layak pakai pada depo poli belum mencukupi minimal satu satuan.'}
                                    </AlertDescription>
                                </Alert>
                            )}

                            <FormActionFooter>
                                {visit && <Button type="button" variant="secondary" onClick={() => setNoMedicineOpen(true)}>Tutup tanpa obat</Button>}
                                <Button
                                    disabled={
                                        form.processing ||
                                        !selectedPatient ||
                                        (Boolean(visit) && !form.data.doctor_notes.trim()) ||
                                        !medicine ||
                                        medicine.stock < 1 ||
                                        !form.data.doctor_clinical_checked ||
                                        !form.data.doctor_counseling_given
                                    }
                                    type="submit"
                                >
                                    <ClipboardCheck className="size-4" />
                                    {form.processing ? 'Mengirim…' : 'Kirim rekomendasi'}
                                </Button>
                            </FormActionFooter>
                        </form>
                    </CardContent>
                </Card>}
                {visit && <Dialog open={noMedicineOpen} onOpenChange={setNoMedicineOpen}><DialogContent><DialogHeader><DialogTitle>Tutup kunjungan tanpa obat</DialogTitle><DialogDescription>Dokter menilai bahwa obat tidak diperlukan pada kunjungan ini. Alasan klinis akan tercatat dalam riwayat kunjungan dan audit.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); noMedicineForm.post(`/dokter/obat-langsung/kunjungan/${visit.id}/tanpa-obat`); }}><Field error={noMedicineForm.errors.reason} htmlFor="no-medicine-reason" label="Alasan klinis" required><Textarea id="no-medicine-reason" minLength={10} maxLength={2000} required value={noMedicineForm.data.reason} onChange={(event) => noMedicineForm.setData('reason', event.target.value)} placeholder="Jelaskan hasil penilaian dan tindak lanjut yang disampaikan kepada pasien" /></Field><DialogFooter><Button type="button" variant="secondary" onClick={() => setNoMedicineOpen(false)}>Kembali</Button><Button type="submit" disabled={noMedicineForm.processing || noMedicineForm.data.reason.trim().length < 10}>{noMedicineForm.processing ? 'Menyimpan…' : 'Tutup kunjungan'}</Button></DialogFooter></form></DialogContent></Dialog>}
            </div>
        </>
    );
}
