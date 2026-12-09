import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { FormActionFooter } from '@/components/ui/form-action-footer';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Textarea } from '@/components/ui/textarea';
import { getAllergyStatus } from '@/lib/allergy-status';
import { Head, useForm } from '@inertiajs/react';
import { CircleCheck, CircleHelp, ClipboardCheck, Pill, ShieldCheck, TriangleAlert } from 'lucide-react';
import { type FormEvent } from 'react';

interface RecordData {
    id: number;
    number: string;
    patient: string;
    medicalRecordNumber: string;
    allergies: string | null;
    medicine: string;
    quantity: number;
    unit: string;
    instruction: string;
    source: string;
    doctor: string;
    verifiedAt: string | null;
    doctorClinicalChecked: boolean;
    doctorCounselingGiven: boolean;
    doctorNotes: string | null;
    adjustedFrom: { jumlah: number; aturan_pakai: string } | null;
}

type Check = 'administrative_review' | 'pharmaceutical_review' | 'clinical_review' | 'recipient_verified' | 'counseling_completed';

interface Data extends Record<Check, boolean> {
    recipient_name: string;
    recipient_relationship: string;
    counseling_notes: string;
    status?: string;
    obat_id?: string;
}

const checks: [Check, string][] = [
    ['administrative_review', 'Identitas pasien dan permintaan telah diperiksa'],
    ['pharmaceutical_review', 'Bentuk, kekuatan, jumlah dan aturan pakai telah diperiksa'],
    ['clinical_review', 'Indikasi, dosis, alergi, interaksi dan kontraindikasi telah ditelaah'],
    ['recipient_verified', 'Identitas penerima telah diperiksa'],
    ['counseling_completed', 'Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan'],
];

export default function Handover({ record }: { record: RecordData }) {
    const form = useForm<Data>({
        administrative_review: false,
        pharmaceutical_review: false,
        clinical_review: false,
        recipient_verified: false,
        counseling_completed: false,
        recipient_name: record.patient,
        recipient_relationship: 'Pasien sendiri',
        counseling_notes: '',
    });

    const allergyStatus = getAllergyStatus([record.allergies]);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(`/farmasi/pemberian-obat/${record.id}/serahkan`, { preserveScroll: 'errors', replace: true });
    }

    return (
        <>
            <Head title={`Serahkan obat ${record.number}`} />
            <div className="space-y-6">
                <PageHeaderWithActions
                    backHref="/farmasi/pemberian-obat"
                    backLabel="Kembali ke obat langsung"
                    badges={<Badge variant="secondary">{record.source}</Badge>}
                    eyebrow="Pelayanan farmasi · Obat langsung"
                    subtitle={`${record.patient} · No. RM ${record.medicalRecordNumber} · ${record.number}`}
                    title="Siapkan & serahkan obat langsung"
                />

                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                <Pill className="size-5" />
                            </span>
                            <div>
                                <CardTitle>Pasien dan rincian obat</CardTitle>
                                <CardDescription className="mt-1">
                                    Pastikan identitas pasien, status alergi, obat, jumlah, dan aturan pakai sesuai sebelum penyerahan.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(15rem,1.2fr)] lg:items-center">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Pasien</p>
                            <p className="mt-1 text-sm font-semibold text-neutral-950">{record.patient}</p>
                            <p className="mt-0.5 font-sans text-xs tabular-nums text-neutral-500">No. RM {record.medicalRecordNumber}</p>
                        </div>
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Obat &amp; jumlah</p>
                            <p className="mt-1 text-sm font-semibold text-neutral-950">{record.medicine}</p>
                            <p className="mt-0.5 text-xs tabular-nums text-neutral-600">
                                {record.quantity} {record.unit}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Aturan pakai</p>
                            <p className="mt-1 text-sm font-medium text-neutral-900">{record.instruction}</p>
                        </div>
                        <div
                            className={
                                allergyStatus.state === 'reported'
                                    ? 'flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900'
                                    : 'flex items-start gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-sm text-neutral-700'
                            }
                        >
                            {allergyStatus.state === 'reported' ? (
                                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                            ) : allergyStatus.state === 'none' ? (
                                <CircleCheck className="mt-0.5 size-4 shrink-0 text-neutral-500" />
                            ) : (
                                <CircleHelp className="mt-0.5 size-4 shrink-0 text-neutral-500" />
                            )}
                            <span>
                                <strong>Status alergi:</strong> {allergyStatus.label}
                                {allergyStatus.state === 'unknown' ? '. Periksa kembali sebelum menyerahkan.' : ''}
                            </span>
                        </div>
                    </CardContent>
                </Card>

                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                <ShieldCheck className="size-5" />
                            </span>
                            <div>
                                <CardTitle>Verifikasi klinis dokter</CardTitle>
                                <CardDescription className="mt-1">
                                    Ringkasan verifikasi medis dan penyesuaian dokter sebelum obat disiapkan.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4 p-5 sm:p-6">
                        <dl className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Dokter verifikator</dt>
                                <dd className="mt-1 text-sm font-semibold text-neutral-950">{record.doctor}</dd>
                            </div>
                            <div>
                                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Waktu verifikasi</dt>
                                <dd className="mt-1 text-sm text-neutral-700 tabular-nums">{record.verifiedAt ?? 'Belum tercatat'}</dd>
                            </div>
                        </dl>

                        <div className="space-y-2 rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-4 text-sm text-emerald-900">
                            {record.doctorClinicalChecked && (
                                <p className="flex items-start gap-2">
                                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                                    <span>Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa</span>
                                </p>
                            )}
                            {record.doctorCounselingGiven && (
                                <p className="flex items-start gap-2">
                                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                                    <span>Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan</span>
                                </p>
                            )}
                        </div>

                        {record.doctorNotes && (
                            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-sm text-neutral-700">
                                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Catatan dokter</p>
                                <p className="mt-1 whitespace-pre-wrap">{record.doctorNotes}</p>
                            </div>
                        )}

                        {record.adjustedFrom && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950">
                                Dokter menyesuaikan dari <strong>{record.adjustedFrom.jumlah} {record.unit}</strong> ({record.adjustedFrom.aturan_pakai}) menjadi{' '}
                                <strong>{record.quantity} {record.unit}</strong> ({record.instruction}).
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                                <ClipboardCheck className="size-5" />
                            </span>
                            <div>
                                <CardTitle>Telaah dan penyerahan apoteker</CardTitle>
                                <CardDescription className="mt-1">
                                    Lengkapi identitas penerima, daftar periksa telaah kefarmasian, dan catatan konseling sebelum memotong stok.
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-5 sm:p-6">
                        <form className="space-y-6" onSubmit={submit}>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Field error={form.errors.recipient_name} htmlFor="recipient-name" label="Nama penerima">
                                    <Input
                                        id="recipient-name"
                                        onChange={(event) => form.setData('recipient_name', event.target.value)}
                                        value={form.data.recipient_name}
                                    />
                                </Field>
                                <Field error={form.errors.recipient_relationship} htmlFor="recipient-relationship" label="Hubungan dengan pasien">
                                    <Input
                                        id="recipient-relationship"
                                        onChange={(event) => form.setData('recipient_relationship', event.target.value)}
                                        value={form.data.recipient_relationship}
                                    />
                                </Field>
                            </div>

                            <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4">
                                {checks.map(([key, label]) => (
                                    <div key={key}>
                                        <label className="flex items-start gap-2.5 text-sm leading-5 text-neutral-700" htmlFor={key}>
                                            <Checkbox
                                                checked={form.data[key]}
                                                className="mt-0.5"
                                                id={key}
                                                onCheckedChange={(checked) => form.setData(key, checked === true)}
                                            />
                                            <span>{label}</span>
                                        </label>
                                        {form.errors[key] && <p className="mt-1 text-xs text-red-600">{form.errors[key]}</p>}
                                    </div>
                                ))}
                            </div>

                            <Field
                                error={form.errors.counseling_notes}
                                htmlFor="counseling-notes"
                                label="Catatan konseling dan pemahaman penerima"
                                required
                            >
                                <Textarea
                                    id="counseling-notes"
                                    maxLength={2000}
                                    minLength={10}
                                    onChange={(event) => form.setData('counseling_notes', event.target.value)}
                                    placeholder="Catat poin konseling cara pakai, penyimpanan, dan konfirmasi pemahaman penerima"
                                    required
                                    value={form.data.counseling_notes}
                                />
                            </Field>

                            {form.errors.status && (
                                <Alert dismissible={false} variant="destructive">
                                    <AlertDescription>{form.errors.status}</AlertDescription>
                                </Alert>
                            )}
                            {form.errors.obat_id && (
                                <Alert dismissible={false} variant="destructive">
                                    <AlertDescription>{form.errors.obat_id}</AlertDescription>
                                </Alert>
                            )}

                            <FormActionFooter>
                                <Button disabled={form.processing} type="submit">
                                    <ClipboardCheck className="size-4" />
                                    {form.processing ? 'Memproses…' : 'Konfirmasi penyerahan & potong stok'}
                                </Button>
                            </FormActionFooter>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
