<?php

namespace App\Http\Controllers;

use App\ClinicScopeResolver;
use App\Models\Farmasi;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\SuratMedis;
use App\VisitOverviewService;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function index(): Response
    {
        $request = request();
        $filters = $request->validate(['poli' => ['nullable', 'in:umum,gigi']]);
        $resolver = app(ClinicScopeResolver::class);
        $clinicId = $resolver->scopedClinicIdOrFail($request->user());
        $clinic = $clinicId !== null ? $resolver->clinic($request->user()) : (isset($filters['poli']) ? Poliklinik::registrable()->where('jenis', $filters['poli'])->firstOrFail() : null);
        $clinicId = $clinic?->id;
        $depoId = $clinic?->depo_obat_id;
        $visits = Kunjungan::query()->when($clinicId !== null, fn ($query) => $query->where('kunjungan.poliklinik_id', $clinicId));
        $from = now()->startOfMonth()->toDateString();
        $to = today()->toDateString();
        $daily = (clone $visits)->whereDate('tanggal', '>=', today()->subDays(6)->toDateString())
            ->whereDate('tanggal', '<=', $to)
            ->selectRaw('DATE(tanggal) as date, COUNT(*) as count')->groupBy('date')->pluck('count', 'date');
        $clinicDaily = (clone $visits)->join('poliklinik', 'poliklinik.id', '=', 'kunjungan.poliklinik_id')
            ->whereBetween('kunjungan.tanggal', [today()->subDays(6)->toDateString(), $to])
            ->whereIn('poliklinik.jenis', ['umum', 'gigi'])
            ->where('kunjungan.status', '!=', 'batal')->where('kontrol_pending', false)
            ->selectRaw('DATE(kunjungan.tanggal) as date, poliklinik.jenis, COUNT(*) as total')
            ->groupByRaw('DATE(kunjungan.tanggal), poliklinik.jenis')->get()->groupBy('date');
        $days = collect(range(6, 0))->map(fn (int $offset): array => [
            'tanggal' => today()->subDays($offset)->toDateString(),
            'poli' => $clinicDaily->get(today()->subDays($offset)->toDateString(), collect())->pluck('total', 'jenis')->map(fn ($total) => (int) $total)->all(),
            'jumlah' => (int) ($daily[today()->subDays($offset)->toDateString()] ?? 0),
        ]);

        $isAdmin = auth()->user()->isAdmin();
        $todayVisits = (clone $visits)->whereDate('tanggal', $to);

        $adminStats = [];
        if ($isAdmin) {
            $controls = (clone $todayVisits)->whereNotNull('kontrol_asal_id')->where('status', '!=', 'batal');
            $month = (clone $visits)->whereBetween('tanggal', [$from, $to])->where('status', '!=', 'batal')->where('kontrol_pending', false);
            $adminStats = [
                'waitingToday' => (clone $todayVisits)->where('kontrol_pending', false)
                    ->where(fn ($query) => $query->whereIn('status', ['menunggu', 'screening'])
                        ->orWhere(fn ($query) => $query->where('status', 'pemeriksaan')
                            ->whereDoesntHave('pemeriksaan', fn ($exam) => $exam->whereNotNull('started_at'))))->count(),
                'completedToday' => (clone $todayVisits)->where('status', 'selesai')->count(),
                'controlsConfirmed' => (clone $controls)->where('kontrol_pending', false)->count(),
                'controlsPending' => (clone $controls)->where('kontrol_pending', true)->count(),
                'asnVisits' => (clone $month)->whereIn('kategori_peserta', Kepesertaan::persistedCategoryKeys('asn'))->where('hak_layanan_snapshot->status_kepegawaian', 'aktif')->count(),
                'referralsThisMonth' => SuratMedis::externalReferral()->whereBetween('tanggal', [$from, $to])
                    ->whereHas('kunjungan', fn ($query) => $query->where('status', '!=', 'batal')->when($clinicId !== null, fn ($visits) => $visits->where('poliklinik_id', $clinicId)))->distinct()->count('kunjungan_id'),
                'stockAlerts' => $clinicId !== null && $depoId === null ? 0 : Obat::forClinicType($clinic?->jenis)->withStockAlert($depoId)->count(),
            ];
        }

        return Inertia::render('dashboard/index', [
            'followUp' => [...app(VisitOverviewService::class)->summarize(clone $visits), 'href' => auth()->user()->isAnyAdmin()
                ? route('pelayanan.antrian')
                : route('laporan.kunjungan')],
            'stats' => [
                'totalPatients' => Pasien::query()->when($clinicId !== null, fn ($query) => $query->whereHas('kunjungan', fn ($visits) => $visits->where('poliklinik_id', $clinicId)))->count(),
                'visitsToday' => (clone $visits)->whereDate('tanggal', $to)->count(),
                'visitsThisMonth' => $isAdmin ? $month->count() : (clone $visits)->whereDate('tanggal', '>=', $from)->whereDate('tanggal', '<=', $to)->count(),
                'prescriptionsToday' => Farmasi::where('status', 'selesai')->when($clinicId !== null, fn ($query) => $query->whereHas('kunjungan', fn ($visit) => $visit->where('poliklinik_id', $clinicId)))->whereHas('items', fn ($query) => $query->where('jumlah_diberikan', '>', 0))->whereDate('dispensed_at', $to)->count(),
                ...$adminStats,
            ],
            'visitStatuses' => (clone $visits)->whereDate('tanggal', $to)->selectRaw('status, COUNT(*) as count')->groupBy('status')->pluck('count', 'status'),
            'visitsByDay' => $days,
            'canRegister' => auth()->user()->isAnyAdmin(),
            'isAdmin' => $isAdmin,
        ]);
    }
}
