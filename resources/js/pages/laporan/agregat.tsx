import { ExportColumnPicker, exportUrlWithColumns, type ExportColumn } from '@/components/reports/export-column-picker';
import { Select } from '@/components/ui/select';
import { Head, router } from '@inertiajs/react';
import { ClipboardList, Download } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ReportTableCard } from '@/components/dashboard/report-table-card';
import { StatCard } from '@/components/dashboard/stat-card';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { visitStatusFilterLabels, StatusBadge } from '@/components/dashboard/status-badge';
import { paginateItems } from '@/lib/client-pagination';

const groups = {
    status: 'Status kunjungan',
    layanan: 'Jenis layanan',
    unit: 'Unit kerja',
    kepesertaan: 'Kategori peserta',
    pengkajian: 'Pengkajian terkirim',
    pemeriksaan: 'Pemeriksaan ditandatangani',
    tindakan: 'Tindakan terlaksana',
    tindakan_perawat: 'Tindakan perawat',
    tindakan_dokter: 'Tindakan dokter',
    obat: 'Penyerahan obat',
    rujukan: 'Surat rujukan keluar',
    kategori_penyakit: 'Kategori penyakit · Poli Umum',
    gigi_fdi: 'Gigi FDI · Poli Gigi',
};

interface Props {
    filters: { from: string; to: string; group: keyof typeof groups; clinic: string; status: string; unit: string; category: string; employment: string };
    rows: { clinicId: number; clinic: string; status: string; serviceId?: number | null; serviceCode?: string | null; total: number }[];
    exportUrl: string;
    exportColumns: ExportColumn[];
    canChooseGroup: boolean;
    clinicType?: 'umum' | 'gigi' | null;
    satkerOptions: { value: string; label: string }[];
}

export default function AggregateReport({ filters, rows, exportUrl, exportColumns, canChooseGroup, clinicType = null, satkerOptions }: Props) {
    const [draft, setDraft] = useState(filters);
    const [selectedColumns, setSelectedColumns] = useState(exportColumns?.map((column) => column.key) ?? []);
    const [page, setPage] = useState(1);
    const pagedRows = paginateItems(rows, page, 10);
    const isDiagnosisGroup = filters.group === 'kategori_penyakit' || filters.group === 'gigi_fdi';
    const isGroupedByMembership = filters.group === 'unit' || filters.group === 'kepesertaan' || filters.group === 'layanan' || isDiagnosisGroup;
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const clinicCount = new Set(rows.map((row) => row.clinicId)).size;
    const activeClinicType = clinicType ?? (draft.clinic === 'umum' || draft.clinic === 'gigi' ? draft.clinic : null);

    function filter(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/laporan/kunjungan', {
            dari: draft.from,
            sampai: draft.to,
            kelompok: draft.group,
            poli: clinicType ? '' : draft.clinic,
            status: draft.status,
            unit_kerja: draft.unit,
            kategori: draft.category,
            status_kepegawaian: draft.employment,
        }, { preserveScroll: true });
    }

    return (
        <>
            <Head title="Ringkasan pelayanan" />
            <div className="space-y-6">
                <header>
                    <p className="text-sm font-medium text-neutral-700">Laporan & analitik</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Ringkasan pelayanan</h2>
                    <p className="mt-1 text-sm text-neutral-500">Pantau volume layanan dan ekspor rekap sesuai filter.</p>
                </header>
                <section aria-label="Total laporan" className="grid gap-4 sm:grid-cols-2">
                    <StatCard label={isDiagnosisGroup ? 'Total diagnosis' : 'Total kunjungan'} value={total} description={isDiagnosisGroup ? 'Diagnosis final sesuai filter' : 'Kunjungan sesuai filter'} icon={<ClipboardList className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Poliklinik tercakup" value={clinicCount} description="Poliklinik dengan data sesuai filter" icon={<ClipboardList className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                </section>
                <FilterPanel actions={
                    <Button asChild size="sm" variant="secondary">
                        <a href={exportUrlWithColumns(exportUrl, selectedColumns)}><Download className="size-4" />Ekspor Excel</a>
                    </Button>
                }>
                    <div className="space-y-4"><form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={filter}>
                        <Field htmlFor="aggregate-period" label={draft.group === 'rujukan' ? 'Periode surat rujukan' : 'Periode kunjungan'}>
                            <DateRangePicker id="aggregate-period" from={draft.from} to={draft.to} onChange={(dates) => setDraft({ ...draft, ...dates })} />
                        </Field>
                        {canChooseGroup && (
                            <Field htmlFor="aggregate-group" label="Jenis rekap">
                                <Select id="aggregate-group" value={draft.group} onChange={(event) => setDraft({ ...draft, group: event.target.value as Props['filters']['group'] })}>
                                    {Object.entries(groups).filter(([key]) => !(key === 'gigi_fdi' && activeClinicType === 'umum') && !(key === 'kategori_penyakit' && activeClinicType === 'gigi')).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                                </Select>
                            </Field>
                        )}
                        {!clinicType && <Field htmlFor="aggregate-clinic" label="Poliklinik">
                            <Select id="aggregate-clinic" value={draft.clinic} onChange={(event) => {
                                const clinic = event.target.value;
                                const otherDiagnosis = (clinic === 'umum' && draft.group === 'gigi_fdi') || (clinic === 'gigi' && draft.group === 'kategori_penyakit');
                                setDraft({ ...draft, clinic, group: otherDiagnosis ? 'status' : draft.group });
                            }}>
                                <option value="">Semua poliklinik</option>
                                <option value="umum">Poli Umum</option>
                                <option value="gigi">Poli Gigi</option>
                            </Select>
                        </Field>}
                        <Field htmlFor="aggregate-status" label="Status kunjungan">
                            <Select id="aggregate-status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
                                <option value="">Semua status</option>
                                {Object.entries(visitStatusFilterLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                            </Select>
                        </Field>
                        {canChooseGroup && <>
                            <Field htmlFor="aggregate-unit" label="Satker / unit kerja">
                                <Select id="aggregate-unit" value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })}><option value="">Semua Satker</option>{satkerOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select>
                            </Field>
                            <Field htmlFor="aggregate-category" label="Kategori peserta">
                                <Select id="aggregate-category" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}>
                                    <option value="">Semua kategori</option>
                                    <option value="asn">ASN</option>
                                    <option value="pppk">PPPK</option>
                                    <option value="lainnya">Lainnya</option>
                                </Select>
                            </Field>
                            <Field htmlFor="aggregate-employment" label="Status kepegawaian tercatat">
                                <Select id="aggregate-employment" value={draft.employment} onChange={(event) => setDraft({ ...draft, employment: event.target.value })}>
                                    <option value="">Semua status</option>
                                    <option value="aktif">Aktif</option>
                                    <option value="nonaktif">Nonaktif</option>
                                </Select>
                            </Field>
                        </>}
                        <FilterSubmit actions={<ExportColumnPicker columns={exportColumns} selected={selectedColumns} onChange={setSelectedColumns} />} />
                    </form></div>
                </FilterPanel>
                <ReportTableCard title={isDiagnosisGroup ? 'Rekap diagnosis' : 'Rekap kunjungan'} description={groups[filters.group]} icon={<ClipboardList className="size-5" />} onPageChange={setPage} pagination={pagedRows}>
                    <Table className="min-w-[28rem]">
                        <TableHeader>
                            <TableRow>
                                <TableHead>Poliklinik</TableHead>
                                <TableHead>{isGroupedByMembership ? groups[filters.group] : 'Status kunjungan'}</TableHead>
                                <TableHead className="text-right">{isDiagnosisGroup ? 'Jumlah diagnosis' : 'Jumlah kunjungan'}</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {pagedRows.items.length ? pagedRows.items.map((row) => (
                                <TableRow key={JSON.stringify([row.clinicId, row.serviceId ?? row.status])}>
                                    <TableCell>{row.clinic}</TableCell>
                                    <TableCell>{isGroupedByMembership ? (row.serviceCode ? `${row.status} (${row.serviceCode})` : row.status) : <StatusBadge status={row.status} />}</TableCell>
                                    <TableCell className="text-right tabular-nums">{row.total.toLocaleString('id-ID')}</TableCell>
                                </TableRow>
                            )) : (
                                <TableRow><TableCell colSpan={3}><Empty size="compact" title={isDiagnosisGroup ? 'Tidak ada diagnosis final sesuai filter.' : 'Tidak ada kunjungan sesuai filter.'} /></TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </ReportTableCard>
            </div>
        </>
    );
}
