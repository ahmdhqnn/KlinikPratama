<?php

namespace App;

use Illuminate\Validation\ValidationException;

final class ClinicalExaminationScope
{
    public static function validate(?array $assessment, bool $hasPhysicalFinding, ?string $plan, ?string $education): bool
    {
        $scope = $assessment['encounter_scope'] ?? [];
        if (($scope['mode'] ?? null) !== 'counseling') {
            return false;
        }
        if ($hasPhysicalFinding) {
            throw ValidationException::withMessages(['clinical_assessment.encounter_scope.mode' => 'Ada temuan fisik tercatat. Gunakan pemeriksaan selektif agar catatan tidak bertentangan; temuan tidak dihapus otomatis.']);
        }
        foreach (['reason' => 'alasan tidak melakukan pemeriksaan fisik', 'observation' => 'observasi kondisi umum non-fisik yang benar-benar teramati'] as $field => $label) {
            if (ClinicalAnswer::normalize($scope[$field] ?? null) === null) {
                throw ValidationException::withMessages(['clinical_assessment.encounter_scope.'.$field => 'Catat '.$label.'.']);
            }
        }
        if (ClinicalAnswer::normalize($plan) === null && ClinicalAnswer::normalize($education) === null) {
            throw ValidationException::withMessages(['edukasi' => 'Catat edukasi atau rencana tindak lanjut sebelum menyelesaikan konseling.']);
        }

        return true;
    }
}
