import { Badge } from '@/components/ui/badge';

export const directMedicineStatusLabels: Record<string, string> = {
    menunggu_verifikasi: 'Menunggu verifikasi',
    siap_diserahkan: 'Siap diserahkan',
    diserahkan: 'Diserahkan',
    ditolak: 'Ditolak',
    dibatalkan: 'Dibatalkan',
};

export const directMedicineSourceLabels: Record<string, string> = {
    dokter: 'Rekomendasi dokter',
    farmasi: 'Permintaan apoteker',
};

const statusVariants: Record<string, 'success' | 'secondary' | 'warning' | 'destructive' | 'default'> = {
    diserahkan: 'success',
    siap_diserahkan: 'secondary',
    menunggu_verifikasi: 'warning',
    ditolak: 'destructive',
    dibatalkan: 'destructive',
};

export function DirectMedicineStatusBadge({ status }: { status: string }) {
    return (
        <Badge className="justify-center text-center leading-4" variant={statusVariants[status] ?? 'default'}>
            {directMedicineStatusLabels[status] ?? status}
        </Badge>
    );
}
