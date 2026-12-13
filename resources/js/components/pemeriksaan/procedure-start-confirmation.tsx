import { useForm } from '@inertiajs/react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

interface ProcedureConsentSummary {
    decision: string;
    currentId: number | null;
    planMatches: boolean;
    requiredReview: boolean;
    signaturePending?: boolean;
    doctorStartRequired?: boolean;
    doctorStartedAt?: string | null;
    canPerform?: boolean;
}

interface Procedure {
    id: number;
    name: string;
    locationLabel?: string | null;
    consent?: ProcedureConsentSummary | null;
}

export const consentAllowsExecution = (consent?: ProcedureConsentSummary | null) => {
    if (!consent) return true;
    if (typeof consent.canPerform === 'boolean') return consent.canPerform;

    return !consent.signaturePending
        && ((!consent.requiredReview && consent.decision === 'unreviewed')
            || (consent.planMatches && ['accepted', 'oral', 'not_required', 'emergency'].includes(consent.decision)));
};
export function pendingDoctorStarts(procedures: Procedure[]) {
    return procedures.flatMap(({ id, name, locationLabel, consent }) =>
        consent?.doctorStartRequired && !consent.doctorStartedAt && consent.currentId && consentAllowsExecution(consent)
            ? [{ id, name, locationLabel, consentId: consent.currentId }]
            : [],
    );
}

export function ProcedureStartConfirmation({ visitId, procedure }: {
    visitId: number;
    procedure: ReturnType<typeof pendingDoctorStarts>[number];
}) {
    const form = useForm({ consent_id: procedure.consentId, confirmed: false });

    return (
        <div className="space-y-3 rounded-xl border p-4 text-sm">
            <p className="font-medium">{procedure.name}{procedure.locationLabel && ` · ${procedure.locationLabel}`}</p>
            <label className="flex items-start gap-2 leading-6">
                <Checkbox
                    className="mt-1"
                    checked={form.data.confirmed}
                    disabled={form.processing}
                    onCheckedChange={(checked) => form.setData('confirmed', checked === true)}
                />
                Saya telah memeriksa persetujuan tertulis pasien atau wakil untuk tindakan ini.
            </label>
            {Object.values(form.errors).map((error) => <p key={error} role="alert" className="text-destructive">{error}</p>)}
            <div className="flex justify-end">
                <Button
                    type="button"
                    variant="secondary"
                    disabled={!form.data.confirmed || form.processing}
                    onClick={() => form.post(`/pelayanan/pemeriksaan/${visitId}/tindakan/${procedure.id}/mulai`, {
                        preserveScroll: true,
                        preserveState: true,
                    })}
                >
                    Catat mulai tindakan
                </Button>
            </div>
        </div>
    );
}
