export function toothSurfaces(tooth: string) {
    const quadrant = Number(tooth[0]);
    const right = [1, 4, 5, 8].includes(quadrant);
    const upper = [1, 2, 5, 6].includes(quadrant);
    const anterior = Number(tooth[1]) <= 3;
    const inner = anterior ? '20,20' : null;
    return [
        { code: right ? 'D' : 'M', label: right ? 'Distal' : 'Mesial', points: inner ? `1,1 ${inner} 1,39` : '1,1 12,12 12,28 1,39' },
        { code: right ? 'M' : 'D', label: right ? 'Mesial' : 'Distal', points: inner ? `39,1 ${inner} 39,39` : '39,1 28,12 28,28 39,39' },
        {
            code: upper ? 'V' : 'L',
            label: upper ? (anterior ? 'Labial' : 'Bukal') : 'Lingual',
            points: inner ? `1,1 39,1 ${inner}` : '1,1 39,1 28,12 12,12',
        },
        {
            code: upper ? 'L' : 'V',
            label: upper ? 'Palatal' : anterior ? 'Labial' : 'Bukal',
            points: inner ? `1,39 39,39 ${inner}` : '1,39 39,39 28,28 12,28',
        },
        // O is the existing combined occlusal/incisal storage code. Keep historical findings compatible.
        { code: 'O', label: anterior ? 'Insisal' : 'Oklusal', points: anterior ? '8,18 32,18 32,22 8,22' : '12,12 28,12 28,28 12,28' },
    ];
}

export function toothSurfaceLabel(tooth: string, surface: string): string {
    return surface === 'W' ? 'Seluruh gigi' : (toothSurfaces(tooth).find((part) => part.code === surface)?.label ?? surface);
}
