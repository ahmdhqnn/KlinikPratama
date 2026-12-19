const codeSystemLabels: Record<string, string> = {
    icd10_who: 'ICD-10 WHO',
    icd10_cm: 'ICD-10-CM',
    icd9cm_diagnosis: 'ICD-9-CM',
    icd9cm_procedure: 'ICD-9-CM',
    manual: 'Manual',
};

export function clinicalCodeSystemLabel(system: string | null | undefined): string | null {
    if (!system) return null;
    return codeSystemLabels[system] ?? system.replace(/[_-]+/g, ' ').toUpperCase();
}
