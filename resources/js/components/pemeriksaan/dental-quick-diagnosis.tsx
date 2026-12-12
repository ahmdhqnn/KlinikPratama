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
import { router, useForm } from '@inertiajs/react';
import { Check, ClipboardPlus, Plus, Search, Star } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

export interface DentalCatalogDiagnosis {
    key: string;
    label: string;
    default_icd10: string;
    icd10_display: string;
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
    visitId: number;
    editable: boolean;
    catalogDiagnoses: DentalCatalogDiagnosis[];
    recordedDiagnoses: RecordedDentalDiagnosis[];
    selectedTooth?: string;
    selectedSurfaces?: string[];
    allowedTeeth: string[];
    allowManualCoding: boolean;
}

export function DentalQuickDiagnosis({
    visitId,
    editable,
    catalogDiagnoses,
    recordedDiagnoses,
    selectedTooth = '',
    selectedSurfaces = [],
    allowedTeeth,
    allowManualCoding,
}: Props) {
    const [filter, setFilter] = useState('');
    const [isManual, setIsManual] = useState(false);
    const [icdQuery, setIcdQuery] = useState('');
    const [icdResults, setIcdResults] = useState<IcdSuggestion[]>([]);
    const [searchingIcd, setSearchingIcd] = useState(false);
    const [location, setLocation] = useState<DentalLocationValue>({ region: null, toothFdis: [], surfaces: [] });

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

    useEffect(() => {
        form.setData('jenis', hasPrimary ? 'tambahan' : 'utama');
    }, [hasPrimary]);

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

    const filteredCatalog = useMemo(() => {
        const q = filter.trim().toLocaleLowerCase('id-ID');
        if (!q) return catalogDiagnoses;
        return catalogDiagnoses.filter(
            (item) =>
                item.label.toLocaleLowerCase('id-ID').includes(q) ||
                item.default_icd10.toLocaleLowerCase('id-ID').includes(q) ||
                item.group.toLocaleLowerCase('id-ID').includes(q),
        );
    }, [catalogDiagnoses, filter]);

    const selectQuickDiagnosis = (item: DentalCatalogDiagnosis) => {
        if (!editable) return;
        setIsManual(false);
        setIcdQuery('');
        setIcdResults([]);
        form.setData((prev) => ({
            ...prev,
            is_manual: false,
            kode_icd10: item.default_icd10,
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
            nama_diagnosa: prev.nama_diagnosa.trim() ? prev.nama_diagnosa : item.nama,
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

    const syncFromOdontogram = () => {
        if (!selectedTooth) return;
        setLocation({
            region: null,
            toothFdis: [selectedTooth],
            surfaces: selectedSurfaces.length > 0 ? selectedSurfaces : ['W'],
        });
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!editable) return;
        const primaryTooth = location.toothFdis[0] ?? null;
        form.transform((data) => ({
            ...data,
            is_manual: isManual,
            kode_icd10: isManual ? undefined : data.kode_icd10.trim(),
            tooth_fdi: primaryTooth,
            dental_region: location.region,
            surfaces: primaryTooth ? location.surfaces : [],
        }));
        form.post(`/pelayanan/pemeriksaan/${visitId}/diagnosa`, {
            preserveScroll: true,
            onSuccess: () => {
                form.reset('kode_icd10', 'code_release', 'nama_diagnosa', 'keterangan');
                setIsManual(false);
                setLocation({ region: null, toothFdis: [], surfaces: [] });
            },
        });
    };

    const hasActiveOdontogramTooth = Boolean(selectedTooth);

    return (
        <Card id="section-diagnosa" className="scroll-mt-32">
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                            <ClipboardPlus aria-hidden="true" className="size-5" />
                        </span>
                        <div className="min-w-0 space-y-1">
                            <CardTitle>Diagnosis</CardTitle>
                            <CardDescription>
                                Pilih cepat dari daftar diagnosis Poli Gigi (kode ICD-10 dapat disesuaikan) atau ketik manual.
                            </CardDescription>
                        </div>
                    </div>
                    <Badge variant={hasPrimary ? 'complete' : 'warning'}>
                        {recordedDiagnoses.length} tercatat {hasPrimary ? '· Utama siap' : '· Belum ada utama'}
                    </Badge>
                </div>
            </CardHeader>
            <CardContent className="space-y-5">
                {editable && (
                    <div className="space-y-4">
                        <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-neutral-700">Daftar cepat 22 diagnosa gigi</span>
                                <div className="relative w-full sm:w-64">
                                    <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-neutral-400" />
                                    <Input
                                        className="h-8 pl-8 text-xs"
                                        onChange={(event) => setFilter(event.target.value)}
                                        placeholder="Filter cepat diagnosa atau ICD…"
                                        value={filter}
                                    />
                                </div>
                            </div>
                            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-neutral-200 bg-neutral-50/50 p-3">
                                {filteredCatalog.map((item) => {
                                    const selected = !isManual && form.data.nama_diagnosa === item.label;
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            onClick={() => selectQuickDiagnosis(item)}
                                            className={cn(
                                                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                                                selected
                                                    ? 'border-neutral-900 bg-neutral-900 text-white'
                                                    : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-300 hover:bg-neutral-100',
                                            )}
                                        >
                                            <span className="font-medium">{item.label}</span>
                                            <span className={cn('font-mono text-[10px]', selected ? 'text-neutral-300' : 'text-neutral-500')}>
                                                {item.default_icd10}
                                            </span>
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
                                {hasActiveOdontogramTooth && (
                                    <Button onClick={syncFromOdontogram} size="sm" type="button" variant="secondary">
                                        Gunakan Gigi {selectedTooth}
                                    </Button>
                                )}
                            </div>

                            <div className="grid gap-3 md:grid-cols-12">
                                <div className="md:col-span-6">
                                    <Field error={form.errors.nama_diagnosa} htmlFor="dental-diag-name" label="Nama diagnosa klinis" required>
                                        <Input
                                            id="dental-diag-name"
                                            onChange={(event) => form.setData('nama_diagnosa', event.target.value)}
                                            placeholder="Pilih dari daftar cepat atau ketik diagnosa"
                                            value={form.data.nama_diagnosa}
                                        />
                                    </Field>
                                </div>

                                {!isManual && (
                                    <div className="md:col-span-3">
                                        <Field error={form.errors.kode_icd10} htmlFor="dental-diag-icd" label="Kode ICD-10 (editable)" required>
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

                                <div className={isManual ? 'md:col-span-6' : 'md:col-span-3'}>
                                    <Field error={form.errors.jenis} htmlFor="dental-diag-type" label="Jenis">
                                        <Select
                                            id="dental-diag-type"
                                            onChange={(event) => form.setData('jenis', event.target.value)}
                                            value={form.data.jenis}
                                        >
                                            <option value="utama">Diagnosis Utama</option>
                                            <option value="tambahan">Diagnosis Tambahan</option>
                                        </Select>
                                    </Field>
                                </div>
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
                                                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-white"
                                                    onClick={() => selectIcdSuggestion(item)}
                                                    type="button"
                                                >
                                                    <span className="font-medium text-neutral-900">
                                                        <span className="mr-2 font-mono font-semibold">{item.kode}</span>
                                                        {item.nama}
                                                    </span>
                                                    <Check className="size-3.5 text-neutral-400" />
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <DentalLocationPicker
                                allowMultipleTeeth={false}
                                allowedTeeth={allowedTeeth}
                                compact
                                onChange={setLocation}
                                value={location}
                            />

                            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                                <Field error={form.errors.keterangan} htmlFor="dental-diag-note" label="Keterangan tambahan (opsional)">
                                    <Input
                                        id="dental-diag-note"
                                        onChange={(event) => form.setData('keterangan', event.target.value)}
                                        placeholder="Catatan klinis diagnosa bila perlu"
                                        value={form.data.keterangan}
                                    />
                                </Field>
                                <Button disabled={form.processing || !form.data.nama_diagnosa.trim()} type="submit">
                                    <Plus className="size-4" />
                                    {form.processing ? 'Menambah…' : 'Tambah diagnosa'}
                                </Button>
                            </div>
                        </form>
                    </div>
                )}

                <section className="space-y-3" aria-labelledby="dental-recorded-diagnoses-title">
                    <h4 className="text-sm font-semibold text-neutral-900" id="dental-recorded-diagnoses-title">Diagnosis tercatat</h4>
                    <div className="overflow-hidden rounded-xl border border-neutral-200">
                        <TableScroll className="overflow-x-auto">
                            <Table aria-label="Tabel diagnosis tercatat" className="min-w-[42rem] table-fixed">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[14%] text-center">Kode</TableHead>
                                        <TableHead className="w-[38%] text-left">Diagnosis</TableHead>
                                        <TableHead className="w-[18%] text-left">Lokasi</TableHead>
                                        <TableHead className="w-[14%] text-center">Jenis</TableHead>
                                        <TableHead className="w-[16%] text-center">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {recordedDiagnoses.length > 0 ? recordedDiagnoses.map((item) => (
                                        <TableRow key={item.id}>
                                            <TableCell className="align-top text-center font-mono text-xs">
                                                {item.code ? (
                                                    <Badge variant="complete" className="font-mono text-[11px]">{item.code}</Badge>
                                                ) : (
                                                    <Badge variant="warning">Manual</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell className="align-top whitespace-normal text-left [overflow-wrap:anywhere]">
                                                <p className="font-medium text-neutral-950">{item.name}</p>
                                                {item.codingDisplay && item.codingDisplay !== item.name && (
                                                    <p className="mt-0.5 text-xs text-neutral-500">ICD-10 WHO: {item.codingDisplay}</p>
                                                )}
                                                {item.note && <p className="mt-0.5 text-xs text-neutral-600">{item.note}</p>}
                                            </TableCell>
                                            <TableCell className="align-top text-left text-xs text-neutral-700">
                                                {item.locationLabel || 'Umum'}
                                            </TableCell>
                                            <TableCell className="align-top text-center">
                                                <Badge variant={item.type === 'utama' ? 'default' : 'secondary'}>
                                                    {item.type === 'utama' ? 'Utama' : 'Tambahan'}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="px-2 align-top text-center">
                                                {editable && (
                                                    <div className="inline-flex items-center justify-center gap-1">
                                                        {item.type !== 'utama' && (
                                                            <Button
                                                                onClick={() => router.patch(`/pelayanan/pemeriksaan/diagnosa/${item.id}/utama`, {}, { preserveScroll: true })}
                                                                size="sm"
                                                                title="Jadikan diagnosis utama"
                                                                type="button"
                                                                variant="ghost"
                                                            >
                                                                <Star className="size-3.5" />
                                                            </Button>
                                                        )}
                                                        <ActionButton
                                                            action="delete"
                                                            label={`Hapus diagnosis ${item.name}`}
                                                            onClick={() => router.delete(`/pelayanan/pemeriksaan/diagnosa/${item.id}`, { preserveScroll: true })}
                                                            type="button"
                                                        />
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    )) : (
                                        <TableRow className="hover:bg-transparent">
                                            <TableCell colSpan={5}>
                                                <Empty size="compact" title="Belum ada diagnosis tercatat pada kunjungan ini." />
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
