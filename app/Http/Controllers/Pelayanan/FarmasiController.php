<?php

namespace App\Http\Controllers\Pelayanan;

use App\AdminPharmacyAssistance;
use App\ClinicalAuditRecorder;
use App\ClinicalSafetyService;
use App\ClinicDocumentProfile;
use App\Exports\FarmasiDispensingExport;
use App\Exports\FarmasiResepLuarExport;
use App\Exports\SelectedColumnsExport;
use App\FarmasiClinicResolver;
use App\Http\Controllers\Controller;
use App\Models\Farmasi;
use App\Models\FarmasiItem;
use App\Models\FarmasiResepLuar;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ResepObat;
use App\Models\StokMutasi;
use App\PatientAllergyHistory;
use App\PersediaanRecorder;
use App\PharmacyClinicalReviewService;
use App\ProcedureConsentService;
use App\VisitQueryService;
use App\VisitSchedulingService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;

class FarmasiController extends Controller
{
    public function __construct(private VisitSchedulingService $scheduling) {}

    public function index(Request $request, VisitQueryService $visits): Response
    {
        $poli = $this->resolvedClinicType($request);
        $filters = $visits->filters($request);
        $pharmacyVisits = fn (Builder $query): Builder => $query
            ->where(fn (Builder $visits) => $visits->whereDoesntHave('layananPoli', fn (Builder $services) => $services->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))->orWhereHas('pemeriksaan'))
            ->where(fn (Builder $visits) => $visits->where('status', 'farmasi')->orWhereHas('farmasi', fn (Builder $records) => $records->where('status', 'selesai')));
        $pharmacyStatus = $request->validate(['status_farmasi' => ['nullable', 'in:menunggu,diproses,selesai']])['status_farmasi'] ?? null;
        $history = $this->searchPrescriptions($visits, $filters)->forClinicType($poli);
        $kunjungan = $pharmacyVisits($history)
            ->when($pharmacyStatus === 'menunggu', fn (Builder $query) => $query->whereDoesntHave('farmasi', fn (Builder $records) => $records->whereIn('status', ['diproses', 'selesai'])))
            ->when(in_array($pharmacyStatus, ['diproses', 'selesai'], true), fn (Builder $query) => $query->whereHas('farmasi', fn (Builder $records) => $records->where('status', $pharmacyStatus)))
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'farmasi', 'resep.resepObat'])
            ->latest('tanggal')->latest('id')
            ->paginate(10)
            ->withQueryString();
        $clinicVisits = $visits->filtered(array_intersect_key($filters, ['poliklinik_id' => true]))->forClinicType($poli);
        $activeVisits = (clone $clinicVisits)->where('status', 'farmasi')
            ->where(fn (Builder $visits) => $visits->whereDoesntHave('layananPoli', fn (Builder $services) => $services->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))->orWhereHas('pemeriksaan'))
            ->whereDoesntHave('farmasi', fn (Builder $records) => $records->where('status', 'selesai'));
        $todayActive = (clone $activeVisits)->whereDate('tanggal', '<=', today());
        $todayVisits = (clone $todayActive)->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'farmasi', 'resep.resepObat'])
            ->orderBy('created_at')->orderBy('id')->paginate(10, ['*'], 'today_page')->withQueryString();
        $mapVisit = fn (Kunjungan $visit): array => [
            'id' => $visit->id,
            'prescriptionNumber' => $visit->resep?->no_resep,
            'date' => $visit->tanggal?->format('d/m/Y'),
            'patient' => $visit->pasien?->nama ?? 'Belum diisi',
            'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
            'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $visit->layananPoli?->nama ?? 'Belum diisi', 'serviceCode' => $visit->layananPoli?->kode,
            'doctor' => $visit->dokter?->nama,
            'itemCount' => $visit->resep?->resepObat->count() ?? 0,
            'pharmacyStatus' => $visit->farmasi?->status ?? 'menunggu',
        ];

        return Inertia::render('pelayanan/farmasi/index', [
            'clinicType' => $poli,
            'pharmacyStatus' => $pharmacyStatus ?? '',
            'stats' => [
                'today' => $pharmacyVisits((clone $clinicVisits)->whereDate('tanggal', today()))->count(),
                'waiting' => (clone $todayActive)->whereDoesntHave('farmasi', fn (Builder $records) => $records->where('status', 'diproses'))->count(),
                'processing' => (clone $todayActive)->whereHas('farmasi', fn (Builder $records) => $records->where('status', 'diproses'))->count(),
                'completed' => Farmasi::query()->whereIn('kunjungan_id', (clone $clinicVisits)->select('id'))
                    ->where('status', 'selesai')->whereDate('dispensed_at', today())->count(),
            ],
            'todayVisits' => [
                'data' => $todayVisits->getCollection()->map($mapVisit)->values(),
                'currentPage' => $todayVisits->currentPage(), 'lastPage' => $todayVisits->lastPage(),
                'from' => $todayVisits->firstItem(), 'to' => $todayVisits->lastItem(), 'total' => $todayVisits->total(),
                'previousUrl' => $todayVisits->previousPageUrl(), 'nextUrl' => $todayVisits->nextPageUrl(),
            ],
            'visits' => [
                'data' => $kunjungan->getCollection()->map($mapVisit)->values(),
                'currentPage' => $kunjungan->currentPage(),
                'lastPage' => $kunjungan->lastPage(),
                'from' => $kunjungan->firstItem(),
                'to' => $kunjungan->lastItem(),
                'total' => $kunjungan->total(),
                'previousUrl' => $kunjungan->previousPageUrl(),
                'nextUrl' => $kunjungan->nextPageUrl(),
            ],
            'date' => $filters['tanggal'] ?? '',
            'search' => $request->string('search')->toString(),
        ]);
    }

    private function searchPrescriptions(VisitQueryService $visits, array $filters): Builder
    {
        $search = $filters['search'] ?? null;
        unset($filters['search']);

        return $visits->filtered($filters)->when(filled($search), fn (Builder $query) => $query->where(fn (Builder $matches) => $matches
            ->where('no_kunjungan', 'like', "%{$search}%")
            ->orWhereHas('pasien', fn (Builder $patients) => $patients->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%"))
            ->orWhereHas('resep', fn (Builder $records) => $records->where('no_resep', 'like', "%{$search}%"))));
    }

    public function externalPrescriptions(Request $request, VisitQueryService $visits): Response
    {
        $poli = $this->resolvedClinicType($request);
        $filters = $visits->filters($request);
        $query = fn (Builder $builder): Builder => $builder
            ->whereHas('pemeriksaan', fn (Builder $exam) => $exam->whereNotNull('signed_at'))
            ->whereHas('resep.resepObat', fn (Builder $items) => $items->where(fn (Builder $item) => $item
                ->where('is_resep_luar', true)->orWhereHas('farmasiResepLuar')));
        $records = $query($this->searchPrescriptions($visits, $filters)->forClinicType($poli))
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'resep.resepObat.farmasiResepLuar'])
            ->latest('tanggal')->latest('id')->paginate(10)->withQueryString();
        $clinicRecords = $query($visits->filtered(array_intersect_key($filters, ['poliklinik_id' => true]))->forClinicType($poli));
        $todayRecords = (clone $clinicRecords)->whereDate('tanggal', today())
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'resep.resepObat.farmasiResepLuar'])
            ->orderBy('created_at')->orderBy('id')->paginate(10, ['*'], 'today_page')->withQueryString();
        $mapRecord = fn (Kunjungan $visit): array => [
            'id' => $visit->id,
            'date' => $visit->tanggal?->format('d/m/Y') ?? 'Belum diisi',
            'number' => $visit->resep?->no_resep ?? 'Belum diisi',
            'visitNumber' => $visit->no_kunjungan,
            'patient' => $visit->pasien?->nama ?? 'Belum diisi',
            'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
            'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $visit->layananPoli?->nama ?? 'Belum diisi', 'serviceCode' => $visit->layananPoli?->kode,
            'doctor' => $visit->dokter?->nama ?? 'Belum diisi',
            'itemCount' => $visit->resep?->resepObat->filter(fn (ResepObat $item): bool => $item->is_resep_luar || $item->farmasiResepLuar !== null)->count() ?? 0,
            'printUrl' => route('farmasi.resep-luar.cetak', $visit),
        ];
        $page = fn ($paginator): array => [
            'data' => $paginator->getCollection()->map($mapRecord)->values(),
            'currentPage' => $paginator->currentPage(), 'lastPage' => $paginator->lastPage(),
            'from' => $paginator->firstItem(), 'to' => $paginator->lastItem(), 'total' => $paginator->total(),
            'previousUrl' => $paginator->previousPageUrl(), 'nextUrl' => $paginator->nextPageUrl(),
        ];

        return Inertia::render('farmasi/resep-luar', [
            'clinicType' => $poli,
            'stats' => [
                'today' => $todayRecords->total(),
                'all' => $clinicRecords->count(),
            ],
            'filters' => ['search' => $filters['search'] ?? '', 'tanggal' => $filters['tanggal'] ?? ''],
            'todayRecords' => $page($todayRecords),
            'records' => $page($records),
        ]);
    }

    public function externalReport(Request $request): Response
    {
        $filtered = $this->reportFilters($request);
        $query = $this->externalReportQuery($filtered);
        $rows = (clone $query)->with(['obat', 'resep.kunjungan.pasien', 'resep.kunjungan.poliklinik', 'farmasiResepLuar.petugas'])
            ->latest('id')->paginate(10)->withQueryString();

        return Inertia::render('farmasi/laporan-resep-luar', [
            'filters' => ['dari' => $filtered['dari'] ?? '', 'sampai' => $filtered['sampai'] ?? '', 'search' => $filtered['search'] ?? '', 'poli' => $filtered['poli'] ?? ''],
            'personal' => $filtered['account_id'] !== null,
            'stats' => [
                'items' => (clone $query)->count(),
                'prescriptions' => (clone $query)->distinct('resep_id')->count('resep_id'),
                'redirected' => (clone $query)->whereHas('farmasiResepLuar')->count(),
            ],
            'rows' => [
                'data' => $rows->getCollection()->map(fn (ResepObat $item): array => [
                    'id' => $item->id,
                    'date' => $item->resep?->kunjungan?->tanggal?->format('d/m/Y') ?? 'Belum diisi',
                    'prescription' => $item->resep?->no_resep ?? 'Belum diisi',
                    'patient' => $item->resep?->kunjungan?->pasien?->nama ?? 'Belum diisi',
                    'medicalRecordNumber' => $item->resep?->kunjungan?->pasien?->no_rm ?? 'Belum diisi',
                    'clinic' => $item->resep?->kunjungan?->poliklinik?->nama ?? 'Belum diisi',
                    'medicine' => $item->nama_obat ?? $item->obat?->nama ?? 'Belum diisi',
                    'quantity' => (float) $item->jumlah, 'unit' => $item->satuan,
                    'source' => $item->farmasiResepLuar ? 'Dialihkan farmasi' : 'Diresepkan dokter',
                    'printUrl' => route('farmasi.resep-luar.cetak', $item->resep->kunjungan).'?asal=laporan',
                ])->values(),
                'currentPage' => $rows->currentPage(), 'lastPage' => $rows->lastPage(),
                'from' => $rows->firstItem(), 'to' => $rows->lastItem(), 'total' => $rows->total(),
                'previousUrl' => $rows->previousPageUrl(), 'nextUrl' => $rows->nextPageUrl(),
            ],
            'exportUrl' => route('farmasi.laporan.resep-luar.export', array_diff_key($filtered, ['account_id' => true, 'scoped_poli' => true])),
            'exportColumns' => SelectedColumnsExport::options((new FarmasiResepLuarExport($query))->headings()),
        ]);
    }

    public function exportExternalReport(Request $request)
    {
        $filters = $this->reportFilters($request);

        $report = new FarmasiResepLuarExport($this->externalReportQuery($filters));
        $columns = SelectedColumnsExport::indexesFromRequest($request, $report->headings());

        return Excel::download($columns === null ? $report : new SelectedColumnsExport($report, $columns), 'laporan-resep-luar-'.today()->format('Y-m-d').'.xlsx');
    }

    private function externalReportQuery(array $filters): Builder
    {
        return ResepObat::query()
            ->where(fn (Builder $items) => $items->where('is_resep_luar', true)->orWhereHas('farmasiResepLuar'))
            ->when(
                $filters['account_id'] && empty($filters['scoped_poli']),
                fn (Builder $items) => $items->where(fn (Builder $match) => $match
                    ->where('is_resep_luar', true)
                    ->orWhereHas('farmasiResepLuar', fn (Builder $records) => $records->where('petugas_id', $filters['account_id'])))
            )
            ->whereHas('resep.kunjungan', fn (Builder $visits) => $visits->forClinicType($filters['poli'] ?? null)
                ->whereHas('pemeriksaan', fn (Builder $exam) => $exam->whereNotNull('signed_at'))
                ->when($filters['dari'] ?? null, fn (Builder $records, string $date) => $records->whereDate('tanggal', '>=', $date))
                ->when($filters['sampai'] ?? null, fn (Builder $records, string $date) => $records->whereDate('tanggal', '<=', $date)))
            ->when($filters['search'] ?? null, fn (Builder $items, string $search) => $items->where(fn (Builder $matches) => $matches
                ->where('nama_obat', 'like', "%{$search}%")
                ->orWhereHas('resep', fn (Builder $prescriptions) => $prescriptions->where('no_resep', 'like', "%{$search}%")
                    ->orWhereHas('kunjungan.pasien', fn (Builder $patients) => $patients->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))));
    }

    public function report(Request $request): Response
    {
        $filtered = $this->reportFilters($request);
        $records = $this->dispensingReportQuery($filtered)
            ->with(['kunjungan.pasien', 'kunjungan.poliklinik', 'items.obat', 'dispensingPharmacist'])
            ->latest('dispensed_at')->latest('id')->paginate(10)->withQueryString();
        $total = $this->dispensingReportQuery($filtered);
        $stats = [
            'total' => (clone $total)->count(),
            'patients' => Kunjungan::query()->whereHas('farmasi', fn (Builder $query) => $this->applyDispensingReportFilters($query, $filtered))
                ->distinct()->count('pasien_id'),
            'items' => FarmasiItem::query()->whereHas('farmasi', fn (Builder $query) => $this->applyDispensingReportFilters($query, $filtered))->count(),
        ];

        return Inertia::render('farmasi/laporan-penyerahan', [
            'filters' => ['dari' => $filtered['dari'] ?? '', 'sampai' => $filtered['sampai'] ?? '', 'search' => $filtered['search'] ?? '', 'poli' => $filtered['poli'] ?? ''],
            'personal' => $filtered['account_id'] !== null,
            'stats' => $stats,
            'rows' => [
                'data' => $records->getCollection()->map(fn (Farmasi $record): array => [
                    'date' => $record->dispensed_at?->format('d/m/Y H:i') ?? 'Belum dicatat',
                    'number' => $record->kunjungan?->no_kunjungan ?? 'Belum diisi',
                    'patient' => $record->kunjungan?->pasien?->nama ?? 'Belum diisi',
                    'medicalRecordNumber' => $record->kunjungan?->pasien?->no_rm ?? 'Belum diisi',
                    'clinic' => $record->kunjungan?->poliklinik?->nama ?? 'Belum diisi',
                    'medicine' => $record->items->map(fn ($item) => $item->obat?->nama)->filter()->unique()->values()->implode(', ') ?: 'Tidak ada item yang diserahkan',
                    'quantity' => $record->items->count(),
                    'pharmacist' => $record->dispensingPharmacist?->name ?? 'Belum dicatat',
                    'detailUrl' => $record->kunjungan ? route('farmasi.pasien.kunjungan', $record->kunjungan).'?asal=laporan' : route('pelayanan.farmasi.index'),
                ])->values(),
                'currentPage' => $records->currentPage(), 'lastPage' => $records->lastPage(), 'from' => $records->firstItem(), 'to' => $records->lastItem(),
                'total' => $records->total(), 'previousUrl' => $records->previousPageUrl(), 'nextUrl' => $records->nextPageUrl(),
            ],
            'exportUrl' => route('farmasi.laporan.export', array_diff_key($filtered, ['account_id' => true, 'scoped_poli' => true])),
            'exportColumns' => SelectedColumnsExport::options((new FarmasiDispensingExport($total))->headings()),
        ]);
    }

    public function exportReport(Request $request)
    {
        $filters = $this->reportFilters($request);

        $report = new FarmasiDispensingExport($this->dispensingReportQuery($filters));
        $columns = SelectedColumnsExport::indexesFromRequest($request, $report->headings());

        return Excel::download($columns === null ? $report : new SelectedColumnsExport($report, $columns), 'laporan-penyerahan-obat-'.today()->format('Y-m-d').'.xlsx');
    }

    private function dispensingReportQuery(array $filters): Builder
    {
        return $this->applyDispensingReportFilters(Farmasi::query(), $filters);
    }

    private function applyDispensingReportFilters(Builder $query, array $filters): Builder
    {
        return $query->where('status', 'selesai')->whereNotNull('dispensed_at')
            ->when($filters['account_id'], fn (Builder $records, int $id) => $records->where('dispensed_by', $id))
            ->when($filters['poli'] ?? null, fn (Builder $records, string $poli) => $records
                ->whereHas('kunjungan', fn (Builder $visits) => $visits->forClinicType($poli)))
            ->when($filters['dari'] ?? null, fn (Builder $records, string $date) => $records->whereDate('dispensed_at', '>=', $date))
            ->when($filters['sampai'] ?? null, fn (Builder $records, string $date) => $records->whereDate('dispensed_at', '<=', $date))
            ->when($filters['search'] ?? null, fn (Builder $records, string $search) => $records->whereHas('kunjungan', fn (Builder $visit) => $visit
                ->where('no_kunjungan', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patient) => $patient->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%"))
                ->orWhereHas('farmasi.items.obat', fn (Builder $medicines) => $medicines->where('nama', 'like', "%{$search}%"))));
    }

    private function reportFilters(Request $request): array
    {
        $filters = $request->validate([
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:dari'],
            'search' => ['nullable', 'string', 'max:100'],
            'poli' => ['nullable', 'in:umum,gigi'],
        ]);

        if (! filled($filters['dari'] ?? null) && ! filled($filters['sampai'] ?? null)) {
            $filters['dari'] = today()->startOfMonth()->toDateString();
            $filters['sampai'] = today()->toDateString();
        }

        $resolver = app(FarmasiClinicResolver::class);
        $assignedClinicId = $resolver->scopedClinicIdOrFail($request->user());
        $assignedPoliType = $assignedClinicId !== null ? $resolver->clinicType($request->user()) : null;
        if ($assignedPoliType !== null) {
            $filters['poli'] = $assignedPoliType;
        }

        return [
            ...$filters,
            'scoped_poli' => $assignedPoliType,
            'account_id' => $request->user()->isAdmin() ? null : $request->user()->id,
        ];
    }

    private function resolvedClinicType(Request $request): ?string
    {
        $resolver = app(FarmasiClinicResolver::class);
        if ($resolver->scopedClinicIdOrFail($request->user()) !== null) {
            return $resolver->clinicType($request->user());
        }

        return $request->validate(['poli' => ['nullable', 'in:umum,gigi']])['poli'] ?? null;
    }

    public function show(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $audit, PatientAllergyHistory $allergies): Response
    {
        abort_if($kunjungan->isDirectMedicine() && ! $kunjungan->pemeriksaan()->exists(), 404);
        app(FarmasiClinicResolver::class)->authorizeVisit($request->user(), $kunjungan);
        abort_unless($kunjungan->status === 'farmasi' || $kunjungan->farmasi()->where('status', 'selesai')->exists(), 404);
        $this->scheduling->ensureServiceDate($kunjungan);
        $kunjungan->load([
            'pasien', 'screening', 'pemeriksaan', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter',
            'resep.resepObat.obat.batches',
            'resep.resepObat.farmasiResepLuar',
            'farmasi.items.obat', 'farmasi.items.resepObat',
        ]);
        $visitDepoId = $kunjungan->poliklinik?->depo_obat_id;

        $audit->record($request, 'pharmacy.view', $kunjungan->pasien_id, $kunjungan->id);
        $movements = StokMutasi::with(['batch', 'actor', 'obat'])->where('referensi_type', 'Farmasi')->where('referensi_id', $kunjungan->farmasi?->id ?? 0)->get();
        $reviewService = app(PharmacyClinicalReviewService::class);
        $latestReview = $reviewService->latest($kunjungan);
        $sourceHash = $reviewService->hash($kunjungan);
        $deliveredRecipient = $latestReview?->decision === 'delivered' && is_array($latestReview->data['recipient'] ?? null)
            ? $latestReview->data['recipient']
            : null;
        $unifiedNotes = $kunjungan->farmasi
            ? ($kunjungan->farmasi->counseling_notes ?? $kunjungan->farmasi->catatan ?? ($deliveredRecipient['counseling_notes'] ?? null))
            : null;
        $pharmacistStaff = Nakes::query()
            ->where('user_id', $request->user()->id)
            ->first()
            ?? Nakes::query()
                ->where('is_active', true)
                ->whereIn('jabatan', ['apoteker', 'farmasi', 'apotek'])
                ->whereNotNull('no_sip')
                ->orderByRaw("case when jabatan = 'apoteker' then 0 else 1 end")
                ->first();

        return Inertia::render('pelayanan/farmasi/show', [
            'adminAssistance' => $request->user()->isAdmin(),
            'clinicProfile' => app(ClinicDocumentProfile::class)->data(),
            'pharmacist' => [
                'name' => $pharmacistStaff?->nama ?? $request->user()->name,
                'sipa' => $pharmacistStaff?->no_sip,
            ],
            'visit' => [
                'id' => $kunjungan->id,
                'number' => $kunjungan->no_kunjungan,
                'serviceName' => $kunjungan->layananPoli?->nama ?? 'Belum diisi', 'serviceCode' => $kunjungan->layananPoli?->kode,
                'status' => $kunjungan->status,
                'examinationSigned' => $kunjungan->pemeriksaan?->signed_at !== null,
                'prescriptionNumber' => $kunjungan->resep?->no_resep,
                'patient' => [
                    'id' => $kunjungan->pasien->id,
                    'name' => $kunjungan->pasien->nama,
                    'defaultRecipient' => [
                        'name' => filled($kunjungan->pasien->nama_wali) ? $kunjungan->pasien->nama_wali : $kunjungan->pasien->nama,
                        'relationship' => filled($kunjungan->pasien->nama_wali) ? 'Wali pasien' : 'Pasien sendiri',
                    ],
                    'medicalRecordNumber' => $kunjungan->pasien->no_rm,
                    'birthDate' => $kunjungan->pasien->tanggal_lahir?->format('d/m/Y'),
                    'gender' => $kunjungan->pasien->jenis_kelamin,
                    'age' => $kunjungan->pasien->tanggal_lahir ? (int) $kunjungan->pasien->tanggal_lahir->age : null,
                    'allergies' => $allergies->forVisit($kunjungan)['riwayat_alergi'],
                    'screeningAllergies' => $kunjungan->screening?->riwayat_alergi,
                    'examinationAllergies' => $allergies->examination($kunjungan->pemeriksaan),
                    'maternal' => app(ClinicalSafetyService::class)->maternalSummary($kunjungan->screening, $kunjungan->pasien),
                    'weight' => $kunjungan->screening?->berat_badan !== null ? (float) $kunjungan->screening->berat_badan : null,
                    'weightRecordedAt' => $kunjungan->screening?->submitted_at?->format('d/m/Y H:i'),
                    'weightSource' => $kunjungan->screening?->berat_badan !== null ? 'Pengkajian perawat pada kunjungan ini' : null,
                ],
                'doctor' => $kunjungan->dokter?->nama,
                'doctorSip' => $kunjungan->dokter?->no_sip,
                'reviewSummary' => $latestReview ? [
                    'decision' => $latestReview->decision,
                    'at' => $latestReview->recorded_at?->format('d/m/Y H:i'),
                    'isCurrent' => hash_equals($latestReview->source_hash, $sourceHash),
                ] : null,
                'pharmacy' => $kunjungan->farmasi ? [
                    'status' => $kunjungan->farmasi->status,
                    'notes' => $unifiedNotes,
                    'counselingNotes' => $unifiedNotes,
                    'recipientName' => $kunjungan->farmasi->recipient_name ?? ($deliveredRecipient['recipient_name'] ?? null),
                    'recipientRelationship' => $kunjungan->farmasi->recipient_relationship ?? ($deliveredRecipient['recipient_relationship'] ?? null),
                    'recipientVerified' => (bool) ($kunjungan->farmasi->recipient_verified || ! empty($deliveredRecipient['recipient_verified'])),
                    'counselingCompleted' => (bool) ($kunjungan->farmasi->counseling_completed || ! empty($deliveredRecipient['counseling_completed'])),
                    'items' => $kunjungan->farmasi->items->map(fn ($item) => [
                        'prescriptionItemId' => $item->resep_obat_id,
                        'medicineId' => $item->obat_id,
                        'dispensedQuantity' => (float) $item->jumlah_diberikan,
                        'instructions' => $item->aturan_pakai,
                        'notes' => $item->catatan,
                    ])->values(),
                ] : null,
                'allocations' => $movements->map(fn (StokMutasi $movement): array => [
                    'medicine' => $movement->obat?->nama, 'batch' => $movement->batch?->nomor_batch,
                    'expiry' => $movement->batch?->expired_at?->format('d/m/Y'), 'quantity' => (float) $movement->jumlah,
                    'actor' => $movement->actor?->name, 'at' => $movement->created_at?->format('d/m/Y H:i'),
                ]),
                'prescriptionItems' => $kunjungan->resep?->resepObat->map(function (ResepObat $item) use ($kunjungan, $movements, $visitDepoId): array {
                    $pharmacyItem = $kunjungan->farmasi?->items->firstWhere('resep_obat_id', $item->id);
                    $usableBatches = $item->obat?->batches->filter(fn ($batch): bool => $batch->status === 'tersedia' && $batch->stok > 0 && $batch->expired_at?->gt(today()) && ($visitDepoId === null || (int) $batch->depo_id === (int) $visitDepoId));
                    $earliestExpiry = $usableBatches?->sortBy('expired_at')->first()?->expired_at;
                    $allocatedExpiry = $movements->firstWhere('obat_id', $item->obat_id)?->batch?->expired_at;
                    $nearExpiry = $earliestExpiry && $earliestExpiry->lte(today()->addDays(30)) ? $earliestExpiry->format('d/m/Y') : null;
                    $route = mb_strtolower(trim((string) ($item->rute_pemberian ?: $item->obat?->rute_default ?: 'oral')));
                    $nameLower = mb_strtolower((string) $item->nama_obat);
                    $isExternalRoute = in_array($route, ['topikal', 'tetes', 'inhalasi', 'rektal', 'vaginal', 'kumur', 'obat_luar'], true)
                        || preg_match('/\b(salep|krim|cream|gel|tetes|gargle|kumur|spray|inhaler|suppositoria|ovula|lotion|betadine)\b/u', $nameLower) === 1;

                    return [
                        'id' => $item->id,
                        'medicineId' => $item->obat_id,
                        'name' => $item->nama_obat,
                        'type' => $item->jenis,
                        'route' => $route,
                        'labelColor' => $isExternalRoute ? 'biru' : 'putih',
                        'expiryDate' => ($allocatedExpiry ?? $earliestExpiry)?->format('d/m/Y'),
                        'isHighAlert' => (bool) $item->obat?->is_high_alert,
                        'isLasa' => (bool) $item->obat?->is_lasa,
                        'nearExpiryDate' => $nearExpiry,
                        'allergyOverrideReason' => $item->allergy_override_reason,
                        'allergyMatchedTerm' => $item->allergy_matched_term,
                        'requestedQuantity' => (float) $item->jumlah,
                        'dispensedQuantity' => $pharmacyItem?->jumlah_diberikan !== null
                            ? (float) $pharmacyItem->jumlah_diberikan
                            : ($item->is_resep_luar || in_array($kunjungan->farmasi?->status, ['diproses', 'selesai'], true) ? 0 : (float) $item->jumlah),
                        'unit' => $item->satuan,
                        'instructions' => $pharmacyItem?->aturan_pakai ?? $item->aturan_pakai,
                        'external' => $item->is_resep_luar || $item->farmasiResepLuar !== null,
                        'externalByPharmacy' => $item->farmasiResepLuar !== null,
                        'externalActionUrl' => route('pelayanan.farmasi.resep-luar', [$kunjungan, $item]),
                        'externalPrintUrl' => route('farmasi.resep-luar.cetak', $kunjungan).'?asal=penyerahan',
                        'reserved' => $item->stok_dikurangi,
                        'stock' => (float) ($usableBatches?->sum('stok') ?? 0),
                        'stockUnit' => $item->obat?->satuan_kecil,
                    ];
                })->values() ?? collect(),
            ],
            'today' => today()->format('d/m/Y'),
            'appName' => config('app.name'),
        ]);
    }

    public function store(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        abort_if($kunjungan->isDirectMedicine() && ! $kunjungan->pemeriksaan()->exists(), 404);
        $assistance = app(AdminPharmacyAssistance::class)->context($request);
        abort_unless($kunjungan->status === 'farmasi', 422, 'Kunjungan tidak berada pada tahap farmasi.');

        $data = $this->validateDispensingData($request, $kunjungan);

        DB::transaction(function () use ($data, $kunjungan, $request, $assistance): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            abort_unless($lockedVisit->status === 'farmasi', 422, 'Kunjungan tidak berada pada tahap farmasi.');
            $this->scheduling->ensureServiceDate($lockedVisit);
            app(AdminPharmacyAssistance::class)->authorizeVisit($request, $lockedVisit);

            $farmasi = Farmasi::where('kunjungan_id', $kunjungan->id)->lockForUpdate()->first();
            abort_if($farmasi?->status === 'selesai', 422, 'Dispensing sudah selesai dan tidak dapat diubah.');
            $farmasi ??= Farmasi::create([
                'kunjungan_id' => $kunjungan->id,
                'resep_id' => $kunjungan->resep?->id,
                'status' => 'diproses',
            ]);

            $this->replaceDispensingItems($farmasi, $data);

            app(ClinicalAuditRecorder::class)->record($request, 'pharmacy.draft_saved', $kunjungan->pasien_id, $kunjungan->id, $assistance);
            $farmasi->update([
                'status' => 'diproses',
                'prepared_at' => $farmasi->prepared_at ?? now(),
                ...$this->handoverDraftAttributes($farmasi, $data),
            ]);
        });

        return back()->with('success', 'Catatan penyerahan obat berhasil disimpan.');
    }

    public function markExternal(Request $request, Kunjungan $kunjungan, ResepObat $resepObat, ClinicalAuditRecorder $audit): RedirectResponse
    {
        $assistance = app(AdminPharmacyAssistance::class)->context($request);
        DB::transaction(function () use ($request, $kunjungan, $resepObat, $audit, $assistance): void {
            $visit = Kunjungan::query()->whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            abort_unless($visit->status === 'farmasi' && $visit->pemeriksaan?->signed_at !== null, 422);
            $this->scheduling->ensureServiceDate($visit);
            app(AdminPharmacyAssistance::class)->authorizeVisit($request, $visit);
            $item = ResepObat::query()->whereKey($resepObat->id)->lockForUpdate()->firstOrFail();
            abort_unless($visit->resep?->id === $item->resep_id && ! $item->is_resep_luar && $item->obat_id !== null, 422);
            abort_if($item->farmasiResepLuar()->exists() || $item->stok_dikurangi, 422);
            abort_if(Farmasi::query()->where('kunjungan_id', $visit->id)->where('status', 'selesai')->exists(), 422);
            abort_if(FarmasiItem::query()->where('resep_obat_id', $item->id)->where('jumlah_diberikan', '>', 0)->exists(), 422);
            Obat::query()->whereKey($item->obat_id)->lockForUpdate()->firstOrFail();
            $available = (float) $item->obat->batches()->usable()->forDepo($visit->poliklinik?->depo_obat_id)->sum('stok');
            if ($available > 0) {
                throw ValidationException::withMessages(['resep_luar' => 'Resep luar tersedia ketika stok layak pakai obat ini kosong.']);
            }

            FarmasiResepLuar::create(['resep_obat_id' => $item->id, 'petugas_id' => $request->user()->id]);
            $audit->record($request, 'pharmacy.external_prescription', $visit->pasien_id, $visit->id, ['prescription_item_id' => $item->id, ...$assistance]);
        });

        return back()->with('success', 'Obat dicatat untuk ditebus di luar klinik. Resep luar siap dicetak.');
    }

    public function selesai(Request $request, Kunjungan $kunjungan, PersediaanRecorder $inventory, ClinicalAuditRecorder $audit): RedirectResponse
    {
        abort_if($kunjungan->isDirectMedicine() && ! $kunjungan->pemeriksaan()->exists(), 404);
        $assistance = app(AdminPharmacyAssistance::class)->context($request);
        $data = $request->exists('items') ? $this->validateDispensingData($request, $kunjungan) : null;

        $result = DB::transaction(function () use ($kunjungan, $request, $inventory, $audit, $data, $assistance): string {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $farmasi = Farmasi::where('kunjungan_id', $kunjungan->id)->lockForUpdate()->first();

            if (! $farmasi && $data === null) {
                return 'missing';
            }

            if ($farmasi?->status === 'selesai') {
                return 'already';
            }

            abort_unless($lockedVisit->status === 'farmasi', 422, 'Kunjungan tidak berada pada tahap farmasi.');
            app(ProcedureConsentService::class)->ensureNoPendingSignature($lockedVisit);
            $this->scheduling->ensureServiceDate($lockedVisit);
            app(AdminPharmacyAssistance::class)->authorizeVisit($request, $lockedVisit);

            $lockedVisit->loadMissing('resep');
            $farmasi ??= Farmasi::create([
                'kunjungan_id' => $lockedVisit->id,
                'resep_id' => $lockedVisit->resep?->id,
                'status' => 'diproses',
            ]);

            if ($data !== null) {
                $this->replaceDispensingItems($farmasi, $data);
                $farmasi->update([
                    'status' => 'diproses',
                    ...$this->handoverDraftAttributes($farmasi, $data),
                ]);
            } elseif ($request->hasAny(['recipient_name', 'recipient_relationship', 'recipient_verified', 'counseling_completed', 'counseling_notes', 'catatan'])) {
                $handoverOnly = $this->validateHandoverDraftFields($request);
                $mergedNotes = $this->mergeUnifiedNotes(
                    $handoverOnly['counseling_notes'],
                    $handoverOnly['has_catatan'] ? $handoverOnly['catatan'] : $farmasi->catatan,
                );
                $farmasi->update([
                    'recipient_name' => $handoverOnly['has_recipient_name'] ? $handoverOnly['recipient_name'] : $farmasi->recipient_name,
                    'recipient_relationship' => $handoverOnly['has_recipient_relationship'] ? $handoverOnly['recipient_relationship'] : $farmasi->recipient_relationship,
                    'recipient_verified' => $handoverOnly['has_recipient_verified'] ? $handoverOnly['recipient_verified'] : (bool) $farmasi->recipient_verified,
                    'counseling_completed' => $handoverOnly['has_counseling_completed'] ? $handoverOnly['counseling_completed'] : (bool) $farmasi->counseling_completed,
                    'counseling_notes' => $mergedNotes,
                    'catatan' => $mergedNotes,
                ]);
            }

            $farmasi->load(['items.obat', 'items.resepObat.farmasiResepLuar']);
            $lockedVisit->loadMissing('resep.resepObat.farmasiResepLuar');

            foreach ($farmasi->items as $item) {
                if (floor((float) $item->jumlah_diberikan) !== (float) $item->jumlah_diberikan) {
                    throw ValidationException::withMessages([
                        'items' => 'Jumlah obat dari stok klinik harus berupa bilangan bulat.',
                    ]);
                }
            }

            foreach ($farmasi->items as $item) {
                if ($item->resep_obat_id || ! $item->obat_id) {
                    continue;
                }

                $matchingItems = $lockedVisit->resep?->resepObat->where('obat_id', $item->obat_id) ?? collect();
                if ($matchingItems->count() > 1) {
                    throw ValidationException::withMessages([
                        'items' => 'Item resep tidak jelas untuk obat '.$item->obat?->nama.'. Pilih item resep secara langsung.',
                    ]);
                }

                if ($matchingItems->count() === 1) {
                    $matchingItem = $matchingItems->first();
                    $item->update(['resep_obat_id' => $matchingItem->id]);
                    $item->setRelation('resepObat', $matchingItem);
                }
            }

            foreach ($lockedVisit->resep?->resepObat ?? collect() as $prescriptionItem) {
                $dispensed = (float) $farmasi->items->where('resep_obat_id', $prescriptionItem->id)->sum('jumlah_diberikan');
                if (! $prescriptionItem->is_resep_luar && ! $prescriptionItem->farmasiResepLuar && $dispensed < (float) $prescriptionItem->jumlah && blank($farmasi->catatan)) {
                    throw ValidationException::withMessages(['catatan' => 'Catat alasan dan tindak lanjut untuk resep yang belum diserahkan seluruhnya.']);
                }
            }

            $processedPrescriptionItemIds = [];
            foreach ($farmasi->items as $item) {
                $prescriptionItem = $item->resepObat;
                if (! $prescriptionItem
                    || (int) $prescriptionItem->resep_id !== (int) $lockedVisit->resep?->id
                    || $prescriptionItem->is_resep_luar || $prescriptionItem->farmasiResepLuar
                    || (int) $prescriptionItem->obat_id !== (int) $item->obat_id
                    || (float) $item->jumlah_diberikan > (float) $prescriptionItem->jumlah
                    || in_array($prescriptionItem->id, $processedPrescriptionItemIds, true)) {
                    throw ValidationException::withMessages([
                        'items' => 'Data dispensing tidak sesuai dengan resep kunjungan. Periksa kembali item obat.',
                    ]);
                }

                $processedPrescriptionItemIds[] = $prescriptionItem->id;
            }

            if ($lockedVisit->resep?->resepObat->contains('stok_dikurangi', true)) {
                throw ValidationException::withMessages(['items' => 'Reservasi lama harus direkonsiliasi sebelum penyerahan obat.']);
            }
            app(PharmacyClinicalReviewService::class)->recordHandover($request, $lockedVisit);
            foreach ($farmasi->items->sortBy('obat_id') as $item) {
                $inventory->issue((int) $item->obat_id, (float) $item->jumlah_diberikan, $request->user(), $lockedVisit, 'Farmasi', $farmasi->id, $item->id);
            }

            $audit->record($request, 'pharmacy.dispensed', $lockedVisit->pasien_id, $lockedVisit->id, $assistance);
            $farmasi->update(['status' => 'selesai', 'dispensed_by' => $request->user()->id, 'dispensed_at' => now()]);
            $lockedVisit->resep?->update(['status' => 'selesai']);
            $lockedVisit->update(['status' => 'selesai']);

            return 'complete';
        });

        if ($result === 'missing') {
            return back()->with('error', 'Data farmasi tidak ditemukan.');
        }

        if ($result === 'already') {
            return redirect()->route('pelayanan.farmasi.index')
                ->with('success', 'Dispensing kunjungan ini sudah selesai.');
        }

        return redirect()->route('pelayanan.farmasi.index')
            ->with('success', 'Obat telah diserahkan dan kunjungan selesai.');
    }

    /**
     * @return array<string, mixed>
     */
    private function validateDispensingData(Request $request, Kunjungan $kunjungan): array
    {
        $data = $request->validate([
            'items' => ['present', 'array'],
            'items.*.resep_obat_id' => ['nullable', 'integer', 'distinct'],
            'items.*.obat_id' => ['nullable', 'integer', 'exists:obat,id'],
            'items.*.jumlah_diberikan' => ['required', 'integer', 'min:0'],
            'items.*.aturan_pakai' => ['nullable', 'string'],
            'items.*.catatan' => ['nullable', 'string'],
            'catatan' => ['nullable', 'string', 'max:2000'],
            'counseling_notes' => ['nullable', 'string', 'max:2000'],
            'recipient_name' => ['nullable', 'string', 'max:200'],
            'recipient_relationship' => ['nullable', 'string', 'max:200'],
            'recipient_verified' => ['sometimes', 'boolean'],
            'counseling_completed' => ['sometimes', 'boolean'],
        ]);

        foreach ($data['items'] as $index => $item) {
            $data['items'][$index]['aturan_pakai'] = filled($item['aturan_pakai'] ?? null)
                ? trim($item['aturan_pakai'])
                : null;
            $data['items'][$index]['catatan'] = filled($item['catatan'] ?? null)
                ? trim($item['catatan'])
                : null;
        }
        $handover = $this->validateHandoverDraftFields($request);
        $unifiedNotes = $this->mergeUnifiedNotes($handover['counseling_notes'], $handover['catatan']);
        $data = [
            ...$data,
            ...$handover,
            'catatan' => $unifiedNotes,
            'counseling_notes' => $unifiedNotes,
        ];

        $kunjungan->loadMissing('resep.resepObat.farmasiResepLuar');
        $prescriptionItems = $kunjungan->resep?->resepObat ?? collect();
        $submittedPrescriptionItemIds = [];

        foreach ($data['items'] as $index => $item) {
            $resepObat = ! empty($item['resep_obat_id'])
                ? $prescriptionItems->firstWhere('id', (int) $item['resep_obat_id'])
                : null;

            if (! $resepObat && empty($item['resep_obat_id']) && ! empty($item['obat_id'])) {
                $matchingItems = $prescriptionItems->where('obat_id', (int) $item['obat_id']);
                if ($matchingItems->count() > 1) {
                    throw ValidationException::withMessages([
                        "items.$index.resep_obat_id" => 'Pilih item resep untuk obat ini secara langsung.',
                    ]);
                }

                $resepObat = $matchingItems->first();
                if ($resepObat) {
                    $data['items'][$index]['resep_obat_id'] = $resepObat->id;
                }
            }

            if (! empty($item['resep_obat_id']) && ! $resepObat) {
                throw ValidationException::withMessages([
                    "items.$index.resep_obat_id" => 'Item resep tidak termasuk dalam kunjungan ini.',
                ]);
            }

            if (! $resepObat && (float) $item['jumlah_diberikan'] > 0) {
                throw ValidationException::withMessages([
                    "items.$index.resep_obat_id" => 'Obat yang diberikan harus berasal dari resep kunjungan ini.',
                ]);
            }

            if ($resepObat && in_array($resepObat->id, $submittedPrescriptionItemIds, true)) {
                throw ValidationException::withMessages([
                    "items.$index.resep_obat_id" => 'Item resep tidak boleh dicatat dua kali.',
                ]);
            }

            if ($resepObat) {
                $submittedPrescriptionItemIds[] = $resepObat->id;
            }

            if (($resepObat?->is_resep_luar || $resepObat?->farmasiResepLuar) && (float) $item['jumlah_diberikan'] > 0) {
                throw ValidationException::withMessages([
                    "items.$index.jumlah_diberikan" => 'Resep luar harus ditebus di apotek luar klinik.',
                ]);
            }

            if ($resepObat && (float) $item['jumlah_diberikan'] > (float) $resepObat->jumlah) {
                throw ValidationException::withMessages([
                    "items.$index.jumlah_diberikan" => 'Jumlah diberikan tidak boleh melebihi jumlah resep.',
                ]);
            }

            if ($resepObat && (float) $item['jumlah_diberikan'] > 0 && $resepObat->obat_id !== (int) ($item['obat_id'] ?? 0)) {
                throw ValidationException::withMessages([
                    "items.$index.obat_id" => 'Obat yang diberikan harus sesuai dengan item resep.',
                ]);
            }

            if ($item['jumlah_diberikan'] > 0) {
                $obat = ! empty($item['obat_id']) ? Obat::find($item['obat_id']) : null;
                $usable = $obat ? (float) $obat->batches()->usable()->forDepo($kunjungan->poliklinik?->depo_obat_id)->sum('stok') : 0;

                if (! $obat || ! $obat->is_active || $usable < $item['jumlah_diberikan']) {
                    $obatName = $obat?->nama ?? 'Obat tidak ditemukan';

                    throw ValidationException::withMessages([
                        'items' => "Stok obat {$obatName} tidak cukup. Stok tersedia: {$usable}, diminta: {$item['jumlah_diberikan']}",
                    ]);
                }
            }
        }

        return $data;
    }

    /** @param array{items: array<int, array{resep_obat_id: int|null, obat_id: int|null, jumlah_diberikan: int, aturan_pakai: string|null, catatan: string|null}>, catatan: string|null} $data */
    private function replaceDispensingItems(Farmasi $farmasi, array $data): void
    {
        $farmasi->items()->update(['voided_at' => now(), 'voided_by' => request()->user()->id, 'void_reason' => 'Diganti dengan revisi draf penyerahan obat']);

        foreach ($data['items'] as $item) {
            if ((float) $item['jumlah_diberikan'] <= 0 || empty($item['obat_id'])) {
                continue;
            }

            $farmasi->items()->create([
                'resep_obat_id' => $item['resep_obat_id'] ?? null,
                'obat_id' => $item['obat_id'],
                'jumlah_diberikan' => $item['jumlah_diberikan'],
                'aturan_pakai' => $item['aturan_pakai'],
                'catatan' => $item['catatan'],
            ]);
        }
    }

    /**
     * @return array{
     *     recipient_name: string|null,
     *     recipient_relationship: string|null,
     *     recipient_verified: bool,
     *     counseling_completed: bool,
     *     counseling_notes: string|null,
     *     catatan: string|null,
     *     has_recipient_name: bool,
     *     has_recipient_relationship: bool,
     *     has_recipient_verified: bool,
     *     has_counseling_completed: bool,
     *     has_notes: bool,
     *     has_catatan: bool
     * }
     */
    private function validateHandoverDraftFields(Request $request): array
    {
        $validated = $request->validate([
            'recipient_name' => ['nullable', 'string', 'max:200'],
            'recipient_relationship' => ['nullable', 'string', 'max:200'],
            'recipient_verified' => ['sometimes', 'boolean'],
            'counseling_completed' => ['sometimes', 'boolean'],
            'counseling_notes' => ['nullable', 'string', 'max:2000'],
            'catatan' => ['nullable', 'string', 'max:2000'],
        ]);

        return [
            'recipient_name' => filled($validated['recipient_name'] ?? null) ? trim($validated['recipient_name']) : null,
            'recipient_relationship' => filled($validated['recipient_relationship'] ?? null) ? trim($validated['recipient_relationship']) : null,
            'recipient_verified' => $request->boolean('recipient_verified'),
            'counseling_completed' => $request->boolean('counseling_completed'),
            'counseling_notes' => filled($validated['counseling_notes'] ?? null) ? trim($validated['counseling_notes']) : null,
            'catatan' => filled($validated['catatan'] ?? null) ? trim($validated['catatan']) : null,
            'has_recipient_name' => $request->exists('recipient_name'),
            'has_recipient_relationship' => $request->exists('recipient_relationship'),
            'has_recipient_verified' => $request->exists('recipient_verified'),
            'has_counseling_completed' => $request->exists('counseling_completed'),
            'has_notes' => $request->hasAny(['counseling_notes', 'catatan']),
            'has_catatan' => $request->exists('catatan'),
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function handoverDraftAttributes(Farmasi $farmasi, array $data): array
    {
        $notes = $data['has_notes']
            ? $data['counseling_notes']
            : ($farmasi->counseling_notes ?? $farmasi->catatan);

        return [
            'recipient_name' => $data['has_recipient_name'] ? $data['recipient_name'] : $farmasi->recipient_name,
            'recipient_relationship' => $data['has_recipient_relationship'] ? $data['recipient_relationship'] : $farmasi->recipient_relationship,
            'recipient_verified' => $data['has_recipient_verified'] ? (bool) $data['recipient_verified'] : (bool) $farmasi->recipient_verified,
            'counseling_completed' => $data['has_counseling_completed'] ? (bool) $data['counseling_completed'] : (bool) $farmasi->counseling_completed,
            'counseling_notes' => $notes,
            'catatan' => $notes,
        ];
    }

    private function mergeUnifiedNotes(?string $counselingNotes, ?string $additionalNotes): ?string
    {
        if ($counselingNotes !== null && $additionalNotes !== null && $counselingNotes !== $additionalNotes) {
            return $counselingNotes."\n".$additionalNotes;
        }

        return $counselingNotes ?? $additionalNotes;
    }
}
