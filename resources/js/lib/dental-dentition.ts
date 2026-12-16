export type DentalDentition = 'all' | 'permanent' | 'primary';

export const dentalDentitionOptions: Array<{ value: DentalDentition; label: string; shortLabel: string }> = [
    { value: 'all', label: 'Semua gigi', shortLabel: 'SG' },
    { value: 'permanent', label: 'Gigi tetap', shortLabel: 'GT' },
    { value: 'primary', label: 'Gigi sulung', shortLabel: 'GS' },
];

export function isToothInDentition(tooth: string, dentition: DentalDentition): boolean {
    if (dentition === 'all') return true;
    if (dentition === 'permanent') return ['1', '2', '3', '4'].includes(tooth[0] ?? '');

    return ['5', '6', '7', '8'].includes(tooth[0] ?? '');
}

export function teethForDentition(teeth: string[], dentition: DentalDentition): string[] {
    return teeth.filter((tooth) => isToothInDentition(tooth, dentition));
}

export function teethForArchDentition(teeth: string[], scope: 'ra' | 'rb' | 'ra_rb', dentition: DentalDentition): string[] {
    const quadrants = scope === 'ra' ? ['1', '2', '5', '6'] : scope === 'rb' ? ['3', '4', '7', '8'] : ['1', '2', '3', '4', '5', '6', '7', '8'];

    return teeth.filter((tooth) => quadrants.includes(tooth[0] ?? '') && isToothInDentition(tooth, dentition));
}
