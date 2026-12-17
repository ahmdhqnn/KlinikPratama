import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeft, CalendarPlus, Save } from 'lucide-react';
import { handleBackNavigation } from '@/lib/navigation';
import type { FormEvent } from 'react';
import { VisitFields, type VisitFormData } from '@/components/kunjungan/visit-fields';
import type { NurseCandidate } from '@/components/kunjungan/visit-nurse-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Option {
    id: number;
    name: string;
    type?: string;
}

interface SelectedPatient extends Option {
    medicalRecordNumber?: string;
}

interface Visit {
    id: number;
    patient: SelectedPatient;
    clinicId: number | null;
    serviceId: number | null;
    doctorId: number | null;
    perawat_1_id?: string;
    perawat_2_id?: string;
    nurseAssignmentRevision?: string;
    date: string;
    estimatedArrivalTime?: string | null;
    patientType: string;
    notes: string | null;
    urgentRegistration?: boolean;
    urgentReason?: string | null;
}

interface Props {
    patient?: SelectedPatient | null;
    visit?: Visit;
    patients?: (Option & { medicalRecordNumber: string })[];
    patientSearchUrl?: string;
    clinics: Option[];
    clinicServices: { id: number; clinicId: number; name: string }[];
    nurseCandidates: NurseCandidate[];
    clinicLocked?: boolean;
    scopedClinicId?: number | null;
    canMarkUrgent?: boolean;
    doctorsUrl: string;
    today: string;
    returnUrl?: string;
}

export default function VisitForm({ patient, visit, patients, patientSearchUrl, clinics, clinicServices, nurseCandidates, doctorsUrl, today, returnUrl = '/pelayanan/kunjungan', clinicLocked = false, scopedClinicId = null, canMarkUrgent = false }: Props) {
    const form = useForm<VisitFormData>({
        pasien_id: (patient?.id ?? visit?.patient.id)?.toString() ?? '',
        poliklinik_id: (visit?.clinicId ?? scopedClinicId ?? clinics.find((clinic) => clinic.type === 'umum')?.id)?.toString() ?? '',
        layanan_poli_id: visit?.serviceId?.toString() ?? '',
        dokter_id: visit?.doctorId?.toString() ?? '',
        perawat_1_id: visit?.perawat_1_id ?? '',
        perawat_2_id: visit?.perawat_2_id ?? '',
        nurse_assignment_revision: visit?.nurseAssignmentRevision,
        tanggal: visit?.date ?? today,
        estimated_arrival_time: visit?.estimatedArrivalTime ?? '',
        jenis_pasien: visit?.patientType ?? (patient ? 'lama' : 'baru'),
        catatan: visit?.notes ?? '',
        urgent_registration: visit?.urgentRegistration ? '1' : '0',
        urgent_reason: visit?.urgentReason ?? '',
    });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (visit) {
            form.put(`/pelayanan/kunjungan/${visit.id}`, { preserveScroll: 'errors' });
        } else {
            form.post('/pelayanan/kunjungan', { preserveScroll: 'errors' });
        }
    }

    return (
        <>
            <Head title={visit ? `Edit kunjungan ${visit.patient.name}` : 'Daftarkan kunjungan'} />
            <form className="space-y-6" onSubmit={submit}>
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-neutral-700">Layanan pasien</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{visit ? 'Edit data kunjungan' : 'Daftarkan kunjungan baru'}</h2><p className="mt-1 text-sm text-neutral-500">Tentukan pasien terdaftar, poliklinik tujuan, dokter terjadwal, dan tanggal kunjungan. Nomor kunjungan dibuat otomatis setelah tersimpan.</p></div><Button asChild variant="secondary"><Link href={visit ? `/pelayanan/kunjungan/${visit.id}` : returnUrl} onClick={(event) => handleBackNavigation(event, visit ? `/pelayanan/kunjungan/${visit.id}` : returnUrl)}><ArrowLeft className="size-4" />Kembali</Link></Button></div>
                <Card><CardHeader><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><CalendarPlus className="size-5" /></span><div><CardTitle>Informasi kunjungan</CardTitle><CardDescription className="mt-1">Pastikan poliklinik tujuan dan dokter terjadwal sesuai dengan jadwal praktik aktif.</CardDescription></div></div></CardHeader><CardContent className="space-y-6"><VisitFields nurseCandidates={nurseCandidates} clinicLocked={clinicLocked} canMarkUrgent={canMarkUrgent} today={today} data={form.data} errors={form.errors} clinics={clinics} clinicServices={clinicServices} doctorsUrl={doctorsUrl} patientSearchUrl={patientSearchUrl} onChange={(field, value) => form.setData(field, value)} patients={patients} selectedPatient={!patients ? patient ?? visit?.patient : undefined} /><div className="flex flex-col-reverse justify-end gap-3 border-t border-neutral-100 pt-5 sm:flex-row"><Button asChild variant="secondary"><Link href={visit ? `/pelayanan/kunjungan/${visit.id}` : returnUrl} onClick={(event) => handleBackNavigation(event, visit ? `/pelayanan/kunjungan/${visit.id}` : returnUrl)}>Batalkan</Link></Button><Button disabled={form.processing} type="submit"><Save className="size-4" />{form.processing ? 'Menyimpan…' : visit ? 'Simpan perubahan' : 'Daftarkan kunjungan'}</Button></div></CardContent></Card>
            </form>
        </>
    );
}
