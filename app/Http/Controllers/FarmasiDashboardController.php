<?php

namespace App\Http\Controllers;

use App\FarmasiClinicResolver;
use App\Models\Farmasi;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Obat;
use App\PharmacyStaffAccess;
use App\VisitOverviewService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class FarmasiDashboardController extends Controller
{
    public function index(Request $request, FarmasiClinicResolver $pharmacyClinics): Response
    {
        $assignedClinicId = $pharmacyClinics->clinicId($request->user());
        $poli = $pharmacyClinics->clinicType($request->user());
        $depoId = $pharmacyClinics->depoId($request->user());
        $visits = Kunjungan::query()->where('poliklinik_id', $assignedClinicId);
        $today = today()->toDateString();
        $activePharmacyVisits = (clone $visits)->where('status', 'farmasi')
            ->whereDoesntHave('farmasi', fn (Builder $query) => $query->where('status', 'selesai'));
        $pharmacyVisits = (clone $activePharmacyVisits)->whereDate('tanggal', $today);
        $waitingVisits = (clone $pharmacyVisits)->whereDoesntHave('farmasi', fn (Builder $query) => $query->where('status', 'diproses'))->count();
        $processingVisits = (clone $pharmacyVisits)->whereHas('farmasi', fn (Builder $query) => $query->where('status', 'diproses'))->count();
        $completedToday = Farmasi::query()->whereHas('kunjungan', fn (Builder $query) => $query->where('poliklinik_id', $assignedClinicId))->where('status', 'selesai')->whereDate('dispensed_at', $today)->count();
        $totalPharmacyVisits = (clone $visits)->where(fn (Builder $query) => $query->where('status', 'farmasi')
            ->orWhereHas('farmasi', fn (Builder $records) => $records->where('status', 'selesai')))->count();
        $externalToday = (clone $visits)->whereDate('tanggal', $today)
            ->whereHas('pemeriksaan', fn (Builder $exam) => $exam->whereNotNull('signed_at'))
            ->whereHas('resep.resepObat', fn (Builder $items) => $items->where(fn (Builder $item) => $item
                ->where('is_resep_luar', true)->orWhereHas('farmasiResepLuar')))->count();
        $lowStockMedicines = Obat::query()
            ->where('is_active', true)
            ->where('jenis', 'obat')
            ->lowUsableStock($depoId)
            ->count();
        $readyDirectMedicines = FarmasiMandiri::query()->forClinic($assignedClinicId)->readyToDispense()->count();
        $recentVisits = (clone $pharmacyVisits)
            ->with(['pasien', 'poliklinik', 'farmasi', 'layananPoli:id,nama', 'screening:kunjungan_id,submitted_at,kesimpulan_triase,prioritas_layanan'])
            ->orderBy('created_at')->orderBy('id')
            ->paginate(10)->withQueryString();

        return Inertia::render('farmasi/dashboard', [
            'clinicType' => $poli,
            'followUp' => [...app(VisitOverviewService::class)->summarize($activePharmacyVisits), 'href' => route('pelayanan.farmasi.index', ['poli' => $poli])],
            'externalTodayUrl' => route('farmasi.resep-luar.index', ['tanggal' => $today, 'poli' => $poli]),
            'readyDirectMedicines' => $readyDirectMedicines,
            'canManageDirectMedicine' => app(PharmacyStaffAccess::class)->current($request->user())?->qualification === 'apoteker',
            'stats' => [
                'waitingVisits' => $waitingVisits,
                'processingVisits' => $processingVisits,
                'completedToday' => $completedToday,
                'lowStockMedicines' => $lowStockMedicines,
                'totalPharmacyVisits' => $totalPharmacyVisits,
                'externalToday' => $externalToday,
            ],
            'recentVisits' => [
                'data' => $recentVisits->getCollection()->map(fn (Kunjungan $visit): array => [
                    'id' => $visit->id,
                    'number' => $visit->no_kunjungan,
                    'patient' => $visit->pasien?->nama ?? 'Belum diisi',
                    'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
                    'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi',
                    'serviceName' => $visit->layananPoli?->nama,
                    'triage' => $visit->screening?->submitted_at ? $visit->screening->kesimpulan_triase : null,
                    'priority' => $visit->screening?->submitted_at ? $visit->screening->prioritas_layanan : null,
                    'status' => $visit->farmasi?->status === 'diproses' ? 'diproses' : 'farmasi',
                    'actionUrl' => route('pelayanan.farmasi.show', $visit),
                    'actionLabel' => $visit->farmasi?->status === 'diproses' ? 'Lanjutkan' : 'Proses resep',
                    'actionType' => 'pharmacy',
                ])->values(),
                'currentPage' => $recentVisits->currentPage(), 'lastPage' => $recentVisits->lastPage(),
                'from' => $recentVisits->firstItem(), 'to' => $recentVisits->lastItem(), 'total' => $recentVisits->total(),
                'previousUrl' => $recentVisits->previousPageUrl(), 'nextUrl' => $recentVisits->nextPageUrl(),
            ],
        ]);
    }
}
