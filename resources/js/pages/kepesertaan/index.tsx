import { identityPlaceholders } from '@/lib/form-placeholders';
import { IdentitySuggestionInput } from '@/components/pasien/identity-suggestion-input';
import { ReligionSelect } from '@/components/pasien/religion-select';
import { ActionButton } from '@/components/ui/action-button';
import { confirmAction } from '@/components/ui/confirm-dialog';
import { MasterExportButton } from '@/components/admin/master-export-button';
import { FilterPanel, FilterSubmit } from '@/components/ui/filter-panel';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { Download, FileSpreadsheet, Plus, ShieldCheck, UserCheck, UserMinus, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { StatCard } from '@/components/dashboard/stat-card';
import { SummaryStatGrid } from '@/components/dashboard/summary-stat-grid';
import { Attachment } from '@/components/ui/attachment';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { DateOfBirthPicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { Empty } from '@/components/ui/empty';
import { Pagination, type PaginationData } from '@/components/dashboard/pagination';

interface Member {
    id: number; nama: string; nik: string | null; nip: string | null; kategori: string; jenis_lainnya: string | null; status_kepegawaian: string;
    unit_kerja: string;
    hak_layanan: boolean; referensi_bukti: string;
    tempat_lahir: string | null; tanggal_lahir: string | null; jenis_kelamin: string | null; agama: string | null; golongan_darah: string | null;
    alamat: string | null;
    verified_at: string | null; reason: string | null; detail_url: string;
}
interface Props {
    stats?: { total: number; eligible: number; activeStaff: number; inactiveStaff: number };
    members: PaginationData & { data: Member[] };
    search: string;
    filterCategory?: string;
    filterStatus?: string;
    categories: Record<string, string>;
    otherTypes: Record<string, string>;
    canManage: boolean;
    canDelete?: boolean;
    errors?: { delete?: string };
    urls: { index: string; import: string; template: string };
}

export default function MembershipDirectory({ stats, members, search, filterCategory = '', filterStatus = '', categories, otherTypes, canManage, canDelete = canManage, errors, urls }: Props) {
    const isSuperAdmin = (usePage().props as { auth?: { user?: { isSuperAdmin?: boolean } | null } }).auth?.user?.isSuperAdmin ?? false;
    const [query, setQuery] = useState(search);
    const [category, setCategory] = useState(filterCategory);
    const [staffStatus, setStaffStatus] = useState(filterStatus);
    const [open, setOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [editing, setEditing] = useState<number | null>(null);
    const [selectedOtherType, setSelectedOtherType] = useState('');
    const upload = useForm<{ file: File | null; referensi_bukti: string }>({ file: null, referensi_bukti: '' });
    const form = useForm({
        nama: '', nik: '', nip: '', kategori: 'asn', jenis_lainnya: '', status_kepegawaian: 'aktif', unit_kerja: '',
        tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', agama: '', golongan_darah: '', alamat: '',
        hak_layanan: true, referensi_bukti: '',
    });
    function show(member?: Member) {
        form.clearErrors(); setEditing(member?.id ?? null);
        const otherType = member?.jenis_lainnya ?? '';
        setSelectedOtherType(otherType && !['magang', 'staf', 'tenaga_penunjang'].includes(otherType) ? 'lainnya' : otherType);
        form.setData({
            nama: member?.nama ?? '', nik: member?.nik ?? '', nip: member?.nip ?? '', kategori: member?.kategori ?? 'asn', jenis_lainnya: member?.jenis_lainnya ?? '',
            status_kepegawaian: member?.status_kepegawaian ?? 'aktif', unit_kerja: member?.unit_kerja ?? '',
            tempat_lahir: member?.tempat_lahir ?? '', tanggal_lahir: member?.tanggal_lahir?.slice(0, 10) ?? '',
            jenis_kelamin: member?.jenis_kelamin ?? '', agama: member?.agama ?? '', golongan_darah: member?.golongan_darah ?? '',
            alamat: member?.alamat ?? '',
            hak_layanan: member?.hak_layanan ?? true, referensi_bukti: member?.referensi_bukti ?? '',
        }); setOpen(true);
    }
    function save(event: FormEvent) {
        event.preventDefault();
        const options = { preserveScroll: true, onSuccess: () => setOpen(false) };
        if (editing) form.put(`/kepesertaan/${editing}`, options); else form.post(urls.index, options);
    }

    function selectOtherType(value: string) {
        setSelectedOtherType(value);
        form.setData('jenis_lainnya', value === 'lainnya' ? '' : value);
    }

    return <><Head title="Kepesertaan" /><div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-neutral-700">Direktori instansi</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Kepesertaan</h2><p className="mt-1 text-sm text-neutral-500">Data pegawai internal dan status hak layanan yang diverifikasi admin.</p></div>{canManage && <Button onClick={() => show()}><Plus className="size-4" />Tambah peserta</Button>}</div>
        <SummaryStatGrid ariaLabel="Ringkasan kepesertaan internal" columns={4}>
            <StatCard label="Total peserta" value={stats?.total ?? members.total} description="Seluruh data pegawai internal" icon={<UsersRound className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Berhak layanan" value={stats?.eligible ?? members.data.filter((m) => !m.reason).length} description="Aktif & terverifikasi" icon={<ShieldCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Pegawai aktif" value={stats?.activeStaff ?? members.data.filter((m) => m.status_kepegawaian === 'aktif').length} description="Status kepegawaian aktif" icon={<UserCheck className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
            <StatCard label="Nonaktif / pensiun" value={stats?.inactiveStaff ?? members.data.filter((m) => m.status_kepegawaian !== 'aktif').length} description="Tidak aktif dalam instansi" icon={<UserMinus className="size-5" />} iconClassName="bg-neutral-100 text-neutral-700" />
        </SummaryStatGrid>
        {errors?.delete && <p role="alert" className="text-sm text-red-700">{errors.delete}</p>}
        {canManage && <Dialog open={importOpen} onOpenChange={setImportOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Impor data kepesertaan</DialogTitle><DialogDescription>Gunakan template Excel peserta internal. NIP dan NIK harus bertipe teks. Semua baris diperiksa; impor dibatalkan jika ada kesalahan.</DialogDescription></DialogHeader>
            <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); upload.post(urls.import, { forceFormData: true, preserveScroll: true, onSuccess: () => { upload.reset(); setImportOpen(false); } }); }}>
                <Attachment
                    accept=".xlsx"
                    disabled={upload.processing}
                    error={upload.errors.file}
                    fileName={upload.data.file?.name}
                    helperText="Gunakan template Excel (.xlsx) resmi dengan format NIP dan NIK bertipe teks."
                    id="membership-file"
                    label="Berkas Excel (.xlsx)"
                    onFileChange={(file) => {
                        upload.clearErrors('file');
                        upload.setData('file', file);
                    }}
                    required
                />
                <Field label="Referensi bukti / daftar instansi" htmlFor="import-reference" required error={upload.errors.referensi_bukti}><Input id="import-reference" placeholder={identityPlaceholders.referensi_bukti} required value={upload.data.referensi_bukti} onChange={(event) => upload.setData('referensi_bukti', event.target.value)} /></Field>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-3"><Button asChild variant="secondary"><a href={urls.template}><Download className="size-4" />Template & contoh</a></Button><div className="ml-auto flex justify-end gap-2"><Button onClick={() => setImportOpen(false)} type="button" variant="secondary">Batal</Button><Button disabled={upload.processing || !upload.data.file} type="submit">{upload.processing ? 'Memeriksa…' : 'Impor & verifikasi'}</Button></div></div>
            </form><p className="mt-3 text-xs text-neutral-500">Contoh bersifat sintetis; ganti dengan daftar resmi pegawai internal. Gunakan tanggal lahir YYYY-MM-DD, kategori asn/lainnya, serta kolom jenis_lainnya berisi magang, staf, atau nama jenis internal sesuai bukti. Jangan isi kolom itu dengan kata “lainnya” saja. Hak layanan diisi 1/0.</p>
        </DialogContent></Dialog>}
        <FilterPanel actions={canManage && <>
            <MasterExportButton catalog="kepesertaan" label="Ekspor daftar peserta" />
            <Button asChild size="sm" variant="secondary"><a href={urls.template}><Download className="size-4" />Unduh template</a></Button>
            <Button onClick={() => setImportOpen(true)} size="sm" variant="secondary"><FileSpreadsheet className="size-4" />Impor kepesertaan</Button>
        </>}><form className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={(event) => { event.preventDefault(); router.get(urls.index, { search: query, kategori: category, status_kepegawaian: staffStatus }, { preserveState: true, replace: true }); }}>
            <Field htmlFor="filter-kepesertaan-index-1" label="Cari peserta"><Input id="filter-kepesertaan-index-1" placeholder="Cari nama, NIP, NIK, atau unit kerja" value={query} onChange={(event) => setQuery(event.target.value)} /></Field>
            <Field htmlFor="membership-category-filter" label="Kategori peserta"><Select id="membership-category-filter" value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Semua kategori</option>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select></Field>
            <Field htmlFor="membership-status-filter" label="Status kepegawaian"><Select id="membership-status-filter" value={staffStatus} onChange={(event) => setStaffStatus(event.target.value)}>
                <option value="">Semua status</option><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option>
            </Select></Field>
            <FilterSubmit />
        </form></FilterPanel>
        <Card className="overflow-hidden"><CardHeader className="border-b border-neutral-100"><div className="flex items-start gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><UsersRound className="size-5" /></span><div><CardTitle>Daftar peserta internal</CardTitle><CardDescription className="mt-1">{new Intl.NumberFormat('id-ID').format(members.total)} peserta sesuai pencarian.</CardDescription></div></div></CardHeader><CardContent className="p-0"><TableScroll className="overflow-x-auto"><Table className="min-w-[900px]"><TableHeader><TableRow><TableHead>Peserta</TableHead><TableHead>Kategori</TableHead><TableHead>Unit kerja</TableHead><TableHead>Status kepegawaian</TableHead><TableHead>Hak layanan</TableHead><TableHead>Aksi</TableHead></TableRow></TableHeader><TableBody>
            {members.data.length ? members.data.map((member) => <TableRow key={member.id}><TableCell><p className="font-semibold">{member.nama}</p><p className="mt-1 font-sans tabular-nums text-xs text-neutral-500">NIP {member.nip ?? 'Belum diisi'}<br />NIK {member.nik ?? 'Belum diisi'}</p></TableCell><TableCell>{categories[member.kategori] ?? member.kategori}{member.jenis_lainnya && <p className="text-xs text-neutral-500">{otherTypes[member.jenis_lainnya] ?? member.jenis_lainnya}</p>}</TableCell><TableCell>{member.unit_kerja}</TableCell><TableCell><Badge variant="default">{({ aktif: 'Aktif', pensiun: 'Pensiun', nonaktif: 'Nonaktif' } as Record<string, string>)[member.status_kepegawaian] ?? member.status_kepegawaian}</Badge></TableCell><TableCell><Badge variant={member.reason ? 'cancelled' : 'complete'}>{member.reason ? 'Tidak berhak' : 'Berhak'}</Badge>{member.reason && <p className="mt-1 max-w-64 text-xs text-red-700">{member.reason}</p>}</TableCell><TableCell><div className="flex flex-wrap items-center justify-center gap-2"><ActionButton asChild action="detail" label="Detail"><Link href={member.detail_url} /></ActionButton><><ActionButton disabledReason="Aksi ini memerlukan hak akses pengelolaan yang sesuai." disabled={!canManage} onClick={() => show(member)} action="edit" label={`Edit ${member.nama}`} />{isSuperAdmin && <ActionButton disabledReason="Aksi ini memerlukan hak akses pengelolaan yang sesuai." disabled={!canDelete} onClick={() => confirmAction(`Hapus kepesertaan ${member.nama}?`, () => router.delete(`/kepesertaan/${member.id}`, { preserveScroll: true }), 'Hapus')} action="delete" label={`Hapus ${member.nama}`} />}</></div></TableCell></TableRow>) : <TableRow className="hover:bg-transparent"><TableCell colSpan={6}><Empty title="Belum ada peserta" description="Belum ada data pegawai internal." size="compact" /></TableCell></TableRow>}
        </TableBody></Table></TableScroll><Pagination pagination={members} /></CardContent></Card>
    </div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{editing ? 'Perbarui verifikasi kepesertaan' : 'Verifikasi peserta instansi'}</DialogTitle><DialogDescription>Catat sumber resmi dan hak fasilitas yang telah diverifikasi.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-5"><div className="space-y-5"><section className="space-y-3"><h3 className="text-sm font-semibold text-neutral-800">Identitas peserta</h3><div className="grid gap-4 sm:grid-cols-2">
            {(['nama', 'nik', 'nip', 'unit_kerja'] as const).map((key) => <Field key={key} label={{ nama: 'Nama lengkap', nik: 'NIK (16 digit)', nip: 'NIP / NI PPPK (8–30 digit)', unit_kerja: 'Unit kerja' }[key]} htmlFor={'member-' + key} error={form.errors[key]} required={['nama', 'unit_kerja'].includes(key)}><Input list={key === 'unit_kerja' ? 'kemenpar-directory-units' : undefined} placeholder={identityPlaceholders[key]} id={'member-' + key} inputMode={key === 'nik' || key === 'nip' ? 'numeric' : undefined} maxLength={{ nama: 255, nik: 16, nip: 30, unit_kerja: 200 }[key]} value={form.data[key]} onChange={(event) => form.setData(key, key === 'nik' || key === 'nip' ? event.target.value.replace(/\D/g, '') : event.target.value)} />{key === 'unit_kerja' && <datalist id="kemenpar-directory-units"><option value="Sekretariat Kementerian" /><option value="Deputi Bidang Pengembangan Destinasi dan Infrastruktur" /><option value="Deputi Bidang Produk Wisata dan Penyelenggara Kegiatan" /><option value="Deputi Bidang Pemasaran" /><option value="Deputi Bidang Industri dan Investasi" /><option value="Deputi Bidang Sumber Daya dan Kelembagaan" /><option value="Inspektorat Utama" /></datalist>}</Field>)}
            <Field label="Tempat lahir" htmlFor="member-tempat-lahir" error={form.errors.tempat_lahir} required><IdentitySuggestionInput placeholder={identityPlaceholders.tempat_lahir} field="tempat_lahir" id="member-tempat-lahir" value={form.data.tempat_lahir} onChange={(event) => form.setData('tempat_lahir', event.target.value)} required /></Field>
            <Field label="Tanggal lahir" htmlFor="member-tanggal-lahir" error={form.errors.tanggal_lahir} required><DateOfBirthPicker id="member-tanggal-lahir" value={form.data.tanggal_lahir} onChange={(event) => form.setData('tanggal_lahir', event.target.value)} required /></Field>
            <Field label="Jenis kelamin" htmlFor="member-jenis-kelamin" error={form.errors.jenis_kelamin} required><Select id="member-jenis-kelamin" value={form.data.jenis_kelamin} onChange={(event) => form.setData('jenis_kelamin', event.target.value)} required><option value="">Pilih jenis kelamin</option><option value="L">Laki-laki</option><option value="P">Perempuan</option></Select></Field>
            <Field label="Agama" htmlFor="member-agama" error={form.errors.agama} required><ReligionSelect id="member-agama" value={form.data.agama} onChange={(event) => form.setData('agama', event.target.value)} required /></Field>
            <Field label="Golongan darah" htmlFor="member-golongan-darah" error={form.errors.golongan_darah}><Select id="member-golongan-darah" value={form.data.golongan_darah} onChange={(event) => form.setData('golongan_darah', event.target.value)}><option value="">Belum diketahui</option>{['A', 'B', 'AB', 'O'].map((bloodType) => <option key={bloodType}>{bloodType}</option>)}</Select></Field>
            <div className="sm:col-span-2"><Field label="Alamat sesuai KTP" htmlFor="member-alamat" error={form.errors.alamat} required><Textarea placeholder={identityPlaceholders.alamat} id="member-alamat" maxLength={2000} rows={2} value={form.data.alamat} onChange={(event) => form.setData('alamat', event.target.value)} required /></Field></div>
        </div></section><section className="space-y-3"><h3 className="text-sm font-semibold text-neutral-800">Hak layanan dan unit kerja</h3><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kategori peserta" htmlFor="member-category" error={form.errors.kategori} required><Select id="member-category" value={form.data.kategori} onChange={(event) => { form.setData((data) => ({ ...data, kategori: event.target.value, jenis_lainnya: '' })); setSelectedOtherType(''); }}>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
            <Field label="Status kepegawaian" htmlFor="member-status" error={form.errors.status_kepegawaian} required><Select id="member-status" value={form.data.status_kepegawaian} onChange={(event) => form.setData('status_kepegawaian', event.target.value)}><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option></Select></Field>
            {form.data.kategori === 'lainnya' && <Field label="Jenis peserta lainnya" htmlFor="member-other-type" error={form.errors.jenis_lainnya} required><Select id="member-other-type" value={selectedOtherType} onChange={(event) => selectOtherType(event.target.value)} required><option value="">Pilih jenis</option>{Object.entries(otherTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>}
            {form.data.kategori === 'lainnya' && selectedOtherType === 'lainnya' && <Field label="Sebutkan jenis peserta internal" htmlFor="member-custom-type" error={form.errors.jenis_lainnya} required><Input id="member-custom-type" placeholder="Contoh: Tenaga pendukung" maxLength={30} value={form.data.jenis_lainnya} onChange={(event) => form.setData('jenis_lainnya', event.target.value)} required /></Field>}
        </div></section></div><Field label="Referensi bukti verifikasi" htmlFor="member-evidence" error={form.errors.referensi_bukti} required><Input placeholder={identityPlaceholders.referensi_bukti} id="member-evidence" maxLength={255} value={form.data.referensi_bukti} onChange={(event) => form.setData('referensi_bukti', event.target.value)} required /></Field>
        <Field htmlFor="membership-entitlement" label="Hak fasilitas" error={form.errors.hak_layanan}><label className="flex items-center gap-3 text-sm"><Checkbox id="membership-entitlement" checked={form.data.hak_layanan} onCheckedChange={(value) => form.setData('hak_layanan', value === true)} />Berhak atas layanan klinik internal sesuai bukti instansi</label></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Batal</Button><Button disabled={form.processing} type="submit"><ShieldCheck className="size-4" />{form.processing ? 'Menyimpan…' : 'Simpan verifikasi'}</Button></div></form>
    </DialogContent></Dialog></>;
}
