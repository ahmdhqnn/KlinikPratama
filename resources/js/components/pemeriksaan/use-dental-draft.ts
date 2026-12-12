import { useCallback, useEffect, useRef, useState } from 'react';

export function useDentalDraft(visitId: number, payload: object, enabled: boolean) {
    const body = JSON.stringify(payload);
    const [saved, setSaved] = useState(body);
    const [saving, setSaving] = useState(false);
    const [failure, setFailure] = useState('');
    const [hasSaved, setHasSaved] = useState(false);
    const busy = useRef(false);
    const attempted = useRef('');
    const dirty = saved !== body;

    const save = useCallback(async () => {
        if (!enabled || busy.current || !dirty) return;
        busy.current = true;
        attempted.current = body;
        setSaving(true);
        setFailure('');
        try {
            const cookie = document.cookie.split('; ').find((value) => value.startsWith('XSRF-TOKEN='));
            const response = await fetch(`/pelayanan/pemeriksaan/${visitId}`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': cookie ? decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)) : '',
                },
                body,
            });
            const result = await response.json();
            if (!response.ok || !result.saved) {
                const messages = Object.values(result.errors ?? {}).flat();
                setFailure(String(messages[0] || 'Periksa koneksi dan sesi Anda, lalu simpan kembali.'));
                return;
            }
            // Only acknowledge the exact snapshot sent, even if typing continued.
            setSaved(body);
            setHasSaved(true);
        } catch {
            setFailure('Periksa koneksi dan sesi Anda, lalu simpan kembali.');
        } finally {
            busy.current = false;
            setSaving(false);
        }
    }, [body, dirty, enabled, visitId]);

    useEffect(() => {
        if (!enabled || !dirty || saving || attempted.current === body) return;
        const timer = window.setTimeout(save, 1200);
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') void save();
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [body, dirty, enabled, save, saving]);

    return {
        dirty,
        saving,
        save,
        error: dirty && attempted.current === body ? failure : '',
        status: saving ? 'Menyimpan draf…' : dirty ? 'Perubahan belum tersimpan' : hasSaved ? 'Draf tersimpan' : '',
    };
}
