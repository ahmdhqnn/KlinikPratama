import { ManualPatientFields, type ManualPatientIdentity } from '@/components/pasien/manual-patient-fields';
import { PatientFields, type PatientFormData } from '@/components/pasien/patient-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { identityPlaceholders } from '@/lib/form-placeholders';
import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeft, Save, UserRoundPlus } from 'lucide-react';
import { handleBackNavigation } from '@/lib/navigation';
import { useState, type FormEvent } from 'react';

interface Patient {
    id: number;
    name: string;
    nik: string | null;
    memberNip: string | null;
    unit: string | null;
    birthPlace: string | null;
    birthDate: string | null;
    gender: string | null;
    bloodType: string | null;
    religion: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    rt: string | null;
    rw: string | null;
    village: string | null;
    district: string | null;
    membershipId: number | null;
}

interface FormData extends PatientFormData, ManualPatientIdentity {
    registration_type: 'directory' | 'manual';
}

interface Props {
    patient?: Patient;
    backUrl?: string;
    today: string;
}

export default function PatientForm({ patient, backUrl }: Props) {
    const resolvedBackUrl = backUrl ?? (patient ? `/pelayanan/pasien/${patient.id}` : '/pelayanan/pasien');
    const [registrationType, setRegistrationType] = useState<'directory' | 'manual'>('directory');
    const form = useForm<FormData>({
        registration_type: patient ? 'manual' : 'directory', kepesertaan_id: patient?.membershipId?.toString() ?? '',
        nama: patient?.name ?? '', nik: patient?.nik ?? '', nip: patient?.memberNip ?? '', unit_kerja: patient?.unit ?? '',
        tempat_lahir: patient?.birthPlace ?? '', tanggal_lahir: patient?.birthDate ?? '', jenis_kelamin: patient?.gender ?? '',
        golongan_darah: patient?.bloodType ?? '', agama: patient?.religion ?? '', telepon: patient?.phone ?? '', email: patient?.email ?? '',
        alamat: patient?.address ?? '', rt: patient?.rt ?? '', rw: patient?.rw ?? '', kelurahan: patient?.village ?? '',
        kecamatan: patient?.district ?? '', riwayat_alergi: '',
    });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (patient) {
            form.put(`/pelayanan/pasien/${patient.id}`, { preserveScroll: true, onSuccess: () => form.setDefaults() });
        } else {
            form.transform((data) => ({ ...data, registration_type: registrationType }));
            form.post('/pelayanan/pasien', { preserveScroll: 'errors' });
        }
    }

    return (
        <>
            <Head title={patient ? `Edit ${patient.name}` : 'Daftarkan pasien baru'} />
            <form className="space-y-6" onSubmit={submit}>
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div><p className="text-sm font-medium text-neutral-700">Data induk pasien</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{patient ? 'Perbarui data pasien' : 'Daftarkan pasien baru'}</h2><p className="mt-1 text-sm text-neutral-500">{patient ? 'Perbarui identitas dan kontak pasien pada data induk rekam medis. Perubahan tersimpan dalam jejak audit akses.' : 'Daftarkan identitas pasien internal dan pastikan NIK serta tanggal lahir sesuai dokumen identitas untuk mencegah duplikasi nomor rekam medis.'}</p></div>
                    <Button asChild variant="secondary"><Link href={resolvedBackUrl} onClick={(event) => handleBackNavigation(event, resolvedBackUrl)}><ArrowLeft className="size-4" />Kembali</Link></Button>
                </div>
                {!patient && <Tabs className="space-y-5" onValueChange={(value) => { const next = value as 'directory' | 'manual'; setRegistrationType(next); form.setData('registration_type', next); }} value={registrationType}>
                    <TabsList aria-label="Metode pendaftaran pasien"><TabsTrigger value="directory">Dari kepesertaan</TabsTrigger><TabsTrigger value="manual">Pendaftaran Baru</TabsTrigger></TabsList>
                    {registrationType === 'directory' && <TabsContent className="space-y-6" value="directory">
                        <PatientIdentityCard form={form} />
                    </TabsContent>}
                    {registrationType === 'manual' && <TabsContent className="space-y-6" value="manual">
                        <Card>
                            <CardHeader><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UserRoundPlus className="size-5" /></span><div><CardTitle>Identitas pasien</CardTitle><CardDescription className="mt-1">Simpan identitas pasien sesuai dokumen resmi; verifikasi kepesertaan internal dilakukan oleh admin melalui menu Data pasien.</CardDescription></div></div></CardHeader>
                            <CardContent className="space-y-6">
                                <ManualPatientFields errors={form.errors} onChange={(field, value) => form.setData(field, value)} value={form.data} />

                            </CardContent>
                        </Card>
                    </TabsContent>}
                </Tabs>}
                {patient && <Card><CardHeader><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UserRoundPlus className="size-5" /></span><div><CardTitle>Informasi pasien</CardTitle><CardDescription className="mt-1">Kolom bertanda bintang wajib diisi sesuai dokumen identitas resmi pasien.</CardDescription></div></div></CardHeader><CardContent><ManualPatientFields value={form.data} errors={form.errors} onChange={(field, value) => form.setData(field, value)} showAllergy={false} suggestExisting={false} lockIdentity={Boolean(patient.membershipId)} /></CardContent></Card>}
                <div className="flex flex-col-reverse justify-end gap-3 border-t border-neutral-100 pt-5 sm:flex-row">
                    <Button asChild variant="secondary"><Link href={resolvedBackUrl} onClick={(event) => handleBackNavigation(event, resolvedBackUrl)}>Batalkan</Link></Button>
                    <Button disabled={form.processing || (Boolean(patient) && !form.isDirty) || !form.data.nama.trim()} type="submit"><Save className="size-4" />{form.processing ? 'Menyimpan…' : patient ? 'Simpan perubahan' : 'Daftarkan pasien'}</Button>
                </div>
            </form>
        </>
    );
}

function PatientIdentityCard({ form }: { form: ReturnType<typeof useForm<FormData>> }) {
    return (
        <Card>
            <CardHeader><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UserRoundPlus className="size-5" /></span><div><CardTitle>Data pasien terverifikasi</CardTitle><CardDescription className="mt-1">Identitas utama bersumber dari direktori kepesertaan instansi; riwayat alergi dicatat oleh tenaga kesehatan pada pengkajian awal atau pemeriksaan.</CardDescription></div></div></CardHeader>
            <CardContent className="space-y-6">
                <PatientFields data={form.data} errors={form.errors} onChange={(field, value) => form.setData(field, value)} showPhone={false} />
                <section className="space-y-4">
                    <div><h3 className="text-sm font-semibold text-neutral-950">Kontak pasien</h3><p className="mt-1 text-sm text-neutral-500">Catat nomor telepon dan email pasien yang dapat dihubungi.</p></div>
                    <div className="grid gap-4 md:grid-cols-2">
                        <Field error={form.errors.telepon} htmlFor="admin-patient-phone" label="Nomor telepon"><Input placeholder={identityPlaceholders.telepon} autoComplete="tel" id="admin-patient-phone" onChange={(event) => form.setData('telepon', event.target.value)} type="tel" value={form.data.telepon} /></Field>
                        <Field className="md:col-span-2" error={form.errors.email} htmlFor="admin-patient-email" label="Email pasien"><Input placeholder={identityPlaceholders.email} autoComplete="email" id="admin-patient-email" maxLength={254} onChange={(event) => form.setData('email', event.target.value)} type="email" value={form.data.email} /></Field>
                    </div>
                </section>
            </CardContent>
        </Card>
    );
}
