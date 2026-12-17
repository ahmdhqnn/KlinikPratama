import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface QuotaStatus { limit: number | null; active: number; mode: 'warning' | 'lock'; urgentOverrideEnabled: boolean }

export function QuotaAdvisory({ url, clinicId, date, existingSlot = false }: { url?: string; clinicId: string; date: string; existingSlot?: boolean }) {
    const [status, setStatus] = useState<QuotaStatus | null>(null);

    useEffect(() => {
        setStatus(null);
        if (!url || !clinicId || !date) return;
        const controller = new AbortController();
        const query = new URLSearchParams({ poliklinik_id: clinicId, tanggal: date });
        fetch(`${url}?${query}`, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then((response) => response.ok ? response.json() as Promise<QuotaStatus> : Promise.reject())
            .then((value) => { if (!controller.signal.aborted) setStatus(value); })
            .catch(() => { if (!controller.signal.aborted) setStatus(null); });
        return () => controller.abort();
    }, [url, clinicId, date]);

    if (!status?.limit || status.active < status.limit) return null;

    const parsedDate = new Date(`${date}T00:00:00Z`);
    const displayDate = Number.isNaN(parsedDate.getTime()) ? date : new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' }).format(parsedDate);

    return <Alert dismissible={false} variant="warning">
        <AlertDescription>
            {existingSlot
                ? `Kuota poli tanggal ${displayDate} sudah penuh (${status.active}/${status.limit}). Kunjungan ini tetap berlaku selama poli dan tanggal tidak diubah.`
                : status.mode === 'lock'
                ? `Kuota poli tanggal ${displayDate} sudah penuh (${status.active}/${status.limit}). Pendaftaran baru akan ditolak kecuali pengecualian urgent diizinkan dan dicatat petugas.`
                : `Kuota poli tanggal ${displayDate} sudah tercapai (${status.active}/${status.limit}). Pendaftaran tetap diizinkan dalam mode peringatan.`}
            {!existingSlot && ' Kapasitas diperiksa ulang saat menyimpan.'}
        </AlertDescription>
    </Alert>;
}
