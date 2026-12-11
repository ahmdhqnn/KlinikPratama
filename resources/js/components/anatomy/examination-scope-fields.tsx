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
};

export function ExaminationScopeFields({ value, onChange, disabled, errors = {}, prefix = '', pendingFinding = false }: Props) {
    const counseling = value?.mode === 'counseling';

    return (
        <section className="min-w-0 space-y-4 rounded-xl border border-neutral-200 bg-surface p-4 sm:p-5" aria-label="Cakupan pemeriksaan">
            <div className="space-y-2">
                <Field htmlFor={`${prefix}encounter-scope`} label="Cakupan pemeriksaan" error={errors['clinical_assessment.encounter_scope.mode']}>
                    <Select id={`${prefix}encounter-scope`} disabled={disabled} aria-describedby={`${prefix}scope-description`} value={value?.mode ?? 'selective'} onChange={(event) => onChange({ ...value, mode: event.target.value as 'selective' | 'counseling' })}>
                        <option value="selective">Pemeriksaan sesuai indikasi</option>
                        <option value="counseling">Konsultasi / konseling non-fisik</option>
                    </Select>
                </Field>
                <p id={`${prefix}scope-description`} className="text-sm leading-6 text-neutral-600">
                    {counseling ? 'Catat tujuan konsultasi dan kondisi yang teramati selama sesi. Pemeriksaan fisik tidak dilakukan.' : 'Periksa bagian tubuh yang relevan dengan keluhan dan catat temuan yang diperoleh.'}
                </p>
            </div>
            {counseling && (
                <>
                    <div className="grid gap-4 border-t border-neutral-200 pt-4 md:grid-cols-2">
                        <Field htmlFor={`${prefix}scope-reason`} label="Alasan tidak melakukan pemeriksaan fisik" error={errors['clinical_assessment.encounter_scope.reason']}>
                            <Textarea id={`${prefix}scope-reason`} disabled={disabled} maxLength={3000} rows={4} value={value?.reason ?? ''} placeholder="Tujuan konsultasi dan pertimbangan klinis" onChange={(event) => onChange({ ...value, reason: event.target.value })} />
                        </Field>
                        <Field htmlFor={`${prefix}scope-observation`} label="Observasi kondisi umum" error={errors['clinical_assessment.encounter_scope.observation']}>
                            <Textarea id={`${prefix}scope-observation`} disabled={disabled} maxLength={3000} rows={4} value={value?.observation ?? ''} placeholder="Kesadaran, komunikasi, atau kondisi psikologis yang teramati" onChange={(event) => onChange({ ...value, observation: event.target.value })} />
                        </Field>
                    </div>
                    <p className="text-xs leading-5 text-neutral-500">Tinjau tanda vital perawat jika tersedia. Untuk membuka diagram anatomi, lokasi keluhan, atau temuan sebelumnya, pilih pemeriksaan sesuai indikasi. Isian yang sudah ada tetap dipertahankan.</p>
                    {pendingFinding && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">Masih ada isian temuan yang belum ditambahkan. Kembali ke pemeriksaan untuk meninjau isian tersebut sebelum menyimpan.</p>}
                </>
            )}
        </section>
    );
}
