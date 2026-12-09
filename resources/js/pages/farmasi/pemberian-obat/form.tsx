import { DirectMedicinePatientPicker, type DirectMedicinePatient } from '@/components/obat-langsung/direct-medicine-patient-picker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormActionFooter } from '@/components/ui/form-action-footer';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Head, Link, useForm } from '@inertiajs/react';
import { AlertTriangle, ClipboardCheck, Pill } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface Medicine {
    id: number;
    name: string;
    unit: string;
    stock: number;
}

interface Doctor {
    id: number;
    name: string;
}

interface Data {
    request_key: string;
    pasien_id: string;
    obat_id: string;
    jumlah: string;
    aturan_pakai: string;
    dokter_id: string;
    catatan: string;
}

export default function DirectDispensing({
    initialPatient = null,
    searchUrls,
    medicines,
    doctors,
    requestKey = '',
}: {
    initialPatient?: DirectMedicinePatient | null;
    searchUrls?: { patients: string; members: string };
    medicines: Medicine[];
    doctors: Doctor[];
    requestKey?: string;
}) {
    const [selectedPatient, setSelectedPatient] = useState<DirectMedicinePatient | null>(initialPatient);
    const form = useForm<Data>({
        request_key: requestKey,
        pasien_id: initialPatient ? String(initialPatient.id) : '',
        obat_id: '',
        jumlah: '1',
        aturan_pakai: '',
        dokter_id: '',
        catatan: '',
    });

    const medicine = medicines.find((item) => String(item.id) === form.data.obat_id);
    const availableMedicines = medicines.filter((item) => item.stock >= 1);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post('/farmasi/pemberian-obat', { preserveScroll: 'errors' });
    }

    return (
        <>
            <Head title="Permintaan obat langsung" />
            <div className="space-y-6">
                <PageHeaderWithActions
                    backHref="/farmasi/pemberian-obat"
                    backLabel="Kembali ke obat langsung"
                    description="Pilih pasien dan obat dari depo poliklinik, lalu kirim permintaan untuk diverifikasi dokter."
                    eyebrow="Pelayanan farmasi · Obat langsung"
                    title="Permintaan obat langsung"
                />

                <DirectMedicinePatientPicker
                    description="Pilih pasien yang menerima obat langsung dari daftar pasien terdaftar atau direktori kepesertaan."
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
                            patients: '/farmasi/pemberian-obat/pasien/search',
                            members: '/farmasi/pemberian-obat/kepesertaan/search',
                        }
                    }
                    selectedPatient={selectedPatient}
                />

                <Card>
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                <Pill className="size-5" />
                            </span>
                            <div>
                                <CardTitle>Obat dan aturan pakai</CardTitle>
                                <CardDescription className="mt-1">
                                    Semua obat aktif di depo poli dengan stok layak pakai tersedia untuk permintaan.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="pt-5 sm:pt-6">
                        <form className="space-y-6" onSubmit={submit}>
                            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                                <Field className="md:col-span-2" error={form.errors.obat_id} htmlFor="direct-medicine" label="Obat dari stok klinik" required>
                                    <Select
                                        id="direct-medicine"
                                        onChange={(event) => form.setData('obat_id', event.target.value)}
                                        required
                                        value={form.data.obat_id}
                                    >
                                        <option value="">Pilih obat</option>
                                        {medicines.map((item) => (
                                            <option disabled={item.stock < 1} key={item.id} value={item.id}>
                                                {item.name} · {item.stock >= 1 ? `stok layak pakai ${item.stock} ${item.unit}` : 'stok layak pakai kurang dari 1 satuan'}
                                            </option>
                                        ))}
                                    </Select>
                                </Field>
                                <Field error={form.errors.jumlah} htmlFor="direct-quantity" label="Jumlah" required>
                                    <Input
                                        id="direct-quantity"
                                        max={medicine ? Math.floor(medicine.stock) : undefined}
                                        min="1"
                                        onChange={(event) => form.setData('jumlah', event.target.value)}
                                        required
                                        type="number"
                                        value={form.data.jumlah}
                                    />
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

                            <Field error={form.errors.dokter_id} htmlFor="direct-doctor" label="Dokter tujuan (opsional)">
                                <Select
                                    id="direct-doctor"
                                    onChange={(event) => form.setData('dokter_id', event.target.value)}
                                    value={form.data.dokter_id}
                                >
                                    <option value="">Semua dokter aktif di poli ini</option>
                                    {doctors.map((doctor) => (
                                        <option key={doctor.id} value={doctor.id}>
                                            {doctor.name}
                                        </option>
                                    ))}
                                </Select>
                            </Field>

                            <Field error={form.errors.catatan} htmlFor="direct-note" label="Catatan atau keluhan untuk dokter">
                                <Textarea
                                    id="direct-note"
                                    maxLength={2000}
                                    onChange={(event) => form.setData('catatan', event.target.value)}
                                    placeholder="Ringkasan keluhan pasien atau pertimbangan farmasi untuk dokter verifikator"
                                    value={form.data.catatan}
                                />
                            </Field>

                            {availableMedicines.length === 0 && (
                                <Alert
                                    action={
                                        medicines.length > 0 ? (
                                            <Button asChild size="sm" variant="secondary">
                                                <Link href="/stok/persediaan">Buka Obat &amp; BHP</Link>
                                            </Button>
                                        ) : undefined
                                    }
                                    dismissible={false}
                                    variant="default"
                                >
                                    <AlertTriangle aria-hidden="true" className="size-4" />
                                    <AlertTitle>Obat pemberian langsung belum tersedia</AlertTitle>
                                    <AlertDescription>
                                        {medicines.length === 0
                                            ? 'Belum ada obat aktif untuk poli ini. Periksa master obat dan depo poli.'
                                            : 'Stok layak pakai belum mencukupi untuk pemberian minimal satu satuan. Periksa tanggal kedaluwarsa, status, dan stok pada Obat & BHP.'}
                                    </AlertDescription>
                                </Alert>
                            )}

                            <FormActionFooter>
                                <Button disabled={form.processing || availableMedicines.length === 0 || !form.data.pasien_id} type="submit">
                                    <ClipboardCheck className="size-4" />
                                    {form.processing ? 'Mengirim…' : 'Kirim permintaan verifikasi'}
                                </Button>
                            </FormActionFooter>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
