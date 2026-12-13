import { procedurePlanLocation, type DentalProcedurePlanLocation } from '@/lib/dental-procedure-location';
import { clinicBrand } from '@/components/clinic-brand';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useRef, useState, type FormEvent, type PointerEvent } from 'react';

interface Point {
    x: number;
    y: number;
}

export interface SnapshotData {
    patient: string;
    medical_record_number: string;
    signer_name: string;
    signer_relationship: string;
    relationship_label?: string;
    representative_verification?: string | null;
    decision: 'accepted' | 'refused' | 'withdrawn';
    reason?: string | null;
    plan: DentalProcedurePlanLocation & {
        name: string;
        tooth?: string | null;
        quantity: number;
        code?: string | null;
    };
    explanation: Record<string, string>;
}

interface Props {
    snapshot: SnapshotData | null;
    token: string | null;
    pairUrl: string | null;
    signUrl: string | null;
    submitted: boolean;
    nurseDevice?: boolean;
}

const EXPLANATION_FIELDS: ReadonlyArray<readonly [string, string]> = [
    ['indication', 'Diagnosis dan indikasi'],
    ['method', 'Cara dan tahapan'],
    ['benefits', 'Tujuan dan manfaat'],
    ['risks', 'Risiko dan komplikasi'],
    ['alternatives', 'Alternatif dan risikonya'],
    ['without_procedure', 'Konsekuensi bila tidak dilakukan'],
    ['prognosis', 'Prognosis'],
];

const DECISION_LABELS: Record<SnapshotData['decision'], string> = {
    accepted: 'setuju',
    refused: 'menolak',
    withdrawn: 'mencabut persetujuan',
};

export default function ProcedureSignaturePatient({ snapshot, pairUrl, signUrl, submitted, nurseDevice = false }: Props) {
    const pageErrors = (usePage().props.errors ?? {}) as Record<string, string | undefined>;
    const pairForm = useForm({ pair_code: '' });
    const [confirmed, setConfirmed] = useState(false);
    const [witnessed, setWitnessed] = useState(false);
    const [localSignatureError, setLocalSignatureError] = useState('');
    const [submittingSignature, setSubmittingSignature] = useState(false);
    const [hasStroke, setHasStroke] = useState(false);

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const strokesRef = useRef<Point[][]>([]);
    const activePointerRef = useRef<number | null>(null);

    function toCanvasPoint(event: PointerEvent<HTMLCanvasElement>): Point | null {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        return {
            x: Math.max(0, Math.min(599, Math.round(((event.clientX - rect.left) * 600) / rect.width))),
            y: Math.max(0, Math.min(199, Math.round(((event.clientY - rect.top) * 200) / rect.height))),
        };
    }

    function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
        if (submittingSignature || activePointerRef.current !== null || strokesRef.current.length >= 40) return;
        const next = toCanvasPoint(event);
        if (!next) return;
        activePointerRef.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        strokesRef.current.push([next]);
        if (localSignatureError) setLocalSignatureError('');
    }

    function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
        if (event.pointerId !== activePointerRef.current) return;
        const stroke = strokesRef.current.at(-1);
        if (!stroke || stroke.length >= 250) return;
        const previous = stroke.at(-1);
        const next = toCanvasPoint(event);
        if (!previous || !next || Math.hypot(next.x - previous.x, next.y - previous.y) < 2) return;
        stroke.push(next);
        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) return;
        ctx.beginPath();
        ctx.moveTo(previous.x, previous.y);
        ctx.lineTo(next.x, next.y);
        ctx.strokeStyle = '#141414';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.stroke();
        if (!hasStroke) setHasStroke(true);
    }

    function releasePointer(event: PointerEvent<HTMLCanvasElement>) {
        if (event.pointerId === activePointerRef.current) {
            activePointerRef.current = null;
            if (strokesRef.current.at(-1)?.length === 1) strokesRef.current.pop();
        }
    }

    function clearSignature() {
        strokesRef.current = [];
        setHasStroke(false);
        activePointerRef.current = null;
        const ctx = canvasRef.current?.getContext('2d');
        ctx?.clearRect(0, 0, 600, 200);
        setLocalSignatureError('');
    }

    function submitPair(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!pairUrl) return;
        pairForm.post(pairUrl, { preserveScroll: true });
    }

    function submitSignature(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!signUrl || submittingSignature) return;
        const lines = strokesRef.current.filter((stroke) => stroke.length > 1);
        const uniquePoints = new Set(lines.flat().map(({ x, y }) => `${x}:${y}`));
        if (uniquePoints.size < 4) {
            setLocalSignatureError('Bubuhkan tanda tangan terlebih dahulu.');
            return;
        }
        setLocalSignatureError('');
        setSubmittingSignature(true);
        router.post(
            signUrl,
            {
                confirmed: confirmed ? '1' : '',
                ...(nurseDevice ? { witnessed: witnessed ? '1' : '' } : {}),
                signature: JSON.stringify(lines),
            },
            {
                preserveScroll: true,
                onFinish: () => setSubmittingSignature(false),
            },
        );
    }

    const signatureError = localSignatureError || pageErrors.signature || '';

    return (
        <>
            {!nurseDevice && <Head title="Keputusan tindakan pasien" />}
            <div className="min-h-screen bg-canvas px-4 py-8 text-neutral-950">
                <main className="mx-auto w-full max-w-3xl space-y-6 rounded-2xl border border-neutral-200 bg-surface p-5 shadow-xs sm:p-8">
                    <header className="flex items-center gap-3.5 border-b border-neutral-100 pb-4">
                        <img alt="" className="size-11 shrink-0 object-contain" src={clinicBrand.logo} />
                        <div className="min-w-0">
                            <p className="text-sm font-medium text-neutral-600">Klinik Pratama Kementerian Pariwisata</p>
                            <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-neutral-950 sm:text-2xl">
                                Keputusan tindakan pasien
                            </h1>
                        </div>
                    </header>

                    {submitted ? (
                        <div className="space-y-3">
                            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium leading-6 text-emerald-950" role="status">
                                Tanda tangan diterima. Beri tahu perawat saksi agar bukti dapat diselesaikan.
                            </p>
                            <p className="text-sm text-neutral-600">
                                Jika formulir dibuka dari perangkat petugas, tutup tab ini untuk kembali ke sesi tanda tangan. Jika Anda memindai QR melalui ponsel, Anda dapat menutup halaman ini.
                            </p>
                        </div>
                    ) : !snapshot ? (
                        <form className="space-y-4" onSubmit={submitPair}>
                            <Field
                                error={pairForm.errors.pair_code ?? pageErrors.pair_code}
                                htmlFor="pair-code"
                                label="Masukkan kode pendamping 6 digit dari dokter"
                                required
                            >
                                <Input
                                    autoComplete="one-time-code"
                                    className="text-base tracking-widest tabular-nums"
                                    id="pair-code"
                                    inputMode="numeric"
                                    maxLength={6}
                                    name="pair_code"
                                    onChange={(event) => pairForm.setData('pair_code', event.target.value.replace(/\D+/g, '').slice(0, 6))}
                                    pattern="[0-9]{6}"
                                    placeholder="6 digit kode pendamping"
                                    required
                                    value={pairForm.data.pair_code}
                                />
                            </Field>
                            <div className="flex justify-end">
                                <Button disabled={pairForm.processing || pairForm.data.pair_code.length !== 6} type="submit">
                                    {pairForm.processing ? 'Memeriksa…' : 'Lihat penjelasan'}
                                </Button>
                            </div>
                        </form>
                    ) : (
                        <>
                            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5">
                                <p className="text-base font-semibold text-neutral-950">
                                    {snapshot.plan.name} {procedurePlanLocation(snapshot.plan) ? `· ${procedurePlanLocation(snapshot.plan)}` : ''}
                                </p>
                                <p className="mt-1 text-sm text-neutral-600">
                                    Jumlah {snapshot.plan.quantity}{snapshot.plan.code ? ` · Kode ${snapshot.plan.code}` : ''}
                                </p>
                                <p className="mt-1 text-sm text-neutral-600">
                                    Pasien {snapshot.patient} · Penanda tangan {snapshot.signer_name}
                                </p>
                                <p className="mt-1 text-sm text-neutral-600">
                                    Hubungan dengan pasien: {snapshot.relationship_label ?? snapshot.signer_relationship}
                                </p>
                                {snapshot.representative_verification && (
                                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-neutral-600">
                                        Dasar kewenangan wakil: {snapshot.representative_verification}
                                    </p>
                                )}
                            </div>

                            <dl className="grid gap-4 sm:grid-cols-2">
                                {EXPLANATION_FIELDS.map(([key, label]) => (
                                    <div
                                        className={`rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3.5 ${key === 'prognosis' ? 'sm:col-span-2' : ''}`}
                                        key={key}
                                    >
                                        <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-600">{label}</dt>
                                        <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-neutral-800">
                                            {snapshot.explanation[key]}
                                        </dd>
                                    </div>
                                ))}
                            </dl>

                            <div className="space-y-1.5 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                                <p className="text-sm font-medium text-neutral-900">
                                    Keputusan yang akan dicatat adalah <strong>{DECISION_LABELS[snapshot.decision]}</strong>. Jika berbeda dengan pilihan Anda, beri tahu dokter.
                                </p>
                                {snapshot.reason && (
                                    <p className="whitespace-pre-wrap break-words text-sm text-neutral-700">{snapshot.reason}</p>
                                )}
                            </div>

                            {nurseDevice && <Field htmlFor="nurse-signature-witness" label="Konfirmasi perawat saksi" error={pageErrors.witnessed}><label className="flex items-start gap-2 text-sm"><Checkbox id="nurse-signature-witness" checked={witnessed} onCheckedChange={(value) => setWitnessed(value === true)} /><span>Saya hadir, memeriksa identitas pasien atau wakil, dan menyaksikan keputusan serta tanda tangan di perangkat ini.</span></label></Field>}
                            <form className="space-y-4 border-t border-neutral-100 pt-5" id="signature-form" onSubmit={submitSignature}>
                                <div className="space-y-1">
                                    <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-6 text-neutral-800" htmlFor="patient-consent-confirmed">
                                        <Checkbox
                                            checked={confirmed}
                                            className="mt-1 shrink-0"
                                            id="patient-consent-confirmed"
                                            onCheckedChange={(checked) => setConfirmed(checked === true)}
                                        />
                                        <span>Saya telah mendapat penjelasan dan mengonfirmasi keputusan di atas.</span>
                                    </label>
                                    {pageErrors.confirmed && (
                                        <p className="text-xs text-red-700" role="alert">{pageErrors.confirmed}</p>
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <p className="text-sm font-semibold text-neutral-900" id="canvas-label">
                                        Bubuhkan tanda tangan Anda
                                    </p>
                                    <canvas
                                        aria-labelledby="canvas-label"
                                        className="w-full touch-none rounded-xl border border-neutral-300 bg-white"
                                        height={200}
                                        id="signature-pad"
                                        onLostPointerCapture={releasePointer}
                                        onPointerCancel={releasePointer}
                                        onPointerDown={handlePointerDown}
                                        onPointerMove={handlePointerMove}
                                        onPointerUp={releasePointer}
                                        ref={canvasRef}
                                        width={600}
                                    />
                                    {signatureError && (
                                        <p className="text-sm text-red-700" id="signature-error" role="alert">
                                            {signatureError}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                                    <Button id="clear-signature" disabled={!hasStroke || submittingSignature} onClick={clearSignature} type="button" variant="secondary">
                                        Hapus goresan
                                    </Button>
                                    <Button disabled={!hasStroke || !confirmed || (nurseDevice && !witnessed) || submittingSignature} type="submit">
                                        {submittingSignature ? 'Mengirim…' : 'Kirim keputusan'}
                                    </Button>
                                </div>
                            </form>
                        </>
                    )}
                </main>
            </div>
        </>
    );
}
