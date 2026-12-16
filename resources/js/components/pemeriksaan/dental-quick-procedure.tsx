import type { DentalFinding } from '@/components/odontogram/dental-types';
import { toothSurfaceLabel } from '@/components/odontogram/dental-surface-chart';
import { procedureSurfaces, safeDentalFindings, syncProcedureTeeth, type ToothSurfaces } from '@/lib/dental-procedure-location';
import { confirmReason } from '@/components/ui/confirm-dialog';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { SearchSelect } from '@/components/ui/search-select';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { DentalLocationPicker } from './dental-location-picker';
import { Link, router, useForm } from '@inertiajs/react';
import { CheckCircle2, FileSignature, HeartPulse, Play, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

export interface MasterDentalTreatment {
    id: number;
    code?: string | null;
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
    default_icd9cm: string | null;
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
    onPendingChange?: (pending: boolean) => void;
    selectedTeeth?: string[];
    findings?: DentalFinding[] | null;
    findingLabels?: Record<string, string>;
    visitId: number;
    editable: boolean;
    serviceCode?: string | null;
    masterTreatments: MasterDentalTreatment[];
    catalogProcedures: DentalCatalogProcedureMeta[];
    recordedProcedures: RecordedDentalProcedure[];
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
    onPendingChange,
    selectedTeeth = [],
    findings,
    findingLabels = {},
    visitId,
    editable,
    serviceCode,
    masterTreatments,
    catalogProcedures,
    recordedProcedures,
    inlineConsentEnabled,
    procedureSearchUrl,
    onOpenConsent,
}: Props) {
    const [mode, setMode] = useState<'catalog' | 'manual'>('catalog');
    const [selectedMaster, setSelectedMaster] = useState<MasterDentalTreatment | null>(null);
    const [icd9Query, setIcd9Query] = useState('');
    const [icd9Results, setIcd9Results] = useState<Icd9Suggestion[]>([]);
    const [selectedTerminology, setSelectedTerminology] = useState<Icd9Suggestion | null>(null);
    const [busyActionId, setBusyActionId] = useState<number | null>(null);
    const [confirmedActionIds, setConfirmedActionIds] = useState<number[]>([]);
    useEffect(() => {
        setConfirmedActionIds((ids) => {
            const pending = ids.filter((id) => !recordedProcedures.some((item) => item.id === id && item.consent?.planMatches && ['accepted', 'oral', 'not_required', 'emergency'].includes(item.consent.decision)));
            return pending.length === ids.length ? ids : pending;
        });
    }, [recordedProcedures]);

    const form = useForm({
        tindakan_id: '' as string | number,
        terminology_id: '' as string | number,
        nama_tindakan_manual: '',
        execution_role: 'dokter' as 'dokter' | 'perawat',
        jumlah: 1,
        catatan: '',
        location_scope: 'general' as 'general' | 'arch' | 'tooth',
        dental_region: null as string | null,
        tooth_fdis: [] as string[],
        surfaces: [] as string[],
        tooth_surfaces: {} as ToothSurfaces,
    });

    const pending = Boolean(form.data.nama_tindakan_manual.trim() || form.data.tindakan_id || selectedTerminology || form.data.catatan);
    useEffect(() => {
        onPendingChange?.(pending);
    }, [pending, onPendingChange]);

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
        const filtered = masterTreatments;

        if (!serviceCode) return filtered;

        return [...filtered].sort((a, b) => {
            const aMatch = (serviceTagByName.get(a.name.toLocaleLowerCase('id-ID')) ?? []).includes(serviceCode) ? 0 : 1;
            const bMatch = (serviceTagByName.get(b.name.toLocaleLowerCase('id-ID')) ?? []).includes(serviceCode) ? 0 : 1;
            return aMatch - bMatch;
        });
    }, [masterTreatments, serviceCode, serviceTagByName]);

    const pickMasterTreatment = (item: MasterDentalTreatment) => {
        if (!editable) return;
        setMode('catalog');
        setSelectedMaster(item);
        setSelectedTerminology(null);
        setIcd9Query('');
        setIcd9Results([]);

        const nextRole: 'dokter' | 'perawat' =
            form.data.execution_role === 'perawat' && item.canDelegateToNurse === false ? 'dokter' : form.data.execution_role;
        const scalingNeedsRegion = item.code === 'PG-TDK-19' || item.name === 'Pembersihan Karang Gigi';

        form.setData((prev) => ({
            ...prev,
            tindakan_id: item.id,
            terminology_id: '',
            nama_tindakan_manual: '',
            execution_role: nextRole,
            location_scope: scalingNeedsRegion ? 'arch' :
                item.defaultDentalRegion === 'tooth'
                    ? 'tooth'
                    : ['RA', 'RB', 'RA+RB', 'Q1', 'Q2', 'Q3', 'Q4'].includes(item.defaultDentalRegion ?? '')
                      ? 'arch'
                      : 'general',
            dental_region: ['RA', 'RB', 'RA+RB', 'Q1', 'Q2', 'Q3', 'Q4'].includes(item.defaultDentalRegion ?? '')
                ? (item.defaultDentalRegion ?? null)
                : null,
            tooth_fdis: item.defaultDentalRegion === 'tooth' ? [...selectedTeeth] : [],
            surfaces: [],
            tooth_surfaces: item.defaultDentalRegion === 'tooth' ? syncProcedureTeeth(selectedTeeth, {}, findings) : {},
        }));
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
            location_scope: data.location_scope,
            dental_region: data.location_scope === 'arch' ? data.dental_region : null,
            tooth_fdis: data.location_scope === 'tooth' ? data.tooth_fdis : [],
            surfaces: null,
            tooth_surfaces: data.location_scope === 'tooth' ? syncProcedureTeeth(data.tooth_fdis, data.tooth_surfaces, findings) : {},
        }));

        form.post(`/pelayanan/pemeriksaan/${visitId}/tindakan`, {
            preserveScroll: true,
            onSuccess: () => {
                setSelectedMaster(null);
                setSelectedTerminology(null);
                form.reset('tindakan_id', 'terminology_id', 'nama_tindakan_manual', 'catatan');
                form.setData('jumlah', 1);
                form.setData((data) => ({
                    ...data,
                    execution_role: 'dokter',
                    location_scope: 'general',
                    dental_region: null,
                    tooth_fdis: [],
                    surfaces: [],
                    tooth_surfaces: {},
                }));
            },
        });
    };

    const confirmInlineConsent = (item: RecordedDentalProcedure) => {
        if (!item.inlineConsentUrl) return;
        setBusyActionId(item.id);
        router.post(item.inlineConsentUrl, { confirmed: true }, {
            preserveScroll: true,
            onSuccess: () => setConfirmedActionIds((ids) => [...ids, item.id]),
            onFinish: () => setBusyActionId(null),
        });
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
                            <CardDescription>Tindakan tersedia, ICD-9-CM, atau manual.</CardDescription>
                        </div>
                    </div>
                    <Badge variant={recordedProcedures.length > 0 ? 'complete' : 'secondary'}>{recordedProcedures.length} tindakan tercatat</Badge>
                </div>
            </CardHeader>
            <CardContent className="space-y-5">
                {editable && (
                    <div className="space-y-4">
                        <form className="space-y-4" onSubmit={submit}>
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
                                            setIcd9Query('');
                                            setIcd9Results([]);
                                            setSelectedMaster(null);
                                            setSelectedTerminology(null);
                                            form.setData((data) => ({
                                                ...data,
                                                tindakan_id: '',
                                                terminology_id: '',
                                                location_scope: 'general',
                                                dental_region: null,
                                                tooth_fdis: [],
                                                surfaces: [],
                                                tooth_surfaces: {},
                                            }));
                                        }}
                                    >
                                        Input manual
                                    </Button>
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2">
                                {mode === 'catalog' ? (
                                    <>
                                        <div className="sm:col-span-2">
                                            <Field error={form.errors.tindakan_id} htmlFor="dental-proc-selected" label="Tindakan tersedia">
                                                <SearchSelect
                                                    id="dental-proc-selected"
                                                    value={selectedMaster ? String(selectedMaster.id) : ''}
                                                    placeholder="Cari tindakan, misalnya scaling atau tambalan"
                                                    options={sortedTreatments.map((item) => ({
                                                        value: String(item.id),
                                                        label: item.name,
                                                        keywords: [
                                                            item.icd9Code,
                                                            /penambalan/i.test(item.name) ? 'tambal tambalan' : '',
                                                            /composite/i.test(item.name) ? 'komposit' : '',
                                                        ].join(' '),
                                                    }))}
                                                    onChange={(id) => {
                                                        const item = masterTreatments.find((item) => String(item.id) === id);
                                                        if (item) pickMasterTreatment(item);
                                                    }}
                                                />
                                            </Field>
                                        </div>
                                        <Field error={form.errors.terminology_id} htmlFor="dental-proc-icd9" label="Tindakan ICD-9-CM">
                                            <Input
                                                id="dental-proc-icd9"
                                                onChange={(event) => setIcd9Query(event.target.value)}
                                                placeholder={
                                                    selectedTerminology
                                                        ? `${selectedTerminology.code} · ${selectedTerminology.display}`
                                                        : 'Cari kode atau nama tindakan'
                                                }
                                                value={icd9Query}
                                            />
                                            {selectedTerminology && (
                                                <p className="text-xs text-neutral-600">
                                                    {selectedTerminology.code} · {selectedTerminology.display}
                                                </p>
                                            )}
                                        </Field>
                                    </>
                                ) : (
                                    <Field error={form.errors.nama_tindakan_manual} htmlFor="dental-proc-manual" label="Nama tindakan" required>
                                        <Input
                                            id="dental-proc-manual"
                                            onChange={(event) => form.setData('nama_tindakan_manual', event.target.value)}
                                            placeholder="Ketik tindakan perawatan"
                                            value={form.data.nama_tindakan_manual}
                                        />
                                    </Field>
                                )}
                                <Field error={form.errors.execution_role} htmlFor="dental-proc-role" label="Pelaksana">
                                    <Select
                                        id="dental-proc-role"
                                        onChange={(event) => form.setData('execution_role', event.target.value as 'dokter' | 'perawat')}
                                        value={form.data.execution_role}
                                    >
                                        <option value="dokter">Dokter Gigi</option>
                                        <option disabled={mode === 'catalog' && selectedMaster?.canDelegateToNurse === false} value="perawat">
                                            Perawat Gigi / TGM
                                        </option>
                                    </Select>
                                </Field>
                            </div>
                            {icd9Results.length > 0 && (
                                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-neutral-200 bg-neutral-50 p-2 text-xs">
                                    {icd9Results.slice(0, 8).map((item) => (
                                        <button
                                            key={item.id}
                                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-neutral-100"
                                            onClick={() => {
                                                setSelectedTerminology(item);
                                                setIcd9Query('');
                                                setIcd9Results([]);
                                            }}
                                            type="button"
                                        >
                                            <span>
                                                <strong className="mr-2 font-sans">{item.code}</strong>
                                                {item.display}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {(selectedMaster || selectedTerminology || mode === 'manual') && (
                                <div className="space-y-3">
                                    <Field htmlFor="dental-proc-scope" label="Cakupan tindakan">
                                            <Select
                                                id="dental-proc-scope"
                                                value={form.data.location_scope}
                                                onChange={(event) => {
                                                    const scope = event.target.value as 'general' | 'arch' | 'tooth';
                                                    form.setData((data) => ({
                                                        ...data,
                                                        location_scope: scope,
                                                        dental_region: scope === 'arch' ? 'RA+RB' : null,
                                                        tooth_fdis: scope === 'tooth' ? [...selectedTeeth] : [],
                                                        surfaces: [],
                                                        tooth_surfaces: scope === 'tooth' ? syncProcedureTeeth(selectedTeeth, {}, findings) : {},
                                                    }));
                                                }}
                                            >
                                                <option value="general">Umum / tanpa elemen tertentu</option>
                                                <option value="arch">Rahang atas / bawah atau kuadran</option>
                                                <option value="tooth">Satu / beberapa elemen gigi</option>
                                            </Select>
                                    </Field>
                                    {form.data.location_scope !== 'general' && (
                                        <>
                                            <DentalLocationPicker
                                                compact
                                                mode={form.data.location_scope === 'arch' ? 'arch' : 'teeth'}
                                                label={form.data.location_scope === 'arch' ? 'Cakupan rahang / kuadran' : 'Elemen gigi yang ditangani'}
                                                value={{
                                                    region: form.data.dental_region,
                                                    toothFdis: form.data.tooth_fdis,
                                                    surfaces: form.data.surfaces,
                                                }}
                                                onChange={(next) =>
                                                    form.setData((data) => ({
                                                        ...data,
                                                        dental_region: next.region,
                                                        tooth_fdis: next.toothFdis,
                                                        surfaces: next.surfaces,
                                                        tooth_surfaces: syncProcedureTeeth(next.toothFdis, data.tooth_surfaces, findings),
                                                    }))
                                                }
                                            />
                                            {form.data.location_scope === 'tooth' && selectedTeeth.length > 0 && (
                                                <Button
                                                    size="sm"
                                                    type="button"
                                                    variant="secondary"
                                                    onClick={() =>
                                                        form.setData((data) => ({ ...data, tooth_fdis: [...new Set(selectedTeeth)], tooth_surfaces: syncProcedureTeeth(selectedTeeth, data.tooth_surfaces, findings), surfaces: [] }))
                                                    }
                                                >
                                                    Ambil elemen dari odontogram ({selectedTeeth.join(', ')})
                                                </Button>
                                            )}
                                            {form.data.location_scope === 'tooth' && form.data.tooth_fdis.map((tooth) => {
                                                const references = safeDentalFindings(findings).filter((item) => item.toothFdi === tooth);
                                                const surfaces = form.data.tooth_surfaces[tooth] ?? [];
                                                return <fieldset key={tooth} className="space-y-2 rounded-lg border border-neutral-200 p-3">
                                                    <legend className="px-1 text-sm font-medium">Gigi {tooth} · permukaan</legend>
                                                    <p className="text-xs text-neutral-600">{references.length ? `Temuan odontogram: ${references.map((item) => `${toothSurfaceLabel(tooth, item.surface)} — ${findingLabels[item.findingCode] ?? item.findingCode}`).join('; ')}` : 'Belum ada temuan odontogram pada elemen ini.'}</p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {procedureSurfaces.map((surface) => <Button key={surface} type="button" size="sm" variant={surfaces.includes(surface) ? 'default' : 'secondary'} aria-label={`Gigi ${tooth}: ${toothSurfaceLabel(tooth, surface)}`} aria-pressed={surfaces.includes(surface)} onClick={() => form.setData('tooth_surfaces', { ...form.data.tooth_surfaces, [tooth]: surfaces.includes(surface) ? surfaces.filter((value) => value !== surface) : [...surfaces, surface] })}>{toothSurfaceLabel(tooth, surface)}</Button>)}
                                                        <Button type="button" size="sm" variant="ghost" onClick={() => form.setData('tooth_surfaces', { ...form.data.tooth_surfaces, [tooth]: [] })}>Kosongkan permukaan {tooth}</Button>
                                                    </div>
                                                    <p className="text-xs text-neutral-500">Nilai awal dari temuan dapat diubah sesuai tindakan yang dilakukan.</p>
                                                </fieldset>;
                                            })}
                                            {Object.entries(form.errors).filter(([key]) => key.startsWith('tooth_surfaces')).map(([key, error]) => <p key={key} role="alert" className="text-xs text-red-700">{error}</p>)}
                                            {(form.errors.tooth_fdis ||
                                                form.errors.dental_region ||
                                                form.errors.surfaces ||
                                                form.errors.location_scope) && (
                                                <p role="alert" className="text-xs text-red-700">
                                                    {form.errors.tooth_fdis ||
                                                        form.errors.dental_region ||
                                                        form.errors.surfaces ||
                                                        form.errors.location_scope}
                                                </p>
                                            )}
                                            <p className="text-xs text-neutral-500">
                                                Lokasi ini disimpan bersama tindakan dan persetujuannya. Ubah di sini bila sasaran tindakan berbeda
                                                dari elemen terpilih.
                                            </p>
                                        </>
                                    )}
                                </div>
                            )}

                            <div className="grid gap-3 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:items-end">
                                <Field error={form.errors.jumlah} htmlFor="dental-proc-qty" label="Jumlah">
                                    <Input
                                        id="dental-proc-qty"
                                        min={1}
                                        onChange={(event) => form.setData('jumlah', Math.max(1, Number(event.target.value) || 1))}
                                        type="number"
                                        value={form.data.jumlah}
                                    />
                                </Field>
                                <Field error={form.errors.catatan} htmlFor="dental-proc-note" label="Catatan tindakan">
                                    <Input
                                        id="dental-proc-note"
                                        onChange={(event) => form.setData('catatan', event.target.value)}
                                        placeholder="Bahan tambalan, teknik anestesi, atau catatan untuk TGM"
                                        value={form.data.catatan}
                                    />
                                </Field>
                                <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-200 pt-4 sm:col-span-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={form.processing}
                                        onClick={() => {
                                            form.reset();
                                            setSelectedMaster(null);
                                            setSelectedTerminology(null);
                                            setIcd9Query('');
                                        }}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        disabled={
                                            form.processing ||
                                            (form.data.location_scope === 'tooth' && form.data.tooth_fdis.length === 0) ||
                                            (form.data.location_scope === 'arch' && !form.data.dental_region) ||
                                            (mode === 'catalog' && !selectedMaster && !selectedTerminology) ||
                                            (mode === 'manual' && form.data.nama_tindakan_manual.trim().length < 3)
                                        }
                                        type="submit"
                                    >
                                        <Plus className="size-4" />
                                        {form.processing ? 'Menambah…' : 'Tambah tindakan'}
                                    </Button>
                                </div>
                            </div>
                        </form>
                    </div>
                )}

                <section className="space-y-3 border-t border-neutral-200 pt-4" aria-labelledby="dental-recorded-procedures-title">
                    <h4 className="text-sm font-semibold text-neutral-900" id="dental-recorded-procedures-title">
                        Tindakan tercatat
                    </h4>
                    <ul aria-label="Tindakan tercatat" className="space-y-3">
                        {' '}
                        {recordedProcedures.length > 0 ? (
                            recordedProcedures.map((item) => {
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
                                    editable && consentRecorded && item.consent?.doctorStartRequired && !item.consent?.doctorStartedAt;

                                return (
                                    <li key={item.id} className="space-y-3 rounded-xl border border-neutral-200 p-4">
                                        <div className="min-w-0 text-sm">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="font-medium text-neutral-950">{item.name}</span>
                                                <span className="text-xs text-neutral-500">×{item.quantity}</span>
                                                {item.code ? (
                                                    <Badge className="font-sans text-[10px]" variant="complete">
                                                        {item.code}
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="warning">Manual</Badge>
                                                )}
                                            </div>
                                            {item.note && <p className="mt-1 text-xs text-neutral-600">{item.note}</p>}
                                        </div>
                                        <div className="min-w-0 text-sm">{item.locationLabel || 'Umum'}</div>
                                        <div className="min-w-0 text-sm">
                                            <Badge variant={item.executionRole === 'perawat' ? 'warning' : 'secondary'}>
                                                {item.executionRole === 'perawat' ? 'Perawat / TGM' : 'Dokter'}
                                            </Badge>
                                        </div>
                                        <div className="min-w-0 text-sm">
                                            {item.consent ? (
                                                <div className="space-y-1">
                                                    <Badge
                                                        variant={consentRecorded ? 'success' : effectiveMode === 'written' ? 'warning' : 'secondary'}
                                                    >
                                                        {consentRecorded
                                                            ? (consentDecisionLabels[item.consent.decision] ?? 'Persetujuan tercatat')
                                                            : (item.consent.effectiveModeLabel ?? 'Perlu persetujuan')}
                                                    </Badge>
                                                    {item.consent.doctorStartedAt && (
                                                        <p className="text-[11px] text-emerald-700">Mulai: {item.consent.doctorStartedAt}</p>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-neutral-400">—</span>
                                            )}
                                        </div>
                                        <div className="min-w-0 text-sm">
                                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                {canInlineConfirm && (
                                                    <Button
                                                        disabled={busyActionId !== null || confirmedActionIds.includes(item.id)}
                                                        onClick={() => confirmInlineConsent(item)}
                                                        size="sm"
                                                        type="button"
                                                        variant="default"
                                                    >
                                                        <CheckCircle2 className="size-3.5" />
                                                        {confirmedActionIds.includes(item.id)
                                                            ? 'Tersimpan'
                                                            : effectiveMode === 'general_consent' ? 'Konfirmasi' : 'Setuju lisan'}
                                                    </Button>
                                                )}
                                                {editable &&
                                                    !consentRecorded &&
                                                    (effectiveMode === 'written' || !inlineConsentEnabled) &&
                                                    item.consent?.url &&
                                                    (onOpenConsent ? (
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
                                                    ))}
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
                                                        onClick={() =>
                                                            confirmReason(
                                                                `Batalkan ${item.name}? Catatan asli tetap tersimpan.`,
                                                                (reason) =>
                                                                    router.delete(`/pelayanan/pemeriksaan/tindakan/${item.id}`, {
                                                                        data: { reason },
                                                                        preserveScroll: true,
                                                                    }),
                                                                'Batalkan entri',
                                                                'Alasan pembatalan',
                                                                1,
                                                            )
                                                        }
                                                        type="button"
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    </li>
                                );
                            })
                        ) : (
                            <li>
                                <div className="min-w-0 text-sm">
                                    <p className="py-3 text-sm text-neutral-500">Belum ada tindakan tercatat.</p>
                                </div>
                            </li>
                        )}
                    </ul>
                </section>
            </CardContent>
        </Card>
    );
}
