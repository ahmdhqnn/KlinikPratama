<?php

namespace App;

use App\Models\DentalSoftTissueFinding;
use App\Models\Kunjungan;
use App\Models\OdontogramFinding;
use App\Models\User;
use Illuminate\Support\Arr;

final class PatientClinicalDetail
{
    public function data(Kunjungan $visit, array $record, string $section): array
    {
        $common = Arr::only($record, ['id', 'number', 'clinic', 'serviceName', 'clinicType', 'doctor', 'doctorSip', 'doctorStr', 'date', 'status', 'examinationStarted', 'isReservation']);
        $exam = $record['examination'];
        $metadata = $exam ? Arr::only($exam, ['signedAt', 'signedBy', 'signatureDataUrl', 'integrityValid']) : null;
        $fields = match ($section) {
            'catatan-medis' => ['examination'],
            'odontogram' => ['odontogram'],
            'jaringan-lunak' => ['oralSoftTissueFindings'],
            'penunjang' => ['attachments', 'attachmentArchive'],
            'tindakan' => ['treatments', 'procedureExecutions', 'supplyUsage'],
            'obat' => ['prescriptions', 'pharmacy', 'externalPrescriptions'],
        };
        $result = array_replace([
            'screening' => null, 'examination' => $metadata, 'prescriptions' => [], 'treatments' => [],
            'procedureExecutions' => [], 'odontogram' => [], 'oralSoftTissueFindings' => [], 'attachments' => [], 'attachmentArchive' => [],
        ], $common, Arr::only($record, $fields));
        if ($exam && $section === 'odontogram') {
            $result['examination'] += Arr::only($exam, ['odontogramSummary', 'dentalScope']);
        }
        if ($exam && $section === 'penunjang') {
            $result['examination']['generalClinicalSummary'] = array_filter($exam['generalClinicalSummary'] ?? [],
                fn ($label) => str_starts_with($label, 'Penunjang - '), ARRAY_FILTER_USE_KEY);
        }
        if ($exam && $exam['integrityValid'] === false) {
            $result['examination'] = $metadata;
        }

        $relation = match ($section) {
            'odontogram' => $visit->odontogramFindings(),
            'jaringan-lunak' => $visit->dentalSoftTissueFindings(),
            'tindakan' => $visit->tindakanKunjungan(),
            'obat' => $visit->resep?->resepObat(),
            default => null,
        };
        $cancelled = $relation?->withoutGlobalScope('active_clinical_entries')->whereNotNull('voided_at')->orderByDesc('voided_at')->get() ?? collect();
        $actors = User::whereIn('id', $cancelled->pluck('voided_by')->filter())->pluck('name', 'id');
        $archive = $cancelled->map(fn ($item): array => [
            'id' => $item->id,
            'name' => match ($section) {
                'odontogram' => 'Gigi '.$item->tooth_fdi.' · '.$item->surface,
                'jaringan-lunak' => implode(' · ', array_filter([
                    DentalSoftTissueFinding::findingLabels()[$item->finding_code] ?? $item->finding_code,
                    $item->location ?: null,
                ])),
                'tindakan' => $item->nama_tindakan ?? $item->nama_tindakan_manual ?? $item->tindakan?->nama ?? 'Tindakan',
                'obat' => $item->nama_obat ?? 'Obat',
            },
            'reason' => $item->void_reason, 'at' => $item->voided_at,
            'actor' => $actors[$item->voided_by] ?? null,
        ])->values()->all();

        $history = $exam && $exam['integrityValid'] === true
            ? $visit->pemeriksaan->clinicalNoteVersions->sortByDesc('version')->map(fn ($version): array => [
                'version' => $version->version, 'kind' => $version->kind, 'reason' => $version->reason,
                'actor' => $version->actor?->name, 'at' => $version->recorded_at?->format('d/m/Y H:i'),
                'entries' => $this->historyEntries($version->payload, $section),
            ])->values()->all() : [];

        return ['visit' => $result, 'cancelledEntries' => $archive, 'sectionHistory' => $history];
    }

    private function historyEntries(array $note, string $section): array
    {
        return match ($section) {
            'obat' => collect($note['prescriptions'] ?? [])->map(fn ($item): array => [
                'title' => $item['name'], 'text' => implode(' · ', array_filter([
                    ($item['quantity'] ?? '').' '.($item['unit'] ?? ''), $item['instructions'] ?? null,
                    $item['note'] ?? null, ! empty($item['external']) ? 'Resep luar' : 'Resep klinik',
                ])),
            ])->all(),
            'tindakan' => collect($note['treatments'] ?? [])->map(fn ($item): array => [
                'title' => $item['name'], 'text' => implode(' · ', array_filter([
                    $item['code'] ?? null, isset($item['quantity']) ? $item['quantity'].' kali' : null,
                    DentalCatalog::formatLocation(
                        $item['dental_region'] ?? null,
                        $item['tooth_fdi'] ?? null,
                        is_array($item['tooth_fdis'] ?? null) ? $item['tooth_fdis'] : null,
                        $item['surfaces'] ?? null,
                        $item['tooth_surfaces'] ?? null
                    ),
                    $item['note'] ?? null,
                ])),
            ])->all(),
            'odontogram' => collect($note['odontogram'] ?? [])->map(fn ($item): array => [
                'title' => 'Gigi '.$item['tooth_fdi'].' · '.OdontogramFinding::surfaceLabel($item['tooth_fdi'], $item['surface']),
                'text' => implode(' · ', array_filter([OdontogramFinding::findingLabels()[$item['finding_code']] ?? $item['finding_code'], DentalAssessment::detailSummary($item['details'] ?? null), $item['notes'] ?? null])),
            ])->all(),
            'jaringan-lunak' => collect($note['dental_soft_tissue_findings'] ?? [])->map(fn ($item): array => [
                'title' => DentalSoftTissueFinding::findingLabels()[$item['finding_code']] ?? $item['finding_code'],
                'text' => implode(' · ', array_filter([$item['location'] ?? null, $item['notes'] ?? null])),
            ])->all(),
            'penunjang' => collect($note['supporting_exams'] ?? [])->filter(fn ($value) => filled($value))->map(fn ($value, $key): array => [
                'title' => ['laboratory' => 'Laboratorium', 'rapid' => 'Pemeriksaan cepat', 'radiology' => 'Radiologi', 'results' => 'Hasil'][$key] ?? 'Penunjang',
                'text' => is_scalar($value) ? (string) $value : collect($value)->flatten()->implode(' · '),
            ])->values()->all(),
            default => [],
        };
    }
}
