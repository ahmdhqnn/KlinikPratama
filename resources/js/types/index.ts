import type { PageProps } from '@inertiajs/core';
import type { BreadcrumbItem } from '@/components/ui/breadcrumb';

export interface AppUser {
    id: number;
    name: string;
    email: string;
    role: string;
    roleLabel: string;
    canManageMedicines?: boolean;
    canVerifyPharmacyCredentials?: boolean;
    clinicId?: number | null;
    clinicType?: string | null;
    clinicName?: string | null;
    photoUrl: string | null;
    hasSigningPin?: boolean;
    mustSetupSigningPin?: boolean;
    mustChangePassword?: boolean;
    sessionVersion?: number;
}

export interface NurseConfirmationItem {
    key: string;
    kind: 'witness' | 'treatment' | string;
    title: string;
    description: string;
    actionLabel: string;
    url: string;
}

export interface SharedProps extends PageProps {
    nurseQueues?: {
        assessment: number;
        treatments: number;
        witnesses?: number;
        confirmations?: NurseConfirmationItem[];
    } | null;
    adminQueues?: { assessment: number; treatments: number; examinations: number; handovers: number } | null;
    doctorQueues?: { examinations: number; directMedicinePending: number; notifications: NurseConfirmationItem[] } | null;
    registrationReferralCount?: number | null;
    pharmacyQueues?: { handovers: number; directMedicineReady: number; directMedicineWaiting: number; notifications: NurseConfirmationItem[] } | null;
    breadcrumbs?: BreadcrumbItem[];
    auth: { user: AppUser | null };
    sessionSecurity?: {
        idleMinutes: number;
        warningMinutes?: number;
        checkUrl?: string;
    };
    flash: {
        success?: string | null;
        error?: string | null;
        warning?: string | null;
        info?: string | null;
    };
}
