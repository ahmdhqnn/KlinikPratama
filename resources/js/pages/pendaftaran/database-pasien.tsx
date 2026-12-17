import { ActionButton } from '@/components/ui/action-button';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Head, Link, router } from '@inertiajs/react';
import { Clock3, ShieldCheck, UserPlus, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { SummaryStatGrid } from '@/components/dashboard/summary-stat-grid';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';

interface Patient {
    id: number;
    medicalRecordNumber: string;
    name: string;
    nip: string | null;
    gender: string | null;
    birthDate: string;
    age: number | null;
    phone: string | null;
    email: string | null;
    membership: string;
    registeredAt: string;
    viewUrl: string;
    editUrl: string | null;
}

interface Props {
    stats?: { total: number; verified: number; unverified: number; registeredToday: number };
    categories?: Record<string, string>;
    filters: { search: string; jenisKelamin: string; kategori?: string };
    patients: PaginationData & { data: Patient[] };
}

export default function PatientDatabase({ stats, categories = {}, filters: initialFilters, patients }: Props) {
    const [filters, setFilters] = useState({
        search: initialFilters.search,
        jenisKelamin: initialFilters.jenisKelamin,
        kategori: initialFilters.kategori ?? '',
    });

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/pendaftaran/database-pasien', {
            search: filters.search,
            jenis_kelamin: filters.jenisKelamin,
            kategori: filters.kategori,
        }, { preserveState: true, preserveScroll: true, replace: true });
    }

    const categoryEntries = Object.entries(categories);

    return (
        <>
            <Head title="Pasien" />
            <div className="space-y-6">
                <div>
                    <p className="text-sm font-medium text-neutral-700">Data induk pasien</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Pasien</h2>
                    <p className="mt-1 text-sm text-neutral-500">Telusuri data pasien terdaftar berdasarkan nomor rekam medis, nama lengkap, NIK, NIP, nomor telepon, atau email. Verifikasi kepesertaan internal dikelola oleh admin.</p>
                </div>
                <SummaryStatGrid ariaLabel="Ringkasan data pasien terdaftar" columns={4}>
                    <StatCard label="Total pasien" value={stats?.total ?? patients.total} description="Seluruh rekam medis aktif" icon={<UsersRound className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Terverifikasi" value={stats?.verified ?? patients.data.filter((p) => p.membership !== 'Belum terverifikasi').length} description="Terhubung kepesertaan internal" icon={<ShieldCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Belum verifikasi" value={stats?.unverified ?? patients.data.filter((p) => p.membership === 'Belum terverifikasi').length} description="Menunggu verifikasi admin" icon={<Clock3 className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Baru hari ini" value={stats?.registeredToday ?? 0} description="Pasien didaftarkan hari ini" icon={<UserPlus className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                </SummaryStatGrid>
                <FilterPanel><form className={categoryEntries.length > 0 ? 'grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3' : 'grid min-w-0 gap-4 sm:grid-cols-2'} onSubmit={applyFilters}>
                            <Field htmlFor="patient-database-search" label="Cari pasien">
                                <Input id="patient-database-search" onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Cari nama, No. RM, NIK, NIP, telepon, atau email" value={filters.search} />
                            </Field>
                            <Field htmlFor="patient-database-gender" label="Jenis kelamin">
                                <Select id="patient-database-gender" onChange={(event) => setFilters({ ...filters, jenisKelamin: event.target.value })} value={filters.jenisKelamin}>
                                    <option value="">Semua</option><option value="L">Laki-laki</option><option value="P">Perempuan</option>
                                </Select>
                            </Field>
                            {categoryEntries.length > 0 && (
                                <Field htmlFor="patient-database-category" label="Kategori kepesertaan">
                                    <Select id="patient-database-category" onChange={(event) => setFilters({ ...filters, kategori: event.target.value })} value={filters.kategori}>
                                        <option value="">Semua kategori</option>
                                        {categoryEntries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                    </Select>
                                </Field>
                            )}
                            <FilterSubmit />
                        </form></FilterPanel>
                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100">
                        <div className="flex items-start gap-3">
                            <span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UsersRound className="size-5" /></span>
                            <div><CardTitle>Data pasien terdaftar</CardTitle><CardDescription className="mt-1">{new Intl.NumberFormat('id-ID').format(patients.total)} pasien ditemukan.</CardDescription></div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <TableScroll className="overflow-x-auto">
                            <Table className="min-w-[980px]">
                                <TableHeader><TableRow><TableHead>No. RM</TableHead><TableHead>Nama</TableHead><TableHead>JK</TableHead><TableHead>Tanggal lahir</TableHead><TableHead>Kontak</TableHead><TableHead>Kepesertaan</TableHead><TableHead>Terdaftar</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {patients.data.length > 0 ? patients.data.map((patient) => (
                                        <TableRow key={patient.id}>
                                            <TableCell className="font-sans tabular-nums text-xs font-semibold text-neutral-700">{patient.medicalRecordNumber}</TableCell>
                                            <TableCell className="font-medium text-neutral-900">{patient.name}{patient.nip && <p className="mt-1 font-sans tabular-nums text-xs font-normal text-neutral-500">NIP: {patient.nip}</p>}</TableCell>
                                            <TableCell className="text-neutral-600">{patient.gender === 'L' ? 'Laki-laki' : patient.gender === 'P' ? 'Perempuan' : 'Belum diisi'}</TableCell>
                                            <TableCell className="whitespace-nowrap text-neutral-600">{patient.birthDate}{patient.age !== null && <span className="ml-1 text-xs text-neutral-500">({patient.age} th)</span>}</TableCell>
                                            <TableCell className="text-neutral-600"><div>{patient.phone || 'Telepon belum diisi'}</div><div className="max-w-48 truncate text-xs" title={patient.email ?? undefined}>{patient.email || 'Email belum diisi'}</div></TableCell>
                                            <TableCell className="text-neutral-600">{patient.membership}</TableCell>
                                            <TableCell className="whitespace-nowrap text-neutral-500">{patient.registeredAt}</TableCell>
                                            <TableCell><div className="flex justify-center gap-2"><ActionButton asChild action="detail" label={`Lihat ${patient.name}`}><Link href={patient.viewUrl} /></ActionButton><ActionButton disabledReason="Data ini belum dapat diubah pada tahap pelayanan saat ini." disabled={!patient.editUrl} asChild action="edit" label={`Edit ${patient.name}`}><Link href={patient.editUrl ?? ''} /></ActionButton></div></TableCell>
                                        </TableRow>
                                    )) : <TableRow className="hover:bg-transparent"><TableCell colSpan={8}><Empty size="compact" title="Tidak ada data pasien yang cocok." /></TableCell></TableRow>}
                                </TableBody>
                            </Table>
                        </TableScroll>
                        <Pagination pagination={patients} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
