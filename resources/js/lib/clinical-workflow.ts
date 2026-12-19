export type RoleAssignment = 'perawat' | 'dokter' | 'keduanya' | 'nonaktif';
export type NurseOptionalAssignment = 'perawat' | 'nonaktif';
export type AnthropometryMode = 'ringkas' | 'lengkap';

export interface ClinicalWorkflowConfig {
    medicine_catalog_access?: 'nonaktif' | 'apoteker' | 'semua_farmasi';
    procedure_signature_method?: 'patient_qr' | 'nurse_device' | 'keduanya';
    registration_membership_manage?: 'nonaktif' | 'aktif';
    practice_schedule_manage?: 'admin' | 'pendaftaran' | 'perawat' | 'keduanya';
    nurse_general_consent?: 'nonaktif' | 'aktif';
    scoped_admin_clinical_assistance?: 'nonaktif' | 'draf_subjektif_administratif' | 'draf_scribe_pemeriksaan';

    umum_complaint_details: NurseOptionalAssignment;
    umum_associated_symptoms: NurseOptionalAssignment;
    umum_arrival_condition: NurseOptionalAssignment;
    umum_system_review: RoleAssignment;
    umum_nutrition_needs: NurseOptionalAssignment;
    umum_anthropometry_mode: AnthropometryMode;
    gigi_pain_details: NurseOptionalAssignment;
    gigi_associated_symptoms: NurseOptionalAssignment;
    gigi_arrival_condition: NurseOptionalAssignment;
    gigi_mucosa_observation: RoleAssignment;
    gigi_dental_history: NurseOptionalAssignment;
    gigi_extra_fields: NurseOptionalAssignment;
    gigi_additional_assessment: NurseOptionalAssignment;
    gigi_nursing_diagnosis: NurseOptionalAssignment;
    gigi_dhe: NurseOptionalAssignment;
    gigi_anthropometry_mode: AnthropometryMode;
    gigi_caries_details_required?: boolean;
    gigi_inline_consent?: boolean;
    gigi_allow_manual_coding?: boolean;
    dokter_soap_tab: boolean;
    dokter_repeat_vitals: boolean;
    dokter_acuan_perawat_terbuka: boolean;
    perawat_catatan_pengkajian: boolean;
}

/** Recommended clinic defaults (matches App\ClinicalWorkflowSettings::defaults()). */
export const defaultClinicalWorkflow: ClinicalWorkflowConfig = {
    medicine_catalog_access: 'nonaktif',
    procedure_signature_method: 'patient_qr',
    registration_membership_manage: 'nonaktif',
    practice_schedule_manage: 'admin',
    nurse_general_consent: 'nonaktif',
    scoped_admin_clinical_assistance: 'nonaktif',
    umum_complaint_details: 'nonaktif',
    umum_associated_symptoms: 'perawat',
    umum_arrival_condition: 'perawat',
    umum_system_review: 'dokter',
    umum_nutrition_needs: 'perawat',
    umum_anthropometry_mode: 'ringkas',
    gigi_pain_details: 'nonaktif',
    gigi_associated_symptoms: 'nonaktif',
    gigi_arrival_condition: 'nonaktif',
    gigi_mucosa_observation: 'dokter',
    gigi_dental_history: 'perawat',
    gigi_extra_fields: 'nonaktif',
    gigi_additional_assessment: 'nonaktif',
    gigi_nursing_diagnosis: 'perawat',
    gigi_dhe: 'perawat',
    gigi_anthropometry_mode: 'lengkap',
    gigi_caries_details_required: false,
    gigi_inline_consent: true,
    gigi_allow_manual_coding: true,
    dokter_soap_tab: false,
    dokter_repeat_vitals: true,
    dokter_acuan_perawat_terbuka: false,
    perawat_catatan_pengkajian: false,
};

/** Legacy fallback when a component is rendered in isolation without workflowSettings prop. */
export const legacyClinicalWorkflow: ClinicalWorkflowConfig = {
    umum_complaint_details: 'perawat',
    umum_associated_symptoms: 'perawat',
    umum_arrival_condition: 'perawat',
    umum_system_review: 'perawat',
    umum_nutrition_needs: 'perawat',
    umum_anthropometry_mode: 'ringkas',
    gigi_pain_details: 'perawat',
    gigi_associated_symptoms: 'perawat',
    gigi_arrival_condition: 'perawat',
    gigi_mucosa_observation: 'perawat',
    gigi_dental_history: 'perawat',
    gigi_extra_fields: 'nonaktif',
    gigi_additional_assessment: 'perawat',
    gigi_nursing_diagnosis: 'perawat',
    gigi_dhe: 'perawat',
    gigi_anthropometry_mode: 'ringkas',
    gigi_caries_details_required: false,
    gigi_inline_consent: true,
    gigi_allow_manual_coding: true,
    dokter_soap_tab: true,
    dokter_repeat_vitals: true,
    dokter_acuan_perawat_terbuka: false,
    perawat_catatan_pengkajian: false,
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
        medicine_catalog_access: config.medicine_catalog_access as ClinicalWorkflowConfig['medicine_catalog_access'] ?? defaultClinicalWorkflow.medicine_catalog_access,
        procedure_signature_method: config.procedure_signature_method as ClinicalWorkflowConfig['procedure_signature_method'] ?? defaultClinicalWorkflow.procedure_signature_method,
        registration_membership_manage: config.registration_membership_manage as ClinicalWorkflowConfig['registration_membership_manage'] ?? defaultClinicalWorkflow.registration_membership_manage,
        practice_schedule_manage: config.practice_schedule_manage as ClinicalWorkflowConfig['practice_schedule_manage'] ?? defaultClinicalWorkflow.practice_schedule_manage,
        nurse_general_consent: config.nurse_general_consent as ClinicalWorkflowConfig['nurse_general_consent'] ?? defaultClinicalWorkflow.nurse_general_consent,
        scoped_admin_clinical_assistance: config.scoped_admin_clinical_assistance as ClinicalWorkflowConfig['scoped_admin_clinical_assistance'] ?? defaultClinicalWorkflow.scoped_admin_clinical_assistance,
        umum_complaint_details: normalizeNurseHelper(config.umum_complaint_details, fallback.umum_complaint_details),
        umum_associated_symptoms: normalizeNurseHelper(config.umum_associated_symptoms, fallback.umum_associated_symptoms),
        umum_arrival_condition: normalizeNurseHelper(config.umum_arrival_condition, fallback.umum_arrival_condition),
        umum_system_review: (config.umum_system_review as RoleAssignment | undefined) ?? fallback.umum_system_review,
        umum_nutrition_needs: (config.umum_nutrition_needs as NurseOptionalAssignment | undefined) ?? fallback.umum_nutrition_needs,
        umum_anthropometry_mode: (config.umum_anthropometry_mode as AnthropometryMode | undefined) ?? fallback.umum_anthropometry_mode,
        gigi_pain_details: normalizeNurseHelper(config.gigi_pain_details, fallback.gigi_pain_details),
        gigi_associated_symptoms: normalizeNurseHelper(config.gigi_associated_symptoms, fallback.gigi_associated_symptoms),
        gigi_arrival_condition: normalizeNurseHelper(config.gigi_arrival_condition, fallback.gigi_arrival_condition),
        gigi_mucosa_observation: (config.gigi_mucosa_observation as RoleAssignment | undefined) ?? fallback.gigi_mucosa_observation,
        gigi_dental_history: (config.gigi_dental_history as NurseOptionalAssignment | undefined) ?? fallback.gigi_dental_history,
        gigi_extra_fields: normalizeNurseHelper(config.gigi_extra_fields, fallback.gigi_extra_fields),
        gigi_additional_assessment: (config.gigi_additional_assessment as NurseOptionalAssignment | undefined) ?? fallback.gigi_additional_assessment,
        gigi_nursing_diagnosis: (config.gigi_nursing_diagnosis as NurseOptionalAssignment | undefined) ?? fallback.gigi_nursing_diagnosis,
        gigi_dhe: (config.gigi_dhe as NurseOptionalAssignment | undefined) ?? fallback.gigi_dhe,
        gigi_anthropometry_mode: (config.gigi_anthropometry_mode as AnthropometryMode | undefined) ?? fallback.gigi_anthropometry_mode,
        gigi_caries_details_required: typeof config.gigi_caries_details_required === 'boolean' ? config.gigi_caries_details_required : (fallback.gigi_caries_details_required ?? false),
        gigi_inline_consent: typeof config.gigi_inline_consent === 'boolean' ? config.gigi_inline_consent : (fallback.gigi_inline_consent ?? true),
        gigi_allow_manual_coding: typeof config.gigi_allow_manual_coding === 'boolean' ? config.gigi_allow_manual_coding : (fallback.gigi_allow_manual_coding ?? true),
        dokter_soap_tab: typeof config.dokter_soap_tab === 'boolean' ? config.dokter_soap_tab : fallback.dokter_soap_tab,
        dokter_acuan_perawat_terbuka: typeof config.dokter_acuan_perawat_terbuka === 'boolean' ? config.dokter_acuan_perawat_terbuka : fallback.dokter_acuan_perawat_terbuka,
        perawat_catatan_pengkajian: typeof config.perawat_catatan_pengkajian === 'boolean' ? config.perawat_catatan_pengkajian : fallback.perawat_catatan_pengkajian,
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
    encounter_scope?: { mode?: 'selective' | 'counseling'; reason?: string; observation?: string };
    complaint_details?: DoctorComplaintDetails;
    dental_pain?: DoctorDentalPainDetails;
    mucosa_observation?: DoctorMucosaObservation;
}
