import { Head, useForm } from '@inertiajs/react';
import {
    Activity,
    Building2,
    ClipboardCheck,
    Database,
    Download,
    ImagePlus,
    Lock,
    RotateCcw,
    Save,
    ShieldCheck,
    Radio,
    SlidersHorizontal,
    Stethoscope,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Attachment } from '@/components/ui/attachment';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { FormActionFooter } from '@/components/ui/form-action-footer';
import { Input } from '@/components/ui/input';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
    defaultClinicalWorkflow,
    resolveClinicalWorkflow,
    type AnthropometryMode,
    type ClinicalWorkflowConfig,
    type NurseOptionalAssignment,
    type RoleAssignment,
} from '@/lib/clinical-workflow';

interface Props {
    initialTab?: 'profil' | 'alur-klinis' | 'parameter-sistem' | 'cadangan-data' | 'satusehat';
    setting: {
        namaKlinik: string;
        kodeFasyankes?: string;
        izinOperasional?: string;
        satusehatOrgId?: string;
        alamat: string;
        kodeProvinsi?: string;
        kodeKabupaten?: string;
        kodeKecamatan?: string;
        kodeKelurahan?: string;
        kodePos?: string;
        telepon: string;
        email: string;
        kepalaKlinik: string;
        nipKepala: string;
        tagline: string;
        website: string;
        pelaksanaTtv: string;
        logoUrl: string | null;
    };
    clinicalWorkflow?: Partial<ClinicalWorkflowConfig>;
    sessionIdle: { configuredMinutes: number | null; effectiveMinutes: number; defaultMinutes: number };
    backupStatus: { scheduled: boolean; archive: string | null; lastAt: string | null; localOnly: boolean; archiveVerified: boolean; restoreAt: string | null; restoreArchive: string | null; downloadUrl: string | null };
    clinicQuotas: Array<{ id: number; name: string; dailyQuota: number | null; mode: 'warning' | 'lock'; urgentOverrideEnabled: boolean; urgentReasonRequired: boolean; activeToday: number }>;
    satusehatReadiness?: Array<{ number: string; date: string | null; encounter: string; condition: string; observation: string }>;
}

const roleOptions: Array<[RoleAssignment, string]> = [
    ['dokter', 'Dokter'],
    ['perawat', 'Perawat'],
    ['keduanya', 'Perawat dan Dokter'],
    ['nonaktif', 'Nonaktif'],
];

const nurseHelperOptions: Array<[NurseOptionalAssignment, string]> = [
    ['nonaktif', 'Nonaktif'],
    ['perawat', 'Perawat'],
];

const nurseOptionalOptions: Array<[NurseOptionalAssignment, string]> = [
    ['perawat', 'Perawat'],
    ['nonaktif', 'Nonaktif'],
];

const anthropometryOptions: Array<[AnthropometryMode, string]> = [
    ['ringkas', 'Tampil langsung'],
    ['lengkap', 'Tampilkan saat diperlukan'],
];

export default function ClinicSettings({ initialTab = 'profil', setting, clinicalWorkflow, sessionIdle, backupStatus, clinicQuotas, satusehatReadiness = [] }: Props) {
    const [activeTab, setActiveTab] = useState<'profil' | 'alur-klinis' | 'parameter-sistem' | 'cadangan-data' | 'satusehat'>(initialTab);
    const [logoInputKey, setLogoInputKey] = useState(0);

    const resolvedWorkflow = resolveClinicalWorkflow(clinicalWorkflow, defaultClinicalWorkflow);

    const profile = useForm({
        nama_klinik: setting.namaKlinik,
        kode_fasyankes: setting.kodeFasyankes ?? '',
        izin_operasional: setting.izinOperasional ?? '',
        satusehat_org_id: setting.satusehatOrgId ?? '',
        tagline: setting.tagline,
        telepon: setting.telepon,
        email: setting.email,
        alamat: setting.alamat,
        kode_provinsi: setting.kodeProvinsi ?? '',
        kode_kabupaten: setting.kodeKabupaten ?? '',
        kode_kecamatan: setting.kodeKecamatan ?? '',
        kode_kelurahan: setting.kodeKelurahan ?? '',
        kode_pos: setting.kodePos ?? '',
        kepala_klinik: setting.kepalaKlinik,
        nip_kepala: setting.nipKepala,
        website: setting.website,
    });

    const workflowForm = useForm({
        pelaksana_ttv: setting.pelaksanaTtv || 'perawat',
        clinical_workflow: { ...resolvedWorkflow },
    });

    const sessionForm = useForm({ idle_minutes: sessionIdle.configuredMinutes?.toString() ?? '' });

    const logo = useForm<{ logo: File | null }>({ logo: null });

    function handleTabChange(nextTab: string) {
        const validTab: 'profil' | 'alur-klinis' | 'parameter-sistem' | 'cadangan-data' | 'satusehat' = nextTab === 'alur-klinis' || nextTab === 'parameter-sistem' || nextTab === 'cadangan-data' || nextTab === 'satusehat' ? nextTab : 'profil';
        setActiveTab(validTab);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (validTab === 'profil') {
                url.searchParams.delete('tab');
            } else {
                url.searchParams.set('tab', validTab);
            }
            window.history.replaceState({}, '', url.toString());
        }
    }

    function saveProfile(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        profile.put('/setting', {
            preserveScroll: true,
            onSuccess: () => profile.setDefaults(profile.data),
        });
    }

    function saveWorkflow(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        workflowForm.put('/setting/alur-klinis', {
            preserveScroll: true,
            onSuccess: () => workflowForm.setDefaults(workflowForm.data),
        });
    }

    function saveSession(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        sessionForm.put('/setting/sesi', {
            preserveScroll: true,
            onSuccess: () => sessionForm.setDefaults(sessionForm.data),
        });
    }

    function restoreDefaultWorkflow() {
        workflowForm.setData({
            pelaksana_ttv: 'perawat',
            clinical_workflow: { ...defaultClinicalWorkflow },
        });
    }

    const isAtDefaultWorkflow = workflowForm.data.pelaksana_ttv === 'perawat'
        && JSON.stringify(workflowForm.data.clinical_workflow) === JSON.stringify(defaultClinicalWorkflow);

    function updateWorkflowKey<K extends keyof ClinicalWorkflowConfig>(key: K, value: ClinicalWorkflowConfig[K]) {
        workflowForm.setData('clinical_workflow', {
            ...workflowForm.data.clinical_workflow,
            [key]: value,
        });
    }

    function uploadLogo(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        logo.post('/setting/logo', {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                logo.reset();
                setLogoInputKey((key) => key + 1);
            },
        });
    }

    const wfErrors = workflowForm.errors as Record<string, string | undefined>;

    return (
        <>
            <Head title="Pengaturan klinik" />
            <div className="space-y-6">
                <PageHeaderWithActions
                    eyebrow="Konfigurasi aplikasi"
                    subtitle="Kelola profil fasyankes, identitas persuratan resmi, alur klinis, dan parameter sistem."
                    title="Pengaturan klinik"
                />

                <Tabs className="space-y-6" onValueChange={handleTabChange} value={activeTab}>
                    <TabsList aria-label="Kategori pengaturan klinik" className="w-full justify-start overflow-x-auto border-b border-neutral-200 bg-transparent px-0">
                        <TabsTrigger className="gap-2 px-4 py-3" value="profil">
                            <Building2 aria-hidden="true" className="size-4" />
                            Profil klinik
                        </TabsTrigger>
                        <TabsTrigger className="gap-2 px-4 py-3" value="alur-klinis">
                            <SlidersHorizontal aria-hidden="true" className="size-4" />
                            Pengkajian & pemeriksaan
                        </TabsTrigger>
                        <TabsTrigger className="gap-2 px-4 py-3" value="parameter-sistem">
                            <Activity aria-hidden="true" className="size-4" />
                            Parameter sistem
                        </TabsTrigger>
                        <TabsTrigger className="gap-2 px-4 py-3" value="cadangan-data">
                            <Database aria-hidden="true" className="size-4" />
                            Cadangan data
                        </TabsTrigger>
                        <TabsTrigger className="gap-2 px-4 py-3" value="satusehat">
                            <Radio aria-hidden="true" className="size-4" />
                            Kesiapan SATUSEHAT
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent className="space-y-6" value="satusehat">
                        <Card>
                            <CardHeader>
                                <CardTitle>Kesiapan data lokal SATUSEHAT</CardTitle>
                                <CardDescription className="mt-1">Memeriksa 20 kunjungan terbaru untuk persetujuan, finalisasi, dan referensi dasar. Pengiriman Encounter, Condition, dan Observation belum diaktifkan; status ini bukan bukti data diterima Kemenkes.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                {satusehatReadiness.length === 0 && <p className="text-sm text-neutral-600">Belum ada kunjungan untuk ditinjau.</p>}
                                {satusehatReadiness.map((item) => <div key={item.number} className="rounded-xl border border-neutral-200 p-4 text-sm">
                                    <p className="font-medium">{item.number} · {item.date ?? 'Tanggal belum tersedia'}</p>
                                    <dl className="mt-3 grid gap-2 md:grid-cols-3">
                                        <div><dt className="font-medium">Encounter</dt><dd className="mt-1 text-neutral-600">{item.encounter}</dd></div>
                                        <div><dt className="font-medium">Condition</dt><dd className="mt-1 text-neutral-600">{item.condition}</dd></div>
                                        <div><dt className="font-medium">Observation</dt><dd className="mt-1 text-neutral-600">{item.observation}</dd></div>
                                    </dl>
                                </div>)}
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent className="space-y-6" value="profil">
                        <Card>
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Building2 className="size-5" /></span>
                                    <div>
                                        <CardTitle>Identitas, perizinan, & kode wilayah</CardTitle>
                                        <CardDescription className="mt-1">Perubahan pada profil ini diterapkan pada kop surat resmi, etiket farmasi, dan pemetaan profil fasyankes SATUSEHAT.</CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="p-5 sm:p-6">
                                <form className="space-y-5" onSubmit={saveProfile}>
                                    <Field error={profile.errors.nama_klinik} htmlFor="nama-klinik" label="Nama klinik" required>
                                        <Input id="nama-klinik" onChange={(event) => profile.setData('nama_klinik', event.target.value)} placeholder="Contoh: Klinik Pratama Kementerian Pariwisata" required value={profile.data.nama_klinik} />
                                    </Field>
                                    <div className="grid gap-4 sm:grid-cols-3">
                                        <Field error={profile.errors.izin_operasional} htmlFor="izin-operasional" label="Nomor izin operasional">
                                            <Input id="izin-operasional" onChange={(event) => profile.setData('izin_operasional', event.target.value)} placeholder="Contoh: 6/B.6.1/31.09.86/e/2023" value={profile.data.izin_operasional} />
                                        </Field>
                                        <Field error={profile.errors.kode_fasyankes} htmlFor="kode-fasyankes" label="Kode fasyankes Kemenkes">
                                            <Input id="kode-fasyankes" onChange={(event) => profile.setData('kode_fasyankes', event.target.value)} placeholder="Kode registrasi fasyankes" value={profile.data.kode_fasyankes} />
                                        </Field>
                                        <Field error={profile.errors.satusehat_org_id} htmlFor="satusehat-org-id" label="Organization ID SATUSEHAT">
                                            <Input id="satusehat-org-id" onChange={(event) => profile.setData('satusehat_org_id', event.target.value)} placeholder="Opsional (siap integrasi)" value={profile.data.satusehat_org_id} />
                                        </Field>
                                    </div>
                                    <Field error={profile.errors.tagline} htmlFor="tagline" label="Tagline / semboyan">
                                        <Input id="tagline" onChange={(event) => profile.setData('tagline', event.target.value)} placeholder="Contoh: Layanan Kesehatan Prima Aparatur Pariwisata" value={profile.data.tagline} />
                                    </Field>
                                    <div className="grid gap-4 sm:grid-cols-3">
                                        <Field error={profile.errors.telepon} htmlFor="telepon" label="Nomor telepon">
                                            <Input id="telepon" onChange={(event) => profile.setData('telepon', event.target.value)} placeholder="Contoh: 021 3838142" value={profile.data.telepon} />
                                        </Field>
                                        <Field error={profile.errors.email} htmlFor="email" label="Email resmi">
                                            <Input id="email" onChange={(event) => profile.setData('email', event.target.value)} placeholder="Contoh: klinik@kemenpar.go.id" type="email" value={profile.data.email} />
                                        </Field>
                                        <Field error={profile.errors.kode_pos} htmlFor="kode-pos" label="Kode pos (5 digit)">
                                            <Input id="kode-pos" inputMode="numeric" maxLength={5} onChange={(event) => profile.setData('kode_pos', event.target.value.replace(/\D/g, ''))} placeholder="10110" value={profile.data.kode_pos} />
                                        </Field>
                                    </div>
                                    <Field error={profile.errors.alamat} htmlFor="alamat" label="Alamat lengkap">
                                        <Textarea id="alamat" onChange={(event) => profile.setData('alamat', event.target.value)} placeholder="Gedung Sapta Pesona, Jl. Medan Merdeka Barat No. 17, Gambir, Jakarta Pusat" rows={3} value={profile.data.alamat} />
                                    </Field>
                                    <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <div>
                                            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">Kode wilayah administratif (Kemendagri · SATUSEHAT)</p>
                                            <p className="mt-0.5 text-xs text-neutral-500">Digunakan untuk standardisasi alamat fasyankes pada pemetaan FHIR Organization dan Location.</p>
                                        </div>
                                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                            <Field error={profile.errors.kode_provinsi} htmlFor="kode-provinsi" label="Provinsi (2 digit)">
                                                <Input id="kode-provinsi" inputMode="numeric" maxLength={2} onChange={(event) => profile.setData('kode_provinsi', event.target.value.replace(/\D/g, ''))} placeholder="31" value={profile.data.kode_provinsi} />
                                            </Field>
                                            <Field error={profile.errors.kode_kabupaten} htmlFor="kode-kabupaten" label="Kab/Kota (4 digit)">
                                                <Input id="kode-kabupaten" inputMode="numeric" maxLength={4} onChange={(event) => profile.setData('kode_kabupaten', event.target.value.replace(/\D/g, ''))} placeholder="3171" value={profile.data.kode_kabupaten} />
                                            </Field>
                                            <Field error={profile.errors.kode_kecamatan} htmlFor="kode-kecamatan" label="Kecamatan (6 digit)">
                                                <Input id="kode-kecamatan" inputMode="numeric" maxLength={6} onChange={(event) => profile.setData('kode_kecamatan', event.target.value.replace(/\D/g, ''))} placeholder="317101" value={profile.data.kode_kecamatan} />
                                            </Field>
                                            <Field error={profile.errors.kode_kelurahan} htmlFor="kode-kelurahan" label="Kelurahan (10 digit)">
                                                <Input id="kode-kelurahan" inputMode="numeric" maxLength={10} onChange={(event) => profile.setData('kode_kelurahan', event.target.value.replace(/\D/g, ''))} placeholder="3171011001" value={profile.data.kode_kelurahan} />
                                            </Field>
                                        </div>
                                    </div>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <Field error={profile.errors.kepala_klinik} htmlFor="kepala-klinik" label="Kepala klinik / penanggung jawab">
                                            <Input id="kepala-klinik" onChange={(event) => profile.setData('kepala_klinik', event.target.value)} placeholder="Nama lengkap beserta gelar" value={profile.data.kepala_klinik} />
                                        </Field>
                                        <Field error={profile.errors.nip_kepala} htmlFor="nip-kepala" label="NIP / SIP kepala klinik">
                                            <Input id="nip-kepala" onChange={(event) => profile.setData('nip_kepala', event.target.value)} placeholder="NIP atau nomor SIP penanggung jawab" value={profile.data.nip_kepala} />
                                        </Field>
                                    </div>
                                    <Field error={profile.errors.website} htmlFor="website" label="Website">
                                        <Input id="website" onChange={(event) => profile.setData('website', event.target.value)} placeholder="https://klinik.example" value={profile.data.website} />
                                    </Field>
                                    <FormActionFooter>
                                        <Button disabled={profile.processing} type="submit">
                                            <Save className="size-4" />
                                            {profile.processing ? 'Menyimpan…' : 'Simpan profil klinik'}
                                        </Button>
                                    </FormActionFooter>
                                </form>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ImagePlus className="size-5" /></span>
                                    <div>
                                        <CardTitle>Logo klinik</CardTitle>
                                        <CardDescription className="mt-1">Gunakan gambar PNG, JPG, atau WebP dengan ukuran maksimal 2 MB untuk kop dokumen resmi.</CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="p-5 sm:p-6">
                                <form className="space-y-5" onSubmit={uploadLogo}>
                                    <div className={setting.logoUrl ? 'grid items-center gap-5 md:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)]' : 'space-y-4'}>
                                        {setting.logoUrl && (
                                            <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-4">
                                                <img alt="Logo klinik aktif" className="max-h-28 max-w-48 object-contain" src={setting.logoUrl} />
                                            </div>
                                        )}
                                        <Attachment accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" error={logo.errors.logo} fileName={logo.data.logo?.name} id="clinic-logo" inputKey={logoInputKey} label="Pilih file logo" onFileChange={(file) => logo.setData('logo', file)} required />
                                    </div>
                                    <FormActionFooter>
                                        <Button disabled={logo.processing || !logo.data.logo} type="submit">
                                            <ImagePlus className="size-4" />
                                            {logo.processing ? 'Mengunggah…' : 'Unggah logo'}
                                        </Button>
                                    </FormActionFooter>
                                </form>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent className="space-y-6" value="cadangan-data">
                        <Card>
                            <CardHeader className="border-b border-neutral-100">
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Database className="size-5" /></span>
                                    <div>
                                        <CardTitle>Status cadangan data</CardTitle>
                                        <CardDescription className="mt-1">Cadangan terenkripsi mencakup database, berkas klinis privat, dan logo klinik yang masih tersimpan. Uji restore PostgreSQL dilakukan pada database terpisah.</CardDescription>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5 p-5 sm:p-6">
                                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <dt className="font-semibold text-neutral-900">Jadwal backup</dt>
                                        <dd className="mt-1 text-neutral-600">{backupStatus.scheduled ? 'Aktif pada konfigurasi aplikasi' : 'Belum diaktifkan pada konfigurasi aplikasi'}</dd>
                                    </div>
                                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <dt className="font-semibold text-neutral-900">Arsip terakhir</dt>
                                        <dd className="mt-1 text-neutral-600">{formatTimestamp(backupStatus.lastAt)} · {backupStatus.localOnly ? 'Checkpoint lokal' : 'Lokasi off-site terkonfirmasi'}</dd>
                                    </div>
                                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <dt className="font-semibold text-neutral-900">Pemeriksaan arsip</dt>
                                        <dd className="mt-1 text-neutral-600">{backupStatus.archiveVerified ? 'Checksum dan format arsip lulus' : 'Belum ada bukti pemeriksaan arsip'}</dd>
                                    </div>
                                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <dt className="font-semibold text-neutral-900">Uji restore terpisah</dt>
                                        <dd className="mt-1 text-neutral-600">{backupStatus.restoreAt ? `${formatTimestamp(backupStatus.restoreAt)} · ${backupStatus.restoreArchive === backupStatus.archive ? 'Arsip terakhir' : 'Arsip sebelumnya'}` : 'Belum ada bukti uji restore PostgreSQL'}</dd>
                                    </div>
                                </dl>
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
                                    <p className="max-w-xl text-xs leading-5 text-neutral-600">Unduhan hanya berisi arsip terenkripsi. Kunci pemulihan disimpan dan diserahkan secara terpisah.</p>
                                    {backupStatus.downloadUrl && <Button asChild variant="secondary"><a href={backupStatus.downloadUrl}><Download className="size-4" />Unduh arsip terakhir</a></Button>}
                                </div>
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent className="space-y-6" value="parameter-sistem">
                        <form className="space-y-6" onSubmit={saveSession}>
                            <Card>
                                <CardHeader className="border-b border-neutral-100">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ShieldCheck className="size-5" /></span>
                                        <div>
                                            <CardTitle>Keamanan sesi</CardTitle>
                                            <CardDescription className="mt-1">Durasi tanpa aktivitas berlaku pada evaluasi sesi aktif dan permintaan berikutnya. Server menentukan kapan sesi berakhir.</CardDescription>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-5 sm:p-6">
                                    <WorkflowSettingRow
                                        title="Batas waktu tanpa aktivitas"
                                        description={`Nilai efektif saat ini ${sessionIdle.effectiveMinutes} menit. Kosongkan untuk memakai default konfigurasi ${sessionIdle.defaultMinutes} menit. Aktivitas otomatis tidak memperpanjang sesi.`}
                                        htmlFor="session-idle-minutes"
                                        error={sessionForm.errors.idle_minutes}
                                    >
                                        <Input
                                            id="session-idle-minutes"
                                            type="number"
                                            min={5}
                                            max={120}
                                            step={1}
                                            inputMode="numeric"
                                            placeholder={`Default ${sessionIdle.defaultMinutes} menit`}
                                            value={sessionForm.data.idle_minutes}
                                            onChange={(event) => sessionForm.setData('idle_minutes', event.target.value)}
                                        />
                                        <p className="text-xs text-neutral-600">Rentang yang diizinkan: 5–120 menit.</p>
                                    </WorkflowSettingRow>
                                </CardContent>
                            </Card>
                            <FormActionFooter>
                                {sessionForm.isDirty && <span className="mr-auto text-xs font-medium text-amber-700" role="status">Perubahan pengaturan belum disimpan.</span>}
                                <Button disabled={sessionForm.processing} type="submit">
                                    <Save className="size-4" />
                                    {sessionForm.processing ? 'Menyimpan…' : 'Simpan batas sesi'}
                                </Button>
                            </FormActionFooter>
                        </form>
                        <div className="space-y-4">
                            <div>
                                <h2 className="text-base font-semibold text-neutral-900">Kapasitas harian poli</h2>
                                <p className="mt-1 text-sm leading-6 text-neutral-600">Tanpa angka batas, pendaftaran tetap tidak dibatasi. Kunjungan selesai tetap memakai kapasitas hari itu; reservasi kontrol baru dihitung setelah dikonfirmasi.</p>
                            </div>
                            {clinicQuotas.map((clinic) => <QuotaCard key={clinic.id} clinic={clinic} />)}
                        </div>
                    </TabsContent>

                    <TabsContent className="space-y-6" value="alur-klinis">
                        <form className="space-y-6" onSubmit={saveWorkflow}>
                            <Card>
                                <CardHeader className="border-b border-neutral-100">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Activity className="size-5" /></span>
                                        <div>
                                            <CardTitle>Alur layanan awal & pelaksana tanda vital</CardTitle>
                                            <CardDescription className="mt-1">Tentukan peran yang menerima pasien setelah pendaftaran untuk pengukuran tanda vital dan pengkajian awal.</CardDescription>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-5 sm:p-6">
                                    <WorkflowSettingRow htmlFor="wf-medicine_catalog_access" title="Akses Master Obat & BHP" description="Tentukan staf yang boleh mengelola katalog. Pilihan apoteker memerlukan kredensial terverifikasi yang masih berlaku." error={wfErrors['clinical_workflow.medicine_catalog_access']}>
                                        <Select id="wf-medicine_catalog_access" value={workflowForm.data.clinical_workflow.medicine_catalog_access} onChange={(event) => updateWorkflowKey('medicine_catalog_access', event.target.value as NonNullable<ClinicalWorkflowConfig['medicine_catalog_access']>)}>
                                            <option value="nonaktif">Hanya Admin</option><option value="apoteker">Apoteker terverifikasi</option><option value="semua_farmasi">Semua staf Farmasi aktif</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow htmlFor="wf-procedure_signature_method" title="Metode tanda tangan tindakan" description="Aktifkan kanvas pasien di perangkat Perawat tanpa kode pendamping. QR pasien dan tombol pada perangkat Dokter tetap tersedia." error={wfErrors['clinical_workflow.procedure_signature_method']}>
                                        <Select id="wf-procedure_signature_method" value={workflowForm.data.clinical_workflow.procedure_signature_method} onChange={(event) => updateWorkflowKey('procedure_signature_method', event.target.value as NonNullable<ClinicalWorkflowConfig['procedure_signature_method']>)}>
                                            <option value="patient_qr">QR pasien</option><option value="nurse_device">Perangkat perawat</option><option value="keduanya">Keduanya</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow htmlFor="wf-registration_membership_manage" title="Pendaftaran mengelola kepesertaan" description="Izinkan Pendaftaran menambah, memperbarui, dan mengimpor peserta. Penghapusan tetap oleh Admin." error={wfErrors['clinical_workflow.registration_membership_manage']}>
                                        <Select id="wf-registration_membership_manage" value={workflowForm.data.clinical_workflow.registration_membership_manage} onChange={(event) => updateWorkflowKey('registration_membership_manage', event.target.value as NonNullable<ClinicalWorkflowConfig['registration_membership_manage']>)}>
                                            <option value="nonaktif">Nonaktif</option><option value="aktif">Aktif</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow htmlFor="wf-practice_schedule_manage" title="Hak kelola jadwal praktik" description="Perawat hanya mengelola jadwal dan pengecualian dokter di polinya. Hari libur global tetap dikelola Admin." error={wfErrors['clinical_workflow.practice_schedule_manage']}>
                                        <Select id="wf-practice_schedule_manage" value={workflowForm.data.clinical_workflow.practice_schedule_manage} onChange={(event) => updateWorkflowKey('practice_schedule_manage', event.target.value as NonNullable<ClinicalWorkflowConfig['practice_schedule_manage']>)}>
                                            <option value="admin">Hanya Admin</option><option value="pendaftaran">Admin dan Pendaftaran</option><option value="perawat">Admin dan Perawat sesuai poli</option><option value="keduanya">Admin, Pendaftaran, dan Perawat sesuai poli</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow htmlFor="wf-nurse_general_consent" title="Perawat mencatat General Consent tatap muka" description="Perawat dapat melengkapi persetujuan tatap muka yang belum tercatat. Perubahan keputusan yang sudah ada melalui Pendaftaran atau Admin." error={wfErrors['clinical_workflow.nurse_general_consent']}>
                                        <Select id="wf-nurse_general_consent" value={workflowForm.data.clinical_workflow.nurse_general_consent} onChange={(event) => updateWorkflowKey('nurse_general_consent', event.target.value as NonNullable<ClinicalWorkflowConfig['nurse_general_consent']>)}>
                                            <option value="nonaktif">Nonaktif</option><option value="aktif">Aktif</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow htmlFor="wf-scoped_admin_clinical_assistance" title="Bantuan draf pemeriksaan oleh Admin Poli" description="Opsional untuk antrean padat. Admin Poli hanya membuat draf pada polinya sendiri (sesi 2 jam dengan alasan wajib); finalisasi dan tanda tangan tetap mutlak oleh Dokter." error={wfErrors['clinical_workflow.scoped_admin_clinical_assistance']}>
                                        <Select id="wf-scoped_admin_clinical_assistance" value={workflowForm.data.clinical_workflow.scoped_admin_clinical_assistance} onChange={(event) => updateWorkflowKey('scoped_admin_clinical_assistance', event.target.value as NonNullable<ClinicalWorkflowConfig['scoped_admin_clinical_assistance']>)}>
                                            <option value="nonaktif">Nonaktif (disarankan)</option>
                                            <option value="draf_subjektif_administratif">Draf subjektif &amp; administratif saja</option>
                                            <option value="draf_scribe_pemeriksaan">Draf lengkap (scribe) pemeriksaan</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow
                                        description="Menentukan peran pelaksana pengukuran tanda vital (TTV) setelah kunjungan didaftarkan."
                                        error={workflowForm.errors.pelaksana_ttv}
                                        htmlFor="pelaksana-ttv"
                                        title="Pelaksana pengkajian awal & TTV"
                                    >
                                        <Select
                                            id="pelaksana-ttv"
                                            onChange={(event) => workflowForm.setData('pelaksana_ttv', event.target.value)}
                                            value={workflowForm.data.pelaksana_ttv}
                                        >
                                            <option value="perawat">Perawat</option>
                                            <option value="pendaftaran">Staf pendaftaran</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow
                                        badge="Default: Nonaktif"
                                        description="Menampilkan catatan bebas pada pengkajian perawat kedua poli. Bila TTV belum dapat diukur atau sudah ada catatan, isian tetap tampil agar alasan dan catatan lama dapat ditinjau."
                                        error={wfErrors['clinical_workflow.perawat_catatan_pengkajian']}
                                        htmlFor="wf-perawat-catatan-pengkajian"
                                        title="Catatan pengkajian perawat"
                                    >
                                        <Select id="wf-perawat-catatan-pengkajian" value={workflowForm.data.clinical_workflow.perawat_catatan_pengkajian ? '1' : '0'} onChange={event => updateWorkflowKey('perawat_catatan_pengkajian', event.target.value === '1')}>
                                            <option value="0">Nonaktif (tampil saat diperlukan)</option>
                                            <option value="1">Aktif (selalu tampil)</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="border-b border-neutral-100">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Stethoscope className="size-5" /></span>
                                    <div>
                                            <CardTitle>Poli Umum — Distribusi bagian pengkajian & pemeriksaan</CardTitle>
                                            <CardDescription className="mt-1">Pilih bagian tambahan yang diisi perawat atau dokter. Riwayat yang sudah tercatat tetap tersedia saat pengaturan diubah.</CardDescription>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="divide-y divide-neutral-100 p-5 sm:p-6">
                                    <WorkflowSettingRow
                                        badge="Default: Nonaktif"
                                        description="Lokasi, karakter, pola, pemicu, pereda, perkembangan, dan skala nyeri. Jika nonaktif, dokter mencatat rinciannya dalam RPS dan pemeriksaan fisik."
                                        error={wfErrors['clinical_workflow.umum_complaint_details']}
                                        htmlFor="wf-umum-complaint-details"
                                        title="Rincian keluhan & skala nyeri"
                                    >
                                        <Select
                                            id="wf-umum-complaint-details"
                                            onChange={(event) => updateWorkflowKey('umum_complaint_details', event.target.value as NurseOptionalAssignment)}
                                            value={workflowForm.data.clinical_workflow.umum_complaint_details}
                                        >
                                            {nurseHelperOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow badge="Default: Perawat" description="Pilihan gejala yang menyertai keluhan utama. Catatan lama tetap terbaca jika bagian dinonaktifkan." error={wfErrors['clinical_workflow.umum_associated_symptoms']} htmlFor="wf-umum-associated" title="Gejala penyerta">
                                        <Select id="wf-umum-associated" value={workflowForm.data.clinical_workflow.umum_associated_symptoms} onChange={event => updateWorkflowKey('umum_associated_symptoms', event.target.value as NurseOptionalAssignment)}>{nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow badge="Default: Perawat" description="Cara pasien tiba dan informasi pendamping pada kunjungan ini." error={wfErrors['clinical_workflow.umum_arrival_condition']} htmlFor="wf-umum-arrival" title="Kondisi kedatangan">
                                        <Select id="wf-umum-arrival" value={workflowForm.data.clinical_workflow.umum_arrival_condition} onChange={event => updateWorkflowKey('umum_arrival_condition', event.target.value as NurseOptionalAssignment)}>{nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Dokter"
                                        description="Pengkajian sistem tubuh (ROS) dapat diisi perawat, dokter, keduanya, atau dinonaktifkan."
                                        error={wfErrors['clinical_workflow.umum_system_review']}
                                        htmlFor="wf-umum-system-review"
                                        title="Pengkajian sistem tubuh (ROS)"
                                    >
                                        <Select
                                            id="wf-umum-system-review"
                                            onChange={(event) => updateWorkflowKey('umum_system_review', event.target.value as RoleAssignment)}
                                            value={workflowForm.data.clinical_workflow.umum_system_review}
                                        >
                                            {roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Perawat"
                                        description="Penapisan status gizi, kemampuan mobilitas, dan kebutuhan khusus pasien pada pengkajian awal perawat."
                                        error={wfErrors['clinical_workflow.umum_nutrition_needs']}
                                        htmlFor="wf-umum-nutrition-needs"
                                        title="Nutrisi, mobilitas, & kebutuhan khusus"
                                    >
                                        <Select
                                            id="wf-umum-nutrition-needs"
                                            onChange={(event) => updateWorkflowKey('umum_nutrition_needs', event.target.value as NurseOptionalAssignment)}
                                            value={workflowForm.data.clinical_workflow.umum_nutrition_needs}
                                        >
                                            {nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Tampil langsung"
                                        description="Berat badan, tinggi badan, lingkar perut, dan IMT tetap tersedia dalam satu form pengkajian. Pilihan saat diperlukan menampilkan tombol untuk membuka pengukuran tubuh."
                                        error={wfErrors['clinical_workflow.umum_anthropometry_mode']}
                                        htmlFor="wf-umum-anthropometry"
                                        title="Tampilan antropometri perawat"
                                    >
                                        <Select
                                            id="wf-umum-anthropometry"
                                            onChange={(event) => updateWorkflowKey('umum_anthropometry_mode', event.target.value as AnthropometryMode)}
                                            value={workflowForm.data.clinical_workflow.umum_anthropometry_mode}
                                        >
                                            {anthropometryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="border-b border-neutral-100">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ClipboardCheck className="size-5" /></span>
                                        <div>
                                            <CardTitle>Poli Gigi & Mulut — Distribusi bagian pengkajian & pemeriksaan</CardTitle>
                                            <CardDescription className="mt-1">Atur bagian tambahan pengkajian perawat dan pemeriksaan dokter gigi. Riwayat infeksi dan keselamatan tetap tersedia pada pengkajian inti.</CardDescription>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="divide-y divide-neutral-100 p-5 sm:p-6">
                                    <WorkflowSettingRow
                                        badge="Default: Nonaktif"
                                        description="Lokasi nyeri, skala, durasi, pemicu, karakter, pereda, dan dampaknya. Jika nonaktif, dokter gigi mencatat keluhan dalam anamnesis dan pemeriksaan."
                                        error={wfErrors['clinical_workflow.gigi_pain_details']}
                                        htmlFor="wf-gigi-pain-details"
                                        title="Rincian nyeri gigi & perkembangan keluhan"
                                    >
                                        <Select
                                            id="wf-gigi-pain-details"
                                            onChange={(event) => updateWorkflowKey('gigi_pain_details', event.target.value as NurseOptionalAssignment)}
                                            value={workflowForm.data.clinical_workflow.gigi_pain_details}
                                        >
                                            {nurseHelperOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow badge="Default: Nonaktif" description="Pilihan gejala yang menyertai keluhan gigi. Catatan lama tetap terbaca jika bagian dinonaktifkan." error={wfErrors['clinical_workflow.gigi_associated_symptoms']} htmlFor="wf-gigi-associated" title="Gejala penyerta">
                                        <Select id="wf-gigi-associated" value={workflowForm.data.clinical_workflow.gigi_associated_symptoms} onChange={event => updateWorkflowKey('gigi_associated_symptoms', event.target.value as NurseOptionalAssignment)}>{nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
                                    </WorkflowSettingRow>
                                    <WorkflowSettingRow badge="Default: Nonaktif" description="Cara pasien tiba dan informasi pendamping bila perlu dicatat di Poli Gigi." error={wfErrors['clinical_workflow.gigi_arrival_condition']} htmlFor="wf-gigi-arrival" title="Kondisi kedatangan">
                                        <Select id="wf-gigi-arrival" value={workflowForm.data.clinical_workflow.gigi_arrival_condition} onChange={event => updateWorkflowKey('gigi_arrival_condition', event.target.value as NurseOptionalAssignment)}>{nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Dokter"
                                        description="Observasi awal wajah dan mukosa mulut. Pilih perawat, dokter, keduanya, atau nonaktif untuk isian baru."
                                        error={wfErrors['clinical_workflow.gigi_mucosa_observation']}
                                        htmlFor="wf-gigi-mucosa"
                                        title="Observasi mukosa mulut awal"
                                    >
                                        <Select
                                            id="wf-gigi-mucosa"
                                            onChange={(event) => updateWorkflowKey('gigi_mucosa_observation', event.target.value as RoleAssignment)}
                                            value={workflowForm.data.clinical_workflow.gigi_mucosa_observation}
                                        >
                                            {roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Perawat"
                                        description="Riwayat perawatan gigi di luar klinik serta kebiasaan pasien."
                                        error={wfErrors['clinical_workflow.gigi_dental_history']}
                                        htmlFor="wf-gigi-dental-history"
                                        title="Riwayat perawatan & kebiasaan gigi mulut"
                                    >
                                        <Select
                                            id="wf-gigi-dental-history"
                                            onChange={(event) => updateWorkflowKey('gigi_dental_history', event.target.value as NurseOptionalAssignment)}
                                            value={workflowForm.data.clinical_workflow.gigi_dental_history}
                                        >
                                            {nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Nonaktif"
                                        description="Penapisan status gizi, kemampuan mobilitas, dan kebutuhan khusus pasien pada pengkajian awal perawat gigi."
                                        error={wfErrors['clinical_workflow.gigi_additional_assessment']}
                                        htmlFor="wf-gigi-additional"
                                        title="Nutrisi, mobilitas, & kebutuhan khusus"
                                    >
                                        <Select
                                            id="wf-gigi-additional"
                                            onChange={(event) => updateWorkflowKey('gigi_additional_assessment', event.target.value as NurseOptionalAssignment)}
                                            value={workflowForm.data.clinical_workflow.gigi_additional_assessment}
                                        >
                                            {nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow badge="Default: Nonaktif" description="Tampilkan rincian tambahan pada formulir perawat gigi. Isian yang sudah tersimpan tetap ditampilkan untuk ditinjau." error={wfErrors['clinical_workflow.gigi_extra_fields']} htmlFor="wf-gigi-extra-fields" title="Isian tambahan pengkajian gigi">
                                        <Select id="wf-gigi-extra-fields" value={workflowForm.data.clinical_workflow.gigi_extra_fields} onChange={event => updateWorkflowKey('gigi_extra_fields', event.target.value as NurseOptionalAssignment)}>
                                            {nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow badge="Default: Perawat" description="Pilihan diagnosis asuhan kesehatan gigi dan mulut berdasarkan hasil pengkajian perawat." error={wfErrors['clinical_workflow.gigi_nursing_diagnosis']} htmlFor="wf-gigi-nursing-diagnosis" title="Diagnosis asuhan kesehatan gigi dan mulut">
                                        <Select id="wf-gigi-nursing-diagnosis" value={workflowForm.data.clinical_workflow.gigi_nursing_diagnosis} onChange={event => updateWorkflowKey('gigi_nursing_diagnosis', event.target.value as NurseOptionalAssignment)}>
                                            {nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow badge="Default: Perawat" description="Catat pelaksanaan edukasi kesehatan gigi dan mulut sebelum berkas pendukung." error={wfErrors['clinical_workflow.gigi_dhe']} htmlFor="wf-gigi-dhe" title="Pelaksanaan DHE">
                                        <Select id="wf-gigi-dhe" value={workflowForm.data.clinical_workflow.gigi_dhe} onChange={event => updateWorkflowKey('gigi_dhe', event.target.value as NurseOptionalAssignment)}>
                                            {nurseOptionalOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Hanya Lengkap"
                                        description="Berat badan, tinggi badan, dan perhitungan Indeks Massa Tubuh (IMT) pada pengkajian perawat gigi."
                                        error={wfErrors['clinical_workflow.gigi_anthropometry_mode']}
                                        htmlFor="wf-gigi-anthropometry"
                                        title="Tampilan antropometri perawat"
                                    >
                                        <Select
                                            id="wf-gigi-anthropometry"
                                            onChange={(event) => updateWorkflowKey('gigi_anthropometry_mode', event.target.value as AnthropometryMode)}
                                            value={workflowForm.data.clinical_workflow.gigi_anthropometry_mode}
                                        >
                                            {anthropometryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Sesuai kebutuhan"
                                        description="Menentukan apakah 6 rincian karies (aktivitas, lokasi, kedalaman, pulpa, periapikal, penilaian) wajib diisi sebelum finalisasi."
                                        error={wfErrors['clinical_workflow.gigi_caries_details_required']}
                                        htmlFor="wf-gigi-caries-details"
                                        title="Wajibkan 6 rincian karies odontogram"
                                    >
                                        <Select
                                            id="wf-gigi-caries-details"
                                            onChange={(event) => updateWorkflowKey('gigi_caries_details_required', event.target.value === '1')}
                                            value={workflowForm.data.clinical_workflow.gigi_caries_details_required ? '1' : '0'}
                                        >
                                            <option value="0">Sesuai kebutuhan pemeriksaan</option>
                                            <option value="1">Wajib lengkap pada setiap temuan karies</option>
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Aktif"
                                        description="Mengizinkan konfirmasi cepat inline langsung di kartu tindakan untuk tindakan General Consent dan Oral Consent. Tindakan tertulis tetap ke halaman tanda tangan."
                                        error={wfErrors['clinical_workflow.gigi_inline_consent']}
                                        htmlFor="wf-gigi-inline-consent"
                                        title="Konfirmasi consent cepat inline (Poli Gigi)"
                                    >
                                        <Select
                                            id="wf-gigi-inline-consent"
                                            onChange={(event) => updateWorkflowKey('gigi_inline_consent', event.target.value === '1')}
                                            value={workflowForm.data.clinical_workflow.gigi_inline_consent !== false ? '1' : '0'}
                                        >
                                            <option value="1">Aktif (inline untuk General &amp; Oral Consent)</option>
                                            <option value="0">Nonaktif (semua consent via halaman khusus)</option>
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Aktif"
                                        description="Mengizinkan dokter gigi memfinalisasi kunjungan meski ada diagnosa atau tindakan manual tanpa kode ICD-10/ICD-9-CM (ditandai sebagai manual di audit/RME)."
                                        error={wfErrors['clinical_workflow.gigi_allow_manual_coding']}
                                        htmlFor="wf-gigi-manual-coding"
                                        title="Finalisasi diagnosis dan tindakan manual"
                                    >
                                        <Select
                                            id="wf-gigi-manual-coding"
                                            onChange={(event) => updateWorkflowKey('gigi_allow_manual_coding', event.target.value === '1')}
                                            value={workflowForm.data.clinical_workflow.gigi_allow_manual_coding !== false ? '1' : '0'}
                                        >
                                            <option value="1">Aktif (izinkan finalisasi manual)</option>
                                            <option value="0">Ketat (wajib kode ICD aktif)</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="border-b border-neutral-100">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><SlidersHorizontal className="size-5" /></span>
                                        <div>
                                            <CardTitle>Opsi ruang kerja pemeriksaan dokter</CardTitle>
                                            <CardDescription className="mt-1">Pengaturan tampilan pendukung pada layar pemeriksaan dokter untuk kedua poliklinik.</CardDescription>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="divide-y divide-neutral-100 p-5 sm:p-6">
                                    <WorkflowSettingRow
                                        badge="Default: Nonaktif"
                                        description="Menyediakan tab SOAP 1-layar tambahan di samping tab terstruktur (Anamnesis, Pemeriksaan fisik, Diagnosis, Tindakan, Resep klinik, Tindak lanjut & edukasi)."
                                        error={wfErrors['clinical_workflow.dokter_soap_tab']}
                                        htmlFor="wf-dokter-soap-tab"
                                        title="Tab SOAP langsung"
                                    >
                                        <Select
                                            id="wf-dokter-soap-tab"
                                            onChange={(event) => updateWorkflowKey('dokter_soap_tab', event.target.value === '1')}
                                            value={workflowForm.data.clinical_workflow.dokter_soap_tab ? '1' : '0'}
                                        >
                                            <option value="1">Aktif (tampilkan tab SOAP langsung)</option>
                                            <option value="0">Nonaktif (fokus tab terstruktur)</option>
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Tertutup"
                                        description="Pilih tampilan awal acuan perawat pada tab Pemeriksaan fisik kedua poli. Dokter dapat membuka atau menutupnya saat memeriksa pasien."
                                        error={wfErrors['clinical_workflow.dokter_acuan_perawat_terbuka']}
                                        htmlFor="wf-dokter-acuan-perawat"
                                        title="Acuan pengkajian perawat"
                                    >
                                        <Select id="wf-dokter-acuan-perawat"
                                            value={workflowForm.data.clinical_workflow.dokter_acuan_perawat_terbuka ? '1' : '0'}
                                            onChange={event => updateWorkflowKey('dokter_acuan_perawat_terbuka', event.target.value === '1')}>
                                            <option value="0">Buka saat diperlukan</option>
                                            <option value="1">Langsung tampil bila ada temuan</option>
                                        </Select>
                                    </WorkflowSettingRow>

                                    <WorkflowSettingRow
                                        badge="Default: Aktif"
                                        description="Menampilkan panel lipat pengukuran ulang tekanan darah, nadi, dan suhu pada tab Pemeriksaan fisik dokter."
                                        error={wfErrors['clinical_workflow.dokter_repeat_vitals']}
                                        htmlFor="wf-dokter-repeat-vitals"
                                        title="Pengukuran ulang tanda vital dokter"
                                    >
                                        <Select
                                            id="wf-dokter-repeat-vitals"
                                            onChange={(event) => updateWorkflowKey('dokter_repeat_vitals', event.target.value === '1')}
                                            value={workflowForm.data.clinical_workflow.dokter_repeat_vitals ? '1' : '0'}
                                        >
                                            <option value="1">Aktif (tampilkan panel ukur ulang TTV)</option>
                                            <option value="0">Nonaktif (gunakan TTV pengkajian awal)</option>
                                        </Select>
                                    </WorkflowSettingRow>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader className="border-b border-neutral-100">
                                    <div className="flex items-start gap-3">
                                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><ShieldCheck className="size-5" /></span>
                                        <div>
                                            <CardTitle>Batasan keselamatan & kepatuhan regulasi (terkunci)</CardTitle>
                                            <CardDescription className="mt-1">Sesuai PMK No. 24 Tahun 2022, komponen inti berikut tetap wajib aktif sesuai kewenangan klinis dan tidak dapat dinonaktifkan.</CardDescription>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="grid gap-4 p-5 sm:p-6 md:grid-cols-2">
                                    <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
                                            <Lock aria-hidden="true" className="size-4 text-neutral-600" />
                                            Inti pengkajian awal perawat
                                        </div>
                                        <ul className="list-inside list-disc space-y-1 text-xs leading-5 text-neutral-600">
                                            <li>Keluhan utama, lama keluhan, dan sumber informasi</li>
                                            <li>Konfirmasi alergi, riwayat penyakit, obat, & status maternal</li>
                                            <li>Tanda vital (TD, nadi, suhu, respirasi, SpO₂)</li>
                                            <li>Kondisi awal dan triase; catatan serah terima tersedia bila diperlukan</li>
                                        </ul>
                                    </div>
                                    <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
                                        <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
                                            <Lock aria-hidden="true" className="size-4 text-neutral-600" />
                                            Inti pemeriksaan klinis dokter dan integritas RME
                                        </div>
                                        <ul className="list-inside list-disc space-y-1 text-xs leading-5 text-neutral-600">
                                            <li>Anamnesis inti, pemeriksaan fisik / intraoral, & odontogram FDI</li>
                                            <li>Diagnosis ICD-10 WHO, tindakan ICD-9-CM, & informed consent</li>
                                            <li>Resep obat, rencana tindak lanjut, tanda tangan, & addendum</li>
                                            <li>Data kunjungan terdahulu tetap tampil utuh pada RME meski pengaturan diubah</li>
                                        </ul>
                                    </div>
                                </CardContent>
                            </Card>

                            <FormActionFooter>
                                {workflowForm.isDirty && (
                                    <span className="mr-auto text-xs font-medium text-amber-700" role="status">Perubahan pengaturan belum disimpan.</span>
                                )}
                                <Button disabled={workflowForm.processing || isAtDefaultWorkflow} onClick={restoreDefaultWorkflow} type="button" variant="secondary">
                                    <RotateCcw className="size-4" />
                                    Pulihkan standar klinik
                                </Button>
                                <Button disabled={workflowForm.processing} type="submit">
                                    <Save className="size-4" />
                                    {workflowForm.processing ? 'Menyimpan…' : 'Simpan pengaturan alur klinis'}
                                </Button>
                            </FormActionFooter>
                        </form>
                    </TabsContent>
                </Tabs>
            </div>
        </>
    );
}

function formatTimestamp(value: string | null): string {
    if (!value) return 'Belum tersedia';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Waktu tidak valid' : date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function QuotaCard({ clinic }: { clinic: Props['clinicQuotas'][number] }) {
    const form = useForm({
        daily_quota: clinic.dailyQuota?.toString() ?? '',
        quota_mode: clinic.mode,
        urgent_override_enabled: clinic.urgentOverrideEnabled,
        urgent_reason_required: clinic.urgentReasonRequired,
    });
    const errors = form.errors as Record<string, string | undefined>;

    return <Card>
        <CardHeader className="border-b border-neutral-100">
            <CardTitle>{clinic.name}</CardTitle>
            <CardDescription className="mt-1">{clinic.activeToday} kunjungan aktif atau selesai tercatat hari ini. Perubahan batas tidak membatalkan kunjungan yang sudah terdaftar.</CardDescription>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
            <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); form.put(`/setting/kuota/${clinic.id}`, { preserveScroll: true, onSuccess: () => form.setDefaults(form.data) }); }}>
                <WorkflowSettingRow title="Batas kunjungan harian" description="Kosongkan untuk tanpa batas. Kapasitas dihitung per poli dan tanggal kunjungan." htmlFor={`quota-${clinic.id}`} error={errors.daily_quota}>
                    <Input id={`quota-${clinic.id}`} type="number" min={1} max={10000} step={1} inputMode="numeric" placeholder="Tidak dibatasi" value={form.data.daily_quota} onChange={(event) => form.setData('daily_quota', event.target.value)} />
                </WorkflowSettingRow>
                <WorkflowSettingRow title="Saat kuota penuh" description="Mode peringatan tetap mengizinkan pendaftaran. Mode penguncian menolak kunjungan baru kecuali pengecualian urgent diizinkan." htmlFor={`quota-mode-${clinic.id}`} error={errors.quota_mode}>
                    <Select id={`quota-mode-${clinic.id}`} value={form.data.quota_mode} onChange={(event) => form.setData('quota_mode', event.target.value as 'warning' | 'lock')}>
                        <option value="warning">Peringatan</option>
                        <option value="lock">Penguncian</option>
                    </Select>
                </WorkflowSettingRow>
                <div className="space-y-3 border-t border-neutral-200 pt-4">
                    <label className="flex items-start gap-3 text-sm text-neutral-800">
                        <Checkbox checked={form.data.urgent_override_enabled} onCheckedChange={(checked) => form.setData('urgent_override_enabled', checked === true)} />
                        <span><span className="font-semibold">Izinkan urgent melewati kuota penuh</span><span className="mt-1 block text-xs leading-5 text-neutral-600">Hanya petugas berwenang. Penanda ini tidak menggantikan triase saat screening.</span></span>
                    </label>
                    <label className="flex items-start gap-3 text-sm text-neutral-800">
                        <Checkbox checked={form.data.urgent_reason_required} onCheckedChange={(checked) => form.setData('urgent_reason_required', checked === true)} />
                        <span><span className="font-semibold">Wajibkan alasan urgent</span><span className="mt-1 block text-xs leading-5 text-neutral-600">Alasan dan pelaku disimpan pada kunjungan serta jejak audit.</span></span>
                    </label>
                    {(errors.urgent_override_enabled || errors.urgent_reason_required) && <p className="text-xs font-medium text-red-600" role="alert">{errors.urgent_override_enabled || errors.urgent_reason_required}</p>}
                </div>
                <FormActionFooter>
                    {form.isDirty && <span className="mr-auto text-xs font-medium text-amber-700" role="status">Perubahan pengaturan belum disimpan.</span>}
                    <Button disabled={form.processing} type="submit"><Save className="size-4" />{form.processing ? 'Menyimpan…' : `Simpan kuota ${clinic.name}`}</Button>
                </FormActionFooter>
            </form>
        </CardContent>
    </Card>;
}

function WorkflowSettingRow({
    title,
    description,
    badge,
    htmlFor,
    error,
    children,
}: {
    title: string;
    description: string;
    badge?: string;
    htmlFor: string;
    error?: string;
    children: ReactNode;
}) {
    return (
        <div className="grid gap-4 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_18rem] md:items-start lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                    <label className="text-sm font-semibold text-neutral-900" htmlFor={htmlFor}>{title}</label>
                    {badge && <Badge variant="default">{badge}</Badge>}
                </div>
                <p className="text-xs leading-5 text-neutral-600">{description}</p>
            </div>
            <div className="min-w-0 space-y-1.5">
                {children}
                {error && <p className="text-xs font-medium text-red-600" role="alert">{error}</p>}
            </div>
        </div>
    );
}
