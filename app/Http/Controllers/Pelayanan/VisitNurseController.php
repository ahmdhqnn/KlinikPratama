<?php

namespace App\Http\Controllers\Pelayanan;

use App\ClinicalAuditRecorder;
use App\ClinicScopeResolver;
use App\Http\Controllers\Controller;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\PerawatClinicResolver;
use App\VisitNurseAssignments;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class VisitNurseController extends Controller
{
    public function update(Request $request, Kunjungan $kunjungan, VisitNurseAssignments $assignments): RedirectResponse
    {
        $data = $request->validate([
            'perawat_1_id' => ['nullable', 'integer', 'min:1'],
            'perawat_2_id' => ['nullable', 'integer', 'min:1'],
            'nurse_assignment_revision' => ['required', 'string', 'size:64'],
        ]);
        DB::transaction(function () use ($request, $kunjungan, $assignments, $data): void {
            $visit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $role = $request->user()->role;
            if ($role === 'perawat') {
                abort_unless((int) app(PerawatClinicResolver::class)->clinicId($request->user()) === (int) $visit->poliklinik_id && $visit->canUpdateScreening(), 403);
            } elseif ($role === 'dokter') {
                abort_unless(Nakes::query()->whereKey($visit->dokter_id)->where('user_id', $request->user()->id)->where('is_active', true)->exists() && $visit->status === 'pemeriksaan', 403);
            } else {
                abort_unless($request->user()->isAnyAdmin(), 403);
                app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $visit->poliklinik_id);
                abort_unless(in_array($visit->status, ['menunggu', 'screening'], true), 403);
            }
            $previous = $assignments->summary($visit);
            $assignments->sync($visit, $data['perawat_1_id'] ?? null, $data['perawat_2_id'] ?? null, $request->user()->id, $data['nurse_assignment_revision']);
            app(ClinicalAuditRecorder::class)->record($request, 'visit.nurses.updated', $visit->pasien_id, $visit->id,
                ['previous' => $previous, 'current' => $assignments->summary($visit)]);
        }, attempts: 5);

        return back()->with('success', 'Penugasan perawat kunjungan tersimpan.');
    }
}
