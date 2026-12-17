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
    directMedicine?: boolean;
    directMedicineDecision?: string | null;
    directMedicineNote?: string | null;
    pendingReservation?: boolean;
    controlNotes?: string | null;
    isReservation?: boolean;
    clinic: string;
    serviceName?: string;
    doctor: string | null;
    nurseAssignments?: Array<{ slot: number; name: string | null; historical: boolean }>;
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
    directAssessment?: string | null;
    medicalRecord: string | null;
    screeningPrint?: string | null;
    initialVitals?: string | null;
}

interface InitialVitalsDraft {
    td_sistole: number | null;
    td_diastole: number | null;
    nadi: number | null;
    respirasi: number | null;
    spo2: number | null;
    suhu: number | null;
    berat_badan: number | null;
    tinggi_badan: number | null;
    lingkar_perut: number | null;
    measuredAt?: string | null;
}

export default function VisitDetail({ visit, permissions, backUrl, links, generalConsent, initialVitals = null }: { generalConsent?: ConsentSummary; initialVitals?: InitialVitalsDraft | null; visit: Visit; permissions: { editVisit: boolean; viewRme: boolean; processScreening: boolean }; backUrl: string; links: VisitLinks }) {
    const correction = useForm({ arrival_time: visit.arrivalTime ?? '', reason: '' });
    const vitalsForm = useForm({
        td_sistole: initialVitals?.td_sistole != null ? String(initialVitals.td_sistole) : '',
        td_diastole: initialVitals?.td_diastole != null ? String(initialVitals.td_diastole) : '',
        nadi: initialVitals?.nadi != null ? String(initialVitals.nadi) : '',
        respirasi: initialVitals?.respirasi != null ? String(initialVitals.respirasi) : '',
        spo2: initialVitals?.spo2 != null ? String(initialVitals.spo2) : '',
        suhu: initialVitals?.suhu != null ? String(initialVitals.suhu) : '',
        berat_badan: initialVitals?.berat_badan != null ? String(initialVitals.berat_badan) : '',
        tinggi_badan: initialVitals?.tinggi_badan != null ? String(initialVitals.tinggi_badan) : '',
        lingkar_perut: initialVitals?.lingkar_perut != null ? String(initialVitals.lingkar_perut) : '',
    });
    const nextStep = permissions.processScreening && links.screening
        ? { label: visit.screeningSubmitted ? 'Perbarui pengkajian awal' : visit.status === 'screening' ? 'Lanjutkan pengkajian awal' : 'Mulai pengkajian awal', href: links.screening, icon: HeartPulse }
        : null;
    const nurseDisplay = (slot: number) => {
        const nurse = visit.nurseAssignments?.find((assignment) => assignment.slot === slot);
        return nurse?.name ? `${nurse.name}${nurse.historical ? ' (riwayat pengkajian)' : ''}` : slot === 1 ? 'Belum ditugaskan' : 'Tidak ada';
    };

    return (
        <>
            <Head title={`Kunjungan ${visit.number}`} />
            <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-neutral-700">Detail layanan</p><h2 className="mt-1 font-sans tabular-nums text-2xl font-semibold tracking-tight text-neutral-950">{visit.number}</h2><p className="mt-1 text-sm text-neutral-500">{visit.date ?? 'Tanggal tidak tersedia'}</p>{(visit.isReservation || visit.pendingReservation) && visit.estimatedArrivalTime && <p className="text-sm text-neutral-500">Perkiraan kedatangan {visit.estimatedArrivalTime}</p>}</div><div className="flex flex-wrap gap-2"><Button asChild variant="secondary"><Link href={backUrl} onClick={(event) => handleBackNavigation(event, backUrl)}><ArrowLeft className="size-4" />Kembali</Link></Button>{links.arrival && <Button onClick={() => router.post(links.arrival!, {}, { preserveScroll: true })}>Catat kedatangan</Button>}{permissions.editVisit && links.edit && <Button asChild variant="secondary"><Link href={links.edit}><Pencil className="size-4" />Edit</Link></Button>}{generalConsent && <Button asChild variant="secondary"><Link href={generalConsent.url}>Tinjau persetujuan umum</Link></Button>}{links.screeningPrint && <Button asChild variant="secondary"><Link href={links.screeningPrint}>Cetak pengkajian</Link></Button>}{links.directAssessment && <Button asChild><Link href={links.directAssessment}><ListChecks className="size-4" />Mulai asesmen obat langsung</Link></Button>}{nextStep && <Button asChild><Link href={nextStep.href}><nextStep.icon className="size-4" />{nextStep.label}</Link></Button>}</div></div>
                <div className="text-sm text-neutral-500">
                    {visit.registeredAt && <p>Didaftarkan {visit.registeredAt} WIB</p>}
                    <p>Kedatangan {visit.arrivalDateTime ? `${visit.arrivalDateTime} WIB` : 'belum tercatat'}</p>
                    {links.arrivalCorrection && <details className="mt-2">
                        <summary className="cursor-pointer text-sm font-medium text-neutral-700">Sesuaikan waktu kedatangan jika diperlukan</summary>
                        <form className="mt-3 max-w-2xl space-y-3" onSubmit={(event) => { event.preventDefault(); correction.post(links.arrivalCorrection!, { preserveScroll: true, onSuccess: () => correction.reset('reason') }); }}>
                            <p className="text-xs">Untuk koreksi atau pencatatan susulan pada tanggal kunjungan ini. Waktu pemeriksaan dan pengesahan tetap tercatat otomatis.</p>
                            <div className="grid gap-3 sm:grid-cols-2">
                            <Field htmlFor="arrival-correction" label="Waktu kedatangan (WIB)" error={correction.errors.arrival_time} required>
                                <Input id="arrival-correction" type="time" required value={correction.data.arrival_time} onChange={(event) => correction.setData('arrival_time', event.target.value)} />
                            </Field>
                            <Field htmlFor="arrival-reason" label="Alasan penyesuaian" error={correction.errors.reason} required>
                                <Input id="arrival-reason" required maxLength={500} value={correction.data.reason} onChange={(event) => correction.setData('reason', event.target.value)} />
                            </Field>
                            </div>
                            <div className="flex justify-end"><Button type="submit" size="sm" variant="secondary" disabled={correction.processing}>Simpan penyesuaian</Button></div>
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
                    <Card className="flex min-w-0 flex-col overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ClipboardList className="size-5" /></span><div className="min-w-0"><CardTitle>Informasi kunjungan</CardTitle><CardDescription className="mt-1">{visit.directMedicine ? 'Poli, dokter, keputusan obat langsung, dan hak layanan.' : 'Poli, dokter, perawat, dan hak layanan.'}</CardDescription></div></div></CardHeader><CardContent className="grid flex-1 content-start gap-x-6 gap-y-4 pt-5 sm:grid-cols-2 sm:pt-6"><Info label="Status"><StatusBadge examinationStarted={visit.examinationStarted} directMedicine={visit.directMedicine} reservation={visit.isReservation} pendingReservation={visit.pendingReservation} status={visit.status} /></Info><Info label="Poliklinik" value={visit.clinic} /><Info label="Jenis layanan" value={visit.serviceName ?? 'Belum diisi'} /><Info label="Dokter" value={visit.doctor ?? 'Belum ditentukan'} />{!visit.directMedicine && <><Info label="Perawat 1" value={nurseDisplay(1)} /><Info label="Perawat 2" value={nurseDisplay(2)} /></>}{visit.directMedicineDecision && <Info label="Keputusan dokter" value={visit.directMedicineDecision === 'no_medicine' ? 'Tidak diperlukan obat' : 'Obat direkomendasikan'} />}{visit.directMedicineNote && <div className="whitespace-pre-wrap sm:col-span-2"><Info label="Catatan klinis dokter" value={visit.directMedicineNote} /></div>}<Info label="Jenis pasien" value={visit.patientType === 'baru' ? 'Pasien baru' : 'Pasien lama'} /><Info label="Verifikasi hak" value={visit.verifiedAt ?? (visit.eligibility?.status === 'pending_verification' ? 'Menunggu verifikasi kepesertaan' : 'Belum diverifikasi')} />{visit.eligibility && <><Info label="Unit kerja" value={visit.eligibility.unit_kerja} /><Info label="Bukti kepesertaan" value={visit.eligibility.referensi_bukti} /></>}{visit.controlNotes && <div className="whitespace-pre-wrap sm:col-span-2"><Info label="Catatan kontrol dokter" value={visit.controlNotes} /></div>}{visit.notes && <div className="sm:col-span-2"><Info label="Catatan" value={visit.notes} /></div>}</CardContent></Card>
                    <Card className="flex min-w-0 flex-col overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UserRound className="size-5" /></span><div className="min-w-0"><CardTitle>Identitas pasien</CardTitle><CardDescription className="mt-1">{visit.patient.medicalRecordNumber}</CardDescription></div></div></CardHeader><CardContent className="flex-1 space-y-4 pt-5 sm:pt-6"><div className="grid gap-x-6 gap-y-4 sm:grid-cols-2"><Info label="Nama pasien">{links.patient ? <Link className="font-semibold text-neutral-700 hover:underline" href={links.patient}>{visit.patient.name}</Link> : visit.patient.name}</Info><Info label="Jenis kelamin / umur" value={`${visit.patient.gender === 'L' ? 'Laki-laki' : visit.patient.gender === 'P' ? 'Perempuan' : 'Belum diisi'}, ${visit.patient.age === null ? 'umur belum diketahui' : `${visit.patient.age} tahun`}`} /><Info label="Golongan darah" value={visit.patient.bloodType} /></div>{permissions.viewRme && links.medicalRecord && <Link className="inline-flex text-sm font-medium text-neutral-700 hover:underline" href={links.medicalRecord}>Lihat rekam medis lengkap →</Link>}{permissions.viewRme && <AllergyHistory value={visit.patient.allergies} />}</CardContent></Card>
                    <Card className="min-w-0 overflow-hidden lg:col-span-2"><CardHeader className="border-b border-neutral-100"><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ListChecks className="size-5" /></span><div className="min-w-0"><CardTitle>Progres pelayanan</CardTitle><CardDescription className="mt-1">Tahapan layanan pasien.</CardDescription></div></div></CardHeader><CardContent className="grid gap-3 pt-5 sm:grid-cols-2 sm:pt-6 xl:grid-cols-3">{visit.progress.map((step, index) => <div className="flex min-w-0 items-start gap-3 rounded-xl border border-neutral-100 bg-neutral-50/50 p-3" key={step.label}><span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${step.done || step.active ? 'bg-neutral-200 text-neutral-800' : 'bg-neutral-100 text-neutral-500'}`}>{step.done ? <Check className="size-4" /> : <span className="text-xs font-semibold">{index + 1}</span>}</span><div className="min-w-0"><p className={`text-sm ${step.done || step.active ? 'font-medium text-neutral-900' : 'text-neutral-500'}`}>{step.label}</p>{step.note && <p className="mt-1 text-xs leading-5 text-neutral-500">{step.note}</p>}</div></div>)}</CardContent></Card>
                    {links.initialVitals && (
                        <Card className="min-w-0 overflow-hidden lg:col-span-2">
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex items-center gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><HeartPulse className="size-5" /></span>
                                    <div className="min-w-0">
                                        <CardTitle>Draf TTV awal pendaftaran</CardTitle>
                                        <CardDescription className="mt-1">
                                            Pengukuran tanda vital objektif awal sebelum pengkajian klinis dan serah terima oleh perawat.{initialVitals?.measuredAt ? ` Terakhir dicatat ${initialVitals.measuredAt} WIB.` : ''}
                                        </CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="pt-5 sm:pt-6">
                                <form
                                    className="space-y-4"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        vitalsForm.post(links.initialVitals!, { preserveScroll: true });
                                    }}
                                >
                                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                        <Field error={vitalsForm.errors.td_sistole} htmlFor="init-td-sistole" label="TD sistole (mmHg)">
                                            <Input id="init-td-sistole" max={300} min={30} onChange={(event) => vitalsForm.setData('td_sistole', event.target.value)} placeholder="120" type="number" value={vitalsForm.data.td_sistole} />
                                        </Field>
                                        <Field error={vitalsForm.errors.td_diastole} htmlFor="init-td-diastole" label="TD diastole (mmHg)">
                                            <Input id="init-td-diastole" max={200} min={20} onChange={(event) => vitalsForm.setData('td_diastole', event.target.value)} placeholder="80" type="number" value={vitalsForm.data.td_diastole} />
                                        </Field>
                                        <Field error={vitalsForm.errors.nadi} htmlFor="init-nadi" label="Nadi (x/menit)">
                                            <Input id="init-nadi" max={300} min={20} onChange={(event) => vitalsForm.setData('nadi', event.target.value)} placeholder="76" type="number" value={vitalsForm.data.nadi} />
                                        </Field>
                                        <Field error={vitalsForm.errors.respirasi} htmlFor="init-respirasi" label="Respirasi (x/menit)">
                                            <Input id="init-respirasi" max={100} min={4} onChange={(event) => vitalsForm.setData('respirasi', event.target.value)} placeholder="18" type="number" value={vitalsForm.data.respirasi} />
                                        </Field>
                                        <Field error={vitalsForm.errors.spo2} htmlFor="init-spo2" label="SpO2 (%)">
                                            <Input id="init-spo2" max={100} min={30} onChange={(event) => vitalsForm.setData('spo2', event.target.value)} placeholder="99" type="number" value={vitalsForm.data.spo2} />
                                        </Field>
                                        <Field error={vitalsForm.errors.suhu} htmlFor="init-suhu" label="Suhu (°C)">
                                            <Input id="init-suhu" max={45} min={30} onChange={(event) => vitalsForm.setData('suhu', event.target.value)} placeholder="36.5" step="0.1" type="number" value={vitalsForm.data.suhu} />
                                        </Field>
                                        <Field error={vitalsForm.errors.berat_badan} htmlFor="init-bb" label="Berat badan (kg)">
                                            <Input id="init-bb" max={500} min={0.1} onChange={(event) => vitalsForm.setData('berat_badan', event.target.value)} placeholder="62" step="0.1" type="number" value={vitalsForm.data.berat_badan} />
                                        </Field>
                                        <Field error={vitalsForm.errors.tinggi_badan} htmlFor="init-tb" label="Tinggi badan (cm)">
                                            <Input id="init-tb" max={300} min={1} onChange={(event) => vitalsForm.setData('tinggi_badan', event.target.value)} placeholder="168" step="0.1" type="number" value={vitalsForm.data.tinggi_badan} />
                                        </Field>
                                        <Field error={vitalsForm.errors.lingkar_perut} htmlFor="init-lp" label="Lingkar perut (cm)">
                                            <Input id="init-lp" max={300} min={1} onChange={(event) => vitalsForm.setData('lingkar_perut', event.target.value)} placeholder="82" step="0.1" type="number" value={vitalsForm.data.lingkar_perut} />
                                        </Field>
                                    </div>
                                    <div className="flex justify-end border-t border-neutral-100 pt-4">
                                        <Button disabled={vitalsForm.processing} type="submit">
                                            {vitalsForm.processing ? 'Menyimpan…' : 'Simpan draf TTV awal'}
                                        </Button>
                                    </div>
                                </form>
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>
        </>
    );
}

function Info({ label, value, children }: { label: string; value?: string | null; children?: React.ReactNode }) {
    return <div><p className="text-xs font-medium text-neutral-500">{label}</p><div className="mt-1 whitespace-pre-wrap break-words text-sm text-neutral-900 [overflow-wrap:anywhere]">{children ?? value ?? 'Belum diisi'}</div></div>;
}
