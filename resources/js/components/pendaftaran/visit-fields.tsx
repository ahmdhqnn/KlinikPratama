import { LoadingField } from '@/components/loading-skeletons';
import { VisitNurseFields, type NurseCandidate } from '@/components/kunjungan/visit-nurse-fields';
import { UrgentRegistrationFields } from '@/components/kunjungan/urgent-registration-fields';
import { QuotaAdvisory } from '@/components/pendaftaran/quota-advisory';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useEffect, useRef, useState } from 'react';

interface Option {
    id: number;
    name: string;
    type?: string;
}

export interface VisitFormValues {
    tanggal: string;
    estimated_arrival_time: string;
    poliklinik_id: string;
    layanan_poli_id: string;
    dokter_id: string;
    perawat_1_id: string;
    perawat_2_id: string;
    nurse_assignment_revision?: string;
    catatan: string;
    urgent_registration: string;
    urgent_reason: string;
}

interface Props {
    clinics: Option[];
    clinicServices?: { id: number; clinicId: number; name: string; code?: string }[];
    nurseCandidates?: NurseCandidate[];
    clinicLocked?: boolean;
    plannedDoctor?: Option | null;
    today: string;
    doctorsUrl: string;
    quotaUrl?: string;
    existingSlot?: { clinicId: string; date: string; pending: boolean };
    values: VisitFormValues;
    errors: Partial<Record<keyof VisitFormValues, string>>;
    onChange: (fields: Partial<VisitFormValues>) => void;
}

interface ScheduledDoctor {
    id: number;
    nama: string;
    poliklinik_id: number;
    poliklinik_nama: string;
}

export function VisitFields({ clinics, clinicServices = [], nurseCandidates = [], today, doctorsUrl, quotaUrl, existingSlot, values, errors, onChange, clinicLocked = false, plannedDoctor }: Props) {
    const isDental = clinics.find((clinic) => String(clinic.id) === values.poliklinik_id)?.type === 'gigi';
    const directMedicine = ['PU-OBAT', 'PG-OBAT'].includes(clinicServices.find((service) => String(service.id) === values.layanan_poli_id)?.code ?? '');
    const [doctors, setDoctors] = useState<ScheduledDoctor[]>([]);
    const [loadedDate, setLoadedDate] = useState<string | null>(null);
    const [doctorLoadError, setDoctorLoadError] = useState(false);
    const onChangeRef = useRef(onChange);

    useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

    useEffect(() => {
        if (!values.tanggal) {
            setDoctors([]);
            setLoadedDate(null);
            setDoctorLoadError(false);
            return;
        }

        const abortController = new AbortController();
        setLoadedDate(null);
        setDoctorLoadError(false);

        fetch(`${doctorsUrl}?tanggal=${encodeURIComponent(values.tanggal || today)}`, {
            headers: { Accept: 'application/json' },
            signal: abortController.signal,
        })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error('Gagal memuat jadwal dokter.');
                }

                return response.json() as Promise<ScheduledDoctor[]>;
            })
            .then((availableDoctors) => {
                if (!abortController.signal.aborted) setDoctors(availableDoctors);
            })
            .catch(() => {
                if (abortController.signal.aborted) {
                    return;
                }

                setDoctorLoadError(true);
                setDoctors([]);
            })
            .finally(() => {
                if (!abortController.signal.aborted) {
                    setLoadedDate(values.tanggal);
                }
            });

        return () => abortController.abort();
    }, [doctorsUrl, today, values.tanggal]);

    const loadingDoctors = Boolean(values.tanggal && loadedDate !== values.tanggal);
    const clinicDoctors = doctors.filter((doctor) => doctor.poliklinik_id.toString() === values.poliklinik_id);

    useEffect(() => {
        if (loadingDoctors || doctorLoadError || !values.poliklinik_id) {
            return;
        }

        if (!plannedDoctor && clinicDoctors.length === 1 && values.dokter_id !== clinicDoctors[0].id.toString()) {
            onChangeRef.current({ dokter_id: clinicDoctors[0].id.toString() });
        } else if (values.dokter_id && !clinicDoctors.some((doctor) => doctor.id.toString() === values.dokter_id)) {
            onChangeRef.current({ dokter_id: '' });
        }
    }, [clinicDoctors, doctorLoadError, loadingDoctors, plannedDoctor, values.dokter_id, values.poliklinik_id]);

    const displayedDoctors = values.poliklinik_id ? clinicDoctors : doctors;
    const selectedDoctor = values.poliklinik_id
        ? values.dokter_id
        : doctors.find((doctor) => `${doctor.poliklinik_id}:${doctor.id}` === values.dokter_id)
            ? values.dokter_id
            : '';

    function selectDoctor(value: string) {
        if (!values.poliklinik_id && value) {
            const [clinicId, doctorId] = value.split(':');
            onChange({ poliklinik_id: clinicId, layanan_poli_id: '', dokter_id: doctorId, perawat_1_id: '', perawat_2_id: '' });

            return;
        }

        onChange({ dokter_id: value });
    }

    return (
        <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
                <Field error={errors.poliklinik_id} htmlFor="poliklinik_id" label="Poliklinik tujuan" required>
                    <Select disabled={clinicLocked} aria-describedby={errors.poliklinik_id ? 'poliklinik_id-error' : undefined} id="poliklinik_id" onChange={(event) => {
                        onChange({ estimated_arrival_time: '', poliklinik_id: event.target.value, layanan_poli_id: '', dokter_id: '', perawat_1_id: '', perawat_2_id: '', tanggal: values.tanggal >= today ? values.tanggal : today });
                    }} required value={values.poliklinik_id}>
                        <option value="">Pilih poliklinik</option>
                        {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
                    </Select>
                </Field>
                <Field error={errors.layanan_poli_id} htmlFor="layanan_poli_id" label="Jenis layanan" required>
                    <Select id="layanan_poli_id" disabled={!values.poliklinik_id} required value={values.layanan_poli_id} onChange={(event) => onChange({ layanan_poli_id: event.target.value, perawat_1_id: '', perawat_2_id: '', urgent_registration: '0', urgent_reason: '' })}>
                        <option value="">Pilih jenis layanan</option>
                        {clinicServices.filter((service) => String(service.clinicId) === values.poliklinik_id).map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                    </Select>
                </Field>
                <Field error={doctorLoadError ? 'Jadwal dokter gagal dimuat. Muat ulang halaman untuk mencoba kembali.' : errors.dokter_id} htmlFor="dokter_id" label="Dokter terjadwal" required>
                    <LoadingField label="Memuat jadwal dokter…" loading={loadingDoctors}>
                        <Select aria-describedby={(errors.dokter_id || doctorLoadError) ? 'dokter_id-error' : undefined} disabled={loadingDoctors || doctorLoadError || displayedDoctors.length === 0} id="dokter_id" required onChange={(event) => selectDoctor(event.target.value)} value={selectedDoctor}>
                            <option value="">{doctorLoadError ? 'Jadwal dokter tidak tersedia' : displayedDoctors.length ? 'Pilih dokter' : 'Tidak ada dokter terjadwal'}</option>
                            {displayedDoctors.map((doctor) => (
                                <option key={`${doctor.poliklinik_id}:${doctor.id}`} value={values.poliklinik_id ? doctor.id : `${doctor.poliklinik_id}:${doctor.id}`}>
                                    {doctor.nama}{values.poliklinik_id ? '' : ` · ${doctor.poliklinik_nama}`}
                                </option>
                            ))}
                        </Select>
                    </LoadingField>
                    {plannedDoctor && !loadingDoctors && !doctorLoadError && !clinicDoctors.some((doctor) => doctor.id === plannedDoctor.id) && (
                        <p className="text-xs leading-5 text-neutral-600">{plannedDoctor.name} tidak terjadwal pada poli dan tanggal ini. Pilih tanggal praktiknya atau pilih dokter lain secara manual.</p>
                    )}
                </Field>
                <Field error={errors.tanggal} htmlFor="reservation-date" label={isDental ? 'Tanggal kunjungan Poli Gigi' : 'Tanggal kunjungan'} required>
                    <DatePicker id="reservation-date" min={today} required value={values.tanggal} onChange={(event) => onChange({ tanggal: event.target.value, estimated_arrival_time: event.target.value > today ? values.estimated_arrival_time : '', dokter_id: plannedDoctor ? values.dokter_id || String(plannedDoctor.id) : '' })} />
                    <p className="text-xs leading-5 text-neutral-500">{plannedDoctor ? 'Gunakan tanggal pilihan dokter. Jika perlu dijadwalkan ulang, pilih tanggal sesuai jadwal praktik.' : !loadingDoctors && !doctorLoadError && values.tanggal && displayedDoctors.length === 0 ? 'Belum ada dokter terjadwal pada tanggal ini. Pilih tanggal praktik lain.' : isDental ? 'Poli Gigi tersedia untuk kunjungan hari ini atau tanggal berikutnya sesuai jadwal praktik.' : 'Poli Umum tersedia untuk kunjungan hari ini sesuai jadwal praktik.'}</p>
                </Field>
                {isDental && values.tanggal > today && <Field className="md:col-span-2" error={errors.estimated_arrival_time} htmlFor="estimated-arrival-time" label="Perkiraan jam kedatangan">
                    <Input id="estimated-arrival-time" type="time" value={values.estimated_arrival_time} onChange={(event) => onChange({ estimated_arrival_time: event.target.value })} />
                    <p className="text-xs text-neutral-500">Pelayanan tetap mengikuti antrean dan prioritas klinis.</p>
                </Field>}
                <VisitNurseFields clinicId={values.poliklinik_id} serviceId={values.layanan_poli_id} clinicServices={clinicServices} clinics={clinics} candidates={nurseCandidates} first={values.perawat_1_id} second={values.perawat_2_id} errors={errors} onChange={onChange} />
                <div className="rounded-xl bg-neutral-50 p-4 md:col-span-2"><p className="text-sm font-medium">Fasilitas klinik internal</p><p className="mt-1 text-xs text-neutral-500">Pendaftaran mengikuti ketersediaan jadwal dokter. Verifikasi kepesertaan internal dilakukan oleh admin.</p></div>
            </div>
            <Field error={errors.catatan} htmlFor="catatan" label="Catatan kunjungan">
                <Textarea aria-describedby={errors.catatan ? 'catatan-error' : undefined} id="catatan" onChange={(event) => onChange({ catatan: event.target.value })} placeholder="Catat informasi rujukan awal atau keterangan administratif secara ringkas dan objektif" value={values.catatan} />
            </Field>
            {!directMedicine && <UrgentRegistrationFields value={values.urgent_registration} reason={values.urgent_reason} errors={errors} onChange={(field, value) => onChange({ [field]: value })} />}
            <QuotaAdvisory url={quotaUrl} clinicId={values.poliklinik_id} date={values.tanggal} existingSlot={Boolean(existingSlot && !existingSlot.pending && existingSlot.clinicId === values.poliklinik_id && existingSlot.date === values.tanggal)} />
        </div>
    );
}
