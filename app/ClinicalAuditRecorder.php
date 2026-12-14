<?php

namespace App;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ClinicalAuditRecorder
{
    public function record(Request $request, string $action, ?int $patientId = null, ?int $kunjunganId = null, array $metadata = [], ?string $outcome = null): void
    {
        DB::table('clinical_audit_events')->insert([
            'actor_id' => $request->user()?->id,
            'actor_role' => $request->user()?->role,
            'actor_poliklinik_id' => $request->user() ? app(ClinicScopeResolver::class)->clinicId($request->user()) : null,
            'user_agent' => mb_substr(preg_replace('/[\x00-\x1F\x7F]/u', '', $request->userAgent() ?? '') ?? '', 0, 512),
            'request_id' => $request->attributes->get('audit_request_id') ?? tap((string) Str::uuid(), fn ($id) => $request->attributes->set('audit_request_id', $id)),
            'outcome' => $outcome ?? $metadata['outcome'] ?? 'success',
            'patient_id' => $patientId,
            'kunjungan_id' => $kunjunganId,
            'action' => $action,
            'route_name' => $request->route()?->getName(),
            'ip_address' => $request->ip(),
            'occurred_at' => now(),
            'metadata' => $metadata === [] ? null : json_encode($this->safeMetadata($metadata), JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE),
        ]);
    }

    private function safeMetadata(array $metadata): array
    {
        foreach ($metadata as $key => $value) {
            // Retain the existing audit fingerprint, never the signature image.
            if ($key === 'signature_sha256' && is_string($value) && preg_match('/\A[a-f0-9]{64}\z/i', $value)) {
                continue;
            }
            if (preg_match('/password|passwd|secret|token|(^|_)(pin|cookie|authorization|signature|request_body|payload)($|_)/i', (string) $key)) {
                $metadata[$key] = '[REDACTED]';
            } elseif (is_array($value)) {
                $metadata[$key] = $this->safeMetadata($value);
            }
        }

        return $metadata;
    }
}
