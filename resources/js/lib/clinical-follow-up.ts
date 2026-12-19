export function generalFollowUpLabel(disposition?: string | null, nextControl?: string | null): string | null {
    if (disposition === 'rujukan') return 'Rujukan';
    if (disposition === 'observasi') return 'Observasi';
    if (nextControl?.trim()) return 'Kontrol / Lanjutan';
    if (disposition === 'pulang') return 'Selesai';
    return disposition?.trim() || null;
}
