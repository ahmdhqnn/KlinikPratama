export function rememberNotificationKeys(
    storage: Pick<Storage, 'getItem' | 'setItem'>,
    storageKey: string,
    keys: string[],
): string[] {
    let seen: string[] = [];
    try {
        const stored = JSON.parse(storage.getItem(storageKey) ?? '[]');
        if (Array.isArray(stored)) seen = stored.filter((key): key is string => typeof key === 'string');
    } catch { /* Storage may be unavailable. */ }

    const known = new Set(seen);
    const fresh = keys.filter((key) => {
        if (known.has(key)) return false;
        known.add(key);
        return true;
    });
    try { storage.setItem(storageKey, JSON.stringify([...known].slice(-100))); } catch { /* Storage may be unavailable. */ }
    return fresh;
}
