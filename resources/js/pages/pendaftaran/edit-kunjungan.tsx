import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeft, Save } from 'lucide-react';
import { handleBackNavigation } from '@/lib/navigation';
import type { FormEvent } from 'react';
import { VisitFields, type VisitFormValues } from '@/components/pendaftaran/visit-fields';
import type { NurseCandidate } from '@/components/kunjungan/visit-nurse-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Clinic { id: number; name: string; type: string }
interface Visit {
    id: number;
    patient: { name: string; medicalRecordNumber: string; gender: string | null; age: number | null };
    clinicId: string;
    serviceId: string;
    doctorId: string;
    perawat_1_id: string;
    perawat_2_id: string;
    nurseAssignmentRevision: string;
    doctor?: { id: number; name: string } | null;
    date: string;
    estimatedArrivalTime?: string | null;
    notes: string | null;
    pendingReservation?: boolean;
    urgentRegistration?: boolean;
    urgentReason?: string | null;
}
interface Props { visit: Visit; clinics: Clinic[]; clinicServices: { id: number; clinicId: number; name: string }[]; nurseCandidates: NurseCandidate[]; today: string; doctorsUrl: string; quotaUrl?: string; updateUrl: string; backUrl: string; clinicLocked?: boolean; scopedClinicId?: number | null }

export default function EditRegistrationVisit({ visit, clinics, clinicServices, nurseCandidates, today, doctorsUrl, quotaUrl, updateUrl, backUrl, clinicLocked = false }: Props) {
    const form = useForm<VisitFormValues>({ poliklinik_id: visit.clinicId, layanan_poli_id: visit.serviceId, dokter_id: visit.doctorId, perawat_1_id: visit.perawat_1_id, perawat_2_id: visit.perawat_2_id, nurse_assignment_revision: visit.nurseAssignmentRevision, catatan: visit.notes ?? '', tanggal: visit.date, estimated_arrival_time: visit.estimatedArrivalTime ?? '', urgent_registration: visit.urgentRegistration ? '1' : '0', urgent_reason: visit.urgentReason ?? '' });

    const plannedDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(visit.date + 'T00:00:00Z'));

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(updateUrl, { preserveScroll: true });
    }

    return (
        <>
            <Head title="Edit kunjungan" />
            <div className="space-y-6">
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-neutral-700">Pendaftaran</p>
                        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">{visit.pendingReservation ? 'Konfirmasi reservasi kontrol' : 'Ubah data kunjungan'}</h2>
                        <p className="mt-1 max-w-3xl text-sm text-neutral-500">Pembaruan poliklinik tujuan dan dokter terjadwal diperiksa terhadap jadwal praktik aktif.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild size="sm" variant="secondary"><Link href={backUrl} onClick={(event) => handleBackNavigation(event, backUrl)}><ArrowLeft className="size-4" />Kembali</Link></Button>
                    </div>
                </header>
                <Card>
                    <CardHeader><CardTitle>Informasi pasien</CardTitle><CardDescription>Identitas pasien untuk kunjungan ini.</CardDescription></CardHeader>
                    <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                            ['Nama', visit.patient.name],
                            ['No. rekam medis', visit.patient.medicalRecordNumber],
                            ['Jenis kelamin', visit.patient.gender === 'L' ? 'Laki-laki' : visit.patient.gender === 'P' ? 'Perempuan' : 'Belum diisi'],
                            ['Umur', visit.patient.age === null ? 'Belum diisi' : `${visit.patient.age} tahun`],
                        ].map(([label, value]) => <div key={label}><p className="text-xs font-medium text-neutral-500">{label}</p><p className="mt-1 text-sm font-semibold text-neutral-900">{value}</p></div>)}
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader><CardTitle>Data kunjungan</CardTitle><CardDescription>{visit.pendingReservation
                        ? ['Jadwal dari dokter', plannedDate, visit.doctor?.name].filter(Boolean).join(' · ')
                        : 'Pilih tanggal dan dokter yang tersedia untuk poli tujuan.'}</CardDescription></CardHeader>
                    <CardContent>
                        <form className="space-y-5" onSubmit={submit}>
                            <VisitFields nurseCandidates={nurseCandidates} clinicLocked={clinicLocked} plannedDoctor={visit.pendingReservation ? visit.doctor : null} clinics={clinics} clinicServices={clinicServices} doctorsUrl={doctorsUrl} quotaUrl={quotaUrl} existingSlot={{ clinicId: visit.clinicId, date: visit.date, pending: Boolean(visit.pendingReservation) }} errors={form.errors} today={today} values={form.data} onChange={(fields) => form.setData((data) => ({ ...data, ...fields }))} />
                            <div className="flex flex-col-reverse gap-2 border-t border-neutral-100 pt-4 sm:flex-row sm:justify-end">
                                <Button asChild variant="secondary"><Link href={backUrl} onClick={(event) => handleBackNavigation(event, backUrl)}>Batalkan</Link></Button>
                                <Button disabled={form.processing} type="submit"><Save className="size-4" />{form.processing ? 'Menyimpan…' : visit.pendingReservation ? 'Konfirmasi reservasi' : 'Simpan perubahan'}</Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
