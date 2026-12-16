<?php

namespace App;

use App\Models\Kunjungan;

class PatientOdontogramProjection
{
    public function __construct(private ClinicalNoteRecorder $noteRecorder) {}

    /**
     * Compute the cumulative latest odontogram state per (tooth_fdi, surface)
     * across finalized dental visits in chronological order without mutating snapshots.
     *
     * @return list<array<string, mixed>>
     */
    public function forPatient(int $patientId, ?int $excludeVisitId = null): array
    {
        $visits = Kunjungan::query()
            ->where('pasien_id', $patientId)
            ->where('status', '!=', 'batal')
            ->when($excludeVisitId !== null, fn ($query) => $query->whereKeyNot($excludeVisitId))
            ->whereHas('poliklinik', fn ($clinic) => $clinic->where('jenis', 'gigi'))
            ->whereHas('pemeriksaan', fn ($exam) => $exam->whereNotNull('signed_at'))
            ->with(['pemeriksaan.clinicalNoteVersions'])
            ->orderBy('tanggal')
            ->orderBy('id')
            ->get();

        $state = [];

        foreach ($visits as $visit) {
            $exam = $visit->pemeriksaan;
            if (! $exam || ! $this->noteRecorder->verify($exam)) {
                continue;
            }
            $latest = $exam->clinicalNoteVersions->sortByDesc('version')->first();
            $findings = $latest?->payload['odontogram'] ?? [];
            if (! is_array($findings)) {
                continue;
            }

            foreach ($findings as $finding) {
                $tooth = (string) ($finding['tooth_fdi'] ?? '');
                $surface = (string) ($finding['surface'] ?? '');
                $code = (string) ($finding['finding_code'] ?? '');
                if ($tooth === '' || $surface === '' || $code === '') {
                    continue;
                }

                $key = $tooth.':'.$surface;
                $state[$key] = [
                    'tooth_fdi' => $tooth,
                    'surface' => $surface,
                    'finding_code' => $code,
                    'notes' => $finding['notes'] ?? null,
                    'details' => $finding['details'] ?? null,
                    'source_visit_id' => $visit->id,
                    'source_visit_number' => $visit->no_kunjungan,
                    'source_date' => $visit->tanggal?->format('d/m/Y'),
                ];
            }
        }

        return array_values($state);
    }
}
