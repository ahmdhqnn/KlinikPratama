export interface DentalFinding {
    details?: Record<string, string> | null;
    detailSummary?: string | null;
    toothFdi: string;
    surface: string;
    findingCode: string;
    notes: string | null;
}
