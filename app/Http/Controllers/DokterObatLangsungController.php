<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicDocumentProfile;
use App\ClinicScopeResolver;
use App\DateRangeFilter;
use App\DirectMedicinePatientPresenter;
use App\DirectMedicineWorkflowService;
use App\DoctorAccessService;
use App\Exports\DoctorDirectMedicineExport;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PharmacyDirectReview;
use App\PatientAllergyHistory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class DokterObatLangsungController extends Controller
{
    public function index(Request $request, ClinicScopeResolver $clinics, DoctorAccessService $doctors, ClinicalAuditRecorder $audit): Response
    {
        $clinicId = $clinics->requireClinicId($request->user());
        $doctorId = $doctors->doctorId($request->user());
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:menunggu_verifikasi,siap_diserahkan,diserahkan,ditolak,dibatalkan'],
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:dari'],
        ]);
        $audit->record($request, 'doctor.direct_list_view', metadata: ['clinic_id' => $clinicId]);
        $base = FarmasiMandiri::query()->forClinic($clinicId);
        $directVisits = Kunjungan::query()->with(['pasien', 'layananPoli:id,kode,nama'])
            ->where('poliklinik_id', $clinicId)->where('dokter_id', $doctorId)
            ->where('status', 'pemeriksaan')->whereDate('tanggal', '<=', today())
            ->whereHas('layananPoli', fn (Builder $query) => $query->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))
            ->whereDoesntHave('pemeriksaan')
            ->orderBy('tanggal')->orderBy('created_at')->paginate(10, ['*'], 'visit_page')->withQueryString();
        $pending = (clone $base)->waitingVerification()->where(fn (Builder $query) => $query->whereNull('dokter_id')->orWhere('dokter_id', $doctorId));
        $records = (clone $base)
            ->when($filters['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
            ->when($filters['dari'] ?? null, fn (Builder $query, string $date) => $query->whereDate('created_at', '>=', $date))
            ->when($filters['sampai'] ?? null, fn (Builder $query, string $date) => $query->whereDate('created_at', '<=', $date))
            ->when($filters['search'] ?? null, fn (Builder $query, string $search) => $query->where(fn (Builder $matches) => $matches
                ->where('nomor', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patients) => $patients->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%"))
                ->orWhereHas('obat', fn (Builder $medicines) => $medicines->where('nama', 'like', "%{$search}%"))));
        $depoId = $clinics->depoId($request->user());
        $stock = $depoId ? Obat::query()->where('is_active', true)->where('jenis', 'obat')->forClinicType($clinics->clinic($request->user())?->jenis)
            ->withSum(['batches as usable_stock' => fn (Builder $query) => $query->usable()->forDepo($depoId)], 'stok')
            ->pluck('usable_stock', 'id') : collect();
        $allergies = [];
        $mapRecord = function (FarmasiMandiri $record) use ($stock, $request, $doctorId, &$allergies): array {
            return $this->record($record, $stock, $request->user()->id, $doctorId, $allergies);
        };
        $page = fn ($paginator): array => [
            'data' => $paginator->getCollection()->map($mapRecord)->values(),
            'currentPage' => $paginator->currentPage(), 'lastPage' => $paginator->lastPage(),
            'from' => $paginator->firstItem(), 'to' => $paginator->lastItem(), 'total' => $paginator->total(),
            'previousUrl' => $paginator->previousPageUrl(), 'nextUrl' => $paginator->nextPageUrl(),
        ];

        return Inertia::render('dokter/obat-langsung/index', [
            'directVisits' => [
                'data' => $directVisits->getCollection()->map(fn (Kunjungan $visit): array => [
                    'id' => $visit->id, 'number' => $visit->no_kunjungan,
                    'date' => $visit->tanggal?->format('d/m/Y'),
                    'patient' => $visit->pasien?->nama ?? 'Pasien tidak tersedia',
                    'medicalRecordNumber' => $visit->pasien?->no_rm ?? '—',
                    'service' => $visit->layananPoli?->nama ?? 'Layanan Obat Langsung',
                    'url' => route('dokter.obat-langsung.create', ['kunjungan_id' => $visit->id]),
                ])->values(),
                'currentPage' => $directVisits->currentPage(), 'lastPage' => $directVisits->lastPage(),
                'from' => $directVisits->firstItem(), 'to' => $directVisits->lastItem(),
                'previousUrl' => $directVisits->previousPageUrl(), 'nextUrl' => $directVisits->nextPageUrl(),
                'total' => $directVisits->total(),
            ],
            'stats' => [
                'waiting' => (clone $pending)->count(), 'ready' => (clone $base)->readyToDispense()->count(),
                'dispensedToday' => (clone $base)->dispensed()->whereDate('diserahkan_pada', today())->count(),
                'myRecommendations' => (clone $base)->where('initiated_by_role', FarmasiMandiri::INITIATED_BY_DOCTOR)->where('requested_by', $request->user()->id)->count(),
            ],
            'status' => $filters['status'] ?? '',
            'filters' => [
                'search' => $filters['search'] ?? '',
                'status' => $filters['status'] ?? '',
                'dari' => $filters['dari'] ?? '',
                'sampai' => $filters['sampai'] ?? '',
            ],
            'pendingRequests' => $page((clone $pending)->with(['pasien', 'obat', 'verifiedBy', 'petugas'])->latest('created_at')->paginate(10, ['*'], 'pending_page')->withQueryString()),
            'records' => $page($records->with(['pasien', 'obat', 'verifiedBy', 'petugas'])->latest('created_at')->paginate(10)->withQueryString()),
        ]);
    }

    public function create(Request $request, ClinicScopeResolver $clinics, DoctorAccessService $doctors, DirectMedicinePatientPresenter $presenter): Response|RedirectResponse
    {
        $doctors->doctorId($request->user());
        $clinic = $clinics->clinic($request->user());
        $depoId = $clinics->depoId($request->user());
        abort_unless($clinic, 403);
        $filters = $request->validate([
            'pasien_id' => ['nullable', 'integer', 'exists:pasien,id'],
            'kunjungan_id' => ['nullable', 'integer', 'exists:kunjungan,id'],
        ]);
        if (! isset($filters['kunjungan_id']) && isset($filters['pasien_id'])) {
            $activeVisit = Kunjungan::query()->where('pasien_id', $filters['pasien_id'])
                ->where('poliklinik_id', $clinic->id)->where('status', 'pemeriksaan')
                ->whereDoesntHave('pemeriksaan')
                ->whereHas('layananPoli', fn (Builder $service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))
                ->first();
            if ($activeVisit) {
                abort_unless((int) $activeVisit->dokter_id === $doctors->doctorId($request->user()), 403);

                return redirect()->route('dokter.obat-langsung.create', ['kunjungan_id' => $activeVisit->id]);
            }
        }
        $visit = isset($filters['kunjungan_id']) ? Kunjungan::query()->with(['pasien.kepesertaan', 'layananPoli:id,kode,nama'])->findOrFail($filters['kunjungan_id']) : null;
        if ($visit) {
            abort_unless($visit->isDirectMedicine() && (int) $visit->poliklinik_id === (int) $clinic->id
                && (int) $visit->dokter_id === $doctors->doctorId($request->user()), 403);
            abort_unless($visit->status === 'pemeriksaan' && ! $visit->tanggal?->isFuture()
                && ! $visit->pemeriksaan()->exists(), 409, 'Kunjungan tidak lagi menunggu asesmen obat langsung.');
            abort_if(isset($filters['pasien_id']) && (int) $filters['pasien_id'] !== (int) $visit->pasien_id, 403);
        }
        $selected = $visit?->pasien ?? (isset($filters['pasien_id']) ? Pasien::with('kepesertaan')->find($filters['pasien_id']) : null);
        $medicines = $depoId ? Obat::query()->where('is_active', true)->where('jenis', 'obat')->forClinicType($clinic->jenis)
            ->withSum(['batches as usable_stock' => fn (Builder $query) => $query->usable()->forDepo($depoId)], 'stok')
            ->orderBy('nama')->get() : collect();

        return Inertia::render('dokter/obat-langsung/form', [
            'breadcrumbs' => $visit ? [
                ['label' => 'Dokter', 'href' => route('dokter.dashboard')],
                ['label' => 'Obat langsung', 'href' => route('dokter.obat-langsung.index')],
                ['label' => 'Asesmen obat langsung'],
            ] : null,
            'visit' => $visit ? [
                'id' => $visit->id, 'number' => $visit->no_kunjungan,
                'date' => $visit->tanggal?->format('d/m/Y'),
                'service' => $visit->layananPoli?->nama,
                'allergies' => app(PatientAllergyHistory::class)->forPatient($visit->pasien)['riwayat_alergi'],
            ] : null,
            'selectedPatientId' => $selected?->id,
            'requestKey' => (string) Str::uuid(),
            'depoReady' => $depoId !== null,
            'initialPatient' => $selected ? $presenter->present($selected) : null,
            'searchUrls' => [
                'patients' => route('dokter.obat-langsung.patients.search'),
                'members' => route('dokter.obat-langsung.members.search'),
            ],
            'medicines' => $medicines->map(fn (Obat $medicine): array => ['id' => $medicine->id, 'name' => $medicine->nama, 'unit' => $medicine->satuan_kecil, 'quantityChoices' => $medicine->prescriptionQuantities(), 'code' => $medicine->kode, 'ingredients' => $medicine->kandungan, 'stock' => (float) $medicine->usable_stock]),
        ]);
    }

    public function store(Request $request, DirectMedicineWorkflowService $workflow, DoctorAccessService $doctors): RedirectResponse
    {
        $workflow->recommendByDoctor($request, $request->user(), $doctors->doctorId($request->user()), $request->all());

        return redirect()->route('dokter.obat-langsung.index')->with('success', 'Rekomendasi obat menunggu penyerahan apoteker.');
    }

    public function closeWithoutMedicine(Request $request, Kunjungan $kunjungan, DirectMedicineWorkflowService $workflow, DoctorAccessService $doctors): RedirectResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:10', 'max:2000']]);
        $workflow->closeWithoutMedicine($request, $kunjungan, $request->user(), $doctors->doctorId($request->user()), $data['reason']);

        return redirect()->route('dokter.obat-langsung.index')->with('success', 'Kunjungan ditutup tanpa rekomendasi obat. Alasan klinis tercatat.');
    }

    public function verify(Request $request, FarmasiMandiri $farmasiMandiri, DirectMedicineWorkflowService $workflow, DoctorAccessService $doctors): RedirectResponse
    {
        $workflow->verifyByDoctor($request, $farmasiMandiri, $request->user(), $doctors->doctorId($request->user()), $request->all());

        return redirect()->route('dokter.obat-langsung.index')->with('success', 'Verifikasi obat langsung tersimpan.');
    }

    public function cancel(Request $request, FarmasiMandiri $farmasiMandiri, DirectMedicineWorkflowService $workflow): RedirectResponse
    {
        $data = $request->validate(['rejection_reason' => ['required', 'string', 'min:5', 'max:2000']]);
        $workflow->cancel($request, $farmasiMandiri, $request->user(), $data['rejection_reason']);

        return redirect()->route('dokter.obat-langsung.index')->with('success', 'Rekomendasi obat dibatalkan.');
    }

    public function print(Request $request, FarmasiMandiri $farmasiMandiri, ClinicScopeResolver $clinics, ClinicalAuditRecorder $audit): Response
    {
        abort_unless((int) $farmasiMandiri->poliklinik_id === $clinics->requireClinicId($request->user())
            && $farmasiMandiri->status === FarmasiMandiri::STATUS_DISPENSED, 404);
        $farmasiMandiri->load(['pasien', 'obat', 'petugas', 'verifiedBy']);
        $review = PharmacyDirectReview::where('farmasi_mandiri_id', $farmasiMandiri->id)->first()?->data['review'] ?? [];
        $audit->record($request, 'doctor_direct.print', $farmasiMandiri->pasien_id, metadata: ['dispensing_id' => $farmasiMandiri->id]);

        return Inertia::render('farmasi/pemberian-obat/cetak', ['record' => [
            'number' => $farmasiMandiri->nomor, 'date' => $farmasiMandiri->diserahkan_pada->format('d/m/Y H:i'),
            'patient' => $farmasiMandiri->pasien->nama, 'medicalRecordNumber' => $farmasiMandiri->pasien->no_rm,
            'medicine' => $farmasiMandiri->obat->nama, 'quantity' => $farmasiMandiri->jumlah, 'unit' => $farmasiMandiri->obat->satuan_kecil,
            'instruction' => $farmasiMandiri->aturan_pakai, 'recipientName' => $review['recipient_name'] ?? $farmasiMandiri->pasien->nama,
            'recipientRelationship' => $review['recipient_relationship'] ?? 'Pasien sendiri', 'counselingNotes' => $review['counseling_notes'] ?? null,
            'pharmacist' => $farmasiMandiri->petugas?->name, 'source' => $farmasiMandiri->sourceLabel(),
            'doctor' => $farmasiMandiri->verifiedBy?->name ?? 'Catatan lama', 'verifiedAt' => $farmasiMandiri->verified_at?->format('d/m/Y H:i'),
            'doctorClinicalChecked' => $farmasiMandiri->doctor_clinical_checked, 'doctorCounselingGiven' => $farmasiMandiri->doctor_counseling_given,
        ], 'clinic' => app(ClinicDocumentProfile::class)->data(), 'backUrl' => match ($request->query('asal')) {
            'profil' => ! $farmasiMandiri->pasien->trashed()
                ? route('pelayanan.pasien.show', [$farmasiMandiri->pasien_id, 'bagian' => 'obat-langsung'])
                : route('dokter.obat-langsung.index'),
            'laporan' => route('dokter.laporan.obat-langsung'),
            default => route('dokter.obat-langsung.index'),
        }]);
    }

    public function report(Request $request, ClinicScopeResolver $clinics, DoctorAccessService $doctors, ClinicalAuditRecorder $audit): Response
    {
        $clinicId = $clinics->requireClinicId($request->user());
        $doctorId = $doctors->doctorId($request->user());
        $audit->record($request, 'doctor.direct_report_view', metadata: ['clinic_id' => $clinicId]);
        [$statsQuery, $period, $filters] = $this->reportQuery($request, $clinicId, $doctorId);
        $records = (clone $statsQuery)
            ->with(['pasien', 'obat', 'petugas', 'verifiedBy'])
            ->latest('verified_at')
            ->latest('id')
            ->paginate(10)
            ->withQueryString();

        return Inertia::render('dokter/obat-langsung/laporan', [
            'filters' => [
                'dari' => $period->from ?? '',
                'sampai' => $period->to ?? '',
                'search' => $filters['search'] ?? '',
                'status' => $filters['status'] ?? '',
            ],
            'stats' => [
                'total' => (clone $statsQuery)->count(),
                'dispensed' => (clone $statsQuery)->where('status', FarmasiMandiri::STATUS_DISPENSED)->count(),
                'patients' => (clone $statsQuery)->distinct('pasien_id')->count('pasien_id'),
                'items' => (clone $statsQuery)->distinct('obat_id')->count('obat_id'),
            ],
            'rows' => [
                'data' => $records->getCollection()->map(fn (FarmasiMandiri $record): array => [
                    'id' => $record->id,
                    'date' => ($record->verified_at ?? $record->created_at)?->format('d/m/Y H:i') ?? '—',
                    'number' => $record->nomor,
                    'patient' => $record->pasien?->nama ?? 'Pasien tidak tersedia',
                    'medicalRecordNumber' => $record->pasien?->no_rm ?? '—',
                    'medicine' => $record->obat?->nama ?? 'Obat tidak tersedia',
                    'quantity' => $record->jumlah,
                    'unit' => $record->obat?->satuan_kecil ?? '',
                    'instruction' => $record->aturan_pakai,
                    'source' => $record->sourceLabel(),
                    'status' => $record->status,
                    'pharmacist' => $record->petugas?->name,
                    'printUrl' => $record->status === FarmasiMandiri::STATUS_DISPENSED
                        ? route('dokter.obat-langsung.print', [$record, 'asal' => 'laporan'])
                        : null,
                ])->values(),
                'currentPage' => $records->currentPage(),
                'lastPage' => $records->lastPage(),
                'from' => $records->firstItem(),
                'to' => $records->lastItem(),
                'total' => $records->total(),
                'previousUrl' => $records->previousPageUrl(),
                'nextUrl' => $records->nextPageUrl(),
            ],
            'exportUrl' => route('dokter.laporan.obat-langsung.export', [
                'dari' => $period->from,
                'sampai' => $period->to,
                'search' => $filters['search'] ?? '',
                'status' => $filters['status'] ?? '',
            ]),
        ]);
    }

    public function exportReport(Request $request, ClinicScopeResolver $clinics, DoctorAccessService $doctors, ClinicalAuditRecorder $audit): BinaryFileResponse
    {
        $clinicId = $clinics->requireClinicId($request->user());
        $doctorId = $doctors->doctorId($request->user());
        [$query, $period] = $this->reportQuery($request, $clinicId, $doctorId);
        $audit->record($request, 'doctor.obat_langsung.report_export', metadata: [
            'doctor_id' => $doctorId,
            'from' => $period->from,
            'to' => $period->to,
        ]);

        return Excel::download(
            new DoctorDirectMedicineExport($query),
            'laporan-obat-langsung-dokter-'.today()->format('Y-m-d').'.xlsx'
        );
    }

    /** @return array{0: Builder, 1: DateRangeFilter, 2: array<string, mixed>} */
    private function reportQuery(Request $request, int $clinicId, int $doctorId): array
    {
        $period = DateRangeFilter::fromRequest($request);
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:siap_diserahkan,diserahkan,ditolak,dibatalkan'],
        ]);
        $userId = $request->user()->id;

        $query = FarmasiMandiri::query()
            ->forClinic($clinicId)
            ->where(fn (Builder $q) => $q->where('dokter_id', $doctorId)->orWhere('verified_by', $userId))
            ->where('status', '!=', FarmasiMandiri::STATUS_WAITING_VERIFICATION)
            ->when($filters['status'] ?? null, fn (Builder $q, string $status) => $q->where('status', $status))
            ->when($period->from, fn (Builder $q, string $from) => $q->where(fn (Builder $dates) => $dates
                ->where(fn (Builder $v) => $v->whereNotNull('verified_at')->whereDate('verified_at', '>=', $from))
                ->orWhere(fn (Builder $c) => $c->whereNull('verified_at')->whereDate('created_at', '>=', $from))))
            ->when($period->to, fn (Builder $q, string $to) => $q->where(fn (Builder $dates) => $dates
                ->where(fn (Builder $v) => $v->whereNotNull('verified_at')->whereDate('verified_at', '<=', $to))
                ->orWhere(fn (Builder $c) => $c->whereNull('verified_at')->whereDate('created_at', '<=', $to))))
            ->when($filters['search'] ?? null, fn (Builder $q, string $search) => $q->where(fn (Builder $matches) => $matches
                ->where('nomor', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patients) => $patients->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%"))
                ->orWhereHas('obat', fn (Builder $medicines) => $medicines->where('nama', 'like', "%{$search}%"))));

        return [$query, $period, $filters];
    }

    private function record(FarmasiMandiri $record, $stock, int $userId, int $doctorId, array &$allergies): array
    {
        $canVerify = $record->status === FarmasiMandiri::STATUS_WAITING_VERIFICATION
            && ($record->dokter_id === null || (int) $record->dokter_id === $doctorId);
        if ($canVerify && $record->pasien && ! array_key_exists($record->pasien_id, $allergies)) {
            $allergies[$record->pasien_id] = app(PatientAllergyHistory::class)->forPatient($record->pasien)['riwayat_alergi'];
        }

        return [
            'id' => $record->id, 'number' => $record->nomor, 'status' => $record->status,
            'date' => ($record->diserahkan_pada ?? $record->created_at)->format('d/m/Y H:i'), 'patient' => $record->pasien?->nama,
            'medicalRecordNumber' => $record->pasien?->no_rm,
            'allergies' => $canVerify ? ($allergies[$record->pasien_id] ?? null) : null,
            'medicine' => $record->obat?->nama, 'quantity' => $record->jumlah, 'unit' => $record->obat?->satuan_kecil,
            'instruction' => $record->aturan_pakai, 'stock' => (float) ($stock[$record->obat_id] ?? 0),
            'pharmacistNotes' => $record->catatan, 'doctor' => $record->verifiedBy?->name,
            'source' => $record->sourceLabel(),
            'adjustedFrom' => $record->adjusted_from, 'rejectionReason' => $record->rejection_reason,
            'verifyUrl' => $canVerify ? route('dokter.obat-langsung.verify', $record) : null,
            'cancelUrl' => $record->status === FarmasiMandiri::STATUS_READY_TO_DISPENSE && $record->initiated_by_role === FarmasiMandiri::INITIATED_BY_DOCTOR && (int) $record->requested_by === $userId ? route('dokter.obat-langsung.cancel', $record) : null,
            'printUrl' => $record->status === FarmasiMandiri::STATUS_DISPENSED ? route('dokter.obat-langsung.print', $record) : null,
        ];
    }
}
