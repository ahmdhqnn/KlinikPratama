import { ActionButton } from '@/components/ui/action-button';
import { Link } from '@inertiajs/react';

type VisitActionType = 'detail' | 'examination' | 'rme';

interface PrimaryAction {
    href: string;
    label: string;
    type: VisitActionType;
    disabled?: boolean;
    title?: string;
}

interface Props {
    patient: string;
    primary?: PrimaryAction;
    recordUrl?: string | null;
    recordLabel?: string;
    letterUrl?: string | null;
    directMedicineUrl?: string | null;
    showLetterAction?: boolean;
}

export function VisitActionButtons({ patient, primary, recordUrl, recordLabel, letterUrl, directMedicineUrl, showLetterAction = true }: Props) {
    return (
        <div className="flex items-center justify-center gap-2">
            {primary && (primary.disabled
                ? <ActionButton disabled title={primary.title} action={primary.type} label={primary.label} />
                : <ActionButton asChild title={primary.title} action={primary.type} label={primary.label}><Link href={primary.href} /></ActionButton>)}
            {primary?.type !== 'rme' && <ActionButton asChild disabled={!recordUrl} disabledReason="Rekam medis belum tersedia atau tidak dapat diakses oleh akun Anda." action="rme" label={recordLabel ?? `Lihat RME ${patient}`}><Link href={recordUrl ?? ''} /></ActionButton>}
            {directMedicineUrl && <ActionButton asChild action="pharmacy" label={`Rekomendasikan obat langsung untuk ${patient}`}><Link href={directMedicineUrl} /></ActionButton>}
            {(showLetterAction && letterUrl
                ? <ActionButton asChild action="issue" label={`Terbitkan surat untuk ${patient}`}><Link href={letterUrl} /></ActionButton>
                : <ActionButton action="issue" disabled label={`Terbitkan surat untuk ${patient}`} disabledReason={showLetterAction ? 'Surat dapat diterbitkan setelah pemeriksaan difinalisasi dan diverifikasi.' : 'Surat diterbitkan oleh dokter penanggung jawab setelah pemeriksaan final.'} />)}
        </div>
    );
}
