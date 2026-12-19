import { ClinicBrand, clinicBrand } from '@/components/clinic-brand';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Activity,
    ArrowRightLeft,
    BarChart3,
    BedDouble,
    Boxes,
    CalendarDays,
    ChartNoAxesCombined,
    FolderCog,
    ClipboardList,
    ClipboardCheck,
    FilePlus2,
    FileText,
    HeartPulse,
    LayoutDashboard,
    LogOut,
    Menu,
    PanelLeftClose,
    PanelLeftOpen,
    Pill,
    Search,
    Settings,
    ShieldCheck,
    Stethoscope,
    UserRound,
    UserRoundPlus,
    UsersRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/breadcrumb';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { Empty } from '@/components/ui/empty';
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu } from '@/components/ui/sidebar';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SessionSecurity } from '@/components/session-security';
import { PageLoading } from '@/components/page-loading';
import type { PageProps } from '@inertiajs/core';
import { activeNavigationHref, roleDashboardHref } from '@/lib/navigation';
import { notificationTargetIsOpen, StaggeredNotificationQueue, type QueueNotification } from '@/lib/staggered-notification-queue';
import { SidebarNavigationItem, navigationLinks, type NavigationItem, type NavigationLink } from '@/components/sidebar-navigation-item';

interface AppUser {
    id: number;
    name: string;
    email: string;
    role: string;
    roleLabel: string;
    isSuperAdmin?: boolean;
    clinicId?: number | null;
    canManageMedicines?: boolean;
    clinicType?: string | null;
    clinicName?: string | null;
    photoUrl: string | null;
    hasSigningPin?: boolean;
    mustSetupSigningPin?: boolean;
}

interface NurseConfirmationItem {
    key: string;
    kind: string;
    title: string;
    description: string;
    actionLabel: string;
    url: string;
}

interface SharedPageProps extends PageProps {
    nurseQueues?: {
        assessment: number;
        treatments: number;
        witnesses?: number;
        confirmations?: NurseConfirmationItem[];
        notifications?: NurseConfirmationItem[];
    } | null;
    adminQueues?: { assessment: number; treatments: number; examinations: number; handovers: number } | null;
    doctorQueues?: { examinations: number; directMedicinePending: number; notifications: NurseConfirmationItem[] } | null;
    registrationReferralCount?: number | null;
    pharmacyQueues?: { handovers: number; directMedicineReady: number; directMedicineWaiting: number; notifications: NurseConfirmationItem[] } | null;
    breadcrumbs?: BreadcrumbItem[];
    auth: { user: AppUser | null };
    flash: { nonce?: string | null; success?: string | null; error?: string | null; warning?: string | null; info?: string | null };
}

interface NavigationGroup {
    label: string;
    items: NavigationItem[];
}

const navigationByRole: Record<string, NavigationGroup[]> = {
    super_admin: [
        { label: 'Ringkasan', items: [{ label: 'Dasbor', href: '/', icon: LayoutDashboard, exact: true }] },
        { label: 'Operasional', items: [
            { label: 'Kunjungan & antrean', href: '/pelayanan/antrian', activePaths: ['/pelayanan/kunjungan', '/pendaftaran/kunjungan-per-poli', '/pendaftaran/kunjungan'], icon: Activity },
            { label: 'Jadwal praktik', href: '/pendaftaran/jadwal-praktik', icon: CalendarDays },
        ] },
        { label: 'Pengelolaan', items: [
            { label: 'Master data', icon: FolderCog, children: [
                { label: 'Pengguna & hak akses', href: '/users', icon: UsersRound },
                { label: 'Nakes & karyawan', href: '/master/nakes', icon: UsersRound },
                { label: 'Data pasien', href: '/pelayanan/pasien', activePaths: ['/pendaftaran/database-pasien'], icon: UsersRound },
                { label: 'Kepesertaan internal', href: '/kepesertaan', icon: ShieldCheck },
                { label: 'Poliklinik & ruang', href: '/master/poliklinik', icon: Boxes },
                { label: 'Terminologi klinis', href: '/master/terminologi-klinis', icon: ClipboardList },
                { label: 'SOP persetujuan tindakan', href: '/master/template-persetujuan', icon: FileText },
                { label: 'Template surat', href: '/persuratan', icon: FileText },
                { label: 'Master obat & BHP', href: '/master/obat', icon: Pill },
            ] },
            { label: 'Farmasi & persediaan', icon: Pill, children: [
                { label: 'Mutasi & stok farmasi', href: '/stok/persediaan', icon: Boxes },
            ] },
            { label: 'Laporan & analitik', icon: BarChart3, children: [
                { label: 'Pusat laporan', href: '/admin/laporan', icon: BarChart3, exact: true },
                { label: 'Ringkasan pelayanan', href: '/laporan/kunjungan', icon: ClipboardList },
                { label: 'Daftar kunjungan', href: '/laporan/daftar-kunjungan', icon: ClipboardList },
                { label: 'Stok obat & BHP', href: '/laporan/stok', icon: Boxes },
                { label: 'Obat langsung', href: '/admin/laporan/obat-langsung', icon: Pill },
            ] },
            { label: 'Audit & aktivitas', icon: ShieldCheck, children: [
                { label: 'Log aktivitas', href: '/admin/log-aktivitas', icon: Activity },
                { label: 'Audit bantuan layanan', href: '/admin/audit-bantuan', icon: ShieldCheck },
            ] },
            { label: 'Pengaturan klinik', href: '/setting', icon: Settings },
        ] },
    ],
    admin: [
        { label: 'Ringkasan', items: [{ label: 'Dasbor', href: '/', icon: LayoutDashboard, exact: true }] },
        { label: 'Operasional', items: [
            { label: 'Kunjungan & antrean', href: '/pelayanan/antrian', activePaths: ['/pelayanan/kunjungan', '/pendaftaran/kunjungan-per-poli'], icon: Activity },
            { label: 'Jadwal praktik', href: '/pendaftaran/jadwal-praktik', icon: CalendarDays },
        ] },
        { label: 'Pengelolaan', items: [
            { label: 'Master data', icon: FolderCog, children: [
                { label: 'Pengguna poli', href: '/users', icon: UsersRound },
                { label: 'Tenaga kesehatan', href: '/master/nakes', icon: UsersRound },
                { label: 'Pasien', href: '/pelayanan/pasien', icon: UsersRound },
                { label: 'Kepesertaan', href: '/kepesertaan', icon: ShieldCheck },
                { label: 'Poliklinik saya', href: '/master/poliklinik/__clinic__', icon: Boxes },
                { label: 'Katalog obat', href: '/master/obat', icon: Pill },
            ] },
            { label: 'Persediaan depo', href: '/stok/persediaan', icon: Boxes },
            { label: 'Laporan & analitik', icon: BarChart3, children: [
                { label: 'Pusat laporan', href: '/admin/laporan', icon: BarChart3 },
                { label: 'Ringkasan pelayanan', href: '/laporan/kunjungan', icon: ClipboardList },
                { label: 'Daftar kunjungan', href: '/laporan/daftar-kunjungan', icon: ClipboardList },
                { label: 'Stok obat & BHP', href: '/laporan/stok', icon: Boxes },
                { label: 'Obat langsung', href: '/admin/laporan/obat-langsung', icon: Pill },
            ] },
            { label: 'Audit & aktivitas', icon: ShieldCheck, children: [
                { label: 'Log aktivitas', href: '/admin/log-aktivitas', icon: Activity },
                { label: 'Audit bantuan layanan', href: '/admin/audit-bantuan', icon: ShieldCheck },
            ] },
        ] },
    ],
    pendaftaran: [
        { label: 'Ringkasan', items: [{ label: 'Dasbor', href: '/pendaftaran', icon: LayoutDashboard, exact: true }] },
        {
            label: 'Operasional',
            items: [
                { label: 'Pendaftaran pasien', href: '/pendaftaran/pendaftaran-baru', activePaths: ['/pendaftaran/pendaftaran-lama'], icon: UserRoundPlus },
                { label: 'Rujukan internal', href: '/pendaftaran/rujukan-internal', icon: ArrowRightLeft },
                { label: 'Kunjungan poli', href: '/pendaftaran/kunjungan-per-poli', activePaths: ['/pendaftaran/kunjungan'], icon: BedDouble },
                { label: 'Pasien', href: '/pendaftaran/database-pasien', activePaths: ['/pelayanan/pasien'], icon: UsersRound },
            ],
        },
        {
            label: 'Pengelolaan',
            items: [
                { label: 'Jadwal praktik', href: '/pendaftaran/jadwal-praktik', icon: CalendarDays },
                { label: 'Kepesertaan', href: '/kepesertaan', icon: ShieldCheck },
            ],
        },
        {
            label: 'Laporan',
            items: [
                { label: 'Laporan kunjungan', href: '/pendaftaran/laporan-kunjungan', icon: BarChart3 },
            ],
        },
    ],
    perawat: [
        { label: 'Ringkasan', items: [{ label: 'Dasbor', href: '/perawat/dashboard', icon: LayoutDashboard, exact: true }] },
        {
            label: 'Operasional',
            items: [
                { label: 'Pengkajian awal', href: '/pelayanan/screening', activePaths: ['/pelayanan/screening/riwayat'], icon: HeartPulse },
                { label: 'Tindakan', href: '/pelayanan/tindakan-perawat', icon: ClipboardCheck },
                { label: 'Pasien', href: '/pelayanan/pasien', icon: UsersRound },
            ],
        },
        {
            label: 'Koordinasi layanan',
            items: [
                { label: 'Kunjungan poli', href: '/pendaftaran/kunjungan-per-poli', activePaths: ['/pelayanan/kunjungan'], icon: Activity },
                { label: 'Jadwal praktik', href: '/pendaftaran/jadwal-praktik', icon: CalendarDays },
            ],
        },
        { label: 'Laporan', items: [{ label: 'Rekap pengkajian perawat', href: '/perawat/laporan-pengkajian', icon: ClipboardCheck }, { label: 'Laporan tindakan', href: '/perawat/laporan-tindakan', icon: ClipboardCheck }, { label: 'Diagnosis terbanyak', href: '/pendaftaran/laporan-top-diagnosa', icon: ChartNoAxesCombined }] },
    ],
    dokter: [
        { label: 'Ringkasan', items: [{ label: 'Dasbor', href: '/dokter', icon: LayoutDashboard, exact: true }] },
        {
            label: 'Operasional',
            items: [
                { label: 'Pemeriksaan', href: '/pelayanan/pemeriksaan', icon: Stethoscope },
                { label: 'Tindakan', href: '/dokter/tindakan', icon: ClipboardCheck },
                { label: 'Obat langsung', href: '/dokter/obat-langsung', icon: Pill },
                { label: 'Persuratan', href: '/persuratan', icon: FileText },
                { label: 'Pasien', href: '/dokter/pasien', activePaths: ['/pelayanan/pasien'], icon: UsersRound },
            ],
        },
        {
            label: 'Penunjang',
            items: [
                { label: 'Kunjungan', href: '/dokter/kunjungan', icon: ClipboardList },
                { label: 'Jadwal praktik', href: '/pendaftaran/jadwal-praktik', icon: CalendarDays },
                { label: 'Stok obat', href: '/dokter/stok-obat', icon: Pill },
            ],
        },
        { label: 'Laporan', items: [
            { label: 'Laporan pemeriksaan', href: '/dokter/laporan-pemeriksaan', icon: ClipboardCheck },
            { label: 'Rekap pasien dokter', href: '/dokter/rekap-pasien', icon: UsersRound },
            { label: 'Laporan tindakan', href: '/dokter/laporan/tindakan', icon: ClipboardCheck },
            { label: 'Laporan obat', href: '/dokter/laporan/obat', icon: Pill },
            { label: 'Laporan obat langsung', href: '/dokter/laporan/obat-langsung', icon: FileText },
            { label: 'Diagnosis terbanyak', href: '/dokter/laporan-top-diagnosa', icon: ChartNoAxesCombined },
        ] },
    ],
    farmasi: [
        { label: 'Ringkasan', items: [{ label: 'Dasbor', href: '/farmasi/dashboard', icon: LayoutDashboard, exact: true }] },
        { label: 'Operasional', items: [
            { label: 'Penyerahan obat', href: '/pelayanan/farmasi', icon: Pill },
            { label: 'Obat langsung', href: '/farmasi/pemberian-obat', icon: FilePlus2 },
            { label: 'Resep luar', href: '/farmasi/resep-luar', icon: FileText },
            { label: 'Riwayat farmasi pasien', href: '/farmasi/pasien', icon: UsersRound },
        ] },
        { label: 'Pengelolaan obat', items: [
            { label: 'Master obat & BHP', href: '/master/obat', icon: Pill },
            { label: 'Mutasi & stok farmasi', href: '/stok/persediaan', icon: Boxes },
        ] },
        { label: 'Laporan', items: [
            { label: 'Laporan penyerahan obat', href: '/farmasi/laporan/penyerahan-obat', icon: ClipboardCheck },
            { label: 'Rekap obat diserahkan', href: '/farmasi/laporan/rekap-obat', icon: Pill },
            { label: 'Mutasi dan batch', href: '/stok/laporan-riwayat', icon: Boxes },
            { label: 'Laporan obat langsung', href: '/farmasi/laporan/pemberian-langsung', icon: FileText },
            { label: 'Laporan resep luar', href: '/farmasi/laporan/resep-luar', icon: ClipboardList },
        ] },
    ],
};

function getPageTitle(component: string): string {
    const titles: Record<string, string> = {
        'admin/audit-bantuan': 'Audit bantuan layanan',
        'admin/log-aktivitas': 'Log aktivitas',
        'admin/log-aktivitas-print': 'Cetak log aktivitas',
        'admin/laporan': 'Pusat laporan',
        'dokter/patient-recap': 'Rekap pasien dokter',
        'farmasi/rekap-obat': 'Rekap obat diserahkan',
        'stok/persediaan/history': 'Mutasi dan batch persediaan',
        'auth/login': 'Masuk',
        'auth/assistance': 'Bantuan akses',
        'dashboard/index': 'Dasbor',
        'kepesertaan/index': 'Kepesertaan',
        'kepesertaan/show': 'Detail kepesertaan',
        'stok/persediaan/index': 'Mutasi & stok farmasi',
        'stok/persediaan/show': 'Batch & kartu stok',
        'pendaftaran/rujukan-internal': 'Rujukan internal',
        'pendaftaran/dashboard': 'Dasbor pendaftaran',
        'pendaftaran/pendaftaran-baru': 'Pendaftaran pasien',
        'pendaftaran/pendaftaran-lama': 'Pendaftaran pasien',
        'pendaftaran/laporan-kunjungan': 'Laporan kunjungan',
        'pendaftaran/database-pasien': 'Pasien',
        'pendaftaran/kunjungan-per-poli': 'Kunjungan poli',
        'pendaftaran/laporan-top-diagnosa': 'Diagnosis terbanyak',
        'pendaftaran/jadwal-praktik': 'Jadwal praktik dokter',
        'pendaftaran/edit-kunjungan': 'Edit kunjungan',
        'pendaftaran/cetak-antrian': 'Cetak antrean',
        'perawat/dashboard': 'Dasbor perawat',
        'dokter/dashboard': 'Dasbor dokter',
        'dokter/appointments': 'Kunjungan dokter',
        'dokter/treatments': 'Tindakan dokter',
        'dokter/patients': 'Pasien dokter',
        'dokter/stock': 'Stok obat',
        'dokter/top-diagnoses': 'Diagnosis terbanyak',
        'dokter/reports': 'Laporan dokter',
        'pelayanan/screening/index': 'Pengkajian awal',
        'pelayanan/screening/show': 'Pengkajian awal',
        'pelayanan/screening/history': 'Pengkajian saya',
        'pelayanan/screening/print': 'Cetak pengkajian awal',
        'pelayanan/pasien/index': 'Data pasien',
        'pelayanan/pasien/form': 'Data pasien',
        'pelayanan/pasien/show': 'Profil pasien',
        'pelayanan/pasien/rekam-medis': 'Rekam medis pasien',
        'pelayanan/pasien/catatan-detail': 'Detail catatan pasien',
        'pelayanan/kunjungan/index': 'Daftar kunjungan',
        'pelayanan/kunjungan/form': 'Data kunjungan',
        'pelayanan/kunjungan/show': 'Detail kunjungan',
        'pelayanan/kunjungan/general-consent': 'Persetujuan umum',
        'pelayanan/kunjungan/general-consent-verification': 'Bukti verifikasi persetujuan umum',
        'pelayanan/kunjungan/antrian': 'Monitoring kunjungan & antrean',
        'pelayanan/pemeriksaan/index': 'Pemeriksaan dokter',
        'pelayanan/pemeriksaan/show': 'Pemeriksaan klinis',
        'pelayanan/pemeriksaan/diagnosis-correction': 'Koreksi kode diagnosis',
        'pelayanan/pemeriksaan/procedure-consent': 'Persetujuan tindakan medis',
        'pelayanan/pemeriksaan/procedure-signature': 'Sesi tanda tangan tindakan',
        'persuratan/index': 'Persuratan',
        'persuratan/terbitkan': 'Terbitkan dokumen',
        'persuratan/cetak': 'Cetak dokumen',
        'persuratan/pelepasan': 'Register pelepasan informasi medis',
        'pelayanan/tindakan/index': 'Tindakan perawat',
        'pelayanan/tindakan/show': 'Pelaksanaan tindakan',
        'pelayanan/tindakan/report': 'Laporan tindakan perawat',
        'pelayanan/farmasi/index': 'Penyerahan obat',
        'pelayanan/farmasi/show': 'Penyerahan obat',
        'pelayanan/farmasi/review': 'Telaah resep klinis',
        'farmasi/dashboard': 'Dasbor farmasi',
        'farmasi/resep-luar': 'Resep luar',
        'farmasi/pasien': 'Riwayat farmasi pasien',
        'farmasi/pasien-kunjungan': 'Detail layanan pasien',
        'farmasi/pemberian-obat/form': 'Permintaan obat langsung',
        'farmasi/pemberian-obat/index': 'Obat langsung',
        'farmasi/pemberian-obat/serahkan': 'Penyerahan obat langsung',
        'farmasi/pemberian-obat/cetak': 'Bukti pemberian obat',
        'dokter/obat-langsung/index': 'Obat langsung',
        'dokter/obat-langsung/form': 'Rekomendasi obat langsung',
        'dokter/obat-langsung/laporan': 'Laporan obat langsung',
        'laporan/obat-langsung-agregat': 'Laporan obat langsung',
        'farmasi/laporan': 'Laporan obat langsung',
        'farmasi/laporan-penyerahan': 'Laporan penyerahan obat',
        'farmasi/laporan-resep-luar': 'Laporan resep luar',
        'laporan/agregat': 'Ringkasan pelayanan',
        'laporan/kunjungan': 'Laporan kunjungan',
        'laporan/stok': 'Laporan stok',
        'users/index': 'Pengguna & hak akses',
        'profile/show': 'Profil saya',
        'setting/index': 'Pengaturan klinik',
        'master/terminologi/index': 'Terminologi klinis',
        'master/terminologi/show': 'Detail terminologi klinis',
        'master/terminologi/consent-templates': 'SOP persetujuan tindakan',
        'master/poliklinik/index': 'Poliklinik & ruang periksa',
        'master/poliklinik/show': 'Ruang poliklinik',
        'master/nakes/index': 'Tenaga kesehatan & karyawan',
        'master/nakes/kualifikasi-farmasi': 'Kualifikasi tenaga farmasi',
        'master/obat/index': 'Master obat & BHP',
        'master/obat/stok': 'Kartu stok obat',
    };

    return titles[component] ?? 'Klinik Pratama';
}

const breadcrumbLabels: Record<string, string> = {
    admin: 'Administrasi',
    cetak: 'Cetak dokumen',
    farmasi: 'Farmasi',
    kunjungan: 'Kunjungan',
    persuratan: 'Persuratan',
    verifikasi: 'Verifikasi',
    'persetujuan-umum': 'Persetujuan umum',
    'log-aktivitas': 'Log aktivitas',
    'audit-bantuan': 'Audit bantuan',
    screening: 'Pengkajian awal',
    pemeriksaan: 'Pemeriksaan dokter',
    'tindakan-perawat': 'Tindakan perawat',
    'database-pasien': 'Data pasien',
    'kunjungan-per-poli': 'Kunjungan poli',
    'jadwal-praktik': 'Jadwal praktik',
    'terminologi-klinis': 'Terminologi klinis',
    'pemberian-obat': 'Obat langsung',
    'obat-langsung': 'Obat langsung',
    'pemberian-langsung': 'Laporan obat langsung',
    'penyerahan-obat': 'Laporan penyerahan obat',
    'resep-luar': 'Resep luar',
    'rekam-medis': 'Rekam medis',
    nakes: 'Tenaga kesehatan',
    dokter: 'Dokter',
    laporan: 'Laporan',
    master: 'Data master',
    pendaftaran: 'Pendaftaran',
    pelayanan: 'Pelayanan',
    stok: 'Persediaan',
    setting: 'Pengaturan',
    users: 'Pengguna',
    profile: 'Profil saya',
};

function getBreadcrumbItems(pathname: string, title: string, validHrefs: Set<string>): BreadcrumbItem[] {
    const rawSegments = pathname.split('/').filter(Boolean);

    if (rawSegments.length === 0) {
        return [{ label: title }];
    }

    const items: BreadcrumbItem[] = [];
    rawSegments.forEach((segment, index) => {
        const current = index === rawSegments.length - 1;
        const isNumericId = /^\d+$/.test(segment);
        if (isNumericId && !current) {
            return;
        }
        const href = current ? undefined : `/${rawSegments.slice(0, index + 1).join('/')}`;
        items.push({
            label: current ? title : breadcrumbLabels[segment] ?? segment.replaceAll('-', ' ').replace(/\b\w/g, (character) => character.toUpperCase()),
            href: href && validHrefs.has(href) ? href : undefined,
        });
    });

    return items.length > 0 ? items : [{ label: title }];
}

function SidebarContents({
    groups,
    pathname,
    user,
    onNavigate,
    headerClassName,
    isCollapsed = false,
}: {
    groups: NavigationGroup[];
    pathname: string;
    user: AppUser | null;
    onNavigate: () => void;
    headerClassName?: string;
    isCollapsed?: boolean;
}) {
    const activeHref = activeNavigationHref(pathname, groups.flatMap((group) => navigationLinks(group.items)));

    return (
        <>
            <SidebarHeader className={`${isCollapsed ? 'justify-center px-2' : ''} ${headerClassName ?? ''}`}>
                <Link aria-label={`${clinicBrand.name} — beranda`} className={`flex min-w-0 items-center gap-3 ${isCollapsed ? 'justify-center' : ''}`} href={roleDashboardHref(user?.role)} onClick={onNavigate}>
                    <ClinicBrand iconOnly={isCollapsed} />
                </Link>
            </SidebarHeader>

            <SidebarContent aria-label="Navigasi utama" className={isCollapsed ? 'space-y-4 px-2 py-4' : undefined}>
                {groups.map((group) => (
                    <SidebarGroup key={group.label}>
                        <SidebarGroupLabel className={isCollapsed ? 'sr-only' : undefined}>{group.label}</SidebarGroupLabel>
                        <SidebarMenu>
                            {group.items.map((item) => <SidebarNavigationItem key={item.label} item={item} activeHref={activeHref} pathname={pathname} isCollapsed={isCollapsed} onNavigate={onNavigate} />)}
                        </SidebarMenu>
                    </SidebarGroup>
                ))}
            </SidebarContent>

            <SidebarFooter>
                <AccountMenu isCollapsed={isCollapsed} isSidebar user={user} />
            </SidebarFooter>
        </>
    );
}

function AccountMenu({ user, isSidebar = false, isCollapsed = false }: { user: AppUser | null; isSidebar?: boolean; isCollapsed?: boolean }) {
    const name = user?.name ?? 'Pengguna';
    const roleLabel = user?.role === 'admin' ? 'Admin Poli' : user?.role === 'pendaftaran' ? 'Pendaftaran Poli' : user?.roleLabel ?? '';

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                {isSidebar ? (
                    <button aria-label={`Menu akun ${name}`} className={`flex w-full min-w-0 items-center gap-3 rounded-xl bg-transparent p-3 text-left outline-none transition hover:bg-neutral-100/40 focus-visible:ring-2 focus-visible:ring-neutral-400 ${isCollapsed ? 'flex-col px-1.5' : ''}`} type="button">
                        <AccountAvatar user={user} />
                        {!isCollapsed && <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-neutral-900">{name}</span>
                            <span className="block truncate text-xs text-neutral-500">{user?.clinicName ? `${roleLabel} · ${user.clinicName}` : roleLabel}</span>
                        </span>}
                    </button>
                ) : (
                    <Button aria-label={`Menu akun ${name}`} className="size-10 rounded-full p-0" size="icon" variant="ghost">
                        <AccountAvatar user={user} />
                    </Button>
                )}
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" className="z-50 min-w-56 rounded-xl border border-neutral-200 bg-surface p-1.5" side={isSidebar ? 'right' : 'bottom'} sideOffset={8}>
                    <div className="px-3 py-2">
                        <p className="truncate text-sm font-semibold text-neutral-900">{name}</p>
                        <p className="truncate text-xs text-neutral-500">{user?.email ?? ''}</p>
                        <p className="truncate text-xs text-neutral-500">{roleLabel}</p>
                    </div>
                    <DropdownMenu.Separator className="my-1 h-px bg-neutral-200" />
                    <DropdownMenu.Item asChild className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-700 outline-none transition-colors hover:bg-neutral-100 focus:bg-neutral-100">
                        <Link href="/profile"><UserRound aria-hidden="true" className="size-4" />Profil saya</Link>
                    </DropdownMenu.Item>
                    <DropdownMenu.Item className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-700 outline-none transition-colors hover:bg-neutral-100 focus:bg-neutral-100" onSelect={() => router.post('/logout', {}, { onFinish: () => { if (typeof BroadcastChannel !== 'undefined') { const channel = new BroadcastChannel('clinic-session'); channel.postMessage({ type: 'signed-out', userId: user?.id }); channel.close(); } } })}>
                        <LogOut aria-hidden="true" className="size-4" />Keluar dari aplikasi
                    </DropdownMenu.Item>
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root>
    );
}

function AccountAvatar({ user }: { user: AppUser | null }) {
    return <Avatar aria-label={user?.name ?? 'Pengguna'} className="size-9 border border-neutral-200 bg-neutral-100 text-neutral-800">
        {user?.photoUrl && <AvatarImage alt="" src={user.photoUrl} />}
        <AvatarFallback>{user?.name.slice(0, 1).toLocaleUpperCase() ?? 'U'}</AvatarFallback>
    </Avatar>;
}

export default function AppLayout({ children }: { children: ReactNode }) {
    const page = usePage<SharedPageProps>();

    const { auth, flash, adminQueues, nurseQueues, doctorQueues, pharmacyQueues, registrationReferralCount } = page.props;
    const adminBadges: Record<string, number | undefined> = {
        '/pelayanan/screening': adminQueues?.assessment,
        '/pelayanan/pemeriksaan': adminQueues?.examinations,
        '/pelayanan/tindakan-perawat': adminQueues?.treatments,
        '/pelayanan/farmasi': adminQueues?.handovers,
    };
    const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const notificationQueue = useRef<StaggeredNotificationQueue | null>(null);
    const currentPageUrl = useRef('');
    const user = auth.user;
    const groups: NavigationGroup[] = [
        ...(navigationByRole[user?.role ?? ''] ?? []).map((group) => ({
            ...group,
            items: group.items.filter((item) => 'children' in item || item.href !== '/master/obat' || user?.role !== 'farmasi' || user.canManageMedicines).map((item) => {
                const decorateLink = (item: NavigationLink): NavigationLink => {
                    const label = user?.role === 'dokter' && item.href === '/pelayanan/pemeriksaan'
                        ? user.clinicType === 'gigi' ? 'Pemeriksaan Gigi & Mulut' : user.clinicType === 'umum' ? 'Pemeriksaan Umum' : item.label
                        : item.label;
                    const badge = user?.role === 'perawat'
                        ? item.href === '/pelayanan/screening' ? nurseQueues?.assessment : item.href === '/pelayanan/tindakan-perawat' ? nurseQueues?.treatments : undefined
                        : user?.role === 'dokter'
                            ? item.href === '/pelayanan/pemeriksaan' ? doctorQueues?.examinations : item.href === '/dokter/obat-langsung' ? doctorQueues?.directMedicinePending : undefined
                            : user?.role === 'farmasi'
                                ? item.href === '/pelayanan/farmasi' ? pharmacyQueues?.handovers : item.href === '/farmasi/pemberian-obat' ? pharmacyQueues?.directMedicineReady : undefined
                                : undefined;

                    if (item.href === '/pendaftaran/rujukan-internal') {
                        return { ...item, label, badge: registrationReferralCount ?? undefined };
                    }

                    return { ...item, href: item.href === '/master/poliklinik/__clinic__' ? `/master/poliklinik/${user?.clinicId}` : item.href, label, badge: (user?.role === 'admin' || user?.role === 'super_admin' ? adminBadges[item.href] : badge) ?? undefined };
                };
                return 'children' in item ? { ...item, children: item.children.map(decorateLink) } : decorateLink(item);
            }),
        })).filter((group) => group.items.length > 0),
        { label: 'Akun', items: [{ label: 'Profil saya', href: '/profile', icon: UserRound }] },
    ];
    const pathname = page.url.split(/[?#]/, 1)[0];
    currentPageUrl.current = page.url;
    const reportTitles: Record<string, string> = {
        '/admin/log-aktivitas': 'Log aktivitas',
        '/admin/laporan/pemeriksaan': 'Laporan pemeriksaan dokter',
        '/admin/laporan/pengkajian': 'Laporan pengkajian awal',
        '/admin/laporan/dokter/tindakan': 'Laporan tindakan dokter',
        '/admin/laporan/dokter/obat': 'Laporan resep dokter',
        '/admin/laporan/obat-langsung': 'Laporan obat langsung',
        '/dokter/laporan-pemeriksaan': 'Laporan pemeriksaan',
        '/dokter/rekap-pasien': 'Rekap pasien dokter',
        '/admin/laporan/rekap-pasien': 'Rekap pasien dokter',
        '/farmasi/laporan/rekap-obat': 'Rekap obat diserahkan',
        '/stok/laporan-riwayat': 'Mutasi dan batch persediaan',
        '/laporan/daftar-kunjungan': 'Daftar kunjungan',
        '/perawat/laporan-pengkajian': 'Rekap pengkajian perawat',
        '/dokter/laporan/tindakan': 'Laporan tindakan',
        '/dokter/laporan/obat': 'Laporan obat',
        '/dokter/laporan/obat-langsung': 'Laporan obat langsung',
    };
    const pageTitle = reportTitles[pathname] ?? getPageTitle(page.component);
    const validHrefs = new Set(groups.flatMap((group) => navigationLinks(group.items).map((item) => item.href)));
    const activeHref = activeNavigationHref(pathname, groups.flatMap((group) => navigationLinks(group.items)));
    const inAdminReports = (user?.role === 'admin' || user?.role === 'super_admin') && groups.some((group) => group.items.some((item) => 'children' in item && item.label === 'Laporan & analitik' && item.children.some((child) => child.href === activeHref)));
    const breadcrumbs = Array.isArray(page.props.breadcrumbs) && page.props.breadcrumbs.length > 0
        ? page.props.breadcrumbs
        : inAdminReports && pathname !== '/admin/laporan'
            ? [{ label: 'Pusat laporan', href: '/admin/laporan' }, { label: pageTitle }]
            : getBreadcrumbItems(pathname, pageTitle, validHrefs);
    const searchResults = groups.flatMap((group) => group.items.flatMap((item) => {
        const category = 'children' in item ? `${group.label} · ${item.label}` : group.label;
        return navigationLinks([item]).map((link) => ({ ...link, group: category }));
    })).filter((item) => `${item.label} ${item.group}`.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase())).slice(0, 6);

    useEffect(() => {
        const handleSearchShortcut = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
                event.preventDefault();
                setSearchOpen(true);
                window.requestAnimationFrame(() => document.getElementById('global-navigation-search')?.focus());
            }
        };

        window.addEventListener('keydown', handleSearchShortcut);

        return () => window.removeEventListener('keydown', handleSearchShortcut);
    }, []);

    useEffect(() => {
        const queueProps: Record<string, string> = { perawat: 'nurseQueues', dokter: 'doctorQueues', farmasi: 'pharmacyQueues', pendaftaran: 'registrationReferralCount' };
        const queueProp = queueProps[user?.role ?? ''];
        if (!queueProp) {
            return;
        }

        const refreshQueues = () => {
            if (document.visibilityState === 'visible') {
                // A slow badge refresh must not restore a tab the user already left.
                router.reload({ only: [queueProp], async: true, preserveUrl: true });
            }
        };
        const interval = window.setInterval(refreshQueues, ['perawat', 'dokter', 'farmasi'].includes(user?.role ?? '') ? 15_000 : 30_000);
        window.addEventListener('focus', refreshQueues);

        return () => {
            window.clearInterval(interval);
            window.removeEventListener('focus', refreshQueues);
        };
    }, [user?.role]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const fallback = new Map<string, string>();
        const storage = {
            getItem: (key: string) => { try { return window.sessionStorage.getItem(key); } catch { return fallback.get(key) ?? null; } },
            setItem: (key: string, value: string) => { try { window.sessionStorage.setItem(key, value); } catch { fallback.set(key, value); } },
        };
        notificationQueue.current = new StaggeredNotificationQueue(
            storage,
            (item) => toast[item.level](item.title, {
                id: item.id, description: item.description, duration: 12000,
                action: { label: item.actionLabel, onClick: () => router.visit(item.url) },
            }),
            (item) => !notificationTargetIsOpen(currentPageUrl.current, item.url, window.location.origin),
            2500,
            Date.now,
            () => document.visibilityState === 'visible',
            (id) => toast.dismiss(id),
        );
        return () => { notificationQueue.current?.dispose(); notificationQueue.current = null; };
    }, []);

    useEffect(() => {
        const role = user?.role;
        const scope = `${role ?? 'none'}:${user?.id ?? 'anonymous'}`;
        const source = role === 'perawat' ? [...(nurseQueues?.confirmations ?? []), ...(nurseQueues?.notifications ?? [])]
            : role === 'dokter' ? doctorQueues?.notifications ?? []
                : role === 'farmasi' ? pharmacyQueues?.notifications ?? [] : [];
        const storageKey = `klinik:${role === 'perawat' ? 'nurse-confirmations' : role === 'dokter' ? 'doctor-direct-meds' : 'pharmacy-direct-meds'}:${user?.id}`;
        const items: QueueNotification[] = source.map((item) => ({
            ...item,
            id: role === 'perawat' ? `nurse-confirm-${item.key}` : `${role}-direct-medicine-${item.key}`,
            storageKey,
            level: role === 'perawat' ? 'warning' : 'info',
        }));
        for (const item of items) {
            if (typeof window !== 'undefined' && notificationTargetIsOpen(page.url, item.url, window.location.origin)) toast.dismiss(item.id);
        }
        notificationQueue.current?.replace(scope, items);
    }, [nurseQueues?.confirmations, nurseQueues?.notifications, doctorQueues?.notifications, pharmacyQueues?.notifications, page.url, user?.id, user?.role]);

    useEffect(() => {
        const messages = ([
            ['error', flash.error], ['warning', flash.warning], ['success', flash.success], ['info', flash.info],
        ] as const).filter((entry): entry is readonly ['success' | 'error' | 'warning' | 'info', string] => Boolean(entry[1]));
        if (!messages.length) return;
        notificationQueue.current?.defer(messages.length * 2500);
        const timers = messages.map(([level, message], index) => window.setTimeout(() => {
            toast[level](message, flash.nonce ? { id: `flash-${level}-${flash.nonce}` } : undefined);
        }, index * 2500));
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [flash.error, flash.info, flash.nonce, flash.success, flash.warning]);

    return (
        <div className="clinic-app min-h-screen bg-canvas text-neutral-900 print:min-h-0">
            <Sidebar className={`fixed inset-y-4 left-4 z-40 hidden h-[calc(100vh-2rem)] overflow-hidden rounded-2xl bg-surface print:hidden transition-[width] duration-200 lg:flex ${sidebarCollapsed ? 'w-[4.5rem]' : 'w-[17rem]'}`}>
                <SidebarContents groups={groups} isCollapsed={sidebarCollapsed} onNavigate={() => setMobileNavigationOpen(false)} pathname={pathname} user={user} />
            </Sidebar>

            <Drawer onOpenChange={setMobileNavigationOpen} open={mobileNavigationOpen}>
                <DrawerContent className="p-0 lg:hidden" side="left">
                    <DrawerTitle className="sr-only">Navigasi utama</DrawerTitle>
                    <Sidebar className="h-full w-full">
                        <SidebarContents groups={groups} headerClassName="pr-14" onNavigate={() => setMobileNavigationOpen(false)} pathname={pathname} user={user} />
                    </Sidebar>
                </DrawerContent>
            </Drawer>

            <div className={`min-h-screen transition-[padding] duration-200 print:min-h-0 print:!pl-0 ${sidebarCollapsed ? 'lg:pl-[6.5rem]' : 'lg:pl-[19rem]'}`}>
                <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-2 bg-canvas px-3 py-3 print:hidden sm:h-16 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-0 lg:top-4 lg:mt-4 lg:h-[4.5rem] lg:px-8 lg:before:pointer-events-none lg:before:absolute lg:before:inset-x-0 lg:before:-top-4 lg:before:h-4 lg:before:bg-canvas lg:before:content-['']">
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full -z-10 h-2 bg-linear-to-b from-canvas to-transparent sm:h-2.5 lg:h-3" />
                    <Button
                        aria-label="Buka navigasi"
                        className="lg:hidden"
                        onClick={() => setMobileNavigationOpen(true)}
                        size="icon"
                        variant="ghost"
                    >
                        <Menu className="size-5" />
                    </Button>
                    <Button
                        aria-expanded={!sidebarCollapsed}
                        aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                        className="hidden lg:inline-flex"
                        onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
                        size="icon"
                        title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                        variant="ghost"
                    >
                        {sidebarCollapsed ? <PanelLeftOpen aria-hidden="true" className="size-4" /> : <PanelLeftClose aria-hidden="true" className="size-4" />}
                    </Button>
                    <span aria-hidden="true" className="h-6 w-px shrink-0 bg-neutral-200" />
                    <div className="min-w-0 flex-1">
                        <h1 className="sr-only">{pageTitle}</h1>
                        <Breadcrumb items={breadcrumbs} />
                    </div>
                    {(user?.role === 'admin' || user?.role === 'pendaftaran') && user.clinicName && <span className="hidden shrink-0 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700 lg:inline-flex">{user.role === 'admin' ? 'Admin Poli' : 'Pendaftaran Poli'} · {user.clinicName}</span>}
                    <div className="relative order-last flex w-full min-w-0 items-center sm:order-none sm:w-auto">
                        <Search aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-neutral-500" />
                        <input
                            aria-label="Cari menu"
                            aria-controls="global-search-results"
                            aria-expanded={searchOpen && searchQuery.trim().length > 0}
                            autoComplete="off"
                            className="h-10 w-full rounded-lg bg-surface pl-9 pr-3 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-500 focus-visible:ring-4 focus-visible:ring-neutral-500/10 sm:w-56 sm:pr-12 lg:w-64"
                            id="global-navigation-search"
                            onBlur={() => setSearchOpen(false)}
                            onChange={(event) => {
                                setSearchQuery(event.target.value);
                                setSearchOpen(true);
                            }}
                            onFocus={() => setSearchOpen(true)}
                            onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                    setSearchOpen(false);
                                    event.currentTarget.blur();
                                }

                                if (event.key === 'Enter' && searchResults[0]) {
                                    router.visit(searchResults[0].href);
                                    setSearchOpen(false);
                                    setSearchQuery('');
                                }
                            }}
                            placeholder="Cari menu"
                            role="combobox"
                            value={searchQuery}
                        />
                        <kbd aria-hidden="true" className="pointer-events-none absolute right-2 hidden rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 lg:block">Ctrl K</kbd>
                        {searchOpen && searchQuery.trim().length > 0 && (
                            <ul aria-label={searchResults.length > 0 ? 'Hasil pencarian menu' : 'Status pencarian menu'} className="absolute right-0 top-full z-50 mt-2 max-h-80 w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-neutral-200 bg-surface p-1.5" id="global-search-results" role={searchResults.length > 0 ? 'listbox' : 'list'}>
                                {searchResults.length > 0 ? searchResults.map((result) => (
                                    <li key={result.href} role="option" aria-selected="false">
                                        <Link
                                            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:bg-neutral-100 focus-visible:outline-none"
                                            href={result.href}
                                            onMouseDown={(event) => event.preventDefault()}
                                            onClick={() => {
                                                setSearchOpen(false);
                                                setSearchQuery('');
                                            }}
                                        >
                                            <result.icon aria-hidden="true" className="size-4 shrink-0 text-neutral-500" />
                                            <span className="min-w-0 flex-1 truncate">{result.label}</span>
                                            <span className="shrink-0 text-xs text-neutral-500">{result.group}</span>
                                        </Link>
                                    </li>
                                )) : <li><Empty className="items-start gap-1 px-3 py-3 text-left" description="Coba kata kunci lain." eyebrow={null} icon={null} size="compact" title="Menu tidak ditemukan" /></li>}
                            </ul>
                        )}
                    </div>
                    <ThemeToggle className="shrink-0" />
                    <AccountMenu user={user} />
                </header>

                <main className={`mx-auto min-w-0 w-full p-4 print:max-w-none print:p-0 sm:p-6 lg:p-8 ${['pelayanan/pasien/rekam-medis', 'pelayanan/pemeriksaan/show'].includes(page.component) ? 'max-w-none' : 'max-w-[1600px]'}`}>
                    <SessionSecurity /><PageLoading>{children}</PageLoading>
                </main>
            </div>
        </div>
    );
}
