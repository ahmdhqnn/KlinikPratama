<?php

namespace App;

use App\Models\KlinikSetting;
use App\Models\Kunjungan;

class SatusehatReadiness
{
    public function recent(): array
    {
        $facilityMapped = filled(KlinikSetting::first()?->satusehat_org_id);
        $consents = app(GeneralConsentService::class);
        $notes = app(ClinicalNoteRecorder::class);

        return Kunjungan::query()->where('status', '!=', 'batal')->where('kontrol_pending', false)
            ->with(['pasien', 'dokter', 'ruangPoli', 'screening', 'pemeriksaan.diagnosa', 'pemeriksaan.clinicalNoteVersions'])
            ->latest('tanggal')->latest('id')->limit(20)->get()->map(function (Kunjungan $visit) use ($facilityMapped, $consents, $notes): array {
                $consent = $consents->summary($visit);
                $hold = $consent['active'] && $consent['satusehatSharing'] === 'opt_in' ? null
                    : ($consent['satusehatSharing'] === 'opt_out' ? 'Tertahan: pasien tidak menyetujui berbagi data' : 'Tertahan: persetujuan berbagi belum terverifikasi');
                $final = $visit->pemeriksaan?->signed_at && $notes->verify($visit->pemeriksaan);
                $references = $facilityMapped && filled($visit->pasien?->ihs_number)
                    && filled($visit->dokter?->ihs_number) && filled($visit->ruangPoli?->satusehat_location_id);

                return [
                    'number' => $visit->no_kunjungan,
                    'date' => $visit->tanggal?->format('d/m/Y'),
                    'encounter' => $hold ?? (! $final ? 'Tertahan: catatan dokter belum final atau verifikasinya gagal'
                        : (! $references ? 'Perlu pemetaan Organization, Patient, Practitioner, atau Location' : 'Referensi lokal lengkap; pengiriman belum aktif')),
                    'condition' => $hold ?? (! $final ? 'Tertahan: catatan dokter belum final atau verifikasinya gagal'
                        : ($visit->pemeriksaan->diagnosa->isEmpty() ? 'Perlu diagnosis yang disahkan dokter'
                            : ($visit->pemeriksaan->diagnosa->contains(fn ($diagnosis): bool => $diagnosis->coding_status !== 'verified' || $diagnosis->code_system !== 'icd10_who')
                                ? 'Perlu verifikasi kode diagnosis ICD-10 WHO' : 'Diagnosis lokal terverifikasi; pengiriman belum aktif'))),
                    'observation' => $hold ?? (! $visit->screening?->submitted_at ? 'Perlu screening yang telah diserahkan'
                        : (! $final ? 'Tertahan: catatan dokter belum final atau verifikasinya gagal' : 'Screening lokal tercatat; pengiriman belum aktif')),
                ];
            })->all();
    }
}
