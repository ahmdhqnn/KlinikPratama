<?php

namespace App;

use App\Models\Pasien;

class DirectMedicinePatientPresenter
{
    public function __construct(private PatientAllergyHistory $allergies) {}

    /** @return array<string, mixed> */
    public function present(Pasien $patient): array
    {
        $patient->loadMissing('kepesertaan');
        $member = $patient->kepesertaan;

        return [
            'id' => $patient->id,
            'name' => $patient->nama,
            'medicalRecordNumber' => $patient->no_rm,
            'gender' => $member?->jenis_kelamin ?? $patient->jenis_kelamin,
            'nik' => $patient->nik ?? $member?->nik,
            'nip' => $patient->nip ?? $member?->nip,
            'membership' => $member?->membershipLabel(),
            'unit' => $member?->unit_kerja,
            'allergies' => $this->allergies->forPatient($patient)['riwayat_alergi'],
        ];
    }
}
