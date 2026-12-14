import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { consentLabels, type ConsentSummary } from './general-consent';
import { AllergyHistory } from '@/components/kunjungan/allergy-history';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { AlertTriangle, ArrowLeft, Check, ClipboardList, HeartPulse, ListChecks, Pencil, ShieldCheck, UserRound } from 'lucide-react';
import { handleBackNavigation } from '@/lib/navigation';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Patient {
    id: number | null;
    name: string;
    medicalRecordNumber: string;
    gender: string | null;
    age: number | null;
    bloodType: string | null;
    allergies: string | null;
}

interface Visit {
    id: number;
    number: string;
    date: string | null;
    estimatedArrivalTime?: string | null;
    arrivalTime?: string | null;
    registeredAt?: string | null;
    arrivalDateTime?: string | null;
    status: string;
    examinationStarted?: boolean;
    screeningSubmitted?: boolean;
    pendingReservation?: boolean;
    controlNotes?: string | null;
    isReservation?: boolean;
    clinic: string;
    serviceName?: string;
    doctor: string | null;
    eligibility: { unit_kerja?: string | null; kategori?: string | null; referensi_bukti?: string | null; status?: string } | null;
    verifiedAt: string | null;
    patientType: string;
    notes: string | null;
    patient: Patient;
    progress: { label: string; done: boolean; active?: boolean; note?: string | null }[];
}

interface VisitLinks {
    arrival?: string | null;
    arrivalCorrection?: string | null;
    edit: string | null;
    patient: string | null;
    screening: string | null;
    medicalRecord: string | null;
    screeningPrint?: string | null;
}

export default function VisitDetail({ visit, permissions, backUrl, links, generalConsent }: { generalConsent?: ConsentSummary; visit: Visit; permissions: { editVisit: boolean; viewRme: boolean; processScreening: boolean }; backUrl: string; links: VisitLinks }) {
    const correction = useForm({ arrival_time: visit.arrivalTime ?? '', reason: '' });
    const nextStep = permissions.processScreening && links.screening
        ? { label: visit.screeningSubmitted ? 'Perbarui pengkajian awal' : visit.status === 'screening' ? 'Lanjutkan pengkajian awal' : 'Mulai pengkajian awal', href: links.screening, icon: HeartPulse }
        : null;

    return (
        <>
            <Head title={`Kunjungan ${visit.number}`} />
            <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-neutral-700">Detail layanan</p><h2 className="mt-1 font-sans tabular-nums text-2xl font-semibold tracking-tight text-neutral-950">{visit.number}</h2><p className="mt-1 text-sm text-neutral-500">{visit.date ?? 'Tanggal tidak tersedia'}</p>{visit.estimatedArrivalTime && <p className="text-sm text-neutral-500">Perkiraan kedatangan {visit.estimatedArrivalTime}</p>}</div><div className="flex flex-wrap gap-2"><Button asChild variant="secondary"><Link href={backUrl} onClick={(event) => handleBackNavigation(event, backUrl)}><ArrowLeft className="size-4" />Kembali</Link></Button>{links.arrival && <Button onClick={() => router.post(links.arrival!, {}, { preserveScroll: true })}>Catat kedatangan</Button>}{permissions.editVisit && links.edit && <Button asChild variant="secondary"><Link href={links.edit}><Pencil className="size-4" />Edit</Link></Button>}{generalConsent && <Button asChild variant="secondary"><Link href={generalConsent.url}>Tinjau persetujuan umum</Link></Button>}{links.screeningPrint && <Button asChild variant="secondary"><Link href={links.screeningPrint}>Cetak pengkajian</Link></Button>}{nextStep && <Button asChild><Link href={nextStep.href}><nextStep.icon className="size-4" />{nextStep.label}</Link></Button>}</div></div>
                <div className="text-sm text-neutral-500">
                    {visit.registeredAt && <p>Didaftarkan {visit.registeredAt} WIB</p>}
                    <p>Kedatangan {visit.arrivalDateTime ? `${visit.arrivalDateTime} WIB` : 'belum tercatat'}</p>
                    {links.arrivalCorrection && <details className="mt-2">
                        <summary className="cursor-pointer text-sm font-medium text-neutral-700">Sesuaikan waktu kedatangan jika diperlukan</summary>
                        <form className="mt-3 max-w-xl space-y-3" onSubmit={(event) => { event.preventDefault(); correction.post(links.arrivalCorrection!, { preserveScroll: true, onSuccess: () => correction.reset('reason') }); }}>
                            <p className="text-xs">Untuk koreksi atau pencatatan susulan pada tanggal kunjungan ini. Waktu pemeriksaan dan pengesahan tetap tercatat otomatis.</p>
                            <Field htmlFor="arrival-correction" label="Waktu kedatangan (WIB)" error={correction.errors.arrival_time} required>
                                <Input id="arrival-correction" type="time" required value={correction.data.arrival_time} onChange={(event) => correction.setData('arrival_time', event.target.value)} />
                            </Field>
                            <Field htmlFor="arrival-reason" label="Alasan penyesuaian" error={correction.errors.reason} required>
                                <Input id="arrival-reason" required maxLength={500} value={correction.data.reason} onChange={(event) => correction.setData('reason', event.target.value)} />
                            </Field>
                            <Button type="submit" size="sm" variant="secondary" disabled={correction.processing}>Simpan penyesuaian</Button>
                        </form>
                    </details>}
                </div>
                {generalConsent && <Alert
                    action={generalConsent.required && generalConsent.status !== 'accepted' ? (
                        <Button asChild size="sm" variant="secondary">
                            <Link href={generalConsent.url}>Tinjau persetujuan umum</Link>
                        </Button>
                    ) : undefined}
                    dismissLabel="Tutup pesan persetujuan umum"
                    dismissible={!(generalConsent.required && generalConsent.status !== 'accepted')}
                    key={JSON.stringify([visit.id, generalConsent.status, generalConsent.recordedAt])}
                    variant="default"
                >
                    {generalConsent.required && generalConsent.status !== 'accepted' ? (
                        <AlertTriangle aria-hidden="true" className="size-4" />
                    ) : (
                        <ShieldCheck aria-hidden="true" className="size-4" />
                    )}
                    <AlertTitle>Persetujuan umum: {consentLabels[generalConsent.status]}</AlertTitle>
                    <AlertDescription>{generalConsent.recordedAt ?? 'Belum ada bukti keputusan pasien.'} Persetujuan tindakan dicatat tersendiri.</AlertDescription>
                </Alert>}
                <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-2">
                    <Card className="flex min-w-0 flex-col overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ClipboardList className="size-5" /></span><div className="min-w-0"><CardTitle>Informasi kunjungan</CardTitle><CardDescription className="mt-1">Poli, dokter, dan hak layanan.</CardDescription></div></div></CardHeader><CardContent className="grid flex-1 content-start gap-x-6 gap-y-4 pt-5 sm:grid-cols-2 sm:pt-6"><Info label="Status"><StatusBadge examinationStarted={visit.examinationStarted} reservation={visit.isReservation} pendingReservation={visit.pendingReservation} status={visit.status} /></Info><Info label="Poliklinik" value={visit.clinic} /><Info label="Jenis layanan" value={visit.serviceName ?? 'Belum diisi'} /><Info label="Dokter" value={visit.doctor ?? 'Belum ditentukan'} /><Info label="Jenis pasien" value={visit.patientType === 'baru' ? 'Pasien baru' : 'Pasien lama'} /><Info label="Verifikasi hak" value={visit.verifiedAt ?? (visit.eligibility?.status === 'pending_verification' ? 'Menunggu verifikasi kepesertaan' : 'Belum diverifikasi')} />{visit.eligibility && <><Info label="Unit kerja" value={visit.eligibility.unit_kerja} /><Info label="Bukti kepesertaan" value={visit.eligibility.referensi_bukti} /></>}{visit.controlNotes && <div className="whitespace-pre-wrap sm:col-span-2"><Info label="Catatan kontrol dokter" value={visit.controlNotes} /></div>}{visit.notes && <div className="sm:col-span-2"><Info label="Catatan" value={visit.notes} /></div>}</CardContent></Card>
                    <Card className="flex min-w-0 flex-col overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UserRound className="size-5" /></span><div className="min-w-0"><CardTitle>Identitas pasien</CardTitle><CardDescription className="mt-1">{visit.patient.medicalRecordNumber}</CardDescription></div></div></CardHeader><CardContent className="flex-1 space-y-4 pt-5 sm:pt-6"><div className="grid gap-x-6 gap-y-4 sm:grid-cols-2"><Info label="Nama pasien">{links.patient ? <Link className="font-semibold text-neutral-700 hover:underline" href={links.patient}>{visit.patient.name}</Link> : visit.patient.name}</Info><Info label="Jenis kelamin / umur" value={`${visit.patient.gender === 'L' ? 'Laki-laki' : visit.patient.gender === 'P' ? 'Perempuan' : 'Belum diisi'}, ${visit.patient.age === null ? 'umur belum diketahui' : `${visit.patient.age} tahun`}`} /><Info label="Golongan darah" value={visit.patient.bloodType} /></div>{permissions.viewRme && links.medicalRecord && <Link className="inline-flex text-sm font-medium text-neutral-700 hover:underline" href={links.medicalRecord}>Lihat rekam medis lengkap →</Link>}{permissions.viewRme && <AllergyHistory value={visit.patient.allergies} />}</CardContent></Card>
                    <Card className="min-w-0 overflow-hidden lg:col-span-2"><CardHeader className="border-b border-neutral-100"><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ListChecks className="size-5" /></span><div className="min-w-0"><CardTitle>Progres pelayanan</CardTitle><CardDescription className="mt-1">Tahapan layanan pasien.</CardDescription></div></div></CardHeader><CardContent className="grid gap-3 pt-5 sm:grid-cols-2 sm:pt-6 xl:grid-cols-3">{visit.progress.map((step, index) => <div className="flex min-w-0 items-start gap-3 rounded-xl border border-neutral-100 bg-neutral-50/50 p-3" key={step.label}><span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${step.done || step.active ? 'bg-neutral-200 text-neutral-800' : 'bg-neutral-100 text-neutral-500'}`}>{step.done ? <Check className="size-4" /> : <span className="text-xs font-semibold">{index + 1}</span>}</span><div className="min-w-0"><p className={`text-sm ${step.done || step.active ? 'font-medium text-neutral-900' : 'text-neutral-500'}`}>{step.label}</p>{step.note && <p className="mt-1 text-xs leading-5 text-neutral-500">{step.note}</p>}</div></div>)}</CardContent></Card>
                </div>
            </div>
        </>
    );
}

function Info({ label, value, children }: { label: string; value?: string | null; children?: React.ReactNode }) {
    return <div><p className="text-xs font-medium text-neutral-500">{label}</p><div className="mt-1 whitespace-pre-wrap break-words text-sm text-neutral-900 [overflow-wrap:anywhere]">{children ?? value ?? 'Belum diisi'}</div></div>;
}
