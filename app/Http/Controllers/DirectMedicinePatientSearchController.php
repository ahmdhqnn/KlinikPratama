<?php

namespace App\Http\Controllers;

use App\DirectMedicinePatientPresenter;
use App\DoctorAccessService;
use App\FarmasiClinicResolver;
use App\Models\Kepesertaan;
use App\Models\Pasien;
use App\PharmacyStaffAccess;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DirectMedicinePatientSearchController extends Controller
{
    public function patients(Request $request, DirectMedicinePatientPresenter $presenter): JsonResponse
    {
        $this->authorizeActor($request);
        $search = $this->term($request);

        $patients = Pasien::query()
            ->with('kepesertaan')
            ->where(fn (Builder $query) => $query
                ->where('nama', 'like', "%{$search}%")
                ->orWhere('no_rm', 'like', "%{$search}%")
                ->orWhere('nik', 'like', "%{$search}%")
                ->orWhere('nip', 'like', "%{$search}%")
                ->orWhereHas('kepesertaan', fn (Builder $members) => $members->where('nip', 'like', "%{$search}%")))
            ->orderBy('nama')->limit(10)->get();

        return response()->json($patients->map(fn (Pasien $patient): array => $presenter->present($patient))->values())
            ->header('Cache-Control', 'private, no-store');
    }

    public function members(Request $request, DirectMedicinePatientPresenter $presenter): JsonResponse
    {
        $this->authorizeActor($request);
        $search = $this->term($request);

        $members = Kepesertaan::query()
            ->with('pasien.kepesertaan')
            ->where(fn (Builder $query) => $query
                ->where('nama', 'like', "%{$search}%")
                ->orWhere('nip', 'like', "%{$search}%")
                ->orWhere('nik', 'like', "%{$search}%"))
            ->orderBy('nama')->limit(10)->get();

        return response()->json($members->map(fn (Kepesertaan $member): array => [
            'id' => $member->id,
            'name' => $member->nama,
            'nik' => $member->nik,
            'nip' => $member->nip,
            'category' => $member->membershipLabel(),
            'unit' => $member->unit_kerja,
            'patient' => $member->pasien ? $presenter->present($member->pasien) : null,
            'reason' => $member->pasien ? null : 'Peserta belum memiliki rekam medis. Daftarkan terlebih dahulu melalui Pendaftaran.',
        ])->values())->header('Cache-Control', 'private, no-store');
    }

    private function term(Request $request): string
    {
        $request->merge(['q' => trim((string) $request->input('q', ''))]);

        return $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']])['q'];
    }

    private function authorizeActor(Request $request): void
    {
        $user = $request->user();

        if ($user->role === 'dokter') {
            app(DoctorAccessService::class)->doctorId($user);

            return;
        }

        abort_unless(
            app(PharmacyStaffAccess::class)->current($user)?->qualification === 'apoteker'
            && app(FarmasiClinicResolver::class)->clinicId($user) !== null,
            403
        );
    }
}
