import { SearchResultsSkeleton } from '@/components/loading-skeletons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getAllergyStatus } from '@/lib/allergy-status';
import { CircleCheck, CircleHelp, Search, TriangleAlert, UserRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export interface DirectMedicinePatient {
    id: number;
    name: string;
    medicalRecordNumber: string;
    gender?: string | null;
    nik?: string | null;
    nip?: string | null;
    membership?: string | null;
    unit?: string | null;
    allergies: string | null;
}

export interface DirectMedicineMemberOption {
    id: number;
    name: string;
    nik: string | null;
    nip: string | null;
    category: string;
    unit: string | null;
    patient: DirectMedicinePatient | null;
    reason: string | null;
}

interface SearchUrls {
    patients: string;
    members: string;
}

const defaultSearchUrls: SearchUrls = {
    patients: '/farmasi/pemberian-obat/pasien/search',
    members: '/farmasi/pemberian-obat/kepesertaan/search',
};

function genderLabel(gender?: string | null): string {
    if (gender === 'L') return 'Laki-laki';
    if (gender === 'P') return 'Perempuan';
    return 'Belum diisi';
}

export function DirectMedicinePatientPicker({
    selectedPatient,
    onSelect,
    onClear,
    error,
    searchUrls = defaultSearchUrls,
    description = 'Pilih pasien terdaftar atau cari dari direktori kepesertaan instansi.',
}: {
    selectedPatient: DirectMedicinePatient | null;
    onSelect: (patient: DirectMedicinePatient) => void;
    onClear: () => void;
    error?: string;
    searchUrls?: SearchUrls;
    description?: string;
}) {
    const [tab, setTab] = useState<'registered' | 'directory'>('registered');
    const [patientQuery, setPatientQuery] = useState('');
    const [patientResults, setPatientResults] = useState<DirectMedicinePatient[]>([]);
    const [searchingPatients, setSearchingPatients] = useState(false);
    const [patientError, setPatientError] = useState('');

    const [memberQuery, setMemberQuery] = useState('');
    const [memberResults, setMemberResults] = useState<DirectMedicineMemberOption[]>([]);
    const [searchingMembers, setSearchingMembers] = useState(false);
    const [memberError, setMemberError] = useState('');

    useEffect(() => {
        if (tab !== 'registered' || patientQuery.trim().length < 2) {
            setPatientResults([]);
            setSearchingPatients(false);
            setPatientError('');
            return;
        }

        const abortController = new AbortController();
        setPatientResults([]);
        setSearchingPatients(true);
        setPatientError('');
        const timeout = window.setTimeout(async () => {
            try {
                const url = new URL(searchUrls.patients, window.location.origin);
                url.searchParams.set('q', patientQuery.trim());
                const response = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    signal: abortController.signal,
                });

                if (!response.ok) {
                    throw new Error('Pencarian pasien gagal. Coba kembali.');
                }

                const items: DirectMedicinePatient[] = await response.json();
                if (!abortController.signal.aborted) {
                    setPatientResults(items);
                }
            } catch (err) {
                if (!abortController.signal.aborted) {
                    setPatientError(err instanceof Error ? err.message : 'Pencarian pasien gagal.');
                    setPatientResults([]);
                }
            } finally {
                if (!abortController.signal.aborted) {
                    setSearchingPatients(false);
                }
            }
        }, 300);

        return () => {
            window.clearTimeout(timeout);
            abortController.abort();
        };
    }, [patientQuery, searchUrls.patients, tab]);

    useEffect(() => {
        if (tab !== 'directory' || memberQuery.trim().length < 2) {
            setMemberResults([]);
            setSearchingMembers(false);
            setMemberError('');
            return;
        }

        const abortController = new AbortController();
        setMemberResults([]);
        setSearchingMembers(true);
        setMemberError('');
        const timeout = window.setTimeout(async () => {
            try {
                const url = new URL(searchUrls.members, window.location.origin);
                url.searchParams.set('q', memberQuery.trim());
                const response = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    signal: abortController.signal,
                });

                if (!response.ok) {
                    throw new Error('Direktori kepesertaan belum dapat dimuat. Coba kembali.');
                }

                const items: DirectMedicineMemberOption[] = await response.json();
                if (!abortController.signal.aborted) {
                    setMemberResults(items);
                }
            } catch (err) {
                if (!abortController.signal.aborted) {
                    setMemberError(err instanceof Error ? err.message : 'Pencarian peserta gagal.');
                    setMemberResults([]);
                }
            } finally {
                if (!abortController.signal.aborted) {
                    setSearchingMembers(false);
                }
            }
        }, 300);

        return () => {
            window.clearTimeout(timeout);
            abortController.abort();
        };
    }, [memberQuery, searchUrls.members, tab]);

    function handleSelect(patient: DirectMedicinePatient) {
        onSelect(patient);
        setPatientQuery('');
        setPatientResults([]);
        setMemberQuery('');
        setMemberResults([]);
    }

    function handleClear() {
        onClear();
        setPatientQuery('');
        setMemberQuery('');
    }

    const allergyStatus = selectedPatient ? getAllergyStatus([selectedPatient.allergies]) : null;

    return (
        <Tabs
            className="space-y-5"
            onValueChange={(value) => {
                setTab(value as 'registered' | 'directory');
                setPatientError('');
                setMemberError('');
            }}
            value={tab}
        >
            <TabsList aria-label="Pilih pasien" className="h-auto flex-wrap">
                <TabsTrigger value="registered">Pasien Terdaftar</TabsTrigger>
                <TabsTrigger value="directory">Dari Kepesertaan</TabsTrigger>
            </TabsList>

            <Card>
                <CardHeader className="border-b border-neutral-100">
                    <div className="flex items-start gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                            <Search className="size-5" />
                        </span>
                        <div>
                            <CardTitle>Pilih pasien</CardTitle>
                            <CardDescription className="mt-1">{description}</CardDescription>
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="space-y-4 pt-5 sm:pt-6">
                    <TabsContent className="mt-0 space-y-4" value="registered">
                        <Field error={error || patientError} htmlFor="direct-patient-search" label="Cari pasien" required>
                            <div className="relative">
                                <Input
                                    autoComplete="off"
                                    className="pr-10"
                                    id="direct-patient-search"
                                    maxLength={100}
                                    onChange={(event) => {
                                        setPatientQuery(event.target.value);
                                        if (selectedPatient) {
                                            onClear();
                                        }
                                    }}
                                    placeholder="Cari nama, No. RM, NIK, atau NIP"
                                    value={patientQuery}
                                />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500">
                                    <Search aria-hidden="true" className="size-4" />
                                </span>
                            </div>
                        </Field>

                        {searchingPatients && <SearchResultsSkeleton label="Mencari pasien…" />}

                        {!searchingPatients && patientResults.length > 0 && (
                            <ul
                                aria-label="Hasil pencarian pasien"
                                className="max-h-72 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200"
                            >
                                {patientResults.map((patient) => (
                                    <li key={patient.id}>
                                        <Button
                                            className="h-auto w-full justify-between rounded-none px-4 py-3 text-left font-normal hover:bg-neutral-50/60 hover:text-neutral-900 focus-visible:bg-neutral-50/60"
                                            onClick={() => handleSelect(patient)}
                                            type="button"
                                            variant="ghost"
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-semibold text-neutral-900">
                                                    {patient.name}
                                                </span>
                                                <span className="mt-0.5 block text-xs text-neutral-500">
                                                    {patient.medicalRecordNumber} · {genderLabel(patient.gender)}
                                                </span>
                                            </span>
                                            <span className="shrink-0 text-xs font-medium text-neutral-700">
                                                Pilih pasien <span aria-hidden="true">→</span>
                                            </span>
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}

                        {patientQuery.trim().length >= 2 && !searchingPatients && !patientError && patientResults.length === 0 && (
                            <Empty
                                className="min-h-0 py-6"
                                description="Periksa kembali nama, nomor rekam medis, NIK, atau NIP yang Anda masukkan."
                                title="Pasien tidak ditemukan"
                            />
                        )}

                        {patientQuery.trim().length > 0 && patientQuery.trim().length < 2 && (
                            <p className="text-xs text-neutral-500">Masukkan minimal 2 karakter untuk mulai mencari.</p>
                        )}
                    </TabsContent>

                    <TabsContent className="mt-0 space-y-4" value="directory">
                        <Field error={error || memberError} htmlFor="direct-member-search" label="NIP, NIK, atau nama peserta" required>
                            <div className="relative">
                                <Input
                                    autoComplete="off"
                                    className="pr-10"
                                    id="direct-member-search"
                                    maxLength={100}
                                    onChange={(event) => {
                                        setMemberQuery(event.target.value);
                                        if (selectedPatient) {
                                            onClear();
                                        }
                                    }}
                                    placeholder="Cari NIP, NIK, atau nama peserta"
                                    value={memberQuery}
                                />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500">
                                    <Search aria-hidden="true" className="size-4" />
                                </span>
                            </div>
                        </Field>

                        {searchingMembers && <SearchResultsSkeleton label="Mencari peserta…" />}

                        {!searchingMembers && memberResults.length > 0 && (
                            <ul
                                aria-label="Hasil pencarian kepesertaan"
                                className="max-h-72 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200"
                            >
                                {memberResults.map((member) => (
                                    <li key={member.id}>
                                        <Button
                                            className="h-auto w-full justify-between rounded-none px-4 py-3 text-left font-normal hover:bg-neutral-50/60 hover:text-neutral-900 focus-visible:bg-neutral-50/60"
                                            disabled={!member.patient}
                                            onClick={() => member.patient && handleSelect(member.patient)}
                                            type="button"
                                            variant="ghost"
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-semibold text-neutral-900">
                                                    {member.name}
                                                    {member.nip || member.nik ? ` · ${member.nip ?? member.nik}` : ''}
                                                </span>
                                                <span className="mt-0.5 block text-xs text-neutral-500">
                                                    {[member.category, member.unit].filter(Boolean).join(' · ') || 'Kepesertaan instansi'}
                                                </span>
                                                {member.patient ? (
                                                    <span className="mt-0.5 block text-xs font-medium text-emerald-700">
                                                        Terdaftar · No. RM {member.patient.medicalRecordNumber}
                                                    </span>
                                                ) : (
                                                    <span className="mt-0.5 block whitespace-normal text-xs font-normal text-red-700">
                                                        {member.reason ?? 'Peserta belum memiliki rekam medis. Daftarkan terlebih dahulu melalui Pendaftaran.'}
                                                    </span>
                                                )}
                                            </span>
                                            {member.patient && (
                                                <span className="shrink-0 text-xs font-medium text-neutral-700">
                                                    Pilih pasien <span aria-hidden="true">→</span>
                                                </span>
                                            )}
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}

                        {memberQuery.trim().length >= 2 && !searchingMembers && !memberError && memberResults.length === 0 && (
                            <Empty
                                className="min-h-0 py-6"
                                description="Periksa kembali NIP, NIK, atau nama peserta pada direktori kepesertaan."
                                title="Peserta tidak ditemukan"
                            />
                        )}

                        {memberQuery.trim().length > 0 && memberQuery.trim().length < 2 && (
                            <p className="text-xs text-neutral-500">Masukkan minimal 2 karakter untuk mulai mencari.</p>
                        )}
                    </TabsContent>

                    {selectedPatient && (
                        <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-neutral-700">
                                        <UserRound className="size-5" />
                                    </span>
                                    <div>
                                        <p className="text-xs font-medium uppercase tracking-wide text-neutral-700">Pasien terpilih</p>
                                        <p className="mt-0.5 font-semibold text-neutral-950">{selectedPatient.name}</p>
                                        <p className="mt-0.5 text-sm text-neutral-600">
                                            {selectedPatient.medicalRecordNumber} · {genderLabel(selectedPatient.gender)}
                                        </p>
                                    </div>
                                </div>
                                <Button aria-label="Ganti pasien" onClick={handleClear} size="icon" type="button" variant="ghost">
                                    <X className="size-4" />
                                </Button>
                            </div>

                            <dl className="mt-4 grid gap-4 border-t border-neutral-200 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                                <div className="min-w-0">
                                    <dt className="text-xs text-neutral-500">NIK</dt>
                                    <dd className="mt-1 break-words text-sm font-medium text-neutral-900">
                                        {selectedPatient.nik || 'Belum diisi'}
                                    </dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="text-xs text-neutral-500">NIP</dt>
                                    <dd className="mt-1 break-words text-sm font-medium text-neutral-900">
                                        {selectedPatient.nip || 'Belum diisi'}
                                    </dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="text-xs text-neutral-500">Kepesertaan</dt>
                                    <dd className="mt-1 break-words text-sm font-medium text-neutral-900">
                                        {selectedPatient.membership || 'Belum diisi'}
                                    </dd>
                                </div>
                                <div className="min-w-0">
                                    <dt className="text-xs text-neutral-500">Unit kerja</dt>
                                    <dd className="mt-1 break-words text-sm font-medium text-neutral-900">
                                        {selectedPatient.unit || 'Belum diisi'}
                                    </dd>
                                </div>
                            </dl>

                            {allergyStatus && (
                                <div
                                    className={
                                        allergyStatus.state === 'reported'
                                            ? 'mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900'
                                            : 'mt-4 flex items-start gap-2 rounded-xl border border-neutral-200 bg-surface px-3 py-2.5 text-sm text-neutral-700'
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
                                        {allergyStatus.state === 'unknown' ? '. Pastikan kembali kepada pasien sebelum obat diberikan.' : ''}
                                    </span>
                                </div>
                            )}
                        </div>
                    )}
                </CardContent>
            </Card>
        </Tabs>
    );
}
