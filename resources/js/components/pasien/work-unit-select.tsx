import { SearchSelect } from '@/components/ui/search-select';

export const workUnitCodes = ['SETMEN', 'D1', 'D2', 'D3', 'D4', 'D5', 'PT', 'Magang'];
export function WorkUnitSelect({ id, value, onChange, required, allowGeneral = true }: { id: string; value: string; onChange: (value: string) => void; required?: boolean; allowGeneral?: boolean }) {
    const codes = [...workUnitCodes, ...(allowGeneral ? ['Umum / Non-Pegawai'] : [])];
    const legacy = Boolean(value && !codes.includes(value));
    return <div className="space-y-2">
        <SearchSelect id={id} value={value} onChange={onChange} required={required} placeholder="Cari unit kerja" options={[...codes.map((code) => ({ value: code, label: code, keywords: code === 'SETMEN' ? 'Sekretariat Kementerian' : /^D\d$/.test(code) ? `Deputi Bidang ${code.slice(1)}` : '' })), ...(legacy ? [{ value, label: `${value} (data lama)`, keywords: '' }] : [])]} />
        {legacy && <p className="text-xs text-amber-800" role="status">Unit kerja lama: {value}. Pilih kode unit baru jika sudah diketahui. Riwayat kunjungan tetap dipertahankan.</p>}
    </div>;
}
