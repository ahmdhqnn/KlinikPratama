<?php

namespace App\Http\Middleware;

use App\ClinicalWorkflowSettings;
use App\ClinicScopeResolver;
use App\DoctorAccessService;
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
                'expiresAt' => ((int) $request->session()->get('clinical_last_activity', now()->timestamp) + config('clinical_security.idle_minutes') * 60) * 1000,
                'idleMinutes' => config('clinical_security.idle_minutes'),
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
            'examinations' => $dueVisits->where('status', 'pemeriksaan')->whereDoesntHave('pemeriksaan')->count(),
            'handovers' => $this->pendingHandovers($clinicId),
        ];
    }

    /**
     * @return array{
     *     assessment: int,
     *     treatments: int,
     *     witnesses: int,
     *     confirmations: list<array{key: string, kind: string, title: string, description: string, actionLabel: string, url: string}>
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
            return ['assessment' => 0, 'treatments' => 0, 'witnesses' => 0, 'confirmations' => []];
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
        ];
    }

    /** @return array{examinations: int}|null */
    private function doctorQueues(Request $request): ?array
    {
        $doctor = $request->user()?->role === 'dokter' ? $request->user()->nakes : null;

        if (! $doctor?->is_active) {
            return null;
        }

        return ['examinations' => app(DoctorAccessService::class)->visibleVisits($request->user(), today()->toDateString())
            ->whereDate('tanggal', '<=', today()->toDateString())->where('status', 'pemeriksaan')->whereDoesntHave('pemeriksaan')->count()];
    }

    /** @return array{handovers: int}|null */
    private function pharmacyQueues(Request $request): ?array
    {
        if ($request->user()?->role !== 'farmasi') {
            return null;
        }

        $clinic = app(ClinicScopeResolver::class)->clinic($request->user());

        return ['handovers' => $clinic ? $this->pendingHandovers($clinic->id) : 0];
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
            ->when($clinicId !== null, fn (Builder $query) => $query->where('poliklinik_id', $clinicId))
            ->where('status', 'farmasi')
            ->whereDoesntHave('farmasi', fn (Builder $records) => $records->where('status', 'selesai'))
            ->count();
    }
}
