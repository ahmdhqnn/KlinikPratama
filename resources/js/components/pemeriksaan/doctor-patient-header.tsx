import { StatusBadge } from '@/components/dashboard/status-badge';
import type { ReactNode } from 'react';

export function DoctorPatientHeader({
    patientName,
    medicalRecordNumber,
    visitNumber,
    clinic,
    serviceName,
    status,
    reservation,
    examinationStarted,
    startedAt,
    children,
}: {
    patientName: string;
    medicalRecordNumber: string;
    visitNumber: string;
    clinic: string;
    serviceName?: string | null;
    status: string;
    reservation?: boolean;
    examinationStarted: boolean;
    startedAt?: string | null;
    children: ReactNode;
}) {
    return (
        <section aria-label="Identitas pasien dan kunjungan" className="rounded-xl bg-surface px-4 py-4 sm:px-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-lg font-bold text-neutral-800">
                        {patientName.slice(0, 1).toLocaleUpperCase()}
                    </span>
                    <div className="min-w-0">
                        <p className="text-xs font-medium text-neutral-500">{visitNumber} · {clinic}</p>
                        <h2 className="mt-0.5 text-lg font-semibold text-neutral-950">{patientName}</h2>
                        <p className="mt-0.5 text-sm text-neutral-600">{medicalRecordNumber}{serviceName ? ` · ${serviceName}` : ''}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                            <StatusBadge examinationStarted={examinationStarted} reservation={reservation} status={status} />
                            {examinationStarted && startedAt && <span className="text-xs text-neutral-500">Pemeriksaan dimulai {startedAt}</span>}
                        </div>
                    </div>
                </div>
                <div className="flex shrink-0 flex-wrap justify-start gap-1 sm:justify-end">{children}</div>
            </div>
        </section>
    );
}
