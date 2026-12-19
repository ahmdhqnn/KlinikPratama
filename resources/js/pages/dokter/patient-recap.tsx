import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Head, router } from '@inertiajs/react';
import { Download, FileText, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface Filters {
    dari: string;
    sampai: string;
    search: string;
    jenis_kelamin: string;
    kategori: string;
    unit_kerja: string;
    granularitas: string;
    poliklinik_id?: number | null;
}

interface Row {
    nomor: number;
    tanggal: string;
    no_kunjungan: string;
    nama: string;
    no_rm: string | null;
    jenis_kelamin: string;
    usia: number | null;
    status: string;
    satker: string;
    status_aktif: string;
    poliklinik: string;
    dokter: string;
}

export default function DoctorPatientRecap({ isAdmin, filters, pageUrl, exportUrl, clinics, stats, rows, columns, defaultColumns, satkerOptions }: {
    isAdmin: boolean;
    filters: Filters;
    pageUrl: string;
    exportUrl: string;
    clinics: { id: number; name: string }[];
    stats: { rows: number; patients: number };
    rows: PaginationData & { data: Row[] };
    columns: ExportColumn[];
    defaultColumns: string[];
    satkerOptions: { value: string; label: string }[];
}) {
    const [values, setValues] = useState({ ...filters, poliklinik_id: filters.poliklinik_id ? String(filters.poliklinik_id) : '' });
    const [selectedColumns, setSelectedColumns] = useState(defaultColumns);

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(pageUrl, values, { preserveState: true, preserveScroll: true, replace: true });
    }

    return <>
        <Head title="Rekap pasien dokter" />
        <div className="space-y-6">
            <header>
                <p className="text-sm font-medium text-neutral-700">{isAdmin ? 'Administrasi klinik' : 'Praktik dokter'}</p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Rekap pasien dokter</h2>
                <p className="mt-1 text-sm text-neutral-500">Pemeriksaan yang telah ditandatangani. Status peserta dan satker diambil dari data saat kunjungan; usia dihitung pada tanggal kunjungan.</p>
            </header>

            <section aria-label="Ringkasan rekap pasien" className="grid gap-4 sm:grid-cols-2">
                <StatCard description="Baris sesuai pilihan satu kunjungan atau satu pasien" icon={<FileText className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Baris rekap" value={stats.rows} />
                <StatCard description="Pasien unik sesuai filter" icon={<UsersRound className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" label="Pasien" value={stats.patients} />
            </section>

            <FilterPanel actions={<Button asChild size="sm" variant="secondary"><a href={exportUrlWithColumns(exportUrl, selectedColumns)}><Download className="size-4" />Ekspor Excel</a></Button>}>
                <div className="space-y-4">
                    <form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={apply}>
                        <Field htmlFor="recap-period" label="Periode kunjungan"><DateRangePicker id="recap-period" from={values.dari} to={values.sampai} onChange={(range) => setValues({ ...values, dari: range.from, sampai: range.to })} /></Field>
                        <Field htmlFor="recap-mode" label="Satu baris per"><Select id="recap-mode" value={values.granularitas} onChange={(event) => setValues({ ...values, granularitas: event.target.value })}><option value="kunjungan">Kunjungan</option><option value="pasien">Pasien unik</option></Select></Field>
                        <Field htmlFor="recap-search" label="Cari pasien atau kunjungan"><Input id="recap-search" value={values.search} onChange={(event) => setValues({ ...values, search: event.target.value })} placeholder="Nama, No. RM, No. kunjungan" /></Field>
                        <Field htmlFor="recap-gender" label="Jenis kelamin"><Select id="recap-gender" value={values.jenis_kelamin} onChange={(event) => setValues({ ...values, jenis_kelamin: event.target.value })}><option value="">Semua</option><option value="L">Laki-laki</option><option value="P">Perempuan</option></Select></Field>
                        <Field htmlFor="recap-category" label="Status peserta"><Select id="recap-category" value={values.kategori} onChange={(event) => setValues({ ...values, kategori: event.target.value })}><option value="">Semua</option><option value="asn">ASN</option><option value="pppk">PPPK</option><option value="lainnya">Lainnya</option></Select></Field>
                        <Field htmlFor="recap-unit" label="Satker / unit kerja"><Select id="recap-unit" value={values.unit_kerja} onChange={(event) => setValues({ ...values, unit_kerja: event.target.value })}><option value="">Semua Satker</option>{satkerOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Field>
                        {isAdmin && <Field htmlFor="recap-clinic" label="Poliklinik"><Select id="recap-clinic" value={values.poliklinik_id} onChange={(event) => setValues({ ...values, poliklinik_id: event.target.value })}><option value="">Semua poliklinik</option>{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</Select></Field>}
                        <FilterSubmit actions={<ExportColumnPicker columns={columns} selected={selectedColumns} onChange={setSelectedColumns} />} />
                    </form>
                </div>
            </FilterPanel>

            <Card className="overflow-hidden">
                <CardHeader className="border-b border-neutral-100"><CardTitle>Daftar pasien</CardTitle><CardDescription>{rows.total.toLocaleString('id-ID')} baris sesuai filter. Mode pasien unik memakai kunjungan tercatat terakhir pada periode ini.</CardDescription></CardHeader>
                <CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[1000px]"><TableHeader><TableRow><TableHead>No.</TableHead><TableHead>Nama pasien</TableHead><TableHead>No. RM</TableHead><TableHead>Jenis kelamin</TableHead><TableHead>Usia</TableHead><TableHead>Status</TableHead><TableHead>Satker / unit kerja</TableHead><TableHead>Tanggal kunjungan</TableHead></TableRow></TableHeader>
                    <TableBody>{rows.data.length ? rows.data.map((row) => <TableRow key={`${row.no_kunjungan}-${row.nomor}`}><TableCell>{row.nomor}</TableCell><TableCell className="font-medium">{row.nama}</TableCell><TableCell className="font-sans text-xs tabular-nums">{row.no_rm ?? '—'}</TableCell><TableCell>{row.jenis_kelamin}</TableCell><TableCell>{row.usia ?? '—'}</TableCell><TableCell>{row.status}</TableCell><TableCell>{row.satker}</TableCell><TableCell>{row.tanggal}</TableCell></TableRow>) : <TableRow><TableCell colSpan={8}><Empty size="compact" title="Belum ada pemeriksaan final sesuai filter." /></TableCell></TableRow>}</TableBody>
                </Table></TableScroll><Pagination pagination={rows} /></CardContent>
            </Card>
        </div>
    </>;
}
