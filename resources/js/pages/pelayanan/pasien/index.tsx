import { WorkUnitSelect } from '@/components/pasien/work-unit-select';
import { ExportColumnPicker, exportUrlWithColumns } from '@/components/reports/export-column-picker';
import { identityPlaceholders } from '@/lib/form-placeholders';
import { ReligionSelect } from '@/components/pasien/religion-select';
import { ActionButton } from '@/components/ui/action-button';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { Clock3, Download, FileSpreadsheet, Plus, ShieldCheck, UserPlus, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';
import { StatCard } from '@/components/dashboard/stat-card';
import { SummaryStatGrid } from '@/components/dashboard/summary-stat-grid';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { confirmAction } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DateOfBirthPicker } from '@/components/ui/date-picker';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';

interface Patient {
    id: number;
    medicalRecordNumber: string;
    name: string;
    nik: string | null;
    nip: string | null;
    gender: string | null;
    age: number | null;
    phone: string | null;
    address: string | null;
    membership: string;
    canVerify: boolean;
    verificationUrl: string;
    verificationData: {
        name: string;
        nik: string | null;
    nip: string | null;
        birthPlace: string | null;
        birthDate: string | null;
        gender: string | null;
        bloodType: string | null;
        religion: string | null;
        address: string | null;
        unit: string | null;
        rt: string | null;
        rw: string | null;
        village: string | null;
        district: string | null;
    } | null;
}

interface VerificationFormData {
    nama: string;
    nik: string;
    nip: string;
    kategori: string;
    jenis_lainnya: string;
    status_kepegawaian: string;
    tempat_lahir: string;
    tanggal_lahir: string;
    jenis_kelamin: string;
    golongan_darah: string;
    agama: string;
    alamat: string;
    rt: string;
    rw: string;
    kelurahan: string;
    kecamatan: string;
    unit_kerja: string;
    referensi_bukti: string;
    hak_layanan: boolean;
}

interface Props {
    stats?: { total: number; verified: number; unverified: number; registeredToday: number };
    permissions: { viewRme: boolean; managePatients: boolean };
    filters: { search: string; kategori: string; jenisKelamin?: string };
    patients: PaginationData & { data: Patient[] };
    categories: Record<string, string>;
    otherTypes: Record<string, string>;
    today: string;
}

export default function PatientsIndex({ stats, filters: initialFilters, patients, categories, otherTypes, permissions, today }: Props) {
    const exportColumns = [{ key: 'no_rm', label: 'No. RM' }, { key: 'nik', label: 'NIK' }, { key: 'nama', label: 'Nama' }, { key: 'tanggal_lahir', label: 'Tanggal lahir' }, { key: 'jenis_kelamin', label: 'Jenis kelamin' }, { key: 'golongan_darah', label: 'Golongan darah' }, { key: 'alamat', label: 'Alamat' }, { key: 'telepon', label: 'Telepon' }, { key: 'email', label: 'Email' }, { key: 'agama', label: 'Agama' }, { key: 'kategori', label: 'Kategori peserta' }, { key: 'jenis_lainnya', label: 'Jenis peserta lainnya' }, { key: 'nip', label: 'NIP' }, { key: 'unit_kerja', label: 'Unit kerja' }];
    const [selectedExportColumns, setSelectedExportColumns] = useState(exportColumns?.map((column) => column.key) ?? []);
    const isSuperAdmin = (usePage().props as { auth?: { user?: { isSuperAdmin?: boolean } | null } }).auth?.user?.isSuperAdmin ?? false;
    const [filters, setFilters] = useState({
        search: initialFilters.search,
        kategori: initialFilters.kategori,
        jenis_kelamin: initialFilters.jenisKelamin ?? '',
    });
    const [mergeOpen, setMergeOpen] = useState(false);
    const [verificationPatient, setVerificationPatient] = useState<Patient | null>(null);
    const [verificationOpen, setVerificationOpen] = useState(false);
    const [selectedOtherType, setSelectedOtherType] = useState('staf');
    const mergeForm = useForm({
        pasien_utama_id: '',
        pasien_hapus_id: '',
        pindahkan_riwayat: false,
        alasan: '',
    });
    const verificationForm = useForm<VerificationFormData>({
        nama: '', nik: '', nip: '', kategori: 'lainnya', jenis_lainnya: 'staf', status_kepegawaian: 'aktif', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', golongan_darah: '', agama: '',
        alamat: '', rt: '', rw: '', kelurahan: '', kecamatan: '', unit_kerja: '',
        referensi_bukti: '', hak_layanan: false,
    });

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get('/pelayanan/pasien', filters, { preserveState: true, preserveScroll: true, replace: true });
    }


    function submitMerge(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const message = mergeForm.data.pindahkan_riwayat
            ? 'Gabungkan seluruh riwayat pelayanan ke pasien utama dan arsipkan pasien duplikat?'
            : 'Arsipkan identitas duplikat dan pertahankan pasien utama?';
        confirmAction(message, () => {
            mergeForm.post('/pelayanan/pasien/gabung', {
                onSuccess: () => {
                    mergeForm.reset();
                    setMergeOpen(false);
                },
            });
        }, 'Lanjutkan');
    }

    function openVerification(patient: Patient) {
        const identity = patient.verificationData;
        setSelectedOtherType('staf');
        verificationForm.clearErrors();
        verificationForm.setData({
            nama: identity?.name ?? patient.name, nik: identity?.nik ?? patient.nik ?? '', nip: identity?.nip ?? patient.nip ?? '',
            kategori: (identity?.nip ?? patient.nip) ? 'asn' : 'lainnya', jenis_lainnya: 'staf', status_kepegawaian: 'aktif',
            tempat_lahir: identity?.birthPlace ?? '', tanggal_lahir: identity?.birthDate ?? '',
            jenis_kelamin: identity?.gender ?? '', golongan_darah: identity?.bloodType ?? '', agama: identity?.religion ?? '',
            alamat: identity?.address ?? patient.address ?? '', rt: identity?.rt ?? '', rw: identity?.rw ?? '',
            kelurahan: identity?.village ?? '', kecamatan: identity?.district ?? '', unit_kerja: identity?.unit ?? '',
            referensi_bukti: '', hak_layanan: false,
        });
        setVerificationPatient(patient);
        setVerificationOpen(true);
    }

    function submitVerification(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!verificationPatient) return;
        verificationForm.post(verificationPatient.verificationUrl, {
            preserveScroll: true,
            onSuccess: () => setVerificationOpen(false),
        });
    }

    return (
        <>
            <Head title="Data pasien" />
            <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div><p className="text-sm font-medium text-neutral-700">Data induk pasien</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Data pasien</h2><p className="mt-1 text-sm text-neutral-500">Kelola data induk identitas pasien, verifikasi kepesertaan internal, dan konsistensi nomor rekam medis untuk mencegah duplikasi.</p></div>
                    {permissions.managePatients && <Button asChild size="sm"><Link href="/pendaftaran/pendaftaran-baru"><Plus className="size-4" />Pendaftaran pasien</Link></Button>}
                </div>
                <SummaryStatGrid ariaLabel="Ringkasan data pasien" columns={4}>
                    <StatCard label="Total pasien" value={stats?.total ?? patients.total} description="Seluruh rekam medis aktif" icon={<UsersRound className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Terverifikasi" value={stats?.verified ?? patients.data.filter((p) => p.membership !== 'Belum terverifikasi').length} description="Terhubung kepesertaan internal" icon={<ShieldCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Belum verifikasi" value={stats?.unverified ?? patients.data.filter((p) => p.membership === 'Belum terverifikasi').length} description="Menunggu verifikasi admin" icon={<Clock3 className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                    <StatCard label="Baru hari ini" value={stats?.registeredToday ?? 0} description="Pasien didaftarkan hari ini" icon={<UserPlus className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
                </SummaryStatGrid>
                <FilterPanel actions={isSuperAdmin && permissions.managePatients && <div className="flex flex-wrap gap-2"><Button asChild size="sm" variant="secondary"><Link href="/kepesertaan"><FileSpreadsheet className="size-4" />Impor kepesertaan</Link></Button><Button asChild size="sm" variant="secondary"><a href={exportUrlWithColumns(`/pelayanan/pasien-export?${new URLSearchParams(filters).toString()}`, selectedExportColumns)}><Download className="size-4" />Ekspor sesuai filter</a></Button><Button onClick={() => setMergeOpen(true)} size="sm" variant="secondary">Arsipkan duplikat</Button></div>}><div className="space-y-4"><form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={applyFilters}>
                            <Field htmlFor="patient-search" label="Cari pasien"><Input id="patient-search" onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Cari nama, No. RM, NIK, NIP, atau telepon" value={filters.search} /></Field>
                            <Field htmlFor="patient-membership-filter" label="Kategori peserta"><Select id="patient-membership-filter" onChange={(event) => setFilters({ ...filters, kategori: event.target.value })} value={filters.kategori}><option value="">Semua kategori</option>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
                            <Field htmlFor="patient-gender-filter" label="Jenis kelamin"><Select id="patient-gender-filter" onChange={(event) => setFilters({ ...filters, jenis_kelamin: event.target.value })} value={filters.jenis_kelamin}><option value="">Semua</option><option value="L">Laki-laki</option><option value="P">Perempuan</option></Select></Field>
                            <FilterSubmit actions={isSuperAdmin && permissions.managePatients && <ExportColumnPicker columns={exportColumns} onChange={setSelectedExportColumns} selected={selectedExportColumns} />} />
                        </form></div></FilterPanel>
                <Card className="overflow-hidden">
                    <CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UsersRound className="size-5" /></span><div><CardTitle>Pasien terdaftar</CardTitle><CardDescription className="mt-1">{new Intl.NumberFormat('id-ID').format(patients.total)} pasien ditemukan.</CardDescription></div></div></CardHeader>
                    <CardContent className="p-0">
                        <TableScroll className="overflow-x-auto"><Table className="min-w-[1120px]"><TableHeader><TableRow><TableHead>No. RM</TableHead><TableHead>Pasien</TableHead><TableHead>JK / Umur</TableHead><TableHead>Kontak</TableHead><TableHead>Alamat</TableHead><TableHead>Kepesertaan</TableHead><TableHead className="text-center">Aksi</TableHead></TableRow></TableHeader>
                            <TableBody>{patients.data.length ? patients.data.map((patient) => <TableRow key={patient.id}>
                                <TableCell><Link className="font-sans tabular-nums text-xs font-semibold text-neutral-700 hover:underline" href={`/pelayanan/pasien/${patient.id}`}>{patient.medicalRecordNumber}</Link></TableCell>
                                <TableCell><div className="font-medium text-neutral-900">{patient.name}</div>{patient.nip && <div className="font-sans tabular-nums text-xs text-neutral-500">NIP: {patient.nip}</div>}{patient.nik && <div className="font-sans tabular-nums text-xs text-neutral-500">NIK: {patient.nik}</div>}</TableCell>
                                <TableCell className="whitespace-nowrap text-neutral-600">{patient.gender ?? 'Belum diisi'} / {patient.age === null ? 'Belum diisi' : `${patient.age} th`}</TableCell>
                                <TableCell className="text-neutral-600">{patient.phone ?? 'Belum diisi'}</TableCell>
                                <TableCell className="max-w-56 truncate text-neutral-500">{patient.address ?? 'Belum diisi'}</TableCell>
                                <TableCell><span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700">{patient.membership}</span></TableCell>
                                <TableCell><div className="flex justify-center gap-2"><ActionButton disabledReason={!permissions.managePatients ? 'Akun Anda tidak memiliki akses verifikasi pasien.' : 'Hak layanan pasien ini tidak memerlukan verifikasi tambahan.'} disabled={!(permissions.managePatients && patient.canVerify)} onClick={() => openVerification(patient)} action="verify" label="Verifikasi" /><ActionButton asChild action="detail" label="Detail"><Link href={`/pelayanan/pasien/${patient.id}`} /></ActionButton><ActionButton disabledReason="Aksi ini memerlukan hak akses pengelolaan yang sesuai." disabled={!permissions.viewRme} asChild action="rme" label="Lihat RME"><Link href={`/pelayanan/pasien/${patient.id}/rekam-medis`} /></ActionButton></div></TableCell>
                            </TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={7}><Empty description="Ubah kata kunci atau kategori, lalu coba lagi." size="compact" title="Tidak ada pasien yang cocok" /></TableCell></TableRow>}</TableBody>
                        </Table></TableScroll>
                        <Pagination pagination={patients} />
                    </CardContent>
                </Card>
            </div>
            {isSuperAdmin && <Dialog onOpenChange={setMergeOpen} open={mergeOpen}><DialogContent><DialogHeader><DialogTitle>Gabungkan / arsipkan pasien duplikat</DialogTitle><DialogDescription>Arsipkan identitas duplikat tanpa riwayat, atau centang pemindahan riwayat untuk menggabungkan kunjungan, obat langsung, alergi, dan dokumen secara transaksional dengan alasan rekonsiliasi.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={submitMerge}><Field error={mergeForm.errors.pasien_utama_id} htmlFor="merge-primary-patient" label="ID pasien utama" required><Input placeholder="ID pasien yang dipertahankan" id="merge-primary-patient" min={1} onChange={(event) => mergeForm.setData('pasien_utama_id', event.target.value)} required type="number" value={mergeForm.data.pasien_utama_id} /></Field><Field error={mergeForm.errors.pasien_hapus_id} htmlFor="merge-duplicate-patient" label="ID pasien duplikat" required><Input placeholder="ID pasien yang diarsipkan" id="merge-duplicate-patient" min={1} onChange={(event) => mergeForm.setData('pasien_hapus_id', event.target.value)} required type="number" value={mergeForm.data.pasien_hapus_id} /></Field><label className="flex items-start gap-3 text-sm text-neutral-700"><Checkbox checked={mergeForm.data.pindahkan_riwayat} onCheckedChange={(checked) => mergeForm.setData('pindahkan_riwayat', checked === true)} /><span>Pindahkan riwayat kunjungan, obat langsung, alergi, dan dokumen ke pasien utama.{mergeForm.errors.pindahkan_riwayat && <span className="mt-1 block text-xs font-medium text-red-600">{mergeForm.errors.pindahkan_riwayat}</span>}</span></label><Field error={mergeForm.errors.alasan} htmlFor="merge-reason" label="Alasan rekonsiliasi rekam medis" required={mergeForm.data.pindahkan_riwayat}><Textarea id="merge-reason" maxLength={1000} minLength={mergeForm.data.pindahkan_riwayat ? 15 : undefined} onChange={(event) => mergeForm.setData('alasan', event.target.value)} placeholder="Jelaskan dasar verifikasi identitas dan alasan penggabungan rekam medis (minimal 15 karakter)" required={mergeForm.data.pindahkan_riwayat} value={mergeForm.data.alasan} /></Field><div className="flex justify-end gap-2"><Button onClick={() => setMergeOpen(false)} type="button" variant="secondary">Batal</Button><Button disabled={mergeForm.processing} type="submit">{mergeForm.data.pindahkan_riwayat ? 'Gabungkan & arsipkan' : 'Arsipkan'}</Button></div></form></DialogContent></Dialog>}
            <Dialog onOpenChange={setVerificationOpen} open={verificationOpen}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Verifikasi kepesertaan</DialogTitle><DialogDescription>Periksa identitas, pilih kategori, dan catat bukti sebelum menambahkan pasien ke kepesertaan.</DialogDescription></DialogHeader><form className="space-y-5" onSubmit={submitVerification}>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field error={verificationForm.errors.nama} htmlFor="verify-patient-name" label="Nama pasien" required><Input placeholder={identityPlaceholders.nama} id="verify-patient-name" onChange={(event) => verificationForm.setData('nama', event.target.value)} required value={verificationForm.data.nama} /></Field>
                    <Field error={verificationForm.errors.nik} htmlFor="verify-patient-nik" label="NIK"><Input placeholder={identityPlaceholders.nik} id="verify-patient-nik" inputMode="numeric" maxLength={16} onChange={(event) => verificationForm.setData('nik', event.target.value.replace(/\D/g, '').slice(0, 16))} value={verificationForm.data.nik} /></Field>
                    <Field error={verificationForm.errors.nip} htmlFor="verify-patient-nip" label="NIP" required={verificationForm.data.kategori === 'asn'}><Input placeholder={identityPlaceholders.nip} id="verify-patient-nip" inputMode="numeric" maxLength={30} onChange={(event) => verificationForm.setData('nip', event.target.value.replace(/\D/g, ''))} required={verificationForm.data.kategori === 'asn'} value={verificationForm.data.nip} /></Field>
                    <Field error={verificationForm.errors.tempat_lahir} htmlFor="verify-birth-place" label="Tempat lahir" required><Input placeholder={identityPlaceholders.tempat_lahir} id="verify-birth-place" onChange={(event) => verificationForm.setData('tempat_lahir', event.target.value)} required value={verificationForm.data.tempat_lahir} /></Field>
                    <Field error={verificationForm.errors.tanggal_lahir} htmlFor="verify-birth-date" label="Tanggal lahir" required><DateOfBirthPicker id="verify-birth-date" max={today} onChange={(event) => verificationForm.setData('tanggal_lahir', event.target.value)} required value={verificationForm.data.tanggal_lahir} /></Field>
                    <Field error={verificationForm.errors.jenis_kelamin} htmlFor="verify-gender" label="Jenis kelamin" required><Select id="verify-gender" onChange={(event) => verificationForm.setData('jenis_kelamin', event.target.value)} required value={verificationForm.data.jenis_kelamin}><option value="">Pilih jenis kelamin</option><option value="L">Laki-laki</option><option value="P">Perempuan</option></Select></Field>
                    <Field error={verificationForm.errors.golongan_darah} htmlFor="verify-blood-type" label="Golongan darah"><Select id="verify-blood-type" onChange={(event) => verificationForm.setData('golongan_darah', event.target.value)} value={verificationForm.data.golongan_darah}><option value="">Tidak diketahui</option>{['A', 'B', 'AB', 'O'].map((type) => <option key={type} value={type}>{type}</option>)}</Select></Field>
                    <Field error={verificationForm.errors.agama} htmlFor="verify-religion" label="Agama" required><ReligionSelect id="verify-religion" onChange={(event) => verificationForm.setData('agama', event.target.value)} required value={verificationForm.data.agama} /></Field>
                    <div className="sm:col-span-2"><Field error={verificationForm.errors.alamat} htmlFor="verify-address" label="Alamat" required><Textarea placeholder={identityPlaceholders.alamat} id="verify-address" onChange={(event) => verificationForm.setData('alamat', event.target.value)} required value={verificationForm.data.alamat} /></Field></div>
                </div>
                <div className="grid gap-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 sm:grid-cols-2">
                    <Field error={verificationForm.errors.kategori} htmlFor="verify-category" label="Kategori peserta" required><Select id="verify-category" value={verificationForm.data.kategori} onChange={(event) => { verificationForm.setData((data) => ({ ...data, kategori: event.target.value, jenis_lainnya: 'staf', status_kepegawaian: 'aktif' })); setSelectedOtherType('staf'); }}>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
                    {verificationForm.data.kategori === 'lainnya' && <Field error={verificationForm.errors.jenis_lainnya} htmlFor="verify-other-type" label="Jenis peserta internal" required><Select id="verify-other-type" value={selectedOtherType} onChange={(event) => { setSelectedOtherType(event.target.value); verificationForm.setData('jenis_lainnya', event.target.value === 'lainnya' ? '' : event.target.value); }}>{Object.entries(otherTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>}
                    {verificationForm.data.kategori === 'lainnya' && selectedOtherType === 'lainnya' && <Field error={verificationForm.errors.jenis_lainnya} htmlFor="verify-custom-type" label="Sebutkan jenis peserta internal" required><Input id="verify-custom-type" placeholder="Contoh: Tenaga pendukung" maxLength={30} onChange={(event) => verificationForm.setData('jenis_lainnya', event.target.value)} required value={verificationForm.data.jenis_lainnya} /></Field>}
                    <Field error={verificationForm.errors.unit_kerja} htmlFor="verify-unit" label="Unit kerja" required><WorkUnitSelect id="verify-unit" required allowGeneral={false} value={verificationForm.data.unit_kerja} onChange={(unit) => verificationForm.setData('unit_kerja', unit)} /></Field>
                    <div className="sm:col-span-2"><Field error={verificationForm.errors.referensi_bukti} htmlFor="verify-evidence-reference" label="Referensi bukti verifikasi" required><Input id="verify-evidence-reference" maxLength={255} onChange={(event) => verificationForm.setData('referensi_bukti', event.target.value)} placeholder={identityPlaceholders.referensi_bukti} required value={verificationForm.data.referensi_bukti} /></Field></div>
                    <div className="sm:col-span-2"><label className="flex items-start gap-3 text-sm text-neutral-700"><Checkbox checked={verificationForm.data.hak_layanan} onCheckedChange={(checked) => verificationForm.setData('hak_layanan', checked === true)} /><span>Saya telah memeriksa identitas dan bukti instansi serta menyetujui aktivasi hak layanan.<span className="ml-1 text-red-600">*</span>{verificationForm.errors.hak_layanan && <span className="mt-1 block text-xs font-medium text-red-600">{verificationForm.errors.hak_layanan}</span>}</span></label></div>
                </div>
                <div className="flex justify-end gap-2 border-t border-neutral-100 pt-4"><Button onClick={() => setVerificationOpen(false)} type="button" variant="secondary">Batal</Button><Button disabled={verificationForm.processing} type="submit"><ShieldCheck className="size-4" />{verificationForm.processing ? 'Memverifikasi…' : 'Verifikasi kepesertaan'}</Button></div>
            </form></DialogContent></Dialog>
        </>
    );
}
