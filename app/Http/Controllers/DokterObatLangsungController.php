<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicDocumentProfile;
use App\ClinicScopeResolver;
use App\DirectMedicineWorkflowService;
use App\DoctorAccessService;
use App\Models\FarmasiMandiri;
use App\Models\Obat;
use App\Models\Pasien;
use App\Models\PharmacyDirectReview;
use App\PatientAllergyHistory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DokterObatLangsungController extends Controller
{
    public function index(Request $request, ClinicScopeResolver $clinics, DoctorAccessService $doctors): Response
    {
        $clinicId = $clinics->requireClinicId($request->user());
        $doctorId = $doctors->doctorId($request->user());
        $filters = $request->validate(['status' => ['nullable', 'in:menunggu_verifikasi,siap_diserahkan,diserahkan,ditolak,dibatalkan']]);
        $base = FarmasiMandiri::query()->forClinic($clinicId);
        $pending = (clone $base)->waitingVerification()->where(fn (Builder $query) => $query->whereNull('dokter_id')->orWhere('dokter_id', $doctorId));
        $records = (clone $base)->when($filters['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status));
        $stock = Obat::query()->where('is_active', true)->where('jenis', 'obat')->forClinicType($clinics->clinic($request->user())?->jenis)
            ->withSum(['batches as usable_stock' => fn (Builder $query) => $query->usable()->forDepo($clinics->depoId($request->user()))], 'stok')
            ->pluck('usable_stock', 'id');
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
            'stats' => [
                'waiting' => (clone $pending)->count(), 'ready' => (clone $base)->readyToDispense()->count(),
                'dispensedToday' => (clone $base)->dispensed()->whereDate('diserahkan_pada', today())->count(),
                'myRecommendations' => (clone $base)->where('initiated_by_role', FarmasiMandiri::INITIATED_BY_DOCTOR)->where('requested_by', $request->user()->id)->count(),
            ],
            'status' => $filters['status'] ?? '',
            'pendingRequests' => $page((clone $pending)->with(['pasien', 'obat', 'verifiedBy', 'petugas'])->latest('created_at')->paginate(10, ['*'], 'pending_page')->withQueryString()),
            'records' => $page($records->with(['pasien', 'obat', 'verifiedBy', 'petugas'])->latest('created_at')->paginate(10)->withQueryString()),
        ]);
    }

    public function create(Request $request, ClinicScopeResolver $clinics, DoctorAccessService $doctors): Response
    {
        $doctors->doctorId($request->user());
        $clinic = $clinics->clinic($request->user());
        $depoId = $clinics->depoId($request->user());
        abort_unless($clinic && $depoId, 403);
        $filters = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'pasien_id' => ['nullable', 'integer', 'exists:pasien,id']]);
        $search = $filters['search'] ?? '';
        $patients = Pasien::query()->when($search, fn (Builder $query) => $query->where(fn (Builder $matches) => $matches
            ->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")->orWhere('nik', 'like', "%{$search}%")))
            ->when($search, fn (Builder $query) => $query->orderBy('nama'), fn (Builder $query) => $query->latest('created_at')->latest('id'))
            ->limit(10)->get(['id', 'nama', 'no_rm', 'riwayat_alergi']);
        if (isset($filters['pasien_id']) && ! $patients->contains('id', $filters['pasien_id'])) {
            $selected = Pasien::find($filters['pasien_id']);
            if ($selected) {
                $patients->prepend($selected);
            }
        }
        $medicines = Obat::query()->where('is_active', true)->where('jenis', 'obat')->forClinicType($clinic->jenis)
            ->withSum(['batches as usable_stock' => fn (Builder $query) => $query->usable()->forDepo($depoId)], 'stok')
            ->orderBy('nama')->get();

        return Inertia::render('dokter/obat-langsung/form', [
            'selectedPatientId' => isset($filters['pasien_id']) ? (int) $filters['pasien_id'] : null, 'search' => $search,
            'patients' => $patients->map(fn (Pasien $patient): array => ['id' => $patient->id, 'name' => $patient->nama, 'medicalRecordNumber' => $patient->no_rm, 'allergies' => app(PatientAllergyHistory::class)->forPatient($patient)['riwayat_alergi']]),
            'medicines' => $medicines->map(fn (Obat $medicine): array => ['id' => $medicine->id, 'name' => $medicine->nama, 'unit' => $medicine->satuan_kecil, 'stock' => (float) $medicine->usable_stock]),
        ]);
    }

    public function store(Request $request, DirectMedicineWorkflowService $workflow, DoctorAccessService $doctors): RedirectResponse
    {
        $workflow->recommendByDoctor($request, $request->user(), $doctors->doctorId($request->user()), $request->all());

        return redirect()->route('dokter.obat-langsung.index')->with('success', 'Rekomendasi obat menunggu penyerahan apoteker.');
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
            'pharmacist' => $farmasiMandiri->petugas?->name, 'source' => $farmasiMandiri->initiated_by_role === FarmasiMandiri::INITIATED_BY_DOCTOR ? 'Rekomendasi Dokter' : 'Permintaan Apoteker',
            'doctor' => $farmasiMandiri->verifiedBy?->name ?? 'Catatan lama', 'verifiedAt' => $farmasiMandiri->verified_at?->format('d/m/Y H:i'),
            'doctorClinicalChecked' => $farmasiMandiri->doctor_clinical_checked, 'doctorCounselingGiven' => $farmasiMandiri->doctor_counseling_given,
        ], 'clinic' => app(ClinicDocumentProfile::class)->data(), 'backUrl' => $request->query('asal') === 'profil' && ! $farmasiMandiri->pasien->trashed()
            ? route('pelayanan.pasien.show', [$farmasiMandiri->pasien_id, 'bagian' => 'obat-langsung'])
            : route('dokter.obat-langsung.index')]);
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
            'date' => $record->created_at->format('d/m/Y H:i'), 'patient' => $record->pasien?->nama,
            'medicalRecordNumber' => $record->pasien?->no_rm,
            'allergies' => $canVerify ? ($allergies[$record->pasien_id] ?? null) : null,
            'medicine' => $record->obat?->nama, 'quantity' => $record->jumlah, 'unit' => $record->obat?->satuan_kecil,
            'instruction' => $record->aturan_pakai, 'stock' => (float) ($stock[$record->obat_id] ?? 0),
            'pharmacistNotes' => $record->catatan, 'doctor' => $record->verifiedBy?->name,
            'source' => $record->initiated_by_role === FarmasiMandiri::INITIATED_BY_DOCTOR ? 'Rekomendasi Dokter' : 'Permintaan Apoteker',
            'adjustedFrom' => $record->adjusted_from, 'rejectionReason' => $record->rejection_reason,
            'verifyUrl' => $canVerify ? route('dokter.obat-langsung.verify', $record) : null,
            'cancelUrl' => $record->status === FarmasiMandiri::STATUS_READY_TO_DISPENSE && $record->initiated_by_role === FarmasiMandiri::INITIATED_BY_DOCTOR && (int) $record->requested_by === $userId ? route('dokter.obat-langsung.cancel', $record) : null,
            'printUrl' => $record->status === FarmasiMandiri::STATUS_DISPENSED ? route('dokter.obat-langsung.print', $record) : null,
        ];
    }
}
