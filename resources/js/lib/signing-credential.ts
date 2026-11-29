import type { AppUser } from '@/types';

export function signingCredentialFieldConfig(user: AppUser | null | undefined, actorNoun = 'dokter') {
    const usesPin = Boolean(user?.hasSigningPin || user?.mustSetupSigningPin);

    return {
        usesPin,
        label: usesPin ? 'PIN pengesahan klinis' : `Kata sandi akun ${actorNoun}`.trim(),
        placeholder: usesPin ? 'Masukkan PIN pengesahan klinis pribadi' : `Masukkan kata sandi akun ${actorNoun}`.trim(),
        autoComplete: usesPin ? 'off' : 'current-password',
        description: usesPin
            ? 'Masukkan PIN pengesahan klinis pribadi Anda (bukan kata sandi login akun).'
            : 'Masukkan kata sandi login akun Anda karena PIN pengesahan klinis belum diatur.',
    };
}
