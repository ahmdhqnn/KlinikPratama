import { Badge } from '@/components/ui/badge';
import { Empty } from '@/components/ui/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { formatNumber } from '@/lib/format';

export interface PharmacyRecordData {
    status: string; preparedAt: string | null; dispensedAt: string | null; pharmacist: string | null;
    recipient: string | null; relationship: string | null; recipientVerified: boolean;
    counselingCompleted: boolean; counselingNotes: string | null; notes: string | null;
    items: Array<{ id: number; name: string | null; quantity: number | string; unit: string | null; instructions: string | null; daysSupply: number | null; notes: string | null }>;
}

export function pharmacyNoteRows({ counselingNotes, notes }: Pick<PharmacyRecordData, 'counselingNotes' | 'notes'>): [string, string][] {
    const counseling = counselingNotes?.trim();
    const additional = notes?.trim();
    if (counseling && counseling === additional) return [['Catatan konseling & catatan tambahan', counseling]];

    const rows: [string, string][] = [];
    if (counseling) rows.push(['Catatan konseling', counseling]);
    if (additional) rows.push(['Catatan farmasi', additional]);
    return rows;
}

export function PharmacyRecord({ pharmacy, external = [] }: { pharmacy?: PharmacyRecordData | null; external?: Array<{ id: number; name: string; reason: string; recordedBy: string | null }> }) {
    return <section className="min-w-0 space-y-4">
        <h3 className="text-sm font-semibold">Penyiapan dan penyerahan obat</h3>
        {pharmacy ? <>
            <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{pharmacy.status === 'selesai' ? 'Sudah diserahkan' : 'Dalam proses farmasi'}</Badge><span className="text-xs text-neutral-500">Disiapkan: {pharmacy.preparedAt ?? 'Belum dicatat'}</span></div>
            <TableScroll><Table><TableHeader><TableRow><TableHead>Obat yang disiapkan / diserahkan</TableHead><TableHead>Jumlah</TableHead><TableHead>Aturan pakai & catatan</TableHead></TableRow></TableHeader><TableBody>
                {pharmacy.items.map((item) => <TableRow key={item.id}><TableCell>{item.name ?? 'Nama belum dicatat'}</TableCell><TableCell>{formatNumber(Number(item.quantity))} {item.unit}</TableCell><TableCell className="whitespace-pre-wrap">{item.instructions ?? 'Belum dicatat'}{item.daysSupply != null && <p className="text-xs text-neutral-500">Persediaan {item.daysSupply} hari</p>}{item.notes && <p>{item.notes}</p>}</TableCell></TableRow>)}
                {!pharmacy.items.length && <TableRow><TableCell colSpan={3}>Belum ada obat yang disiapkan.</TableCell></TableRow>}
            </TableBody></Table></TableScroll>
            <dl className="grid gap-4 rounded-xl border border-neutral-200 p-4 text-sm sm:grid-cols-2">
                {[
                    ['Waktu penyerahan', pharmacy.dispensedAt ?? 'Belum diserahkan'],
                    ['Apoteker penyerah', pharmacy.pharmacist ?? 'Belum dicatat'],
                    ['Penerima', pharmacy.recipient ?? 'Belum dicatat'],
                    ['Hubungan dengan pasien', pharmacy.relationship === 'pasien' || pharmacy.relationship === 'patient' ? 'Pasien sendiri' : pharmacy.relationship ?? 'Belum dicatat'],
                    ['Verifikasi penerima', pharmacy.recipientVerified ? 'Terverifikasi' : 'Belum dikonfirmasi'],
                    ['Konseling obat', pharmacy.counselingCompleted ? 'Sudah diberikan' : 'Belum dikonfirmasi'],
                    ...pharmacyNoteRows(pharmacy),
                ].map(([label, value]) => <div key={label}><dt className="text-xs text-neutral-500">{label}</dt><dd className="mt-1 whitespace-pre-wrap">{value}</dd></div>)}
            </dl>
        </> : <Empty size="compact" title="Belum ada pencatatan penyerahan obat." />}
        {external.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold">Obat yang ditebus di luar klinik</h3>{external.map((item) => <div className="rounded-xl border border-neutral-200 p-3 text-sm" key={item.id}><p className="font-medium">{item.name}</p><p className="text-neutral-600">{item.reason}{item.recordedBy ? ` · ${item.recordedBy}` : ''}</p></div>)}</div>}
    </section>;
}
