import { Badge } from '@/components/ui/badge';

export const visitStatusLabels: Record<string, string> = {
    menunggu: 'Menunggu pengkajian awal',
    screening: 'Pengkajian awal berlangsung',
    pemeriksaan: 'Menunggu pemeriksaan',
    tindakan: 'Menunggu tindakan perawat',
    farmasi: 'Pelayanan farmasi',
    selesai: 'Kunjungan selesai',
    batal: 'Kunjungan dibatalkan',
};

const pharmacyStatusLabels: Record<string, string> = {
    menunggu: 'Menunggu penyiapan obat',
    farmasi: 'Menunggu penyiapan obat',
    diproses: 'Penyiapan obat berlangsung',
    selesai: 'Penyerahan obat selesai',
    batal: 'Pelayanan farmasi dibatalkan',
};

const nurseStatusLabels: Record<string, string> = {
    ...visitStatusLabels,
    tindakan: 'Menunggu tindakan',
};

const variants: Record<string, 'cancelled' | 'default'> = {
    batal: 'cancelled',
};

export const visitStatusFilterLabels: Record<string, string> = {
    ...visitStatusLabels,
    pemeriksaan: 'Menunggu / sedang diperiksa',
};

export function StatusBadge({ status, reservation = false, pendingReservation = false, context = 'visit', examinationStarted = false, treatmentStarted = false, directMedicine = false }: { status: string; examinationStarted?: boolean; treatmentStarted?: boolean; reservation?: boolean; pendingReservation?: boolean; directMedicine?: boolean; context?: 'visit' | 'nurse' | 'pharmacy' }) {
    if (pendingReservation) {
        return <Badge variant="default">Menunggu konfirmasi</Badge>;
    }

    if (reservation) {
        return <Badge variant="default">Reservasi</Badge>;
    }

    if (context === 'visit' && directMedicine && status === 'pemeriksaan') {
        return <Badge className="justify-center text-center leading-4">Menunggu asesmen obat langsung</Badge>;
    }

    if (context === 'visit' && directMedicine && status === 'farmasi') {
        return <Badge className="justify-center text-center leading-4">Menunggu penyerahan obat langsung</Badge>;
    }

    if (context === 'visit' && status === 'pemeriksaan' && examinationStarted) {
        return <Badge className="justify-center text-center leading-4">Sedang diperiksa</Badge>;
    }

    if (context === 'nurse' && status === 'pemeriksaan' && examinationStarted) {
        return <Badge className="justify-center text-center leading-4">Sedang diperiksa dokter</Badge>;
    }

    if (context === 'nurse' && status === 'tindakan' && treatmentStarted) {
        return <Badge className="justify-center text-center leading-4">Tindakan berlangsung</Badge>;
    }

    const labels = { visit: visitStatusLabels, nurse: nurseStatusLabels, pharmacy: pharmacyStatusLabels }[context];

    return <Badge className="justify-center text-center leading-4" variant={variants[status] ?? 'default'}>{labels[status] ?? status}</Badge>;
}
