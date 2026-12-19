import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { DoctorClinicalAssessment } from '@/lib/clinical-workflow';

type Scope = NonNullable<DoctorClinicalAssessment['encounter_scope']>;

type Props = {
    value?: Scope;
    onChange: (value: Scope) => void;
    disabled?: boolean;
    errors?: Record<string, string>;
    prefix?: string;
    pendingFinding?: boolean;
    layout?: 'full' | 'control' | 'details';
};

export function ExaminationScopeFields({ value, onChange, disabled, errors = {}, prefix = '', pendingFinding = false, layout = 'full' }: Props) {
    const counseling = value?.mode === 'counseling';
    if (layout === 'details' && !counseling) return null;

    return (
        <section className="min-w-0 space-y-3" aria-label={layout === 'details' ? 'Rincian cakupan pemeriksaan' : 'Cakupan pemeriksaan'}>
            {layout !== 'details' && <div className="space-y-2">
                <Field className={layout === 'control' ? 'h-9 !flex items-center gap-0 [&>label]:sr-only [&>div]:w-full' : 'sm:max-w-md'} htmlFor={`${prefix}encounter-scope`} label="Cakupan pemeriksaan" error={errors['clinical_assessment.encounter_scope.mode']}>
                    <Select className={layout === 'control' ? 'h-9 rounded-md' : undefined} id={`${prefix}encounter-scope`} disabled={disabled} value={value?.mode ?? 'selective'} onChange={(event) => onChange({ ...value, mode: event.target.value as 'selective' | 'counseling' })}>
                        <option value="selective">Pemeriksaan sesuai indikasi</option>
                        <option value="counseling">Konsultasi / konseling non-fisik</option>
                    </Select>
                </Field>
            </div>}
            {layout !== 'control' && counseling && (
                <>
                    <div className="grid gap-4 md:grid-cols-2">
                        <Field htmlFor={`${prefix}scope-reason`} label="Tujuan konsultasi dan pertimbangan klinis" error={errors['clinical_assessment.encounter_scope.reason']}>
                            <Textarea id={`${prefix}scope-reason`} disabled={disabled} maxLength={3000} rows={4} value={value?.reason ?? ''} placeholder="Tujuan konsultasi dan pertimbangan klinis" onChange={(event) => onChange({ ...value, reason: event.target.value })} />
                        </Field>
                        <Field htmlFor={`${prefix}scope-observation`} label="Kondisi yang teramati saat konsultasi" error={errors['clinical_assessment.encounter_scope.observation']}>
                            <Textarea id={`${prefix}scope-observation`} disabled={disabled} maxLength={3000} rows={4} value={value?.observation ?? ''} placeholder="Kesadaran, komunikasi, atau kondisi psikologis yang teramati" onChange={(event) => onChange({ ...value, observation: event.target.value })} />
                        </Field>
                    </div>
                    {pendingFinding && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">Masih ada isian temuan yang belum ditambahkan. Kembali ke pemeriksaan untuk meninjau isian tersebut sebelum menyimpan.</p>}
                </>
            )}
        </section>
    );
}
