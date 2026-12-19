<?php

namespace App\Http\Middleware;

use App\ClinicalSessionSettings;
use App\ClinicalWorkflowSettings;
use App\ClinicScopeResolver;
use App\DoctorAccessService;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\ProcedureSignatureSession;
use App\Models\RujukanInternal;
use App\NurseQueueCounts;
use App\PerawatClinicResolver;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        if ($request->routeIs('medical-document.verify', 'procedure-signature.patient', 'procedure-signature.pair', 'procedure-signature.sign', 'procedure-signature.complete')) {
            return parent::share($request);
        }
        $user = $request->user();
        $practiceClinic = $user ? app(ClinicScopeResolver::class)->clinic($user) : null;

        return [
            ...parent::share($request),
            'sessionSecurity' => $user ? [
                'userId' => $user->id,
                'serverNow' => now()->getTimestampMs(),
                'expiresAt' => ((int) $request->session()->get('clinical_last_activity', now()->timestamp) + ClinicalSessionSettings::minutes() * 60) * 1000,
                'idleMinutes' => ClinicalSessionSettings::minutes(),
                'mustChangePassword' => (bool) $user->must_change_password,
            ] : null,
            'adminQueues' => fn (): ?array => $this->adminQueues($request),
            'nurseQueues' => fn (): ?array => $this->nurseQueues($request),
            'doctorQueues' => fn (): ?array => $this->doctorQueues($request),
            'registrationReferralCount' => fn (): ?int => $this->registrationReferralCount($request),
            'pharmacyQueues' => fn (): ?array => $this->pharmacyQueues($request),
            'auth' => [
                'user' => $user ? [
                    ...$user->only('id', 'name', 'email', 'role'),
                    'isSuperAdmin' => $user->isSuperAdmin(),
                    'clinicId' => $practiceClinic?->id,
                    'roleLabel' => $user->role_label,
                    'canManageMedicines' => ClinicalWorkflowSettings::canManageMedicines($user),
                    'clinicType' => $practiceClinic?->is_active ? $practiceClinic->jenis : null,
                    'clinicName' => $practiceClinic?->is_active ? $practiceClinic->nama : null,
                    'photoUrl' => $user->photo_path ? route('profile.photo', ['v' => basename($user->photo_path)]) : null,
                    'hasSigningPin' => $user->supportsSigningPin() && $user->hasSigningPin(),
                    'mustSetupSigningPin' => $user->supportsSigningPin() && (bool) $user->must_setup_signing_pin,
                ] : null,
            ],
            'flash' => [
                'nonce' => fn (): ?string => ($request->session()->has('success') || $request->session()->has('error') || $request->session()->has('warning') || $request->session()->has('info')) ? (string) Str::uuid() : null,
                'success' => fn (): ?string => $request->session()->get('success'),
                'error' => fn (): ?string => $request->session()->get('error'),
                'warning' => fn (): ?string => $request->session()->get('warning'),
                'info' => fn (): ?string => $request->session()->get('info'),
            ],
        ];
    }

    /** @return array{assessment: int, treatments: int, examinations: int, handovers: int}|null */
    private function adminQueues(Request $request): ?array
    {
        $user = $request->user();
        if (! $user?->isAnyAdmin()) {
            return null;
        }

        $clinicId = null;
        $nurses = app(NurseQueueCounts::class);
        $dueVisits = Kunjungan::query()->whereDate('tanggal', '<=', today()->toDateString());
        if ($user->isSuperAdmin()) {
            $counts = $nurses->forAllClinics();
        } else {
            if (app(ClinicScopeResolver::class)->clinic($user) === null) {
                return ['assessment' => 0, 'treatments' => 0, 'examinations' => 0, 'handovers' => 0];
            }
            $clinicId = app(ClinicScopeResolver::class)->requireClinicId($user);
            $counts = $nurses->forClinic($clinicId);
            $dueVisits->where('poliklinik_id', $clinicId);
        }

        return [
            ...$counts,
            'examinations' => $dueVisits->where('status', 'pemeriksaan')->whereDoesntHave('pemeriksaan')
                ->whereDoesntHave('layananPoli', fn (Builder $service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))->count(),
            'handovers' => $this->pendingHandovers($clinicId),
        ];
    }

    /**
     * @return array{
     *     assessment: int,
     *     treatments: int,
     *     witnesses: int,
     *     confirmations: list<array{key: string, kind: string, title: string, description: string, actionLabel: string, url: string}>,
     *     notifications: list<array{key: string, kind: string, title: string, description: string, actionLabel: string, url: string}>
     * }|null
     */
    private function nurseQueues(Request $request): ?array
    {
        $user = $request->user();
        if (! $user?->isPerawat()) {
            return null;
        }

        $nurse = app(PerawatClinicResolver::class)->assignedNakes($user);
        if ($nurse === null) {
            return ['assessment' => 0, 'treatments' => 0, 'witnesses' => 0, 'confirmations' => [], 'notifications' => []];
        }

        $clinicId = (int) $nurse->poliklinik_id;
        $counts = app(NurseQueueCounts::class)->forClinic($clinicId);

        $witnessSessions = ProcedureSignatureSession::pending()
            ->where('doctor_id', '!=', $user->id)
            ->when(! in_array(ClinicalWorkflowSettings::current()['procedure_signature_method'], ['nurse_device', 'keduanya'], true), fn ($query) => $query->whereNotNull('signed_at'))
            ->whereHas('procedure', fn ($query) => $query->whereNull('voided_at')->whereNull('performed_at')
                ->where('execution_status', 'pending')
                ->whereHas('kunjungan', fn ($visits) => $visits
                    ->where('poliklinik_id', $clinicId)
                    ->whereIn('status', ['pemeriksaan', 'tindakan'])))
            ->with('procedure.kunjungan.pasien:id,nama,no_rm')
            ->latest('signed_at')
            ->limit(5)
            ->get();

        $pendingTreatmentVisits = Kunjungan::query()
            ->where('poliklinik_id', $clinicId)
            ->where('status', 'tindakan')
            ->whereHas('pemeriksaan', fn ($query) => $query->whereNotNull('signed_at'))
            ->whereHas('tindakanKunjungan', fn ($query) => $query
                ->where('execution_role', 'perawat')
                ->where('execution_status', 'pending'))
            ->with([
                'pasien:id,nama,no_rm',
                'tindakanKunjungan' => fn ($query) => $query
                    ->where('execution_role', 'perawat')
                    ->where('execution_status', 'pending')
                    ->with('tindakan:id,nama'),
            ])
            ->latest('updated_at')
            ->limit(5)
            ->get();

        $confirmations = [];
        foreach ($witnessSessions as $session) {
            $visit = $session->procedure?->kunjungan;
            $patient = $visit?->pasien?->nama ?? 'Pasien';
            $procedure = (string) ($session->snapshot['plan']['name'] ?? 'Tindakan medis');
            $visitNumber = $visit?->no_kunjungan ?? '';
            $confirmations[] = [
                'key' => 'witness:'.$session->id,
                'kind' => 'witness',
                'title' => 'Konfirmasi saksi persetujuan tindakan',
                'description' => trim($patient.' · '.$procedure.($visitNumber ? ' ('.$visitNumber.')' : '')),
                'actionLabel' => 'Konfirmasi saksi',
                'url' => route('procedure-signature.show', $session),
            ];
        }

        foreach ($pendingTreatmentVisits as $visit) {
            $procedures = $visit->tindakanKunjungan
                ->map(fn ($item): string => (string) ($item->nama_tindakan ?: $item->nama_tindakan_manual ?: $item->tindakan?->nama ?: ''))
                ->filter()
                ->values();
            $summary = $procedures->count() > 1
                ? $procedures->first().' (+'.($procedures->count() - 1).' lainnya)'
                : ($procedures->first() ?? 'Tindakan keperawatan');
            $confirmations[] = [
                'key' => 'treatment:'.$visit->id,
                'kind' => 'treatment',
                'title' => 'Konfirmasi tindakan keperawatan',
                'description' => trim(($visit->pasien?->nama ?? 'Pasien').' · '.$summary.' ('.$visit->no_kunjungan.')'),
                'actionLabel' => 'Buka tindakan',
                'url' => route('pelayanan.tindakan.show', $visit).'#pelaksanaan-tindakan',
            ];
        }

        return [
            ...$counts,
            'witnesses' => $witnessSessions->count(),
            'confirmations' => array_slice($confirmations, 0, 5),
            'notifications' => app(NurseQueueCounts::class)->assessmentVisits($clinicId)
                ->with(['pasien:id,nama', 'screening:id,kunjungan_id'])->latest('tanggal')->latest('created_at')->latest('id')->limit(5)->get()
                ->map(fn (Kunjungan $visit): array => [
                    'key' => 'assessment:'.$visit->id,
                    'kind' => 'assessment',
                    'title' => $visit->status === 'menunggu' ? 'Pasien menunggu pengkajian' : 'Pengkajian awal berlanjut',
                    'description' => $visit->pasien?->nama ?? $visit->no_kunjungan,
                    'actionLabel' => $visit->status === 'menunggu' ? 'Buka antrean' : 'Lihat pengkajian',
                    'url' => $visit->status === 'screening' && $visit->screening !== null
                        ? route('pelayanan.screening.show', $visit)
                        : route('pelayanan.screening.index', ['search' => $visit->no_kunjungan]),
                ])->all(),
        ];
    }

    /** @return array{examinations: int, directMedicinePending: int, notifications: array}|null */
    private function doctorQueues(Request $request): ?array
    {
        $doctor = $request->user()?->role === 'dokter' ? $request->user()->nakes : null;

        if (! $doctor?->is_active) {
            return null;
        }

        $pending = FarmasiMandiri::query()->forClinic((int) $doctor->poliklinik_id)->waitingVerification()
            ->where(fn (Builder $query) => $query->whereNull('dokter_id')->orWhere('dokter_id', $doctor->id));
        $directVisits = Kunjungan::query()->where('poliklinik_id', $doctor->poliklinik_id)
            ->where('dokter_id', $doctor->id)->whereDate('tanggal', '<=', today()->toDateString())
            ->where('status', 'pemeriksaan')->whereDoesntHave('pemeriksaan')
            ->whereHas('layananPoli', fn (Builder $service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']));
        $examinations = app(DoctorAccessService::class)->visibleVisits($request->user(), today()->toDateString())
            ->whereDate('tanggal', '<=', today()->toDateString())->where('status', 'pemeriksaan')->whereDoesntHave('pemeriksaan')
            ->whereDoesntHave('layananPoli', fn (Builder $service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']));

        return [
            'examinations' => (clone $examinations)->count(),
            'directMedicinePending' => (clone $pending)->count() + (clone $directVisits)->count(),
            'notifications' => array_slice([
                ...(clone $examinations)->with('pasien:id,nama')->latest('tanggal')->limit(5)->get()
                    ->map(fn (Kunjungan $visit): array => [
                        'key' => 'examination:'.$visit->id, 'kind' => 'examination', 'title' => 'Pasien menunggu pemeriksaan',
                        'description' => $visit->pasien?->nama ?? $visit->no_kunjungan, 'actionLabel' => 'Lihat pemeriksaan',
                        'url' => route('pelayanan.pemeriksaan.show', $visit),
                    ])->all(),
                ...(clone $directVisits)->with('pasien:id,nama')->orderBy('tanggal')->limit(5)->get()
                    ->map(fn (Kunjungan $visit): array => [
                        'key' => 'direct-visit:'.$visit->id, 'kind' => 'verification', 'title' => 'Asesmen obat langsung',
                        'description' => $visit->pasien?->nama ?? $visit->no_kunjungan, 'actionLabel' => 'Mulai asesmen',
                        'url' => route('dokter.obat-langsung.create', ['kunjungan_id' => $visit->id]),
                    ])->all(),
                ...(clone $pending)->with('obat:id,nama')->latest('created_at')->limit(5)->get()
                    ->map(fn (FarmasiMandiri $item): array => [
                        'key' => 'verify:'.$item->id, 'kind' => 'verification', 'title' => 'Permintaan obat langsung',
                        'description' => $item->obat?->nama ?? 'Obat menunggu verifikasi', 'actionLabel' => 'Verifikasi',
                        'url' => route('dokter.obat-langsung.index', ['highlight' => $item->id]),
                    ])->all(),
            ], 0, 15),
        ];
    }

    /** @return array{handovers: int, directMedicineReady: int, directMedicineWaiting: int, notifications: array}|null */
    private function pharmacyQueues(Request $request): ?array
    {
        if ($request->user()?->role !== 'farmasi') {
            return null;
        }

        $clinic = app(ClinicScopeResolver::class)->clinic($request->user());

        if (! $clinic) {
            return ['handovers' => 0, 'directMedicineReady' => 0, 'directMedicineWaiting' => 0, 'notifications' => []];
        }

        $records = FarmasiMandiri::query()->forClinic($clinic->id);
        $ready = (clone $records)->readyToDispense()->with('obat:id,nama')->latest('updated_at')->limit(5)->get();
        $rejected = (clone $records)->where('status', FarmasiMandiri::STATUS_REJECTED)
            ->whereDate('verified_at', today())->with('obat:id,nama')->latest('verified_at')->limit(5)->get();
        $notifications = $ready->concat($rejected);
        $handovers = Kunjungan::query()->where('poliklinik_id', $clinic->id)
            ->whereHas('poliklinik', fn (Builder $poliklinik) => $poliklinik->registrable())
            ->whereDate('tanggal', '<=', today()->toDateString())->where('status', 'farmasi')
            ->whereDoesntHave('farmasi', fn (Builder $items) => $items->where('status', 'selesai'));

        return [
            'handovers' => (clone $handovers)->count(),
            'directMedicineReady' => (clone $records)->readyToDispense()->count(),
            'directMedicineWaiting' => (clone $records)->waitingVerification()->count(),
            'notifications' => (clone $handovers)->with('pasien:id,nama')->latest('tanggal')->limit(5)->get()
                ->map(fn (Kunjungan $visit): array => [
                    'key' => 'handover:'.$visit->id, 'kind' => 'handover', 'title' => 'Penyerahan resep menunggu',
                    'description' => $visit->pasien?->nama ?? $visit->no_kunjungan, 'actionLabel' => 'Lihat penyerahan',
                    'url' => route('pelayanan.farmasi.show', $visit),
                ])->concat($notifications->map(fn (FarmasiMandiri $item): array => [
                    'key' => $item->status.':'.$item->id, 'kind' => $item->status,
                    'title' => $item->status === FarmasiMandiri::STATUS_REJECTED ? 'Permintaan obat ditolak' : 'Obat langsung siap diserahkan',
                    'description' => $item->obat?->nama ?? 'Obat langsung',
                    'actionLabel' => $item->status === FarmasiMandiri::STATUS_REJECTED ? 'Lihat' : 'Siapkan & Serahkan',
                    'url' => $item->status === FarmasiMandiri::STATUS_REJECTED
                        ? route('farmasi.pemberian-obat.index') : route('farmasi.pemberian-obat.handover.form', $item),
                ]))->take(15)->values()->all(),
        ];
    }

    private function registrationReferralCount(Request $request): ?int
    {
        if ($request->user()?->role !== 'pendaftaran') {
            return null;
        }

        $clinics = app(ClinicScopeResolver::class);
        if ($clinics->clinic($request->user()) === null) {
            return 0;
        }
        $clinicId = $clinics->requireClinicId($request->user());

        return RujukanInternal::query()->where('ke_poli_id', $clinicId)->where('status', 'menunggu')
            ->whereHas('kunjungan', fn (Builder $visit) => $visit->where('status', '!=', 'batal'))
            ->whereHas('kePoli', fn (Builder $clinic) => $clinic->where('is_active', true)->whereIn('jenis', ['umum', 'gigi']))
            ->whereDoesntHave('kunjunganTujuanTerakhir', fn (Builder $visit) => $visit
                ->whereIn('status', ['selesai', 'menunggu', 'screening', 'pemeriksaan', 'tindakan', 'farmasi']))
            ->count();
    }

    private function pendingHandovers(?int $clinicId = null): int
    {
        return Kunjungan::query()
            ->whereHas('poliklinik', fn (Builder $clinic) => $clinic->registrable())
            ->when($clinicId !== null, fn (Builder $query) => $query->where('poliklinik_id', $clinicId))
            ->whereDate('tanggal', '<=', today()->toDateString())
            ->where('status', 'farmasi')
            ->whereDoesntHave('farmasi', fn (Builder $records) => $records->where('status', 'selesai'))
            ->count();
    }
}
