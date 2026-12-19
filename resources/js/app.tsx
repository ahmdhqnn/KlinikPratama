import { createInertiaApp } from '@inertiajs/react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import AppLayout from '@/layouts/app-layout';
import { ConfirmDialogProvider } from '@/components/ui/confirm-dialog';
import { RequestFeedback } from '@/components/request-feedback';
import { PageLoading } from '@/components/page-loading';
import { installNavigationHistoryTracker } from '@/lib/navigation';

installNavigationHistoryTracker();

const configuredAppName = import.meta.env.VITE_APP_NAME?.trim();
const appName = configuredAppName && !configuredAppName.includes('${') ? configuredAppName : 'Klinik Pratama';

void createInertiaApp({
    title: (title) => (title ? `${title} · ${appName}` : appName),
    layout: (name) => (
        name.startsWith('auth/')
        || name === 'error'
        || name === 'persuratan/verifikasi'
        || name === 'pelayanan/pemeriksaan/procedure-signature-patient'
            ? PageLoading
            : AppLayout
    ),
    strictMode: true,
    withApp(app) {
        return (
            <TooltipProvider delayDuration={0}>
                <RequestFeedback />
                <ConfirmDialogProvider>{app}</ConfirmDialogProvider>
                <Toaster expand position="top-right" visibleToasts={5} />
            </TooltipProvider>
        );
    },
    progress: {
        color: 'var(--clinic-neutral-600)',
    },
});
