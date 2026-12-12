import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { DentalLocationPicker, type DentalLocationValue } from '@/components/pemeriksaan/dental-location-picker';
import { cn } from '@/lib/utils';
import { Link, router, useForm } from '@inertiajs/react';
import { CheckCircle2, FileSignature, HeartPulse, Play, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

export interface MasterDentalTreatment {
    id: number;
    name: string;
    icd9Code?: string | null;
    canDelegateToNurse?: boolean;
    consentMode?: string;
    consentModeLabel?: string;
    defaultDentalRegion?: string | null;
}

export interface DentalCatalogProcedureMeta {
    code: string;
    label: string;
    default_icd9cm: string;
    default_dental_region: string;
    consent_mode: string;
    can_delegate_to_nurse: boolean;
    service_tags: string[];
}

export interface RecordedDentalProcedure {
    id: number;
    name: string;
    code: string | null;
    quantity: number;
    toothFdi: string | null;
    dentalRegion?: string | null;
    toothFdis?: string[];
    surfaces?: string | null;
    locationLabel?: string | null;
    note: string | null;
    executionRole: string;
    codingStatus?: string;
    completed?: boolean;
    inlineConsentUrl?: string | null;
    consent?: {
        decision: string;
        currentId: number | null;
        recordedAt: string | null;
        planMatches: boolean;
        requiredReview: boolean;
        signaturePending?: boolean;
        doctorStartRequired?: boolean;
        doctorStartedAt?: string | null;
        effectiveMode?: string;
        effectiveModeLabel?: string;
        canPerform?: boolean;
        url: string;
    } | null;
}

interface Icd9Suggestion {
    id: number;
    code: string;
    display: string;
    release: string;
}

interface Props {
    visitId: number;
    editable: boolean;
    serviceCode?: string | null;
    masterTreatments: MasterDentalTreatment[];
    catalogProcedures: DentalCatalogProcedureMeta[];
    recordedProcedures: RecordedDentalProcedure[];
    selectedTooth?: string;
    selectedSurfaces?: string[];
    allowedTeeth: string[];
    inlineConsentEnabled: boolean;
    procedureSearchUrl: string;
    onOpenConsent?: (url: string) => void;
}

const consentDecisionLabels: Record<string, string> = {
    accepted: 'Persetujuan tertulis tercatat',
    oral: 'Persetujuan lisan tercatat',
    not_required: 'General Consent dikonfirmasi',
    emergency: 'Pengecualian darurat',
    refused: 'Ditolak pasien',
    withdrawn: 'Persetujuan dicabut',
};

export function DentalQuickProcedure({
    visitId,
    editable,
    serviceCode,
    masterTreatments,
    catalogProcedures,
    recordedProcedures,
    selectedTooth = '',
    selectedSurfaces = [],
    allowedTeeth,
    inlineConsentEnabled,
    procedureSearchUrl,
    onOpenConsent,
}: Props) {
    const [filter, setFilter] = useState('');
    const [mode, setMode] = useState<'catalog' | 'manual'>('catalog');
    const [selectedMaster, setSelectedMaster] = useState<MasterDentalTreatment | null>(null);
    const [icd9Query, setIcd9Query] = useState('');
    const [icd9Results, setIcd9Results] = useState<Icd9Suggestion[]>([]);
    const [selectedTerminology, setSelectedTerminology] = useState<Icd9Suggestion | null>(null);
    const [location, setLocation] = useState<DentalLocationValue>({ region: null, toothFdis: [], surfaces: [] });
    const [busyActionId, setBusyActionId] = useState<number | null>(null);

    const form = useForm({
        tindakan_id: '' as string | number,
        terminology_id: '' as string | number,
        nama_tindakan_manual: '',
        execution_role: 'dokter' as 'dokter' | 'perawat',
        jumlah: 1,
        catatan: '',
    });

    useEffect(() => {
        if (!icd9Query.trim() || icd9Query.trim().length < 2) {
            setIcd9Results([]);
            return;
        }
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(`${procedureSearchUrl}?q=${encodeURIComponent(icd9Query.trim())}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });
                if (response.ok) {
                    const data = (await response.json()) as Icd9Suggestion[];
                    setIcd9Results(Array.isArray(data) ? data : []);
                }
            } catch {
                // Ignore aborted fetch
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [icd9Query, procedureSearchUrl]);

    const serviceTagByName = useMemo(() => {
        const map = new Map<string, string[]>();
        catalogProcedures.forEach((item) => map.set(item.label.toLocaleLowerCase('id-ID'), item.service_tags));
        return map;
    }, [catalogProcedures]);

    const sortedTreatments = useMemo(() => {
        const q = filter.trim().toLocaleLowerCase('id-ID');
        const filtered = q
            ? masterTreatments.filter(
                (item) =>
                    item.name.toLocaleLowerCase('id-ID').includes(q) ||
                    (item.icd9Code ?? '').toLocaleLowerCase('id-ID').includes(q),
            )
            : masterTreatments;

        if (!serviceCode) return filtered;

        return [...filtered].sort((a, b) => {
            const aMatch = (serviceTagByName.get(a.name.toLocaleLowerCase('id-ID')) ?? []).includes(serviceCode) ? 0 : 1;
            const bMatch = (serviceTagByName.get(b.name.toLocaleLowerCase('id-ID')) ?? []).includes(serviceCode) ? 0 : 1;
            return aMatch - bMatch;
        });
    }, [masterTreatments, filter, serviceCode, serviceTagByName]);

    const pickMasterTreatment = (item: MasterDentalTreatment) => {
        if (!editable) return;
        setMode('catalog');
        setSelectedMaster(item);
        setSelectedTerminology(null);
        setIcd9Query('');
        setIcd9Results([]);

        const nextRole: 'dokter' | 'perawat' =
            form.data.execution_role === 'perawat' && item.canDelegateToNurse === false ? 'dokter' : form.data.execution_role;

        form.setData((prev) => ({
            ...prev,
            tindakan_id: item.id,
            terminology_id: '',
            nama_tindakan_manual: '',
            execution_role: nextRole,
        }));

        if (item.defaultDentalRegion && ['RA', 'RB', 'RA+RB', 'Q1', 'Q2', 'Q3', 'Q4'].includes(item.defaultDentalRegion)) {
            setLocation({ region: item.defaultDentalRegion, toothFdis: [], surfaces: [] });
        } else if (selectedTooth) {
            setLocation({ region: null, toothFdis: [selectedTooth], surfaces: selectedSurfaces });
        } else {
            setLocation({ region: null, toothFdis: [], surfaces: [] });
        }
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!editable) return;

        form.transform((data) => ({
            tindakan_id: mode === 'catalog' && data.tindakan_id ? Number(data.tindakan_id) : null,
            terminology_id: mode === 'catalog' && selectedTerminology ? selectedTerminology.id : null,
            nama_tindakan_manual: mode === 'manual' ? data.nama_tindakan_manual.trim() : null,
            execution_role: data.execution_role,
            jumlah: Number(data.jumlah) || 1,
            catatan: data.catatan.trim() || null,
            dental_region: location.region,
            tooth_fdis: location.toothFdis,
            surfaces: location.toothFdis.length > 0 && location.surfaces.length > 0 ? location.surfaces.join(',') : null,
        }));

        form.post(`/pelayanan/pemeriksaan/${visitId}/tindakan`, {
            preserveScroll: true,
            onSuccess: () => {
                setSelectedMaster(null);
                setSelectedTerminology(null);
                setLocation({ region: null, toothFdis: [], surfaces: [] });
                form.reset('tindakan_id', 'terminology_id', 'nama_tindakan_manual', 'catatan');
                form.setData('jumlah', 1);
                form.setData('execution_role', 'dokter');
            },
        });
    };

    const confirmInlineConsent = (item: RecordedDentalProcedure) => {
        if (!item.inlineConsentUrl) return;
        setBusyActionId(item.id);
        router.post(
            item.inlineConsentUrl,
            { confirmed: true },
            { preserveScroll: true, onFinish: () => setBusyActionId(null) },
        );
    };

    const startDoctorProcedure = (item: RecordedDentalProcedure) => {
        if (!item.consent?.currentId) return;
        setBusyActionId(item.id);
        router.post(
            `/pelayanan/pemeriksaan/${visitId}/tindakan/${item.id}/mulai`,
            { consent_id: item.consent.currentId, confirmed: true },
            { preserveScroll: true, onFinish: () => setBusyActionId(null) },
        );
    };

    const hasActiveOdontogramTooth = Boolean(selectedTooth);

    return (
        <Card id="section-tindakan" className="scroll-mt-32">
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                            <HeartPulse aria-hidden="true" className="size-5" />
                        </span>
                        <div className="min-w-0 space-y-1">
                            <CardTitle>Tindakan medis</CardTitle>
                            <CardDescription>
                                Pilih tindakan Poli Gigi (Scaling RA/RB langsung memilih seluruh rahang dalam 1 baris), atur pelaksana Dokter/TGM, atau ketik manual.
                            </CardDescription>
                        </div>
                    </div>
                    <Badge variant={recordedProcedures.length > 0 ? 'complete' : 'secondary'}>
                        {recordedProcedures.length} tindakan tercatat
                    </Badge>
                </div>
            </CardHeader>
            <CardContent className="space-y-5">
                {editable && (
                    <div className="space-y-4">
                        <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-neutral-700">
                                    Daftar cepat tindakan Poli Gigi {serviceCode ? `(disorot untuk layanan ${serviceCode})` : ''}
                                </span>
                                <div className="relative w-full sm:w-64">
                                    <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-neutral-400" />
                                    <Input
                                        className="h-8 pl-8 text-xs"
                                        onChange={(event) => setFilter(event.target.value)}
                                        placeholder="Filter tindakan atau ICD-9…"
                                        value={filter}
                                    />
                                </div>
                            </div>
                            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-neutral-200 bg-neutral-50/50 p-3">
                                {sortedTreatments.map((item) => {
                                    const selected = mode === 'catalog' && selectedMaster?.id === item.id;
                                    const isHighlighted = Boolean(
                                        serviceCode && (serviceTagByName.get(item.name.toLocaleLowerCase('id-ID')) ?? []).includes(serviceCode),
                                    );
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => pickMasterTreatment(item)}
                                            className={cn(
                                                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                                                selected
                                                    ? 'border-neutral-900 bg-neutral-900 text-white'
                                                    : isHighlighted
                                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
                                                        : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-300 hover:bg-neutral-100',
                                            )}
                                        >
                                            <span className="font-medium">{item.name}</span>
                                            {item.defaultDentalRegion && ['RA', 'RB', 'RA+RB'].includes(item.defaultDentalRegion) && (
                                                <span className={cn('rounded px-1 py-0.5 text-[10px] font-semibold', selected ? 'bg-white/20 text-white' : 'bg-neutral-100 text-neutral-700')}>
                                                    {item.defaultDentalRegion}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <form className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4" onSubmit={submit}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Button
                                        size="sm"
                                        type="button"
                                        variant={mode === 'catalog' ? 'default' : 'secondary'}
                                        onClick={() => setMode('catalog')}
                                    >
                                        Dari daftar tindakan
                                    </Button>
                                    <Button
                                        size="sm"
                                        type="button"
                                        variant={mode === 'manual' ? 'default' : 'secondary'}
                                        onClick={() => {
                                            setMode('manual');
                                            setSelectedMaster(null);
                                            setSelectedTerminology(null);
                                        }}
                                    >
                                        Input manual
                                    </Button>
                                </div>
                                {hasActiveOdontogramTooth && (
                                    <Button
                                        onClick={() => setLocation({ region: null, toothFdis: [selectedTooth], surfaces: selectedSurfaces })}
                                        size="sm"
                                        type="button"
                                        variant="secondary"
                                    >
                                        Gunakan Gigi {selectedTooth}
                                    </Button>
                                )}
                            </div>

                            {mode === 'catalog' ? (
                                <div className="grid gap-3 md:grid-cols-12">
                                    <div className="md:col-span-5">
                                        <Field error={form.errors.tindakan_id} htmlFor="dental-proc-selected" label="Tindakan terpilih">
                                            <Input
                                                id="dental-proc-selected"
                                                readOnly
                                                placeholder="Klik salah satu tindakan di atas"
                                                value={selectedMaster ? `${selectedMaster.name}${selectedMaster.icd9Code ? ` (${selectedMaster.icd9Code})` : ''}` : ''}
                                            />
                                        </Field>
                                    </div>
                                    <div className="md:col-span-4">
                                        <Field error={form.errors.terminology_id} htmlFor="dental-proc-icd9" label="Override ICD-9-CM (opsional)">
                                            <Input
                                                id="dental-proc-icd9"
                                                onChange={(event) => setIcd9Query(event.target.value)}
                                                placeholder={selectedTerminology ? `${selectedTerminology.code} · ${selectedTerminology.display}` : 'Cari kode ICD-9-CM lain…'}
                                                value={icd9Query}
                                            />
                                        </Field>
                                    </div>
                                    <div className="md:col-span-3">
                                        <Field error={form.errors.execution_role} htmlFor="dental-proc-role" label="Pelaksana">
                                            <Select
                                                id="dental-proc-role"
                                                onChange={(event) => form.setData('execution_role', event.target.value as 'dokter' | 'perawat')}
                                                value={form.data.execution_role}
                                            >
                                                <option value="dokter">Dokter Gigi</option>
                                                <option
                                                    disabled={selectedMaster?.canDelegateToNurse === false}
                                                    value="perawat"
                                                >
                                                    Delegasi Perawat Gigi / TGM
                                                </option>
                                            </Select>
                                        </Field>
                                    </div>
                                </div>
                            ) : (
                                <div className="grid gap-3 md:grid-cols-12">
                                    <div className="md:col-span-8">
                                        <Field error={form.errors.nama_tindakan_manual} htmlFor="dental-proc-manual" label="Nama tindakan manual" required>
                                            <Input
                                                id="dental-proc-manual"
                                                onChange={(event) => form.setData('nama_tindakan_manual', event.target.value)}
                                                placeholder="Contoh: Irigasi poket periodontal lokal"
                                                value={form.data.nama_tindakan_manual}
                                            />
                                        </Field>
                                    </div>
                                    <div className="md:col-span-4">
                                        <Field error={form.errors.execution_role} htmlFor="dental-proc-role-manual" label="Pelaksana">
                                            <Select
                                                id="dental-proc-role-manual"
                                                onChange={(event) => form.setData('execution_role', event.target.value as 'dokter' | 'perawat')}
                                                value={form.data.execution_role}
                                            >
                                                <option value="dokter">Dokter Gigi</option>
                                                <option value="perawat">Delegasi Perawat Gigi / TGM</option>
                                            </Select>
                                        </Field>
                                    </div>
                                </div>
                            )}

                            {icd9Results.length > 0 && (
                                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-neutral-200 bg-neutral-50 p-2 text-xs">
                                    {icd9Results.slice(0, 8).map((item) => (
                                        <button
                                            key={item.id}
                                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-white"
                                            onClick={() => {
                                                setSelectedTerminology(item);
                                                setIcd9Query('');
                                                setIcd9Results([]);
                                            }}
                                            type="button"
                                        >
                                            <span>
                                                <strong className="mr-2 font-mono">{item.code}</strong>
                                                {item.display}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            <DentalLocationPicker
                                allowMultipleTeeth
                                allowedTeeth={allowedTeeth}
                                compact
                                onChange={setLocation}
                                value={location}
                            />

                            <div className="grid gap-3 md:grid-cols-[5.5rem_minmax(0,1fr)_auto] md:items-end">
                                <Field error={form.errors.jumlah} htmlFor="dental-proc-qty" label="Jumlah">
                                    <Input
                                        id="dental-proc-qty"
                                        min={1}
                                        onChange={(event) => form.setData('jumlah', Math.max(1, Number(event.target.value) || 1))}
                                        type="number"
                                        value={form.data.jumlah}
                                    />
                                </Field>
                                <Field error={form.errors.catatan} htmlFor="dental-proc-note" label="Catatan tindakan (opsional)">
                                    <Input
                                        id="dental-proc-note"
                                        onChange={(event) => form.setData('catatan', event.target.value)}
                                        placeholder="Bahan tambalan, teknik anestesi, atau catatan untuk TGM"
                                        value={form.data.catatan}
                                    />
                                </Field>
                                <Button
                                    disabled={
                                        form.processing ||
                                        (mode === 'catalog' && !selectedMaster && !selectedTerminology) ||
                                        (mode === 'manual' && form.data.nama_tindakan_manual.trim().length < 3)
                                    }
                                    type="submit"
                                >
                                    <Plus className="size-4" />
                                    {form.processing ? 'Menambah…' : 'Tambah tindakan'}
                                </Button>
                            </div>
                        </form>
                    </div>
                )}

                <section className="space-y-3" aria-labelledby="dental-recorded-procedures-title">
                    <h4 className="text-sm font-semibold text-neutral-900" id="dental-recorded-procedures-title">Tindakan tercatat</h4>
                    <div className="overflow-hidden rounded-xl border border-neutral-200">
                        <TableScroll className="overflow-x-auto">
                            <Table aria-label="Tabel tindakan tercatat" className="min-w-[46rem] table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[30%] text-left">Tindakan</TableHead>
                                        <TableHead className="w-[16%] text-left">Lokasi</TableHead>
                                        <TableHead className="w-[14%] text-center">Pelaksana</TableHead>
                                        <TableHead className="w-[22%] text-left">Persetujuan</TableHead>
                                        <TableHead className="w-[18%] text-center">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {recordedProcedures.length > 0 ? recordedProcedures.map((item) => {
                                        const effectiveMode = item.consent?.effectiveMode ?? 'general_consent';
                                        const consentRecorded = Boolean(
                                            item.consent?.planMatches &&
                                            ['accepted', 'oral', 'not_required', 'emergency'].includes(item.consent?.decision ?? ''),
                                        );
                                        const canInlineConfirm =
                                            editable &&
                                            inlineConsentEnabled &&
                                            !consentRecorded &&
                                            effectiveMode !== 'written' &&
                                            Boolean(item.inlineConsentUrl);
                                        const needsDoctorStart =
                                            editable &&
                                            consentRecorded &&
                                            item.consent?.doctorStartRequired &&
                                            !item.consent?.doctorStartedAt;

                                        return (
                                            <TableRow key={item.id}>
                                                <TableCell className="align-top whitespace-normal text-left [overflow-wrap:anywhere]">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-medium text-neutral-950">{item.name}</span>
                                                        <span className="text-xs text-neutral-500">×{item.quantity}</span>
                                                        {item.code ? (
                                                            <Badge className="font-mono text-[10px]" variant="complete">{item.code}</Badge>
                                                        ) : (
                                                            <Badge variant="warning">Manual</Badge>
                                                        )}
                                                    </div>
                                                    {item.note && <p className="mt-1 text-xs text-neutral-600">{item.note}</p>}
                                                </TableCell>
                                                <TableCell className="align-top text-left text-xs text-neutral-700">
                                                    {item.locationLabel || 'Umum'}
                                                </TableCell>
                                                <TableCell className="align-top text-center">
                                                    <Badge variant={item.executionRole === 'perawat' ? 'warning' : 'secondary'}>
                                                        {item.executionRole === 'perawat' ? 'Perawat / TGM' : 'Dokter'}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="align-top text-left text-xs">
                                                    {item.consent ? (
                                                        <div className="space-y-1">
                                                            <Badge variant={consentRecorded ? 'success' : effectiveMode === 'written' ? 'warning' : 'secondary'}>
                                                                {consentRecorded
                                                                    ? consentDecisionLabels[item.consent.decision] ?? 'Persetujuan tercatat'
                                                                    : item.consent.effectiveModeLabel ?? 'Perlu persetujuan'}
                                                            </Badge>
                                                            {item.consent.doctorStartedAt && (
                                                                <p className="text-[11px] text-emerald-700">Mulai: {item.consent.doctorStartedAt}</p>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-neutral-400">—</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="px-2 align-top text-center">
                                                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                                                        {canInlineConfirm && (
                                                            <Button
                                                                disabled={busyActionId === item.id}
                                                                onClick={() => confirmInlineConsent(item)}
                                                                size="sm"
                                                                type="button"
                                                                variant="default"
                                                            >
                                                                <CheckCircle2 className="size-3.5" />
                                                                {effectiveMode === 'general_consent' ? 'Konfirmasi' : 'Setuju lisan'}
                                                            </Button>
                                                        )}
                                                        {editable && !consentRecorded && (effectiveMode === 'written' || !inlineConsentEnabled) && item.consent?.url && (
                                                            onOpenConsent ? (
                                                                <Button
                                                                    onClick={() => item.consent?.url && onOpenConsent(item.consent.url)}
                                                                    size="sm"
                                                                    type="button"
                                                                    variant="secondary"
                                                                >
                                                                    <FileSignature className="size-3.5" />
                                                                    Persetujuan
                                                                </Button>
                                                            ) : (
                                                                <Button asChild size="sm" variant="secondary">
                                                                    <Link href={item.consent.url}>
                                                                        <FileSignature className="size-3.5" />
                                                                        Persetujuan
                                                                    </Link>
                                                                </Button>
                                                            )
                                                        )}
                                                        {needsDoctorStart && (
                                                            <Button
                                                                disabled={busyActionId === item.id}
                                                                onClick={() => startDoctorProcedure(item)}
                                                                size="sm"
                                                                type="button"
                                                                variant="secondary"
                                                            >
                                                                <Play className="size-3.5" />
                                                                Mulai
                                                            </Button>
                                                        )}
                                                        {editable && !item.completed && (
                                                            <ActionButton
                                                                action="delete"
                                                                label={`Hapus tindakan ${item.name}`}
                                                                onClick={() => router.delete(`/pelayanan/pemeriksaan/tindakan/${item.id}`, { preserveScroll: true })}
                                                                type="button"
                                                            />
                                                        )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    }) : (
                                        <TableRow className="hover:bg-transparent">
                                            <TableCell colSpan={5}>
                                                <Empty size="compact" title="Belum ada tindakan tercatat pada kunjungan ini." />
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </TableScroll>
                    </div>
                </section>
            </CardContent>
        </Card>
    );
}
