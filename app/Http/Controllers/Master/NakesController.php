<?php

namespace App\Http\Controllers\Master;

use App\ClinicalAuditRecorder;
use App\ClinicScopeResolver;
use App\Http\Controllers\Controller;
use App\JadwalPraktikResolver;
use App\Models\Nakes;
use App\Models\Poliklinik;
use App\Models\User;
use App\Rules\AvailableAccountEmail;
use App\StaffAccountAccess;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class NakesController extends Controller
{
    public function __construct(private StaffAccountAccess $access) {}

    public function index(Request $request): Response
    {
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());
        $base = Nakes::query()->when($clinicId !== null, fn ($query) => $query->where('poliklinik_id', $clinicId));
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'kategori' => ['nullable', 'in:medis,non_medis'],
            'jabatan' => ['nullable', 'string', 'max:50'],
            'poliklinik_id' => ['nullable', 'integer', 'exists:poliklinik,id'],
            'status' => ['nullable', 'in:aktif,nonaktif'],
            'penugasan' => ['nullable', 'in:perlu-perhatian'],
        ]);
        $needsClinic = (clone $base)->where('is_active', true)
            ->whereIn('jabatan', ['dokter', 'perawat', 'bidan', 'terapis_gigi', 'farmasi', 'apotek'])
            ->whereDoesntHave('poliklinik', fn ($query) => $query->registrable());
        $nakes = (clone $base)->with(['user', 'poliklinik'])
            ->when($filters['search'] ?? null, fn ($query, string $search) => $query->where(fn ($subquery) => $subquery
                ->where('nama', 'like', "%{$search}%")
                ->orWhere('kode', 'like', "%{$search}%")))
            ->when($filters['kategori'] ?? null, fn ($query, string $category) => $query->where('kategori', $category))
            ->when($filters['jabatan'] ?? null, fn ($query, string $position) => $query->where('jabatan', $position))
            ->when($filters['poliklinik_id'] ?? null, fn ($query, int $clinicId) => $query->where('poliklinik_id', $clinicId))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('is_active', $status === 'aktif'))
            ->when(isset($filters['penugasan']), fn ($query) => $query->whereIn('id', (clone $needsClinic)->select('id')))
            ->orderBy('nama')
            ->paginate(10)
            ->withQueryString();

        $missingCount = (clone $needsClinic)->count();
        $occupiedRoleSlots = User::occupiedRoleSlots();

        return Inertia::render('master/nakes/index', [
            'missingClinicCount' => $missingCount,
            'stats' => [
                'total' => (clone $base)->count(),
                'active' => (clone $base)->where('is_active', true)->count(),
                'withAccount' => (clone $base)->whereNotNull('user_id')->count(),
                'missingClinic' => $missingCount,
            ],
            'occupiedRoleSlots' => $occupiedRoleSlots,
            'loginPositions' => array_keys(array_filter(Nakes::LOGIN_POSITIONS, fn (string $role): bool => $role !== 'pendaftaran' || $clinicId === null || ! in_array($clinicId, $occupiedRoleSlots['pendaftaran'], true))),
            'canDelete' => $request->user()->isSuperAdmin(),
            'staff' => [
                'data' => $nakes->getCollection()->map(fn (Nakes $staffMember): array => [
                    'id' => $staffMember->id,
                    'code' => $staffMember->kode,
                    'name' => $staffMember->nama,
                    'nik' => $staffMember->nik,
                    'nip' => $staffMember->nip,
                    'ihsNumber' => $staffMember->ihs_number,
                    'birthDate' => $staffMember->tanggal_lahir?->toDateString(),
                    'gender' => $staffMember->jenis_kelamin,
                    'category' => $staffMember->kategori,
                    'position' => $staffMember->jabatan,
                    'clinicId' => $staffMember->poliklinik_id,
                    'clinic' => $staffMember->poliklinik?->nama,
                    'sip' => $staffMember->no_sip,
                    'sipExpiresAt' => $staffMember->sip_berlaku_sampai?->toDateString(),
                    'str' => $staffMember->no_str,
                    'phone' => $staffMember->telepon,
                    'email' => $staffMember->user?->email,
                    'accountActive' => $staffMember->user?->is_active && $staffMember->user->hasRole(...User::ROLES),
                    'active' => $staffMember->is_active,
                ])->values(),
                'currentPage' => $nakes->currentPage(),
                'lastPage' => $nakes->lastPage(),
                'perPage' => $nakes->perPage(),
                'total' => $nakes->total(),
                'from' => $nakes->firstItem(),
                'to' => $nakes->lastItem(),
                'previousUrl' => $nakes->previousPageUrl(),
                'nextUrl' => $nakes->nextPageUrl(),
            ],
            'filters' => [
                'search' => $filters['search'] ?? '',
                'category' => $filters['kategori'] ?? '',
                'position' => $filters['jabatan'] ?? '',
                'clinicId' => isset($filters['poliklinik_id']) ? (string) $filters['poliklinik_id'] : '',
                'status' => $filters['status'] ?? '',
                'assignment' => $filters['penugasan'] ?? '',
            ],
            'categories' => [
                ['value' => 'medis', 'label' => 'Tenaga medis'],
                ['value' => 'non_medis', 'label' => 'Non-medis'],
            ],
            'positions' => [
                ['value' => 'dokter', 'label' => 'Dokter'],
                ['value' => 'perawat', 'label' => 'Perawat'],
                ['value' => 'bidan', 'label' => 'Bidan'],
                ['value' => 'terapis_gigi', 'label' => 'Terapis gigi dan mulut'],
                ['value' => 'lab', 'label' => 'Petugas laboratorium'],
                ['value' => 'farmasi', 'label' => 'Farmasi / TTK'],
                ['value' => 'apotek', 'label' => 'Apoteker'],
                ['value' => 'pendaftaran', 'label' => 'Petugas pendaftaran'],
            ],
            'clinicLocked' => $clinicId !== null,
            'scopedClinicId' => $clinicId,
            'clinics' => Poliklinik::registrable()->when($clinicId !== null, fn ($query) => $query->whereKey($clinicId))->orderBy('nama')->get(['id', 'nama'])->map(fn (Poliklinik $clinic): array => ['id' => $clinic->id, 'name' => $clinic->nama])->values(),
        ]);
    }

    public function store(Request $request, JadwalPraktikResolver $schedule, ClinicalAuditRecorder $audit): RedirectResponse
    {
        $this->normalizeIdentity($request);
        $resolver = app(ClinicScopeResolver::class);
        if (! $request->user()->isSuperAdmin()) {
            if ($request->filled('poliklinik_id')) {
                $resolver->authorizeClinic($request->user(), $request->integer('poliklinik_id'));
            }
            $request->merge(['poliklinik_id' => $resolver->requireClinicId($request->user())]);
        }
        $requiresLogin = $request->boolean('buat_akun');
        $data = $request->validate([
            'nama' => ['required', 'string', 'max:200'],
            'nik' => ['nullable', 'digits:16'],
            'nip' => ['nullable', 'regex:/^[0-9]{8,30}$/'],
            'ihs_number' => ['nullable', 'string', 'max:32'],
            'tanggal_lahir' => ['nullable', 'date', 'before:today'],
            'jenis_kelamin' => ['nullable', 'in:L,P'],
            'kategori' => ['required', 'in:medis,non_medis'],
            'jabatan' => ['required', Rule::in(['dokter', 'perawat', 'bidan', 'terapis_gigi', 'farmasi', 'apotek', 'pendaftaran', 'lab', 'petugas_lab'])],
            'poliklinik_id' => ['required_if:jabatan,dokter,perawat,bidan,terapis_gigi,farmasi,apotek,pendaftaran', 'nullable', Rule::exists('poliklinik', 'id')->where('is_active', true)->whereIn('jenis', ['umum', 'gigi'])->whereNull('deleted_at')],
            'no_sip' => ['nullable', 'string', 'max:100'],
            'sip_berlaku_sampai' => ['nullable', 'date'],
            'no_str' => ['nullable', 'string', 'max:100', $this->uniqueStr()],
            'telepon' => ['nullable', 'string', 'max:20'],
            'is_active' => ['boolean'],
            'buat_akun' => ['boolean'],
            'email' => [Rule::excludeIf(! $requiresLogin), 'required', 'email', 'max:255', new AvailableAccountEmail],
            'password' => [Rule::excludeIf(! $requiresLogin), 'required', 'string', 'min:8'],
        ]);

        $isActive = $request->boolean('is_active', true);
        $loginRole = Nakes::LOGIN_POSITIONS[$data['jabatan']] ?? null;
        if ($requiresLogin && (! $loginRole || ! $isActive)) {
            throw ValidationException::withMessages(['buat_akun' => 'Akun hanya dapat dibuat untuk profil aktif dengan jabatan yang berhak mengakses aplikasi.']);
        }

        $this->access->save($loginRole ?? '', $requiresLogin, null, function () use ($data, $request, $schedule, $audit, $requiresLogin, $loginRole, $isActive): void {
            $userId = null;
            if ($requiresLogin) {
                $user = User::create([
                    'name' => $data['nama'],
                    'email' => $data['email'],
                    'password' => Hash::make($data['password']),
                    'role' => $loginRole,
                    'poliklinik_id' => in_array($loginRole, User::POLI_SLOT_ROLES, true) ? ($data['poliklinik_id'] ?? null) : null,
                    'is_active' => $isActive,
                    'must_change_password' => true,
                ]);
                $userId = $user->id;
            }

            $staffMember = Nakes::create([
                'kode' => 'TMP-'.Str::random(20),
                'nama' => $data['nama'],
                'nik' => $data['nik'] ?? null,
                'nip' => $data['nip'] ?? null,
                'ihs_number' => $data['ihs_number'] ?? null,
                'tanggal_lahir' => $data['tanggal_lahir'] ?? null,
                'jenis_kelamin' => $data['jenis_kelamin'] ?? null,
                'kategori' => $data['kategori'],
                'jabatan' => $data['jabatan'],
                'poliklinik_id' => $data['poliklinik_id'] ?? null,
                'no_sip' => $data['no_sip'] ?? null,
                'sip_berlaku_sampai' => $data['sip_berlaku_sampai'] ?? null,
                'no_str' => $data['no_str'] ?? null,
                'str_berlaku_sampai' => null,
                'telepon' => $data['telepon'] ?? null,
                'user_id' => $userId,
                'is_active' => $isActive,
            ]);
            $staffMember->update(['kode' => $this->staffCode($staffMember)]);
            if ($staffMember->jabatan === 'dokter' && $staffMember->is_active) {
                $schedule->applyAsnTemplate($staffMember->id, (int) $data['poliklinik_id'], today()->toDateString());
            }
            $audit->record($request, 'staff.created', metadata: ['staff_id' => $staffMember->id, 'user_id' => $userId]);
        }, 'buat_akun', isset($data['poliklinik_id']) ? (int) $data['poliklinik_id'] : null);

        return back()->with('success', 'Data nakes berhasil ditambahkan.');
    }

    public function update(Request $request, Nakes $nake, ClinicalAuditRecorder $audit): RedirectResponse
    {
        app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $nake->poliklinik_id);
        $this->normalizeIdentity($request);
        $resolver = app(ClinicScopeResolver::class);
        if (! $request->user()->isSuperAdmin()) {
            if ($request->filled('poliklinik_id')) {
                $resolver->authorizeClinic($request->user(), $request->integer('poliklinik_id'));
            }
            $request->merge(['poliklinik_id' => $resolver->requireClinicId($request->user())]);
        }
        $data = $request->validate([
            'nama' => ['required', 'string', 'max:200'],
            'nik' => ['nullable', 'digits:16'],
            'nip' => ['nullable', 'regex:/^[0-9]{8,30}$/'],
            'ihs_number' => ['nullable', 'string', 'max:32'],
            'tanggal_lahir' => ['nullable', 'date', 'before:today'],
            'jenis_kelamin' => ['nullable', 'in:L,P'],
            'kategori' => ['required', 'in:medis,non_medis'],
            'jabatan' => ['required', Rule::in(['dokter', 'perawat', 'bidan', 'terapis_gigi', 'farmasi', 'apotek', 'pendaftaran', 'lab', 'petugas_lab'])],
            'poliklinik_id' => ['required_if:jabatan,dokter,perawat,bidan,terapis_gigi,farmasi,apotek,pendaftaran', 'nullable', Rule::exists('poliklinik', 'id')->where('is_active', true)->whereIn('jenis', ['umum', 'gigi'])->whereNull('deleted_at')],
            'no_sip' => ['nullable', 'string', 'max:100'],
            'sip_berlaku_sampai' => ['nullable', 'date'],
            'no_str' => ['nullable', 'string', 'max:100', $this->uniqueStr($nake)],
            'telepon' => ['nullable', 'string', 'max:20'],
            'is_active' => ['boolean'],
        ]);

        $data['is_active'] = $request->boolean('is_active', $nake->is_active);
        DB::transaction(function () use ($nake, $data, $request, $audit): void {
            $nake = Nakes::query()->lockForUpdate()->findOrFail($nake->id);
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $nake->poliklinik_id);
            $account = $nake->user()->lockForUpdate()->first();
            abort_if(! $request->user()->isSuperAdmin() && $account !== null && ! $this->access->manageableUsers($request->user())->whereKey($account->id)->exists(), 403);

            if ($account && $data['jabatan'] !== $nake->jabatan
                && (Nakes::LOGIN_POSITIONS[$data['jabatan']] ?? null) !== $account->role) {
                throw ValidationException::withMessages(['jabatan' => 'Jabatan tidak sesuai dengan peran akun tertaut. Ubah penautan akun di Manajemen Pengguna.']);
            }

            if (! $data['is_active'] && $account?->is($request->user())) {
                throw ValidationException::withMessages(['is_active' => 'Profil yang terhubung dengan akun Anda sendiri tidak dapat dinonaktifkan.']);
            }

            if ($account && in_array($account->role, User::POLI_SLOT_ROLES, true) && $account->poliklinik_id !== (int) $data['poliklinik_id']) {
                throw ValidationException::withMessages(['poliklinik_id' => 'Ubah poli akun pendaftaran melalui Manajemen Pengguna terlebih dahulu.']);
            }
            $positionChanged = $data['kategori'] !== $nake->kategori || $data['jabatan'] !== $nake->jabatan;
            $privilegeChanged = $positionChanged
                || (int) ($data['poliklinik_id'] ?? 0) !== (int) ($nake->poliklinik_id ?? 0)
                || ($data['no_sip'] ?? null) !== $nake->no_sip
                || ($data['no_str'] ?? null) !== $nake->no_str;
            $nake->update([...$data, 'str_berlaku_sampai' => null]);
            if ($positionChanged) {
                $nake->update(['kode' => $this->staffCode($nake)]);
            }
            if (! $nake->is_active && $account?->is_active) {
                $account->revokeAccess();
            } elseif ($privilegeChanged && $account) {
                $account->forceFill([
                    'session_version' => ((int) $account->session_version) + 1,
                    'remember_token' => null,
                ])->save();
                DB::table('sessions')->where('user_id', $account->id)->delete();
            }
            $audit->record($request, 'staff.updated', metadata: ['staff_id' => $nake->id, 'user_id' => $nake->user_id, 'active' => $nake->is_active]);
        }, attempts: 3);

        return back()->with('success', 'Data nakes berhasil diperbarui.');
    }

    public function destroy(Request $request, Nakes $nake, ClinicalAuditRecorder $audit): RedirectResponse
    {
        abort_unless($request->user()->isSuperAdmin(), 403, 'Penghapusan profil tenaga kerja hanya dilakukan Super Admin.');
        app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $nake->poliklinik_id);
        DB::transaction(function () use ($nake, $request, $audit): void {
            $nake = Nakes::query()->lockForUpdate()->findOrFail($nake->id);
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $nake->poliklinik_id);
            $account = $nake->user()->lockForUpdate()->first();
            abort_if(! $request->user()->isSuperAdmin() && $account !== null && ! $this->access->manageableUsers($request->user())->whereKey($account->id)->exists(), 403);
            if ($account?->is($request->user())) {
                throw ValidationException::withMessages(['staff' => 'Profil yang terhubung dengan akun Anda sendiri tidak dapat diarsipkan.']);
            }
            if ($account?->is_active) {
                $account->revokeAccess();
            }
            $nake->delete();
            $audit->record($request, 'staff.archived', metadata: ['staff_id' => $nake->id, 'user_id' => $nake->user_id]);
        });

        return back()->with('success', 'Data nakes berhasil dihapus.');
    }

    private function uniqueStr(?Nakes $except = null): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) use ($except): void {
            if (is_string($value) && Nakes::withTrashed()->whereRaw('UPPER(TRIM(no_str)) = ?', [$value])
                ->when($except, fn ($query, Nakes $staff) => $query->whereKeyNot($staff->id))->exists()) {
                $fail('Nomor STR sudah tercatat pada profil lain.');
            }
        };
    }

    private function normalizeIdentity(Request $request): void
    {
        $value = $request->input('no_str');
        if (is_string($value)) {
            $request->merge(['no_str' => in_array(trim($value), ['', '-'], true)
                ? null : str($value)->trim()->upper()->toString()]);
        }
    }

    private function staffCode(Nakes $staff): string
    {
        $positions = [
            'dokter' => 'DOK', 'perawat' => 'PRW', 'bidan' => 'BDN', 'terapis_gigi' => 'TGM',
            'farmasi' => 'TTK', 'apotek' => 'APT', 'pendaftaran' => 'PDF', 'lab' => 'LAB', 'petugas_lab' => 'LAB',
        ];

        return sprintf('SDM-%s-%s-%06d', $staff->kategori === 'medis' ? 'MED' : 'NON', $positions[$staff->jabatan], $staff->id);
    }
}
