import { confirmReason } from '@/components/ui/confirm-dialog';
import { ActionButton } from '@/components/ui/action-button';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SearchSelect } from '@/components/ui/search-select';

import { router, useForm } from '@inertiajs/react';
import { Check, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

export interface DentalCatalogDiagnosis {
    key: string;
    label: string;
    default_icd10: string | null;
    icd10_display: string | null;
    group: string;
}

export interface RecordedDentalDiagnosis {
    id: number;
    code: string | null;
    codeSystem?: string;
    codeRelease?: string | null;
    codingStatus?: string;
    codingDisplay?: string | null;
    name: string;
    note?: string | null;
    type: string;
    toothFdi?: string | null;
    dentalRegion?: string | null;
    locationLabel?: string | null;
    surfaces?: string[];
}

interface IcdSuggestion {
    kode: string;
    nama: string;
    code_system: string;
    release: string;
}

interface Props {
    onPendingChange?: (pending: boolean) => void;
    visitId: number;
    editable: boolean;
    catalogDiagnoses: DentalCatalogDiagnosis[];
    recordedDiagnoses: RecordedDentalDiagnosis[];
    selectedTooth?: string;
    selectedSurfaces?: string[];
    allowedTeeth: string[];
    allowManualCoding: boolean;
}

export function DentalQuickDiagnosis({ onPendingChange, visitId, editable, catalogDiagnoses, recordedDiagnoses, selectedTooth, selectedSurfaces = [], allowManualCoding }: Props) {
    const [expanded, setExpanded] = useState(false);
    const [isManual, setIsManual] = useState(false);
    const [icdQuery, setIcdQuery] = useState('');
    const [icdResults, setIcdResults] = useState<IcdSuggestion[]>([]);
    const [searchingIcd, setSearchingIcd] = useState(false);

    const hasPrimary = recordedDiagnoses.some((item) => item.type === 'utama');

    const form = useForm({
        is_manual: false,
        kode_icd10: '',
        code_system: 'icd10_who',
        code_release: '',
        nama_diagnosa: '',
        keterangan: '',
        jenis: hasPrimary ? 'tambahan' : 'utama',
        tooth_fdi: '' as string | null,
        dental_region: '' as string | null,
        surfaces: [] as string[],
    });

    const pending = Boolean(form.data.nama_diagnosa.trim() || form.data.kode_icd10 || form.data.keterangan);
    useEffect(() => {
        onPendingChange?.(pending);
    }, [pending, onPendingChange]);

    useEffect(() => {
        form.setData('jenis', hasPrimary ? 'tambahan' : 'utama');
    }, [hasPrimary]);

    useEffect(() => {
        if (!selectedTooth) return;
        form.setData((prev) => ({
            ...prev,
            tooth_fdi: selectedTooth,
            surfaces: selectedSurfaces.length > 0 ? selectedSurfaces : prev.surfaces,
        }));
    }, [selectedTooth, selectedSurfaces]);

    useEffect(() => {
        if (!icdQuery.trim() || icdQuery.trim().length < 2) {
            setIcdResults([]);
            return;
        }
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setSearchingIcd(true);
            try {
                const response = await fetch(`/pelayanan/icd10/search?q=${encodeURIComponent(icdQuery.trim())}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });
                if (response.ok) {
                    const data = (await response.json()) as IcdSuggestion[];
                    setIcdResults(Array.isArray(data) ? data : []);
                }
            } catch {
                // Ignore aborted fetch
            } finally {
                setSearchingIcd(false);
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [icdQuery]);

    const selectQuickDiagnosis = (item: DentalCatalogDiagnosis) => {
        if (!editable) return;
        setExpanded(true);

        setIsManual(!item.default_icd10);
        setIcdQuery('');
        setIcdResults([]);
        form.setData((prev) => ({
            ...prev,
            is_manual: !item.default_icd10,
            kode_icd10: item.default_icd10 ?? '',
            code_system: 'icd10_who',
            code_release: '',
            nama_diagnosa: item.label,
        }));
    };

    const selectIcdSuggestion = (item: IcdSuggestion) => {
        setIsManual(false);
        setIcdQuery('');
        setIcdResults([]);
        form.setData((prev) => ({
            ...prev,
            is_manual: false,
            kode_icd10: item.kode,
            code_system: item.code_system || 'icd10_who',
            code_release: item.release || '',
            nama_diagnosa: item.nama,
        }));
    };

    const toggleManualMode = (manual: boolean) => {
        setIsManual(manual);
        form.setData((prev) => ({
            ...prev,
            is_manual: manual,
            kode_icd10: manual ? '' : prev.kode_icd10,
            code_release: manual ? '' : prev.code_release,
        }));
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!editable) return;

        form.transform((data) => ({
            ...data,
            is_manual: isManual,
            kode_icd10: isManual ? undefined : data.kode_icd10.trim(),
            tooth_fdi: data.tooth_fdi ? String(data.tooth_fdi).trim() : null,
            dental_region: data.dental_region ? String(data.dental_region).trim() : null,
            surfaces: Array.isArray(data.surfaces) ? data.surfaces : [],
        }));
        form.post(`/pelayanan/pemeriksaan/${visitId}/diagnosa`, {
            preserveScroll: true,
            onSuccess: () => {
                form.reset('kode_icd10', 'code_release', 'nama_diagnosa', 'keterangan');
                setExpanded(false);
                setIsManual(false);
            },
        });
    };

    return (
        <div className="min-w-0 space-y-3">
            {editable && (
                <div className="space-y-4">
                    {!expanded && (
                        <Field htmlFor="dental-diagnosis-preset" label="Pilih diagnosis">
                            <SearchSelect
                                id="dental-diagnosis-preset"
                                disabled={!editable}
                                placeholder="Cari diagnosis atau pilih dari daftar"
                                value={isManual ? '' : (catalogDiagnoses.find((item) => item.label === form.data.nama_diagnosa)?.key ?? '')}
                                options={catalogDiagnoses.map((item) => ({
                                    value: item.key,
                                    label: `${item.label}${item.default_icd10 ? ` · ${item.default_icd10}` : ''}`,
                                    keywords: `${item.default_icd10 ?? ''} ${item.group}`,
                                }))}
                                onChange={(key) => {
                                    const item = catalogDiagnoses.find((item) => item.key === key);
                                    if (item) selectQuickDiagnosis(item);
                                }}
                            />
                        </Field>
                    )}

                    {!expanded && (
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setExpanded(true);
                                    toggleManualMode(false);
                                }}
                            >
                                Cari ICD-10
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setExpanded(true);
                                    toggleManualMode(true);
                                }}
                            >
                                Input manual
                            </Button>
                        </div>
                    )}
                    {expanded && (
                        <form className="space-y-4" onSubmit={submit}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                        size="sm"
                                        type="button"
                                        variant={!isManual ? 'default' : 'secondary'}
                                        onClick={() => toggleManualMode(false)}
                                    >
                                        Dengan kode ICD-10
                                    </Button>
                                    <Button
                                        size="sm"
                                        type="button"
                                        variant={isManual ? 'default' : 'secondary'}
                                        onClick={() => toggleManualMode(true)}
                                    >
                                        Input manual {!allowManualCoding && '(perlu review)'}
                                    </Button>
                                </div>
                            </div>

                            <div className="grid gap-3 md:grid-cols-2">
                                <div className="sm:col-span-2">
                                    <Field error={form.errors.nama_diagnosa} htmlFor="dental-diag-name" label="Diagnosis" required>
                                        <Input
                                            id="dental-diag-name"
                                            onChange={(event) => form.setData('nama_diagnosa', event.target.value)}
                                            placeholder="Pilih dari daftar cepat atau ketik diagnosis"
                                            value={form.data.nama_diagnosa}
                                        />
                                    </Field>
                                </div>

                                {!isManual && (
                                    <div className="min-w-0 sm:col-span-2">
                                        <Field error={form.errors.kode_icd10} htmlFor="dental-diag-icd" label="Kode ICD-10" required>
                                            <Input
                                                id="dental-diag-icd"
                                                onChange={(event) => {
                                                    form.setData('kode_icd10', event.target.value.toUpperCase());
                                                    setIcdQuery(event.target.value);
                                                }}
                                                placeholder="Mis. K04.0 / cari…"
                                                value={form.data.kode_icd10}
                                            />
                                        </Field>
                                    </div>
                                )}
                            </div>

                            {!isManual && (searchingIcd || icdResults.length > 0) && (
                                <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-2 text-xs">
                                    {searchingIcd ? (
                                        <p className="px-2 py-1 text-neutral-500">Mencari katalog ICD-10 WHO…</p>
                                    ) : (
                                        <div className="max-h-36 space-y-1 overflow-y-auto">
                                            {icdResults.slice(0, 8).map((item) => (
                                                <button
                                                    key={`${item.kode}-${item.release}`}
                                                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-neutral-100"
                                                    onClick={() => selectIcdSuggestion(item)}
                                                    type="button"
                                                >
                                                    <span className="font-medium text-neutral-900">
                                                        <span className="mr-2 font-sans font-semibold">{item.kode}</span>
                                                        {item.nama}
                                                    </span>
                                                    <Check className="size-3.5 text-neutral-400" />
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="border-t border-neutral-200 pt-4">
                                <div className="flex flex-wrap justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={form.processing}
                                        onClick={() => {
                                            setExpanded(false);
                                            form.clearErrors();
                                            form.reset('nama_diagnosa', 'kode_icd10', 'code_release', 'keterangan');
                                            setIcdQuery('');
                                        }}
                                    >
                                        Batal tambah diagnosis
                                    </Button>
                                    <Button disabled={form.processing || !form.data.nama_diagnosa.trim()} type="submit">
                                        <Plus className="size-4" />
                                        {form.processing ? 'Menambah…' : 'Tambah diagnosis'}
                                    </Button>
                                </div>
                            </div>
                        </form>
                    )}
                </div>
            )}

            {recordedDiagnoses.length > 0 && (
                <ul aria-label="Diagnosis tercatat" className="divide-y divide-neutral-200">
                    {recordedDiagnoses.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 py-3 text-sm">
                            <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                                <p className="font-medium">
                                    {item.code || 'Manual'} · {item.name}
                                </p>
                                {item.codingDisplay && item.codingDisplay !== item.name && (
                                    <p className="text-xs text-neutral-600">{item.codingDisplay}</p>
                                )}
                                <p className="text-xs text-neutral-600">
                                    {[item.type === 'utama' ? 'Utama' : 'Tambahan', item.locationLabel, item.note].filter(Boolean).join(' · ')}
                                </p>
                            </div>
                            {editable && (
                                <div className="flex shrink-0 items-center">
                                    {item.type !== 'utama' && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            aria-label={`Jadikan ${item.name} diagnosis utama`}
                                            onClick={() =>
                                                router.patch(`/pelayanan/pemeriksaan/diagnosa/${item.id}/utama`, {}, { preserveScroll: true })
                                            }
                                        >
                                            Jadikan utama
                                        </Button>
                                    )}
                                    <ActionButton
                                        action="delete"
                                        label={`Hapus diagnosis ${item.name}`}
                                        type="button"
                                        onClick={() =>
                                            confirmReason(
                                                `Batalkan ${item.name}? Catatan asli tetap tersimpan.`,
                                                (reason) =>
                                                    router.delete(`/pelayanan/pemeriksaan/diagnosa/${item.id}`, {
                                                        data: { reason },
                                                        preserveScroll: true,
                                                    }),
                                                'Batalkan entri',
                                                'Alasan pembatalan',
                                                1,
                                            )
                                        }
                                    />
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
