<?php

namespace App\Http\Controllers\Pelayanan;

use App\ClinicalAuditRecorder;
use App\ClinicQuota;
use App\ClinicScopeResolver;
use App\DoctorAccessService;
use App\GeneralConsentService;
use App\HakLayananVerifier;
use App\Http\Controllers\Controller;
use App\JadwalPraktikResolver;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\LayananPoli;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\PatientAllergyHistory;
use App\PerawatClinicResolver;
use App\VisitCancellation;
use App\VisitQueryService;
use App\VisitSchedulingService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class KunjunganController extends Controller
{
    public function __construct(private JadwalPraktikResolver $schedule, private PerawatClinicResolver $perawatClinicResolver, private VisitSchedulingService $scheduling) {}

    public function index(Request $request, VisitQueryService $visits): Response
    {
        $assignedClinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());
        $filters = $visits->filters($request);
        $kunjungan = $visits->filtered($filters, $assignedClinicId)
            ->when(empty($filters['tanggal']), fn ($query) => $query->where('tanggal', '<', today()->addDays(8)->toDateString()))
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'pemeriksaan'])
            ->latest('created_at')->latest('id')
            ->paginate(10)
            ->withQueryString();
        $todayVisits = Kunjungan::query()->whereDate('tanggal', today())
            ->when($assignedClinicId, fn ($query, int $clinicId) => $query->where('poliklinik_id', $clinicId))
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'pemeriksaan'])
            ->latest('tanggal')->latest('created_at')->latest('id')
            ->paginate(10, ['*'], 'today_page')->withQueryString();
        $summaryQuery = Kunjungan::query()
            ->when($assignedClinicId, fn ($query, int $clinicId) => $query->where('poliklinik_id', $clinicId));
        $mapVisit = fn (Kunjungan $visit): array => [
            'id' => $visit->id,
            'number' => $visit->no_kunjungan,
            'date' => $visit->tanggal?->format('d/m/Y'),
            'estimatedArrivalTime' => $visit->estimated_arrival_time ? substr($visit->estimated_arrival_time, 0, 5) : null,
            'patient' => $visit->pasien?->nama ?? 'Belum diisi',
            'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
            'gender' => $visit->pasien?->jenis_kelamin,
            'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $visit->layananPoli?->nama ?? 'Belum diisi',
            'doctor' => $visit->dokter?->nama,
            'eligibility' => $visit->verified_at ? 'Terverifikasi' : 'Belum diverifikasi',
            'status' => $visit->status,
            'directMedicine' => $visit->isDirectMedicine() && ! $visit->pemeriksaan,
            'examinationStarted' => $visit->pemeriksaan?->started_at !== null,
            'pendingReservation' => $visit->isPendingReservation(),
            'isReservation' => $visit->tanggal->isFuture() && $visit->status === 'menunggu',
        ];

        $poliklinikList = $assignedClinicId
            ? Poliklinik::registrable()->whereKey($assignedClinicId)->orderBy('nama')->get()
            : Poliklinik::registrable()->orderBy('nama')->get();
        $doctorList = Nakes::query()
            ->where('is_active', true)
            ->where('jabatan', 'dokter')
            ->when($assignedClinicId, fn ($query, int $clinicId) => $query->where('poliklinik_id', $clinicId))
            ->orderBy('nama')
            ->get(['id', 'nama']);

        return Inertia::render('pelayanan/kunjungan/index', [
            'canSelectClinic' => $assignedClinicId === null,
            'clinicLocked' => $assignedClinicId !== null,
            'scopedClinicId' => $assignedClinicId,
            'canManageVisits' => in_array($request->user()->role, ['super_admin', 'admin', 'pendaftaran'], true),
            'stats' => [
                'total' => (clone $summaryQuery)->count(),
                'waiting' => (clone $summaryQuery)->whereDate('tanggal', '<=', today())->where('status', 'menunggu')->where('kontrol_pending', false)->count(),
                'examination' => (clone $summaryQuery)->where('status', 'pemeriksaan')->count(),
                'completedToday' => (clone $summaryQuery)->whereDate('tanggal', today())->where('status', 'selesai')->count(),
            ],
            'visits' => $this->visitPagination($kunjungan, $mapVisit),
            'todayVisits' => $this->visitPagination($todayVisits, $mapVisit),
            'filters' => [
                'search' => $request->string('search')->toString(),
                'date' => $filters['tanggal'] ?? '',
                'status' => $request->string('status')->toString(),
                'clinicId' => $assignedClinicId ? (string) $assignedClinicId : $request->string('poliklinik_id')->toString(),
                'doctorId' => (string) ($filters['dokter_id'] ?? ''),
            ],
            'clinics' => $poliklinikList->map(fn (Poliklinik $clinic) => ['id' => $clinic->id, 'name' => $clinic->nama, 'type' => $clinic->jenis]),
            'doctors' => $doctorList->map(fn (Nakes $doctor) => ['id' => $doctor->id, 'name' => $doctor->nama])->values(),
        ]);
    }

    private function visitPagination(LengthAwarePaginator $pagination, callable $mapVisit): array
    {
        return [
            'data' => $pagination->getCollection()->map($mapVisit)->values(),
            'currentPage' => $pagination->currentPage(),
            'lastPage' => $pagination->lastPage(),
            'total' => $pagination->total(),
            'perPage' => $pagination->perPage(),
            'from' => $pagination->firstItem(),
            'to' => $pagination->lastItem(),
            'previousUrl' => $pagination->previousPageUrl(),
            'nextUrl' => $pagination->nextPageUrl(),
        ];
    }

    public function antrian(Request $request, VisitQueryService $visits): Response
    {
        $filters = $visits->filters($request);
        $query = $visits->filtered($filters)
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening', 'pemeriksaan', 'farmasi'])
            ->withExists(['tindakanKunjungan as has_nurse_procedures' => fn ($query) => $query->where('execution_role', 'perawat')]);
        $assignedClinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());
        $todayQuery = Kunjungan::query()->whereDate('tanggal', today())->when($assignedClinicId !== null, fn ($query) => $query->where('poliklinik_id', $assignedClinicId));
        $counts = (clone $todayQuery)->selectRaw('status, COUNT(*) as total')->groupBy('status')->pluck('total', 'status');
        $todayVisits = (clone $todayQuery)->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening', 'pemeriksaan', 'farmasi'])
            ->withExists(['tindakanKunjungan as has_nurse_procedures' => fn ($query) => $query->where('execution_role', 'perawat')])
            ->latest('created_at')->latest('id')
            ->paginate(10, ['*'], 'today_page')->withQueryString();
        $allVisits = $query->latest('tanggal')->latest('created_at')->latest('id')
            ->paginate(10, ['*'], 'page')->withQueryString();

        $serviceQueues = collect([
            'assessment' => ['menunggu', 'screening'],
            'examination' => ['pemeriksaan'],
            'procedures' => ['tindakan'],
            'pharmacy' => ['farmasi'],
        ])->map(function (array $statuses) use ($request, $assignedClinicId): array {
            $query = Kunjungan::query()->when($assignedClinicId !== null, fn ($visits) => $visits->where('poliklinik_id', $assignedClinicId))->whereDate('tanggal', today())->whereIn('status', $statuses)->where('kontrol_pending', false);

            return [
                'total' => (clone $query)->count(),
                'data' => $query->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening', 'pemeriksaan', 'farmasi'])
                    ->withExists(['tindakanKunjungan as has_nurse_procedures' => fn ($query) => $query->where('execution_role', 'perawat')])
                    ->oldest('created_at')->oldest('id')->limit(5)->get()
                    ->map(fn (Kunjungan $visit): array => $this->queueVisit($visit, $request))->values(),
            ];
        });

        return Inertia::render('pelayanan/kunjungan/antrian', [
            'clinicLocked' => $assignedClinicId !== null,
            'scopedClinicId' => $assignedClinicId,
            'serviceQueues' => $serviceQueues,
            'todayVisits' => $this->queuePagination($todayVisits, $request),
            'visits' => $this->queuePagination($allVisits, $request),
            'stageCounts' => $counts,
            'filters' => [
                'search' => $filters['search'] ?? '',
                'date' => $filters['tanggal'] ?? '',
                'status' => $filters['status'] ?? '',
                'clinicId' => (string) ($filters['poliklinik_id'] ?? ''),
                'doctorId' => (string) ($filters['dokter_id'] ?? ''),
            ],
            'clinics' => Poliklinik::registrable()->when($assignedClinicId !== null, fn ($query) => $query->whereKey($assignedClinicId))->orderBy('nama')->get(['id', 'nama'])->map(fn (Poliklinik $clinic): array => ['id' => $clinic->id, 'name' => $clinic->nama]),
            'doctors' => Nakes::query()->when($assignedClinicId !== null, fn ($query) => $query->where('poliklinik_id', $assignedClinicId))->where('is_active', true)->where('jabatan', 'dokter')->orderBy('nama')->get(['id', 'nama'])->map(fn (Nakes $doctor): array => ['id' => $doctor->id, 'name' => $doctor->nama])->values(),
            'queueUrl' => route('pelayanan.antrian'),
            'today' => today()->locale('id')->isoFormat('dddd, D MMMM Y'),
        ]);
    }

    private function queuePagination(LengthAwarePaginator $pagination, Request $request): array
    {
        return [
            'data' => $pagination->getCollection()->map(fn (Kunjungan $visit): array => $this->queueVisit($visit, $request))->values(),
            'currentPage' => $pagination->currentPage(),
            'lastPage' => $pagination->lastPage(),
            'from' => $pagination->firstItem(),
            'to' => $pagination->lastItem(),
            'total' => $pagination->total(),
            'previousUrl' => $pagination->previousPageUrl(),
            'nextUrl' => $pagination->nextPageUrl(),
        ];
    }

    private function queueVisit(Kunjungan $visit, Request $request): array
    {
        return [
            'id' => $visit->id,
            'number' => $visit->no_kunjungan,
            'date' => $visit->tanggal->format('d/m/Y'),
            'estimatedArrivalTime' => $visit->estimated_arrival_time ? substr($visit->estimated_arrival_time, 0, 5) : null,
            'patient' => $visit->pasien?->nama ?? 'Belum diisi',
            'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
            'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $visit->layananPoli?->nama ?? 'Belum diisi',
            'doctor' => $visit->dokter?->nama,
            'status' => $visit->status,
            'directMedicine' => $visit->isDirectMedicine() && ! $visit->pemeriksaan,
            'examinationStarted' => $visit->pemeriksaan?->started_at !== null,
            'pendingReservation' => $visit->isPendingReservation(),
            'isReservation' => $visit->tanggal->isFuture() && $visit->status === 'menunggu',
            'actions' => $this->queueActions($visit, $request),
        ];
    }

    /** @return array<int, array{action: string, label: string, href: ?string, disabled: bool, disabledReason: ?string, method?: string}> */
    private function queueActions(Kunjungan $visit, Request $request): array
    {
        $action = static fn (string $type, string $label, string $href, bool $available = true, string $reason = ''): array => [
            'action' => $type, 'label' => $label,
            'href' => $available ? $href : null,
            'disabled' => ! $available,
            'disabledReason' => $available ? null : $reason,
        ];
        $actions = [$action('detail', 'Detail kunjungan', route('pelayanan.kunjungan.show', $visit))];
        if (! $request->user()->isAnyAdmin()) {
            return $actions;
        }
        $actions[] = $action('ticket', 'Cetak tiket antrean', route('pendaftaran.cetak-antrian', $visit),
            $visit->status !== 'batal' && ! $visit->isPendingReservation(), 'Tiket tersedia setelah reservasi dikonfirmasi dan kunjungan tidak dibatalkan.');
        $actions[] = $action('edit', 'Ubah kunjungan', route($visit->isPendingReservation() ? 'pendaftaran.edit-kunjungan' : 'pelayanan.kunjungan.edit', $visit), $visit->status === 'menunggu', 'Hanya kunjungan yang belum dilayani yang dapat diubah.');
        $actions[] = [...$action('cancel', 'Batalkan kunjungan', route('pelayanan.kunjungan.batal', $visit), $visit->status === 'menunggu', 'Hanya kunjungan yang belum dilayani yang dapat dibatalkan.'), 'method' => 'post'];

        return $actions;
    }

    public function create(Request $request): Response
    {
        $pasienId = $request->pasien_id;
        $pasien = $pasienId ? Pasien::find($pasienId) : null;

        $pasienList = Pasien::latest('created_at')->latest('id')->limit($pasien ? 9 : 10)->get(['id', 'no_rm', 'nama', 'tanggal_lahir', 'jenis_kelamin']);
        if ($pasien && ! $pasienList->contains('id', $pasien->id)) {
            $pasienList->prepend($pasien);
        }
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail(request()->user());
        $poliklinikList = Poliklinik::registrable()->when($clinicId !== null, fn ($query) => $query->whereKey($clinicId))->orderBy('nama')->get();

        return Inertia::render('pelayanan/kunjungan/form', [
            'patient' => $pasien ? ['id' => $pasien->id, 'name' => $pasien->nama, 'medicalRecordNumber' => $pasien->no_rm] : null,
            'patients' => $pasienList->map(fn (Pasien $patient) => ['id' => $patient->id, 'name' => $patient->nama, 'medicalRecordNumber' => $patient->no_rm]),
            ...$this->formOptions($poliklinikList),
            'doctorsUrl' => route('pelayanan.dokter.by-poli'),
            'patientSearchUrl' => route('pelayanan.kunjungan.pasien.search'),
            'returnUrl' => route($request->user()->isAnyAdmin() ? 'pelayanan.antrian' : 'pelayanan.kunjungan.index'),
            'today' => today()->toDateString(),
            'canMarkUrgent' => in_array($request->user()->role, ['super_admin', 'admin', 'pendaftaran', 'dokter'], true),
        ]);
    }

    public function searchPatients(Request $request): JsonResponse
    {
        $search = $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']])['q'];
        $patients = Pasien::query()
            ->where(fn ($query) => $query
                ->where('nama', 'like', "%{$search}%")
                ->orWhere('no_rm', 'like', "%{$search}%")
                ->orWhere('nik', 'like', "%{$search}%")->orWhere('nip', 'like', "%{$search}%"))
            ->latest('created_at')->latest('id')->limit(10)
            ->get(['id', 'no_rm', 'nama'])
            ->map(fn (Pasien $patient): array => [
                'id' => $patient->id,
                'name' => $patient->nama,
                'medicalRecordNumber' => $patient->no_rm,
            ])->values();

        return response()->json($patients);
    }

    public function store(Request $request): RedirectResponse
    {
        if ($request->filled('poliklinik_id')) {
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $request->integer('poliklinik_id'));
        }
        $data = $request->validate([
            'pasien_id' => ['required', 'exists:pasien,id'],
            'poliklinik_id' => ['required', Rule::exists('poliklinik', 'id')->where('is_active', true)->whereIn('jenis', ['umum', 'gigi'])->whereNull('deleted_at')],
            'layanan_poli_id' => ['required', 'integer', $this->scheduling->serviceRule($request->integer('poliklinik_id'))],
            'dokter_id' => ['nullable', Rule::exists('nakes', 'id')->where('jabatan', 'dokter')->where('is_active', true)->whereNull('deleted_at')],
            'tanggal' => ['required', 'date_format:Y-m-d'],
            'estimated_arrival_time' => $this->scheduling->estimatedArrivalTimeRules($request->integer('poliklinik_id'), $request->input('tanggal')),
            'jenis_pasien' => ['required', 'in:baru,lama'],
            'catatan' => ['nullable', 'string'],
        ]);
        $data['catatan'] = filled($data['catatan'] ?? null)
            ? trim($data['catatan'])
            : null;
        $data['dokter_id'] = $this->scheduling->resolveDoctor($data['dokter_id'] ?? null, (int) $data['poliklinik_id'], $data['tanggal']);
        [$firstNurse, $secondNurse] = app(\App\VisitNurseAssignments::class)->selection($request, (int) $data['poliklinik_id'], (int) $data['layanan_poli_id']);
        $data['status'] = $this->scheduling->registrationStatus((int) $data['layanan_poli_id'], $data['tanggal']);

        $quotaWarning = null;
        $kunjungan = DB::transaction(function () use ($data, $request, $firstNurse, $secondNurse, &$quotaWarning): Kunjungan {
            $patient = Pasien::whereKey($data['pasien_id'])->lockForUpdate()->firstOrFail();
            $this->scheduling->ensureNoDuplicate($patient->id, (int) $data['poliklinik_id'], $data['tanggal']);
            $quotaWarning = app(ClinicQuota::class)->check($request, (int) $data['poliklinik_id'], $data['tanggal']);

            $visit = Kunjungan::create([
                'general_consent_required' => true,
                'registered_by' => $request->user()->id,
                'no_kunjungan' => Kunjungan::generateNomor(),
                'no_antrian' => Kunjungan::nextQueueNumber((int) $data['poliklinik_id'], $data['tanggal']),
                ...$data,
                ...app(HakLayananVerifier::class)->patient($patient, $request),
                ...app(ClinicQuota::class)->urgentData($request),
            ]);
            app(\App\VisitNurseAssignments::class)->sync($visit, $firstNurse, $secondNurse, $request->user()->id);
            app(ClinicalAuditRecorder::class)->record($request, 'visit.registered', $visit->pasien_id, $visit->id, ['clinic_id' => $visit->poliklinik_id, 'date' => $visit->tanggal->toDateString(), 'estimated_arrival_time' => $visit->estimated_arrival_time, 'arrived_at' => $visit->arrived_at?->toIso8601String(), 'urgent_registration' => $visit->urgent_registration, 'urgent_reason' => $visit->urgent_reason]);

            return $visit;
        }, attempts: 5);

        return redirect()->route('pelayanan.kunjungan.show', $kunjungan)
            ->with('success', "Kunjungan berhasil didaftarkan: {$kunjungan->no_kunjungan}")
            ->with('warning', $quotaWarning);
    }

    public function show(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder, PatientAllergyHistory $allergies): Response
    {
        app(ClinicScopeResolver::class)->authorizeClinic(request()->user(), $kunjungan->poliklinik_id);
        if ($request->user()->role === 'perawat') {
            abort_if((int) $kunjungan->poliklinik_id !== $this->perawatClinicResolver->clinicId($request->user()), 404);
        }
        $auditRecorder->record($request, 'visit.view', $kunjungan->pasien_id, $kunjungan->id);
        $kunjungan->load([
            'pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening:id,kunjungan_id,submitted_at,submitted_petugas_id,petugas_id,vitals_measured_at,td_sistole,td_diastole,nadi,respirasi,spo2,suhu,berat_badan,tinggi_badan,lingkar_perut,riwayat_alergi,alergi_jenis,alergi_reaksi',
            'perawatAssignments.nakes',
            'pemeriksaan', 'farmasi:id,kunjungan_id,status', 'tindakanKunjungan', 'resep.resepObat',
        ]);

        $role = $request->user()->role;
        $directMedicine = $kunjungan->isDirectMedicine() && ! $kunjungan->pemeriksaan;
        $isRegistrationPage = $request->routeIs('pendaftaran.kunjungan.show');
        $canViewRme = $role === 'perawat';
        $screeningCompleted = $kunjungan->screening !== null && ($kunjungan->screening->submitted_at !== null
            || ! in_array($kunjungan->status, ['menunggu', 'screening', 'batal'], true));
        $confirmedVisit = clone $kunjungan;
        if (! $screeningCompleted) {
            $confirmedVisit->setRelation('screening', null);
        }
        $allergyHistory = $canViewRme && $kunjungan->pasien ? $allergies->forVisit($confirmedVisit)['riwayat_alergi'] : null;
        $canEdit = in_array($role, ['super_admin', 'admin', 'pendaftaran'], true) && $kunjungan->status === 'menunggu';
        $canScreen = $role === 'perawat' && $kunjungan->canUpdateScreening();
        $canRecordInitialVitals = $role === 'pendaftaran'
            && KlinikSetting::pelaksanaTtv() === 'pendaftaran'
            && ! $directMedicine
            && $kunjungan->status === 'menunggu'
            && ! $kunjungan->isPendingReservation()
            && ! $kunjungan->tanggal->isFuture()
            && $kunjungan->screening?->submitted_at === null;
        $fallbackBackUrl = $isRegistrationPage
            ? route($kunjungan->rujukan_internal_id && $role === 'pendaftaran' ? 'pendaftaran.rujukan-internal' : 'pendaftaran.kunjungan-per-poli')
            : ($role === 'perawat' ? route('perawat.dashboard') : route('pelayanan.kunjungan.index'));
        if ($request->user()->isAnyAdmin()) {
            $fallbackBackUrl = route('pelayanan.antrian');
        }

        return Inertia::render('pelayanan/kunjungan/show', [
            'generalConsent' => app(GeneralConsentService::class)->summary($kunjungan),
            'initialVitals' => $canRecordInitialVitals ? [
                'td_sistole' => $kunjungan->screening?->td_sistole,
                'td_diastole' => $kunjungan->screening?->td_diastole,
                'nadi' => $kunjungan->screening?->nadi,
                'respirasi' => $kunjungan->screening?->respirasi,
                'spo2' => $kunjungan->screening?->spo2,
                'suhu' => $kunjungan->screening?->suhu,
                'berat_badan' => $kunjungan->screening?->berat_badan,
                'tinggi_badan' => $kunjungan->screening?->tinggi_badan,
                'lingkar_perut' => $kunjungan->screening?->lingkar_perut,
                'measuredAt' => $kunjungan->screening?->vitals_measured_at?->format('d/m/Y H:i'),
            ] : null,
            'backUrl' => $this->contextualVisitBackUrl($request, $fallbackBackUrl),
            'permissions' => [
                'editVisit' => $canEdit,
                'viewRme' => $canViewRme,
                'processScreening' => $canScreen,
            ],
            'links' => [
                'arrivalCorrection' => in_array($request->user()->role, ['super_admin', 'admin', 'pendaftaran'], true) && ! $kunjungan->tanggal->isFuture() && ! $kunjungan->isPendingReservation() && $kunjungan->status !== 'batal' ? route('pendaftaran.kunjungan.arrive', $kunjungan) : null,
                'arrival' => $canEdit && $kunjungan->tanggal->isToday() && ! $kunjungan->isPendingReservation() && ! $kunjungan->arrived_at ? route('pendaftaran.kunjungan.arrive', $kunjungan) : null,
                'edit' => $canEdit
                    ? route($isRegistrationPage || $kunjungan->isPendingReservation() ? 'pendaftaran.edit-kunjungan' : 'pelayanan.kunjungan.edit', $kunjungan)
                    : null,
                'patient' => $kunjungan->pasien ? route('pelayanan.pasien.show', $kunjungan->pasien) : null,
                'screening' => $canScreen ? route('pelayanan.screening.show', $kunjungan) : null,
                'directAssessment' => $directMedicine && $role === 'dokter' && $kunjungan->status === 'pemeriksaan'
                    && (int) $kunjungan->dokter_id === (int) app(DoctorAccessService::class)->doctorId($request->user())
                    ? route('dokter.obat-langsung.create', ['kunjungan_id' => $kunjungan->id]) : null,
                'screeningPrint' => $role === 'perawat' && $kunjungan->screening
                    ? route('pelayanan.screening.print', $kunjungan) : null,
                'medicalRecord' => $canViewRme && $kunjungan->pasien
                    ? route('pelayanan.pasien.rekam-medis', $kunjungan->pasien)
                    : null,
                'initialVitals' => $canRecordInitialVitals
                    ? route('pendaftaran.kunjungan.ttv-awal', $kunjungan)
                    : null,
            ],
            'visit' => [
                'id' => $kunjungan->id,
                'number' => $kunjungan->no_kunjungan,
                'date' => $kunjungan->tanggal?->locale('id')->isoFormat('dddd, D MMMM Y'),
                'arrivalTime' => $kunjungan->arrived_at?->format('H:i'),
                'registeredAt' => $kunjungan->created_at?->format('d/m/Y H:i'),
                'arrivalDateTime' => $kunjungan->arrived_at?->format('d/m/Y H:i'),
                'estimatedArrivalTime' => $kunjungan->estimated_arrival_time ? substr($kunjungan->estimated_arrival_time, 0, 5) : null,
                'status' => $kunjungan->status,
                'examinationStarted' => $kunjungan->pemeriksaan?->started_at !== null,
                'screeningSubmitted' => $kunjungan->screening?->submitted_at !== null,
                'directMedicine' => $directMedicine,
                'directMedicineDecision' => $directMedicine ? $kunjungan->direct_medicine_decision : null,
                'directMedicineNote' => $directMedicine && in_array($role, ['dokter', 'perawat'], true) ? $kunjungan->direct_medicine_note : null,
                'pendingReservation' => $kunjungan->isPendingReservation(),
                'controlNotes' => $canViewRme ? $kunjungan->kontrol_catatan : null,
                'isReservation' => $kunjungan->tanggal->isFuture() && $kunjungan->status === 'menunggu',
                'clinic' => $kunjungan->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $kunjungan->layananPoli?->nama ?? 'Belum diisi',
                'doctor' => $kunjungan->dokter?->nama,
                'nurseAssignments' => app(\App\VisitNurseAssignments::class)->summary($kunjungan),
                'eligibility' => $kunjungan->hak_layanan_snapshot,
                'verifiedAt' => $kunjungan->verified_at?->format('d/m/Y H:i'),
                'patientType' => $kunjungan->jenis_pasien,
                'notes' => $canViewRme ? $kunjungan->catatan : null,
                'patient' => [
                    'id' => $kunjungan->pasien?->id,
                    'name' => $kunjungan->pasien?->nama ?? 'Belum diisi',
                    'medicalRecordNumber' => $kunjungan->pasien?->no_rm ?? 'Belum diisi',
                    'gender' => $kunjungan->pasien?->jenis_kelamin,
                    'age' => $kunjungan->pasien?->umur,
                    'bloodType' => $canViewRme ? $kunjungan->pasien?->golongan_darah : null,
                    'allergies' => $allergyHistory,
                ],
                'progress' => [
                    ['label' => 'Verifikasi hak layanan', 'done' => (bool) $kunjungan->verified_at],
                    ...($directMedicine
                        ? [['label' => 'Asesmen obat langsung oleh dokter', 'done' => $kunjungan->direct_medicine_decision !== null, 'active' => $kunjungan->status === 'pemeriksaan']]
                        : [
                            ['label' => 'Pengkajian awal perawat', 'done' => $screeningCompleted, 'active' => $kunjungan->status === 'screening', 'note' => $kunjungan->screening && ! $screeningCompleted ? 'Draf pengkajian belum dikirim ke dokter.' : null],
                            ['label' => 'Pemeriksaan dokter', 'done' => $kunjungan->pemeriksaan?->status === 'selesai'],
                        ]),
                    ...($kunjungan->tindakanKunjungan->where('execution_role', 'perawat')->isNotEmpty() ? [
                        ['label' => 'Tindakan perawat', 'done' => ! $kunjungan->tindakanKunjungan->where('execution_role', 'perawat')->contains('execution_status', 'pending'), 'active' => $kunjungan->status === 'tindakan'],
                    ] : []),
                    ...($directMedicine && $kunjungan->direct_medicine_decision === 'recommended'
                        ? [['label' => 'Penyerahan obat langsung', 'done' => $kunjungan->status === 'selesai', 'active' => $kunjungan->status === 'farmasi']]
                        : []),
                    ...(! $directMedicine && $kunjungan->resep?->resepObat->contains('is_resep_luar', false) ? [
                        ['label' => 'Farmasi', 'done' => $kunjungan->farmasi?->status === 'selesai'],
                    ] : []),
                    ['label' => 'Kunjungan selesai', 'done' => $kunjungan->status === 'selesai'],
                ],
            ],
        ]);
    }

    private function contextualVisitBackUrl(Request $request, string $fallbackUrl): string
    {
        $referer = $request->headers->get('referer');
        $parts = $referer ? parse_url($referer) : false;
        if (! is_array($parts)) {
            return $fallbackUrl;
        }

        $scheme = $parts['scheme'] ?? null;
        $port = $parts['port'] ?? ($scheme === 'https' ? 443 : 80);
        $path = $parts['path'] ?? '/';
        if (! in_array($scheme, ['http', 'https'], true)
            || ($parts['host'] ?? null) !== $request->getHost()
            || $port !== $request->getPort()
            || $path === parse_url($request->url(), PHP_URL_PATH)
            || ! $this->isAllowedVisitReferrer($request->user()->role, $path)) {
            return $fallbackUrl;
        }

        parse_str($parts['query'] ?? '', $query);
        $safeQuery = array_intersect_key($query, array_flip([
            'search', 'q', 'tanggal', 'status', 'poliklinik_id', 'dari', 'sampai',
            'page', 'recent_page', 'today_page', 'scope',
        ]));
        $queryString = http_build_query($safeQuery);

        return $request->getSchemeAndHttpHost().$path.($queryString !== '' ? '?'.$queryString : '');
    }

    private function isAllowedVisitReferrer(string $role, string $path): bool
    {
        $allowedPaths = match ($role) {
            'super_admin', 'admin' => [
                '/pendaftaran/kunjungan-per-poli', '/pelayanan/kunjungan', '/pelayanan/antrian',
                '/pelayanan/pasien', '/laporan/kunjungan', '/pendaftaran/laporan-kunjungan', '/admin/laporan/pengkajian',
                '/admin/laporan/tindakan-perawat', '/admin/laporan/pemeriksaan', '/admin/laporan/dokter/tindakan', '/admin/laporan/dokter/obat',
            ],
            'perawat' => [
                '/pendaftaran/kunjungan-per-poli', '/pelayanan/kunjungan', '/pelayanan/pasien',
                '/perawat/dashboard', '/perawat/laporan-pengkajian', '/perawat/laporan-tindakan',
                '/pelayanan/screening/riwayat',
            ],
            'pendaftaran' => [
                '/pendaftaran', '/pendaftaran/kunjungan-per-poli', '/pendaftaran/laporan-kunjungan',
                '/pendaftaran/database-pasien', '/pendaftaran/rujukan-internal',
            ],
            default => [],
        };

        if (in_array($path, $allowedPaths, true)) {
            return true;
        }

        return in_array($role, ['super_admin', 'admin', 'perawat'], true)
            && preg_match('/^\/pelayanan\/pasien\/\d+(?:\/rekam-medis)?$/', $path) === 1;
    }

    public function edit(Request $request, Kunjungan $kunjungan): Response|RedirectResponse
    {
        app(ClinicScopeResolver::class)->authorizeClinic(request()->user(), $kunjungan->poliklinik_id);
        abort_unless($kunjungan->status === 'menunggu', 422, 'Kunjungan yang sudah dilayani tidak dapat diubah dari pendaftaran.');

        if ($kunjungan->isPendingReservation()) {
            return redirect()->route('pendaftaran.edit-kunjungan', $kunjungan);
        }

        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail(request()->user());
        $poliklinikList = Poliklinik::registrable()->when($clinicId !== null, fn ($query) => $query->whereKey($clinicId))->orderBy('nama')->get();

        return Inertia::render('pelayanan/kunjungan/form', [
            'visit' => [
                'id' => $kunjungan->id,
                'patient' => ['id' => $kunjungan->pasien_id, 'name' => $kunjungan->pasien?->nama ?? 'Pasien'],
                'clinicId' => $kunjungan->poliklinik_id,
                'serviceId' => $kunjungan->layanan_poli_id,
                'doctorId' => $kunjungan->dokter_id,
                'perawat_1_id' => (string) ($kunjungan->perawatAssignments()->where('slot', 1)->value('nakes_id') ?? ''),
                'perawat_2_id' => (string) ($kunjungan->perawatAssignments()->where('slot', 2)->value('nakes_id') ?? ''),
                'nurseAssignmentRevision' => app(\App\VisitNurseAssignments::class)->revision($kunjungan),
                'date' => $kunjungan->tanggal?->toDateString(),
                'estimatedArrivalTime' => $kunjungan->estimated_arrival_time ? substr($kunjungan->estimated_arrival_time, 0, 5) : null,
                'patientType' => $kunjungan->jenis_pasien,
                'eligibility' => $kunjungan->hak_layanan_snapshot,
                'verifiedAt' => $kunjungan->verified_at?->format('d/m/Y H:i'),
                'notes' => $kunjungan->catatan,
                'urgentRegistration' => (bool) $kunjungan->urgent_registration,
                'urgentReason' => $kunjungan->urgent_reason,
            ],
            ...$this->formOptions($poliklinikList),
            'clinicServices' => LayananPoli::query()->whereIn('poliklinik_id', $poliklinikList->pluck('id'))->where(fn ($query) => $query->where('is_active', true)->orWhereKey($kunjungan->layanan_poli_id))->ordered()->get(['id', 'poliklinik_id', 'nama', 'kode', 'is_active'])->map(fn (LayananPoli $service) => ['id' => $service->id, 'clinicId' => $service->poliklinik_id, 'name' => $service->nama.($service->is_active ? '' : ' (nonaktif)'), 'code' => $service->kode]),
            'doctorsUrl' => route('pelayanan.dokter.by-poli'),
            'nurseCandidates' => app(\App\VisitNurseAssignments::class)->candidates($clinicId),
            'today' => today()->toDateString(),
            'canMarkUrgent' => in_array($request->user()->role, ['super_admin', 'admin', 'pendaftaran', 'dokter'], true),
        ]);
    }

    public function update(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        if ($request->filled('poliklinik_id')) {
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $request->integer('poliklinik_id'));
        }
        app(ClinicScopeResolver::class)->authorizeClinic(request()->user(), $kunjungan->poliklinik_id);
        abort_unless($kunjungan->status === 'menunggu', 422, 'Kunjungan yang sudah dilayani tidak dapat diubah dari pendaftaran.');

        $data = $request->validate([
            'poliklinik_id' => ['required', Rule::exists('poliklinik', 'id')->where('is_active', true)->whereIn('jenis', ['umum', 'gigi'])->whereNull('deleted_at')],
            'layanan_poli_id' => ['required', 'integer', $this->scheduling->serviceRule($request->integer('poliklinik_id'), $kunjungan)],
            'dokter_id' => ['nullable', Rule::exists('nakes', 'id')->where('jabatan', 'dokter')->where('is_active', true)->whereNull('deleted_at')],
            'tanggal' => ['required', 'date_format:Y-m-d'],
            'estimated_arrival_time' => $this->scheduling->estimatedArrivalTimeRules($request->integer('poliklinik_id'), $request->input('tanggal') ?? $kunjungan->tanggal?->toDateString()),
            'jenis_pasien' => ['required', 'in:baru,lama'],
            'catatan' => ['nullable', 'string'],
        ]);
        $data['catatan'] = filled($data['catatan'] ?? null)
            ? trim($data['catatan'])
            : null;
        [$firstNurse, $secondNurse] = app(\App\VisitNurseAssignments::class)->selection($request, (int) $data['poliklinik_id'], (int) $data['layanan_poli_id']);

        $data['status'] = $this->scheduling->registrationStatus((int) $data['layanan_poli_id'], $data['tanggal']);

        $quotaWarning = null;
        DB::transaction(function () use ($kunjungan, $data, $request, $firstNurse, $secondNurse, &$quotaWarning): void {
            Pasien::whereKey($kunjungan->pasien_id)->lockForUpdate()->firstOrFail();
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $lockedVisit->poliklinik_id);
            abort_unless($lockedVisit->status === 'menunggu', 422, 'Kunjungan yang sudah dilayani tidak dapat diubah dari pendaftaran.');
            $request->validate(['layanan_poli_id' => ['required', 'integer', $this->scheduling->serviceRule((int) $data['poliklinik_id'], $lockedVisit)]]);
            if ($lockedVisit->rujukan_internal_id && $lockedVisit->poliklinik_id !== (int) $data['poliklinik_id']) {
                throw ValidationException::withMessages(['poliklinik_id' => 'Poli tujuan terkunci sesuai rujukan internal.']);
            }
            $data['dokter_id'] = $this->scheduling->resolveDoctorForUpdate($lockedVisit, $data['dokter_id'] ?? null, (int) $data['poliklinik_id'], $data['tanggal']);
            $this->scheduling->ensureNoDuplicate($lockedVisit->pasien_id, (int) $data['poliklinik_id'], $data['tanggal'], $lockedVisit->id);
            $quotaWarning = app(ClinicQuota::class)->check($request, (int) $data['poliklinik_id'], $data['tanggal'], $lockedVisit);
            if ((int) $lockedVisit->poliklinik_id !== (int) $data['poliklinik_id']) {
                $data['estimated_arrival_time'] ??= null;
            }
            $pendingReservation = $lockedVisit->isPendingReservation();
            $previous = $lockedVisit->only(['poliklinik_id', 'layanan_poli_id', 'dokter_id', 'tanggal', 'no_antrian', 'estimated_arrival_time', 'arrived_at', 'urgent_registration', 'urgent_reason', 'urgent_marked_by']);
            $slotChanged = (int) $lockedVisit->poliklinik_id !== (int) $data['poliklinik_id']
                || $lockedVisit->tanggal?->toDateString() !== $data['tanggal'];
            $queueNumber = ($pendingReservation || $slotChanged || $lockedVisit->no_antrian === null)
                ? Kunjungan::nextQueueNumber((int) $data['poliklinik_id'], $data['tanggal'])
                : $lockedVisit->no_antrian;
            $lockedVisit->update([
                ...$data,
                'kontrol_pending' => false,
                'no_antrian' => $queueNumber,
                ...($pendingReservation ? ['registered_by' => $request->user()->id] : []),
                ...app(HakLayananVerifier::class)->patient($lockedVisit->pasien, $request),
                ...app(ClinicQuota::class)->urgentData($request, $lockedVisit),
            ]);
            if ($lockedVisit->perawatAssignments()->exists() && ! $request->filled('nurse_assignment_revision')) {
                throw ValidationException::withMessages(['nurse_assignment_revision' => 'Muat ulang penugasan perawat sebelum mengubah kunjungan.']);
            }
            app(\App\VisitNurseAssignments::class)->sync($lockedVisit, $firstNurse, $secondNurse, $request->user()->id, $request->input('nurse_assignment_revision'));
            if ($pendingReservation) {
                app(ClinicalAuditRecorder::class)->record($request, 'reservation.confirm', $lockedVisit->pasien_id, $lockedVisit->id);
            }
            app(ClinicalAuditRecorder::class)->record($request, 'visit.updated', $lockedVisit->pasien_id, $lockedVisit->id, ['previous' => $previous, 'current' => $lockedVisit->only(array_keys($previous))]);
        }, attempts: 5);

        return redirect()->route('pelayanan.kunjungan.show', $kunjungan)->with('success', 'Kunjungan berhasil diperbarui.')->with('warning', $quotaWarning);
    }

    public function arrive(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        abort_unless(in_array($request->user()->role, ['super_admin', 'admin', 'pendaftaran'], true), 403);
        app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $kunjungan->poliklinik_id);
        $data = $request->validate([
            'arrival_time' => ['nullable', 'date_format:H:i'],
            'reason' => ['required_with:arrival_time', 'nullable', 'string', 'max:500'],
        ]);
        $outcome = DB::transaction(function () use ($request, $kunjungan, $data): string {
            Pasien::whereKey($kunjungan->pasien_id)->lockForUpdate()->firstOrFail();
            $visit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $visit->poliklinik_id);
            $correction = filled($data['arrival_time'] ?? null);
            abort_if($visit->tanggal->isFuture() || $visit->isPendingReservation() || $visit->status === 'batal', 422, 'Kedatangan belum dapat dicatat untuk reservasi mendatang, belum dikonfirmasi, atau dibatalkan.');
            if (! $correction) {
                abort_unless($visit->tanggal->isToday() && $visit->status === 'menunggu', 422, 'Gunakan koreksi waktu beralasan untuk pencatatan susulan.');
                $this->scheduling->ensureNoDuplicate($visit->pasien_id, $visit->poliklinik_id, $visit->tanggal->toDateString(), $visit->id);
                if ($visit->arrived_at !== null) {
                    return 'already_recorded';
                }
            }
            $arrival = $correction ? Carbon::parse($visit->tanggal->toDateString().' '.$data['arrival_time'], config('app.timezone')) : now();
            $examinationStart = $visit->pemeriksaan?->started_at;
            if ($arrival->isFuture() || ($examinationStart && $arrival->gt($examinationStart)) || ($visit->finished_at && $arrival->gt($visit->finished_at))) {
                throw ValidationException::withMessages(['arrival_time' => 'Waktu kedatangan tidak boleh melampaui waktu sekarang, mulai pemeriksaan, atau selesai kunjungan.']);
            }
            $previous = $visit->arrived_at?->toIso8601String();
            if ($visit->arrived_at?->equalTo($arrival)) {
                return 'unchanged';
            }
            $visit->update(['arrived_at' => $arrival]);
            app(ClinicalAuditRecorder::class)->record($request, $correction ? 'visit.arrival_corrected' : 'visit.arrived', $visit->pasien_id, $visit->id,
                ['previous' => $previous, 'current' => $arrival->toIso8601String(), 'reason' => $correction ? trim($data['reason']) : null]);

            return $correction ? 'corrected' : 'recorded';
        }, attempts: 5);

        return back()->with('success', match ($outcome) {
            'already_recorded' => 'Waktu kedatangan sudah tercatat.',
            'corrected' => 'Waktu kedatangan berhasil disesuaikan.',
            'unchanged' => 'Waktu kedatangan tidak berubah.',
            default => 'Kedatangan berhasil dicatat.',
        });
    }

    public function destroy(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        app(VisitCancellation::class)->cancel($request, $kunjungan);

        return back()->with('success', 'Kunjungan dibatalkan; riwayat tetap tersimpan.');
    }

    public function batal(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        app(VisitCancellation::class)->cancel($request, $kunjungan);

        return back()->with('success', 'Kunjungan berhasil dibatalkan.');
    }

    /**
     * @param  Collection<int, Poliklinik>  $poliklinikList
     * @return array{clinics: Collection<int, array{id: int, name: string}>}
     */
    private function formOptions(Collection $poliklinikList): array
    {
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail(request()->user());

        return [
            'clinicLocked' => $clinicId !== null,
            'scopedClinicId' => $clinicId,
            'clinics' => $poliklinikList->map(fn (Poliklinik $clinic) => ['id' => $clinic->id, 'name' => $clinic->nama, 'type' => $clinic->jenis]),
            'clinicServices' => LayananPoli::query()->when($clinicId !== null, fn ($query) => $query->where('poliklinik_id', $clinicId))->active()->ordered()->get(['id', 'poliklinik_id', 'nama', 'kode'])->map(fn (LayananPoli $service) => ['id' => $service->id, 'clinicId' => $service->poliklinik_id, 'name' => $service->nama, 'code' => $service->kode]),
            'nurseCandidates' => app(\App\VisitNurseAssignments::class)->candidates($clinicId),
        ];
    }

    public function doctorsByClinic(Request $request): JsonResponse
    {
        if ($request->filled('poliklinik_id')) {
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $request->integer('poliklinik_id'));
        }
        $filters = $request->validate([
            'poliklinik_id' => ['required', 'integer', Rule::exists('poliklinik', 'id')->where('is_active', true)->whereIn('jenis', ['umum', 'gigi'])->whereNull('deleted_at')],
            'tanggal' => ['required', 'date_format:Y-m-d'],
        ]);
        $date = Carbon::parse($filters['tanggal']);

        $doctors = $this->scheduledDoctors((int) $filters['poliklinik_id'], $date)
            ->map(fn (Nakes $doctor): array => ['id' => $doctor->id, 'nama' => $doctor->nama]);

        return response()->json($doctors);
    }

    /**
     * @return Collection<int, Nakes>
     */
    private function scheduledDoctors(int $clinicId, Carbon $date): Collection
    {
        return $this->schedule->doctors($clinicId, $date);
    }
}
