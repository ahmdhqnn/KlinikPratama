export type RoleAssignment = 'perawat' | 'dokter' | 'keduanya' | 'nonaktif';
export type NurseOptionalAssignment = 'perawat' | 'nonaktif';
export type AnthropometryMode = 'ringkas' | 'lengkap';

export interface ClinicalWorkflowConfig {
    umum_complaint_details: NurseOptionalAssignment;
    umum_system_review: RoleAssignment;
    umum_nutrition_needs: NurseOptionalAssignment;
    umum_anthropometry_mode: AnthropometryMode;
    gigi_pain_details: NurseOptionalAssignment;
    gigi_mucosa_observation: RoleAssignment;
    gigi_dental_history: NurseOptionalAssignment;
    gigi_additional_assessment: NurseOptionalAssignment;
    gigi_anthropometry_mode: AnthropometryMode;
    gigi_ohis: boolean;
    dokter_soap_tab: boolean;
    dokter_repeat_vitals: boolean;
    dokter_acuan_perawat_terbuka: boolean;
}

/** Recommended clinic defaults (matches App\ClinicalWorkflowSettings::defaults()). */
export const defaultClinicalWorkflow: ClinicalWorkflowConfig = {
    umum_complaint_details: 'nonaktif',
    umum_system_review: 'dokter',
    umum_nutrition_needs: 'perawat',
    umum_anthropometry_mode: 'ringkas',
    gigi_pain_details: 'nonaktif',
    gigi_mucosa_observation: 'perawat',
    gigi_dental_history: 'perawat',
    gigi_additional_assessment: 'perawat',
    gigi_anthropometry_mode: 'ringkas',
    gigi_ohis: false,
    dokter_soap_tab: false,
    dokter_repeat_vitals: true,
    dokter_acuan_perawat_terbuka: false,
};

/** Legacy fallback when a component is rendered in isolation without workflowSettings prop. */
export const legacyClinicalWorkflow: ClinicalWorkflowConfig = {
    umum_complaint_details: 'perawat',
    umum_system_review: 'perawat',
    umum_nutrition_needs: 'perawat',
    umum_anthropometry_mode: 'ringkas',
    gigi_pain_details: 'perawat',
    gigi_mucosa_observation: 'perawat',
    gigi_dental_history: 'perawat',
    gigi_additional_assessment: 'perawat',
    gigi_anthropometry_mode: 'ringkas',
    gigi_ohis: false,
    dokter_soap_tab: true,
    dokter_repeat_vitals: true,
    dokter_acuan_perawat_terbuka: false,
};

function normalizeNurseHelper(value: unknown, fallback: NurseOptionalAssignment): NurseOptionalAssignment {
    if (value === 'perawat' || value === 'nonaktif') return value;
    if (value === 'dokter') return 'nonaktif';
    if (value === 'keduanya') return 'perawat';

    return fallback;
}

export function resolveClinicalWorkflow(
    config?: Partial<Record<keyof ClinicalWorkflowConfig, unknown>> | null,
    fallback: ClinicalWorkflowConfig = legacyClinicalWorkflow,
): ClinicalWorkflowConfig {
    if (!config) return fallback;

    return {
        umum_complaint_details: normalizeNurseHelper(config.umum_complaint_details, fallback.umum_complaint_details),
        umum_system_review: (config.umum_system_review as RoleAssignment | undefined) ?? fallback.umum_system_review,
        umum_nutrition_needs: (config.umum_nutrition_needs as NurseOptionalAssignment | undefined) ?? fallback.umum_nutrition_needs,
        umum_anthropometry_mode: (config.umum_anthropometry_mode as AnthropometryMode | undefined) ?? fallback.umum_anthropometry_mode,
        gigi_pain_details: normalizeNurseHelper(config.gigi_pain_details, fallback.gigi_pain_details),
        gigi_mucosa_observation: (config.gigi_mucosa_observation as RoleAssignment | undefined) ?? fallback.gigi_mucosa_observation,
        gigi_dental_history: (config.gigi_dental_history as NurseOptionalAssignment | undefined) ?? fallback.gigi_dental_history,
        gigi_additional_assessment: (config.gigi_additional_assessment as NurseOptionalAssignment | undefined) ?? fallback.gigi_additional_assessment,
        gigi_anthropometry_mode: (config.gigi_anthropometry_mode as AnthropometryMode | undefined) ?? fallback.gigi_anthropometry_mode,
        gigi_ohis: typeof config.gigi_ohis === 'boolean' ? config.gigi_ohis : fallback.gigi_ohis,
        dokter_soap_tab: typeof config.dokter_soap_tab === 'boolean' ? config.dokter_soap_tab : fallback.dokter_soap_tab,
        dokter_acuan_perawat_terbuka: typeof config.dokter_acuan_perawat_terbuka === 'boolean' ? config.dokter_acuan_perawat_terbuka : fallback.dokter_acuan_perawat_terbuka,
        dokter_repeat_vitals: typeof config.dokter_repeat_vitals === 'boolean' ? config.dokter_repeat_vitals : fallback.dokter_repeat_vitals,
    };
}

export interface DoctorComplaintDetails {
    location?: string;
    character?: string;
    pattern?: string;
    triggers?: string;
    relief?: string;
    progression?: string;
    progression_notes?: string;
    pain_scale?: string | number | null;
    notes?: string;
}

export interface DoctorDentalPainDetails {
    location?: string;
    pain_scale?: string | number | null;
    duration?: string;
    triggers?: string[];
    triggers_other?: string;
    character?: string;
    relief?: string;
    impact?: string;
    progression?: string;
    progression_notes?: string;
}

export interface DoctorMucosaObservation {
    lidah?: string;
    pipi?: string;
    bibir?: string;
    palatum?: string;
    gusi?: string;
    catatan?: Partial<Record<'lidah' | 'pipi' | 'bibir' | 'palatum' | 'gusi', string>>;
    kelainan_mukosa?: string;
    observasi_mulut?: string;
}

export interface DoctorClinicalAssessment {
    complaint_details?: DoctorComplaintDetails;
    dental_pain?: DoctorDentalPainDetails;
    mucosa_observation?: DoctorMucosaObservation;
}
