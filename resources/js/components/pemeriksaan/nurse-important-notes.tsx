import { Alert, AlertTitle } from '@/components/ui/alert';
import { AlertTriangle } from 'lucide-react';

export function NurseImportantNotes({ notes }: { notes: Array<[string, string]> }) {
    if (notes.length === 0) return null;

    return (
        <Alert aria-label="Catatan penting dari perawat" className="border-transparent" dismissLabel="Tutup catatan penting dari perawat" persistent variant="warning">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>Catatan penting dari perawat</AlertTitle>
            <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                {notes.map(([label, value]) => (
                    <div key={label}>
                        <dt className="text-xs font-medium opacity-80">{label}</dt>
                        <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm">{value}</dd>
                    </div>
                ))}
            </dl>
        </Alert>
    );
}
