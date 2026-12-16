<?php

namespace App\Http\Middleware;

use App\ClinicalAuditRecorder;
use App\Models\Kunjungan;
use Closure;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Symfony\Component\HttpFoundation\Response;

class ProtectClinicalInformation
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()) {
            $controller = class_basename($request->route()?->getControllerClass() ?? '');
            $method = $request->route()?->getActionMethod();
            $service = match ($controller) {
                'ScreeningController' => $method === 'print' ? 'history' : 'screening',
                'PemeriksaanController' => in_array($method, [
                    'index', 'show', 'assist', 'start', 'store', 'update',
                    'storeDiagnosa', 'primaryDiagnosa', 'destroyDiagnosa',
                    'storeResep', 'destroyResep',
                    'storeTindakan', 'destroyTindakan',
                    'storeOdontogram', 'storeCalculusCoverage', 'storeSoundTeeth', 'destroyOdontogram',
                    'searchIcd10', 'searchIcd9cm',
                ], true) ? 'examination_draft' : 'examination',
                'DokterDashboardController', 'DokterTindakanController', 'DokterObatLangsungController', 'DiagnosisCodingCorrectionController' => 'examination',
                'DirectMedicinePatientSearchController' => $request->routeIs('farmasi.*') ? 'pharmacy' : 'examination',
                'TindakanPerawatController', 'PerawatDashboardController' => 'nursing',
                'FarmasiController', 'FarmasiMandiriController', 'FarmasiDashboardController', 'PharmacyClinicalReviewController' => 'pharmacy',
                'VisitAttachmentController' => 'attachment',
                'PatientDocumentController' => 'patient_document',
                'GeneralConsentController' => $method === 'store' ? 'consent_write' : 'consent_read',
                'ProcedureConsentController' => in_array($method, ['store', 'storeInline'], true) ? 'procedure_consent_write' : 'procedure_consent_read',
                'MedicalDocumentVerificationController' => $method === 'void' ? 'correspondence' : null,
                'MedicalInformationReleaseController' => 'information_release',
                'PasienController' => $method === 'rekamMedis' ? 'history' : null,
                'PersuratanController' => in_array($method, ['index', 'storeTemplate', 'updateTemplate', 'destroyTemplate'], true) ? null : 'correspondence',
                default => null,
            };
            // Pharmacists may print their prescription projection, never a letter or full RME.
            if ($controller === 'PersuratanController' && $method === 'printPrescription' && $request->user()->role === 'farmasi' && $request->routeIs('farmasi.resep-luar.cetak')) {
                $service = 'pharmacy';
            }
            if ($service !== null) {
                try {
                    Gate::authorize('accessService', [Kunjungan::class, $service]);
                    $visit = $request->route('kunjungan');
                    if ($visit instanceof Kunjungan && in_array($service, ['attachment', 'history'], true)) {
                        Gate::authorize('viewClinical', $visit);
                    }
                } catch (AuthorizationException $exception) {
                    $visit = $request->route('kunjungan');
                    app(ClinicalAuditRecorder::class)->record($request, 'access.denied',
                        $visit instanceof Kunjungan ? $visit->pasien_id : null,
                        $visit instanceof Kunjungan ? $visit->id : null,
                        ['outcome' => 'denied', 'service' => $service]);
                    if (in_array($service, ['screening', 'examination', 'examination_draft', 'nursing', 'pharmacy'], true)) {
                        app(AuditAdminAssistanceFailures::class)->recordFailure($request, 403);
                    }
                    throw $exception;
                }
            }
        }

        $response = $next($request);
        if ($request->user() || $request->is('login', 'profile*')) {
            $response->headers->set('Cache-Control', 'private, no-store');
            $response->headers->set('Pragma', 'no-cache');
            $response->headers->set('X-Content-Type-Options', 'nosniff');
            $inline = str_starts_with($response->headers->get('Content-Disposition', ''), 'inline')
                && in_array($response->headers->get('Content-Type'), ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], true);
            $response->headers->set('X-Frame-Options', $inline ? 'SAMEORIGIN' : 'DENY');
            $response->headers->set('Content-Security-Policy', $inline ? "frame-ancestors 'self'" : "frame-ancestors 'none'");
            $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
            $response->headers->set('Referrer-Policy', 'same-origin');
            if ($request->isSecure()) {
                $response->headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
            }
        }

        return $response;
    }
}
