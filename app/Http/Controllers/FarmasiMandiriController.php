<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicDocumentProfile;
use App\DirectMedicinePatientPresenter;
use App\DirectMedicineWorkflowService;
use App\Exports\FarmasiMandiriExport;
use App\Exports\SelectedColumnsExport;
use App\FarmasiClinicResolver;
use App\Models\Farmasi;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PharmacyDirectReview;
use App\Models\ResepObat;
use App\PatientAllergyHistory;
use App\PharmacyStaffAccess;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;

class FarmasiMandiriController extends Controller
{
    public function index(Request $request, FarmasiClinicResolver $pharmacyClinics, ClinicalAuditRecorder $audit): Response
    {
        $clinicId = $pharmacyClinics->clinicId($request->user());
        $canManageDirectMedicine = app(PharmacyStaffAccess::class)->current($request->user())?->qualification === 'apoteker';
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:menunggu_verifikasi,siap_diserahkan,diserahkan,ditolak,dibatalkan'],
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:dari'],
        ]);
        $scopedBase = FarmasiMandiri::query()->forClinic($clinicId);
        $records = $this->reportQuery($filters, false)->forClinic($clinicId)->with(['pasien', 'obat', 'petugas', 'verifiedBy'])
            ->when($filters['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
            ->latest('created_at')->latest('id')->paginate(10)->withQueryString();
        $readyRecords = (clone $scopedBase)->readyToDispense()->with(['pasien', 'obat', 'verifiedBy'])
            ->latest('verified_at')->paginate(10, ['*'], 'ready_page')->withQueryString();
        $waitingRecords = (clone $scopedBase)->waitingVerification()->with(['pasien', 'obat'])
            ->latest('created_at')->paginate(10, ['*'], 'waiting_page')->withQueryString();
        $audit->record($request, 'pharmacy.direct_list_view', metadata: ['clinic_id' => $clinicId]);
        $mapRecord = fn (FarmasiMandiri $record): array => [
            'id' => $record->id, 'status' => $record->status,
            'source' => $record->sourceLabel(),
            'doctor' => $record->verifiedBy?->name,
            'adjustedFrom' => $record->adjusted_from, 'rejectionReason' => $record->rejection_reason,
            'number' => $record->nomor,
            'date' => ($record->diserahkan_pada ?? $record->created_at)->format('d/m/Y H:i'),
            'patient' => $record->pasien->nama,
            'medicalRecordNumber' => $record->pasien->no_rm,
            'medicine' => $record->obat->nama,
            'quantity' => $record->jumlah,
            'unit' => $record->obat->satuan_kecil,
            'instruction' => $record->aturan_pakai,
            'pharmacist' => $record->petugas?->name,
            'printUrl' => $record->status === FarmasiMandiri::STATUS_DISPENSED ? route('farmasi.pemberian-obat.cetak', $record) : null,
            'handoverUrl' => $canManageDirectMedicine && $record->status === FarmasiMandiri::STATUS_READY_TO_DISPENSE ? route('farmasi.pemberian-obat.handover.form', $record) : null,
            'cancelUrl' => $canManageDirectMedicine && in_array($record->status, [FarmasiMandiri::STATUS_WAITING_VERIFICATION, FarmasiMandiri::STATUS_READY_TO_DISPENSE], true) ? route('farmasi.pemberian-obat.cancel', $record) : null,
        ];
        $page = fn ($paginator): array => [
            'data' => $paginator->getCollection()->map($mapRecord)->values(),
            'currentPage' => $paginator->currentPage(), 'lastPage' => $paginator->lastPage(),
            'from' => $paginator->firstItem(), 'to' => $paginator->lastItem(), 'total' => $paginator->total(),
            'previousUrl' => $paginator->previousPageUrl(), 'nextUrl' => $paginator->nextPageUrl(),
        ];

        return Inertia::render('farmasi/pemberian-obat/index', [
            'canManageDirectMedicine' => $canManageDirectMedicine,
            'stats' => [
                'ready' => (clone $scopedBase)->readyToDispense()->count(),
                'waiting' => (clone $scopedBase)->waitingVerification()->count(),
                'todayDispensed' => (clone $scopedBase)->dispensed()->whereDate('diserahkan_pada', today())->count(),
                'allDispensed' => (clone $scopedBase)->dispensed()->count(),
            ],
            'search' => $filters['search'] ?? '',
            'filters' => [
                'search' => $filters['search'] ?? '',
                'status' => $filters['status'] ?? '',
                'dari' => $filters['dari'] ?? '',
                'sampai' => $filters['sampai'] ?? '',
            ],
            'readyRecords' => $page($readyRecords),
            'waitingRecords' => $page($waitingRecords),
            'historyRecords' => $page($records),
        ]);
    }

    public function create(Request $request, FarmasiClinicResolver $pharmacyClinics, DirectMedicinePatientPresenter $presenter): Response
    {
        abort_unless(app(PharmacyStaffAccess::class)->current($request->user())?->qualification === 'apoteker', 403);
        $clinicId = $pharmacyClinics->clinicId($request->user());
        $depoId = $clinicId !== null ? $pharmacyClinics->depoId($request->user()) : null;
        $filters = $request->validate(['pasien_id' => ['nullable', 'integer', 'exists:pasien,id']]);
        $selected = isset($filters['pasien_id']) ? Pasien::with('kepesertaan')->find($filters['pasien_id']) : null;
        $medicines = Obat::query()->where('is_active', true)->where('jenis', 'obat')
            ->forClinicType($pharmacyClinics->clinicType($request->user()))
            ->withSum(['batches as usable_stock' => fn (Builder $query) => $query->usable()->forDepo($depoId)], 'stok')
            ->orderBy('nama')->get();
        $doctors = Nakes::query()->where('jabatan', 'dokter')->where('is_active', true)
            ->where('poliklinik_id', $clinicId)
            ->whereHas('user', fn (Builder $query) => $query->where('role', 'dokter')->where('is_active', true))
            ->orderBy('nama')->get(['id', 'nama']);

        return Inertia::render('farmasi/pemberian-obat/form', [
            'requestKey' => (string) Str::uuid(),
            'initialPatient' => $selected ? $presenter->present($selected) : null,
            'searchUrls' => ['patients' => route('farmasi.pemberian-obat.patients.search'), 'members' => route('farmasi.pemberian-obat.members.search')],
            'medicines' => $medicines->map(fn (Obat $medicine): array => ['id' => $medicine->id, 'name' => $medicine->nama, 'unit' => $medicine->satuan_kecil, 'quantityChoices' => $medicine->prescriptionQuantities(), 'code' => $medicine->kode, 'ingredients' => $medicine->kandungan, 'stock' => (float) $medicine->usable_stock]),
            'doctors' => $doctors->map(fn (Nakes $doctor): array => ['id' => $doctor->id, 'name' => $doctor->nama]),
        ]);
    }

    public function store(Request $request, DirectMedicineWorkflowService $workflow): RedirectResponse
    {
        $workflow->requestByPharmacist($request, $request->user(), $request->all());

        return redirect()->route('farmasi.pemberian-obat.index')->with('success', 'Permintaan obat menunggu verifikasi dokter.');
    }

    public function handoverForm(Request $request, FarmasiMandiri $farmasiMandiri, FarmasiClinicResolver $pharmacyClinics, ClinicalAuditRecorder $audit): Response
    {
        abort_unless(app(PharmacyStaffAccess::class)->current($request->user())?->qualification === 'apoteker', 403);
        $this->authorizeDirectRecord($request, $farmasiMandiri, $pharmacyClinics);
        abort_unless($farmasiMandiri->status === FarmasiMandiri::STATUS_READY_TO_DISPENSE
            && $farmasiMandiri->doctor_clinical_checked && $farmasiMandiri->doctor_counseling_given
            && $farmasiMandiri->verified_by !== null, 404);
        $farmasiMandiri->load(['pasien', 'obat', 'verifiedBy']);
        $audit->record($request, 'pharmacy.direct_handover_view', $farmasiMandiri->pasien_id,
            metadata: ['record_id' => $farmasiMandiri->id, 'clinic_id' => $farmasiMandiri->poliklinik_id]);

        return Inertia::render('farmasi/pemberian-obat/serahkan', ['record' => [
            'id' => $farmasiMandiri->id, 'number' => $farmasiMandiri->nomor,
            'patient' => $farmasiMandiri->pasien->nama, 'medicalRecordNumber' => $farmasiMandiri->pasien->no_rm,
            'allergies' => app(PatientAllergyHistory::class)->forPatient($farmasiMandiri->pasien)['riwayat_alergi'],
            'medicine' => $farmasiMandiri->obat->nama, 'quantity' => $farmasiMandiri->jumlah,
            'unit' => $farmasiMandiri->obat->satuan_kecil, 'instruction' => $farmasiMandiri->aturan_pakai,
            'source' => $farmasiMandiri->sourceLabel(),
            'doctor' => $farmasiMandiri->verifiedBy->name,
            'verifiedAt' => $farmasiMandiri->verified_at?->format('d/m/Y H:i'),
            'doctorClinicalChecked' => $farmasiMandiri->doctor_clinical_checked,
            'doctorCounselingGiven' => $farmasiMandiri->doctor_counseling_given,
            'doctorNotes' => $farmasiMandiri->doctor_notes,
            'adjustedFrom' => $farmasiMandiri->adjusted_from,
        ]]);
    }

    public function handover(Request $request, FarmasiMandiri $farmasiMandiri, DirectMedicineWorkflowService $workflow): RedirectResponse
    {
        $record = $workflow->handoverByPharmacist($request, $farmasiMandiri, $request->user(), $request->all());

        return redirect()->route('farmasi.pemberian-obat.index')->with('success', 'Obat telah diserahkan dan stok diperbarui. Bukti pemberian dapat dicetak dari daftar.');
    }

    public function cancel(Request $request, FarmasiMandiri $farmasiMandiri, DirectMedicineWorkflowService $workflow): RedirectResponse
    {
        $data = $request->validate(['rejection_reason' => ['required', 'string', 'min:5', 'max:2000']]);
        $workflow->cancel($request, $farmasiMandiri, $request->user(), $data['rejection_reason']);

        return redirect()->route('farmasi.pemberian-obat.index')->with('success', 'Permintaan obat dibatalkan.');
    }

    public function print(Request $request, FarmasiMandiri $farmasiMandiri, ClinicalAuditRecorder $audit, FarmasiClinicResolver $pharmacyClinics): Response
    {
        $this->authorizeDirectRecord($request, $farmasiMandiri, $pharmacyClinics);
        abort_unless($farmasiMandiri->status === FarmasiMandiri::STATUS_DISPENSED, 404);
        $farmasiMandiri->load(['pasien', 'obat', 'petugas', 'verifiedBy']);
        $reviewData = PharmacyDirectReview::query()->where('farmasi_mandiri_id', $farmasiMandiri->id)->first()?->data ?? [];
        $review = $reviewData['review'] ?? [];
        $audit->record($request, 'pharmacy_direct.print', $farmasiMandiri->pasien_id, metadata: ['dispensing_id' => $farmasiMandiri->id]);

        return Inertia::render('farmasi/pemberian-obat/cetak', ['record' => [
            'number' => $farmasiMandiri->nomor, 'date' => $farmasiMandiri->diserahkan_pada->format('d/m/Y H:i'),
            'patient' => $farmasiMandiri->pasien->nama, 'medicalRecordNumber' => $farmasiMandiri->pasien->no_rm,
            'medicine' => $farmasiMandiri->obat->nama, 'quantity' => $farmasiMandiri->jumlah, 'unit' => $farmasiMandiri->obat->satuan_kecil,
            'instruction' => $farmasiMandiri->aturan_pakai,
            'recipientName' => $review['recipient_name'] ?? $farmasiMandiri->pasien->nama,
            'recipientRelationship' => $review['recipient_relationship'] ?? 'Pasien sendiri',
            'counselingNotes' => $review['counseling_notes'] ?? null,
            'pharmacist' => $farmasiMandiri->petugas->name,
            'source' => $farmasiMandiri->sourceLabel(),
            'doctor' => $farmasiMandiri->verifiedBy?->name ?? 'Catatan lama',
            'verifiedAt' => $farmasiMandiri->verified_at?->format('d/m/Y H:i'),
            'doctorClinicalChecked' => $farmasiMandiri->doctor_clinical_checked,
            'doctorCounselingGiven' => $farmasiMandiri->doctor_counseling_given,
        ], 'clinic' => app(ClinicDocumentProfile::class)->data(), 'backUrl' => match ($request->query('asal')) {
            'profil' => ! $farmasiMandiri->pasien->trashed()
                ? route('pelayanan.pasien.show', [$farmasiMandiri->pasien_id, 'bagian' => 'obat-langsung'])
                : route('farmasi.pemberian-obat.index'),
            'laporan' => route('farmasi.laporan.pemberian-langsung'),
            default => route('farmasi.pemberian-obat.index'),
        }]);
    }

    public function patients(Request $request, FarmasiClinicResolver $pharmacyClinics): Response
    {
        $assignedClinicId = $pharmacyClinics->clinicId($request->user());
        $assignedPoliType = $pharmacyClinics->clinicType($request->user());
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'poli' => ['nullable', 'in:umum,gigi'],
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:dari'],
        ]);
        $poli = $assignedPoliType;
        $completed = Farmasi::query()->where('status', 'selesai')
            ->whereHas('kunjungan', fn (Builder $query) => $query->where('poliklinik_id', $assignedClinicId));
        $visits = Kunjungan::query()->where('poliklinik_id', $assignedClinicId)->whereHas('farmasi', fn (Builder $query) => $query->where('status', 'selesai'))
            ->with(['pasien', 'poliklinik', 'farmasi'])
            ->when($filters['dari'] ?? null, fn (Builder $query, string $date) => $query->whereDate('tanggal', '>=', $date))
            ->when($filters['sampai'] ?? null, fn (Builder $query, string $date) => $query->whereDate('tanggal', '<=', $date))
            ->when($filters['search'] ?? null, fn (Builder $query, string $search) => $query->whereHas('pasien', fn (Builder $patients) => $patients
                ->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))
            ->latest('tanggal')->latest('id')->paginate(10)->withQueryString();
        $directQuery = FarmasiMandiri::query()->dispensed()->forClinic($assignedClinicId);
        $directPaginator = (clone $directQuery)->with(['pasien', 'obat', 'verifiedBy'])
            ->when($filters['dari'] ?? null, fn (Builder $query, string $date) => $query->whereDate('diserahkan_pada', '>=', $date))
            ->when($filters['sampai'] ?? null, fn (Builder $query, string $date) => $query->whereDate('diserahkan_pada', '<=', $date))
            ->when($filters['search'] ?? null, fn (Builder $query, string $search) => $query->whereHas('pasien', fn (Builder $patients) => $patients
                ->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))
            ->latest('diserahkan_pada')
            ->paginate(10, ['*'], 'direct_page')
            ->withQueryString();

        return Inertia::render('farmasi/pasien', [
            'search' => $filters['search'] ?? '',
            'filters' => [
                'search' => $filters['search'] ?? '',
                'dari' => $filters['dari'] ?? '',
                'sampai' => $filters['sampai'] ?? '',
            ],
            'clinicType' => $poli,
            'stats' => [
                'prescriptionsToday' => (clone $completed)->whereDate('dispensed_at', today())->count(),
                'directToday' => (clone $directQuery)->whereDate('diserahkan_pada', today())->count(),
                'allPrescriptions' => $completed->count(),
            ],
            'directRecords' => $directPaginator->getCollection()->map(fn (FarmasiMandiri $record): array => [
                'number' => $record->nomor, 'date' => $record->diserahkan_pada->format('d/m/Y H:i'),
                'patient' => $record->pasien->nama, 'medicalRecordNumber' => $record->pasien->no_rm,
                'profileUrl' => $record->pasien->trashed() ? null : route('pelayanan.pasien.show', [$record->pasien, 'bagian' => 'obat-langsung']),
                'medicine' => $record->obat->nama, 'quantity' => $record->jumlah, 'unit' => $record->obat->satuan_kecil,
                'source' => $record->sourceLabel(),
                'doctor' => $record->verifiedBy?->name ?? 'Catatan lama',
            ])->values(),
            'directRecordsPagination' => [
                'currentPage' => $directPaginator->currentPage(),
                'lastPage' => $directPaginator->lastPage(),
                'from' => $directPaginator->firstItem(),
                'to' => $directPaginator->lastItem(),
                'total' => $directPaginator->total(),
                'previousUrl' => $directPaginator->previousPageUrl(),
                'nextUrl' => $directPaginator->nextPageUrl(),
            ],
            'visits' => [
                'data' => $visits->getCollection()->map(fn (Kunjungan $visit): array => [
                    'id' => $visit->id, 'date' => $visit->tanggal?->format('d/m/Y'), 'number' => $visit->no_kunjungan,
                    'patient' => $visit->pasien?->nama ?? 'Belum diisi', 'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
                    'profileUrl' => $visit->pasien ? route('pelayanan.pasien.show', [$visit->pasien, 'bagian' => 'obat']) : null,
                    'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi', 'dispensedAt' => $visit->farmasi?->dispensed_at?->format('d/m/Y H:i'),
                    'detailUrl' => route('farmasi.pasien.kunjungan', $visit),
                ])->values(),
                'currentPage' => $visits->currentPage(), 'lastPage' => $visits->lastPage(), 'from' => $visits->firstItem(), 'to' => $visits->lastItem(),
                'total' => $visits->total(), 'previousUrl' => $visits->previousPageUrl(), 'nextUrl' => $visits->nextPageUrl(),
            ],
        ]);
    }

    public function patientVisit(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $audit, FarmasiClinicResolver $pharmacyClinics): Response
    {
        $pharmacyClinics->authorizeVisit($request->user(), $kunjungan);
        $kunjungan->load([
            'pasien', 'poliklinik', 'dokter', 'resep.resepObat.farmasiResepLuar',
            'farmasi.items', 'farmasi.dispensingPharmacist',
        ]);
        abort_unless($kunjungan->farmasi?->status === 'selesai', 404);
        $audit->record($request, 'pharmacy_dispensing.view', $kunjungan->pasien_id, $kunjungan->id);

        return Inertia::render('farmasi/pasien-kunjungan', [
            'backUrl' => match ($request->query('asal')) {
                'laporan' => route('farmasi.laporan'),
                'penyerahan' => route('pelayanan.farmasi.index'),
                'profil' => route('pelayanan.pasien.show', [$kunjungan->pasien_id, 'bagian' => 'obat']),
                default => route('farmasi.pasien'),
            },
            'backLabel' => match ($request->query('asal')) {
                'laporan' => 'Kembali ke laporan obat',
                'penyerahan' => 'Kembali ke penyerahan obat',
                'profil' => 'Kembali ke profil pasien',
                default => 'Kembali ke pasien',
            },
            'visit' => [
                'number' => $kunjungan->no_kunjungan,
                'date' => $kunjungan->tanggal?->format('d/m/Y'),
                'patient' => $kunjungan->pasien?->nama,
                'medicalRecordNumber' => $kunjungan->pasien?->no_rm,
                'clinic' => $kunjungan->poliklinik?->nama,
                'doctor' => $kunjungan->dokter?->nama,
                'prescriptionNumber' => $kunjungan->resep?->no_resep,
                'completedAt' => $kunjungan->farmasi->dispensed_at?->format('d/m/Y H:i'),
                'pharmacist' => $kunjungan->farmasi->dispensingPharmacist?->name,
                'notes' => $kunjungan->farmasi->counseling_notes ?? $kunjungan->farmasi->catatan,
                'externalPrintUrl' => route('farmasi.resep-luar.cetak', $kunjungan).'?asal=pasien',
                'items' => $kunjungan->resep?->resepObat->map(function (ResepObat $item) use ($kunjungan): array {
                    $dispensed = $kunjungan->farmasi->items->firstWhere('resep_obat_id', $item->id);

                    return [
                        'name' => $item->nama_obat,
                        'requested' => (float) $item->jumlah,
                        'dispensed' => (float) ($dispensed?->jumlah_diberikan ?? 0),
                        'unit' => $item->satuan,
                        'instructions' => $dispensed?->aturan_pakai ?? $item->aturan_pakai,
                        'external' => $item->is_resep_luar || $item->farmasiResepLuar !== null,
                    ];
                })->values() ?? [],
            ],
        ]);
    }

    public function report(Request $request, FarmasiClinicResolver $pharmacyClinics, ClinicalAuditRecorder $audit): Response
    {
        $clinicId = $pharmacyClinics->clinicId($request->user());
        $filters = $this->reportFilters($request);
        $audit->record($request, 'pharmacy.direct_report_view', metadata: ['clinic_id' => $clinicId]);
        $accountId = $request->user()->isAdmin() ? null : $request->user()->id;
        $stats = $this->reportQuery($filters)->forClinic($clinicId)->when($accountId, fn (Builder $query, int $id) => $query->where('petugas_id', $id));
        $records = (clone $stats)->with(['pasien', 'obat', 'petugas', 'verifiedBy'])->latest('diserahkan_pada')->latest('id')->paginate(10)->withQueryString();

        return Inertia::render('farmasi/laporan', [
            'filters' => ['dari' => $filters['dari'] ?? '', 'sampai' => $filters['sampai'] ?? '', 'search' => $filters['search'] ?? ''],
            'stats' => ['total' => (clone $stats)->count(), 'patients' => (clone $stats)->distinct('pasien_id')->count('pasien_id'), 'items' => (clone $stats)->distinct('obat_id')->count('obat_id')],
            'rows' => [
                'data' => $records->getCollection()->map(fn (FarmasiMandiri $record): array => [
                    'date' => $record->diserahkan_pada->format('d/m/Y H:i'), 'number' => $record->nomor,
                    'patient' => $record->pasien->nama, 'medicalRecordNumber' => $record->pasien->no_rm,
                    'medicine' => $record->obat->nama, 'quantity' => $record->jumlah, 'unit' => $record->obat->satuan_kecil,
                    'instruction' => $record->aturan_pakai, 'pharmacist' => $record->petugas->name,
                    'source' => $record->sourceLabel(),
                    'doctor' => $record->verifiedBy?->name ?? 'Catatan lama',
                    'printUrl' => route('farmasi.pemberian-obat.cetak', [$record, 'asal' => 'laporan']),
                ])->values(),
                'currentPage' => $records->currentPage(), 'lastPage' => $records->lastPage(), 'from' => $records->firstItem(), 'to' => $records->lastItem(),
                'total' => $records->total(), 'previousUrl' => $records->previousPageUrl(), 'nextUrl' => $records->nextPageUrl(),
            ],
            'exportUrl' => route('farmasi.laporan.pemberian-langsung.export', $filters),
            'personal' => $accountId !== null,
            'exportColumns' => SelectedColumnsExport::options((new FarmasiMandiriExport(clone $stats))->headings()),
        ]);
    }

    public function export(Request $request, FarmasiClinicResolver $pharmacyClinics, ClinicalAuditRecorder $audit)
    {
        $clinicId = $pharmacyClinics->clinicId($request->user());
        $filters = $this->reportFilters($request);
        $audit->record($request, 'pharmacy.direct_report_export', metadata: ['clinic_id' => $clinicId]);
        $records = $this->reportQuery($filters)->forClinic($clinicId)
            ->when(! $request->user()->isAdmin(), fn (Builder $query) => $query->where('petugas_id', $request->user()->id));

        $report = new FarmasiMandiriExport($records);
        $columns = SelectedColumnsExport::indexesFromRequest($request, $report->headings());

        return Excel::download($columns === null ? $report : new SelectedColumnsExport($report, $columns), 'laporan-pemberian-obat-'.today()->format('Y-m-d').'.xlsx');
    }

    private function reportFilters(Request $request): array
    {
        $filters = $request->validate([
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:dari'],
            'search' => ['nullable', 'string', 'max:100'],
        ]);

        if (! filled($filters['dari'] ?? null) && ! filled($filters['sampai'] ?? null)) {
            $filters['dari'] = today()->startOfMonth()->toDateString();
            $filters['sampai'] = today()->toDateString();
        }

        return $filters;
    }

    private function reportQuery(array $filters, bool $dispensedOnly = true): Builder
    {
        return FarmasiMandiri::query()
            ->when($dispensedOnly, fn (Builder $query) => $query->dispensed())
            ->when($filters['dari'] ?? null, fn (Builder $query, string $date) => $query->whereDate($dispensedOnly ? 'diserahkan_pada' : 'created_at', '>=', $date))
            ->when($filters['sampai'] ?? null, fn (Builder $query, string $date) => $query->whereDate($dispensedOnly ? 'diserahkan_pada' : 'created_at', '<=', $date))
            ->when($filters['search'] ?? null, fn (Builder $query, string $search) => $query->where(fn (Builder $matches) => $matches
                ->where('nomor', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn (Builder $patients) => $patients->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%"))
                ->orWhereHas('obat', fn (Builder $medicines) => $medicines->where('nama', 'like', "%{$search}%"))));
    }

    private function authorizeDirectRecord(Request $request, FarmasiMandiri $record, FarmasiClinicResolver $pharmacyClinics): void
    {
        $clinicId = $pharmacyClinics->clinicId($request->user());
        abort_unless($clinicId !== null && (int) $record->poliklinik_id === $clinicId, 404);
    }
}
