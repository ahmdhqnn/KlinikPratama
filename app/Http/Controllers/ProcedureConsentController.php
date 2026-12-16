<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicalSigningVerification;
use App\ClinicalWorkflowSettings;
use App\Models\InformedConsent;
use App\Models\Kunjungan;
use App\Models\ProcedureSignatureSession;
use App\Models\TindakanKunjungan;
use App\ProcedureConsentService;
use App\Rules\ClinicalSigningCredential;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class ProcedureConsentController extends Controller
{
    private function authorizeVisit(Request $request, Kunjungan $visit, TindakanKunjungan $procedure, bool $write = false): void
    {
        Gate::authorize('viewClinical', $visit);
        abort_unless((int) $procedure->kunjungan_id === $visit->id, 404);
        abort_if($write && $request->user()->role !== 'dokter', 403);
        abort_if($write && $visit->status === 'batal', 409, 'Kunjungan dibatalkan.');
    }

    public function storeInline(Request $request, TindakanKunjungan $tindakan, ProcedureConsentService $service, ClinicalAuditRecorder $audit): RedirectResponse
    {
        $visit = $tindakan->kunjungan()->with(['poliklinik', 'pasien'])->firstOrFail();
        $this->authorizeVisit($request, $visit, $tindakan, true);
        abort_unless($visit->poliklinik?->jenis === 'gigi', 404);
        abort_unless((bool) (ClinicalWorkflowSettings::current()['gigi_inline_consent'] ?? true), 422, 'Konfirmasi consent inline dinonaktifkan oleh pengaturan klinik.');

        $requirement = $service->effectiveRequirement($visit, $tindakan);
        abort_if(
            $requirement['mode'] === 'written',
            422,
            'Tindakan invasif wajib menggunakan halaman persetujuan tertulis (tanda tangan).'
        );

        $data = $request->validate([
            'confirmed' => ['required', 'accepted'],
            'signer_name' => ['nullable', 'string', 'max:150'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], [
            'confirmed.required' => 'Konfirmasi penjelasan dan persetujuan tindakan terlebih dahulu.',
            'confirmed.accepted' => 'Konfirmasi penjelasan dan persetujuan tindakan terlebih dahulu.',
        ]);

        $decision = $requirement['mode'] === 'general_consent' ? 'not_required' : 'oral';
        $signerName = filled($data['signer_name'] ?? null)
            ? trim((string) $data['signer_name'])
            : ($visit->pasien?->nama ?? 'Pasien');

        DB::transaction(function () use ($request, $visit, $tindakan, &$decision, $service, $signerName, $data, $audit): void {
            $lockedProcedure = TindakanKunjungan::query()->whereKey($tindakan->id)->lockForUpdate()->firstOrFail();
            abort_if($lockedProcedure->performed_at !== null || $lockedProcedure->execution_status === 'completed', 409, 'Tindakan sudah dilaksanakan.');
            $requirement = $service->effectiveRequirement($visit, $lockedProcedure);
            abort_if($requirement['mode'] === 'written' || $requirement['mode'] === 'conditional', 422, 'Buka halaman persetujuan tindakan untuk mengikuti ketentuan SOP.');
            $decision = $requirement['mode'] === 'general_consent' ? 'not_required' : 'oral';
            abort_if($decision === 'not_required' && ! $service->generalConsentPermitsRoutine($visit), 422, 'Persetujuan Umum belum aktif atau telah ditolak.');
            abort_if($service->hasPendingSignature($lockedProcedure), 422, 'Selesaikan atau batalkan sesi tanda tangan tindakan yang masih terbuka.');
            $template = $requirement['template'];
            $plan = $service->plan($lockedProcedure);
            $planHash = $service->planHash($lockedProcedure);
            $latestConsent = InformedConsent::query()->where('tindakan_kunjungan_id', $lockedProcedure->id)->latest('id')->first();
            abort_if(in_array($latestConsent?->decision, ['accepted', 'refused', 'withdrawn'], true), 422, 'Keputusan pasien sudah tercatat. Buka halaman persetujuan tindakan untuk meninjau riwayatnya.');
            abort_if($decision === 'not_required' && $latestConsent?->decision === 'oral', 422, 'Persetujuan lisan sudah tercatat. Buka halaman persetujuan tindakan untuk meninjau riwayatnya.');
            if ($latestConsent && $latestConsent->plan_hash === $planHash && $latestConsent->decision === $decision
                && ($latestConsent->procedure_snapshot['consent_template']['revision'] ?? null) === $template?->revision()) {
                return;
            }

            InformedConsent::query()->create([
                'kunjungan_id' => $visit->id,
                'pasien_id' => $visit->pasien_id,
                'dokter_id' => $visit->dokter_id,
                'tanggal' => now()->toDateString(),
                'tindakan_id' => $lockedProcedure->tindakan_id,
                'tindakan_kunjungan_id' => $lockedProcedure->id,
                'request_id' => (string) Str::uuid(),
                'plan_hash' => $planHash,
                'text_version' => ProcedureConsentService::VERSION,
                'jenis' => $decision,
                'decision' => $decision,
                'setuju' => true,
                'nama_penandatangan' => $signerName,
                'hubungan_pasien' => 'patient',
                'witness_name' => $visit->screening?->petugas?->nama,
                'recorded_by' => $request->user()->id,
                'recorded_at' => now(),
                'reason' => filled($data['note'] ?? null)
                    ? trim((string) $data['note'])
                    : ($decision === 'not_required' ? 'Tindakan rutin sesuai General Consent aktif.' : 'Persetujuan lisan dikonfirmasi langsung oleh dokter gigi.'),
                'explanation' => $template?->explanation ?? [
                    'indication' => 'Sesuai pemeriksaan klinis dokter gigi.',
                    'method' => $plan['name'],
                ],
                'template_id' => $template?->id,
                'template_version' => $template?->version,
                'template_revision' => $template?->revision(),
                'procedure_snapshot' => [
                    ...$plan,
                    'plan' => $plan,
                    'effective_mode' => $requirement['mode'],
                    'effective_source' => $requirement['source'],
                    ...($template ? ['consent_template' => [
                        ...$template->only(['id', 'version', 'mode', 'sop_reference', 'trigger_condition']),
                        'revision' => $template->revision(),
                    ]] : []),
                    'inline_confirmed' => true,
                    'recorded_by_role' => 'dokter',
                ],
            ]);

            $audit->record($request, 'procedure_consent.inline_recorded', $visit->pasien_id, $visit->id, [
                'procedure_id' => $lockedProcedure->id,
                'decision' => $decision,
                'effective_mode' => $requirement['mode'],
            ]);
        });

        return back()->with('success', $decision === 'not_required'
            ? 'Konfirmasi General Consent tindakan tersimpan.'
            : 'Persetujuan lisan (Oral Consent) tindakan tersimpan.');
    }

    public function show(Request $request, Kunjungan $kunjungan, TindakanKunjungan $procedure, ProcedureConsentService $service, ClinicalAuditRecorder $audit): Response|JsonResponse
    {
        $this->authorizeVisit($request, $kunjungan, $procedure);
        $audit->record($request, 'procedure_consent.view', $kunjungan->pasien_id, $kunjungan->id, ['procedure_id' => $procedure->id]);
        $isDoctor = $request->user()->role === 'dokter';
        $canWrite = $isDoctor && in_array($kunjungan->status, ['pemeriksaan', 'tindakan'], true)
            && $procedure->execution_status !== 'completed' && $procedure->performed_at === null;
        $latestTemplate = $canWrite ? $service->publishedTemplate($kunjungan, $procedure, includeArchived: true) : null;
        $template = $latestTemplate?->trashed() ? null : $latestTemplate;
        $requirement = $service->effectiveRequirement($kunjungan, $procedure, includeArchived: true);
        $signatureSession = ProcedureSignatureSession::where('procedure_id', $procedure->id)->pending()->latest()->first();

        $props = [
            'visit' => ['id' => $kunjungan->id, 'patient' => $kunjungan->pasien->nama, 'medicalRecordNumber' => $kunjungan->pasien->no_rm],
            'procedure' => $service->plan($procedure), 'summary' => $service->summary($procedure), 'textVersion' => ProcedureConsentService::VERSION,
            'planHash' => $service->planHash($procedure),
            'canWrite' => $canWrite, 'requestId' => (string) Str::uuid(),
            'witnessSuggestion' => $canWrite ? $kunjungan->screening?->petugas?->nama : null,
            'diagnosisSuggestion' => $canWrite ? $kunjungan->pemeriksaan?->diagnosa()->where('jenis', 'utama')->value('nama_diagnosa') : null,
            'passwordVerified' => $canWrite && app(ClinicalSigningVerification::class)->isVerified($request, $kunjungan),
            'returnToFinalization' => $canWrite && $request->boolean('finalisasi'),
            'template' => $template ? [...$template->only(['id', 'version', 'mode', 'sop_reference', 'trigger_condition', 'explanation']), 'revision' => $template->revision()] : null,
            'templateArchived' => $latestTemplate?->trashed() ?? false,
            'effectiveRequirement' => [
                'mode' => $requirement['mode'],
                'source' => $requirement['source'],
                'label' => $requirement['label'],
                'allowsNotRequired' => $requirement['allowsNotRequired'],
                'allowsOral' => $requirement['allowsOral'],
                'masterMode' => $requirement['masterMode'],
            ],
            'generalConsentActive' => $service->generalConsentPermitsRoutine($kunjungan),
            'signatureSessionUrl' => $signatureSession ? route('procedure-signature.show', $signatureSession) : null,
            'signatureAvailable' => $canWrite && ($request->isSecure() || app()->environment('local', 'testing')),
            'emergencyAvailable' => $canWrite && $kunjungan->screening?->prioritas_layanan === 'darurat',
            'storeUrl' => route('procedure-consent.store', [$kunjungan, $procedure]),
            'backUrl' => match (true) {
                $request->query('asal') === 'profil' => route('pelayanan.pasien.show', [$kunjungan->pasien_id, 'bagian' => 'persetujuan']),
                $isDoctor => route('pelayanan.pemeriksaan.show', ['kunjungan' => $kunjungan, 'tab' => 'tindakan']),
                $kunjungan->status === 'tindakan' => route('pelayanan.tindakan.show', $kunjungan),
                $kunjungan->canUpdateScreening() => route('pelayanan.screening.show', $kunjungan),
                default => route('pelayanan.pasien.rekam-medis', [$kunjungan->pasien_id, 'kunjungan_id' => $kunjungan->id]),
            },
            'history' => InformedConsent::with('recordedBy')->where('tindakan_kunjungan_id', $procedure->id)->latest('id')->get()->map(fn (InformedConsent $item): array => [
                'id' => $item->id, 'decision' => $item->decision, 'signer' => $item->nama_penandatangan,
                'relationship' => $item->hubungan_pasien ? (ProcedureConsentService::RELATIONSHIP_LABELS[$item->hubungan_pasien] ?? $item->hubungan_pasien) : null,
                'witness' => $item->witness_name, 'actor' => $item->recordedBy?->name,
                'actorRole' => $item->procedure_snapshot['recorded_by_role'] ?? $item->recordedBy?->role,
                'at' => $item->recorded_at?->format('d/m/Y H:i'),
                'reason' => $item->reason, 'explanation' => $item->explanation,
                'followupRequired' => $item->decision === 'emergency' && (($item->procedure_snapshot['followup_documentation_required'] ?? true) === true),
                'evidenceUrl' => $item->evidence_path ? route('procedure-consent.evidence', [$kunjungan, $procedure, $item]) : null,
            ]),
        ];

        return $request->expectsJson()
            ? response()->json($props)->header('Cache-Control', 'private, no-store')
            : Inertia::render('pelayanan/pemeriksaan/procedure-consent', $props);
    }

    public function store(Request $request, Kunjungan $kunjungan, TindakanKunjungan $procedure, ProcedureConsentService $service, ClinicalAuditRecorder $audit): RedirectResponse
    {
        $this->authorizeVisit($request, $kunjungan, $procedure, true);
        $startSignature = $request->boolean('start_signature');
        if ($startSignature) {
            abort_unless($request->isSecure() || app()->environment('local', 'testing'), 403);
            abort_unless(in_array($request->input('decision'), ['accepted', 'refused', 'withdrawn'], true), 422);
        }
        $oralDecision = $request->input('decision') === 'oral';
        $patientDecision = $oralDecision || in_array($request->input('decision'), ['accepted', 'refused', 'withdrawn'], true);
        $classificationOnly = $request->input('decision') === 'not_required';
        $emergency = $request->input('decision') === 'emergency';
        $verification = app(ClinicalSigningVerification::class);
        $recentlyVerified = $verification->isVerified($request, $kunjungan);
        $context = $request->validate([
            'remember_verification' => ['sometimes', 'boolean'],
            'return_to_finalization' => ['sometimes', 'boolean'],
        ]);
        $usesPin = $request->user()?->supportsSigningPin() && ($request->user()?->hasSigningPin() || $request->user()?->must_setup_signing_pin);
        $request->validate([
            'signature_password' => [Rule::requiredIf(! $recentlyVerified && ! $oralDecision), 'nullable', new ClinicalSigningCredential],
        ], [
            'signature_password.required' => $usesPin
                ? 'Masukkan PIN pengesahan klinis dokter. Konfirmasi sebelumnya mungkin sudah berakhir.'
                : 'Masukkan kata sandi dokter. Konfirmasi sebelumnya mungkin sudah berakhir.',
        ]);
        if ((($context['remember_verification'] ?? false) || ($context['return_to_finalization'] ?? false))
            && filled($request->input('signature_password'))) {
            $verification->remember($request, $kunjungan);
        }
        $data = $request->validate([
            'request_id' => ['required', 'uuid'], 'current_id' => ['nullable', 'integer'],
            'plan_hash' => ['required', 'string', 'size:64'],
            'text_version' => ['required', Rule::in([ProcedureConsentService::VERSION])],
            'decision' => ['required', Rule::in(['accepted', 'oral', 'refused', 'withdrawn', 'not_required', 'emergency'])],
            'return_to_finalization' => ['sometimes', 'boolean'],
            'template_id' => ['sometimes', 'nullable', 'integer'],
            'template_revision' => ['sometimes', 'nullable', 'string', 'size:64'],
            'written_trigger_absent' => ['sometimes', 'boolean'],
            'explained' => [Rule::excludeIf($emergency), 'accepted'],
            'emergency_without_available_signer' => [Rule::excludeIf(! $emergency), 'accepted'],
            'signer_name' => [Rule::requiredIf($patientDecision && $request->input('signer_relationship') !== 'patient'), 'nullable', 'string', 'min:2', 'max:150'],
            'signer_relationship' => [Rule::requiredIf($patientDecision), 'nullable', Rule::in(['patient', 'parent', 'spouse', 'guardian', 'other'])],
            'representative_verification' => [Rule::requiredIf($patientDecision && $request->input('signer_relationship') !== 'patient'), 'nullable', 'string', 'min:10', 'max:1000'],
            'witness_name' => [Rule::requiredIf(! $startSignature && $request->input('decision') === 'accepted'), 'nullable', 'string', 'max:150'],
            'reason' => [Rule::requiredIf(! $oralDecision), 'nullable', 'string', 'max:2000'],
            'explanation' => [Rule::requiredIf(! $classificationOnly), 'array:indication,method,benefits,risks,alternatives,without_procedure,prognosis'],
            'explanation.*' => ['required', 'string', 'min:3', 'max:3000'],
            'evidence' => [$startSignature ? 'prohibited' : Rule::requiredIf($patientDecision && ! $oralDecision), 'nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'extensions:pdf,jpg,jpeg,png', 'max:5120'],
            'identity_verified' => [Rule::excludeIf(! $startSignature), 'accepted'],
        ], [
            'emergency_without_available_signer.accepted' => 'Konfirmasi kondisi pasien dan ketersediaan pihak yang dapat memberi persetujuan.',
        ]);
        if ($patientDecision && ($data['signer_relationship'] ?? null) === 'patient') {
            $data['signer_name'] = $kunjungan->pasien?->nama;
        }
        foreach (['indication', 'method', 'benefits', 'risks', 'alternatives', 'without_procedure', 'prognosis'] as $field) {
            if (! $classificationOnly && blank($data['explanation'][$field] ?? null)) {
                throw ValidationException::withMessages(['explanation.'.$field => 'Lengkapi penjelasan klinis tindakan.']);
            }
        }
        $evidenceHash = $request->hasFile('evidence') ? hash_file('sha256', $request->file('evidence')->getRealPath()) : null;
        $hash = hash('sha256', json_encode([...collect($data)->except(['signature_password', 'remember_verification', 'return_to_finalization', 'evidence'])->all(), 'evidence_sha256' => $evidenceHash], JSON_THROW_ON_ERROR));
        $path = null;
        $signing = null;
        try {
            DB::transaction(function () use ($request, $kunjungan, $procedure, $service, $audit, $data, $hash, $evidenceHash, $startSignature, &$path, &$signing): void {
                $visit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
                $procedure = $visit->tindakanKunjungan()->whereKey($procedure->id)->lockForUpdate()->firstOrFail();
                $this->authorizeVisit($request, $visit, $procedure, true);
                abort_if($startSignature && ! in_array($visit->status, ['pemeriksaan', 'tindakan'], true), 409, 'Kunjungan tidak berada pada tahap pemeriksaan atau tindakan.');
                if ($retry = InformedConsent::where('request_id', $data['request_id'])->first()) {
                    abort_unless((int) $retry->recorded_by === $request->user()->id && (int) $retry->tindakan_kunjungan_id === $procedure->id && hash_equals($retry->request_hash, $hash), 409, 'Permintaan sudah digunakan untuk keputusan berbeda.');

                    return;
                }
                abort_if($procedure->execution_status === 'completed' || $procedure->performed_at !== null, 409, 'Tindakan sudah dilaksanakan. Bukti baru tidak boleh dibuat seolah tercatat sebelum tindakan.');
                if (! hash_equals($service->planHash($procedure), $data['plan_hash'])) {
                    throw ValidationException::withMessages(['plan_hash' => 'Rencana tindakan sudah berubah. Muat ulang sebelum mencatat keputusan.']);
                }
                $latestTemplate = $service->publishedTemplate($visit, $procedure, includeArchived: true);
                $template = $latestTemplate?->trashed() ? null : $latestTemplate;
                $requirement = $service->effectiveRequirement($visit, $procedure, includeArchived: true);
                if ($template?->id !== (isset($data['template_id']) ? (int) $data['template_id'] : null)
                    || $template?->revision() !== ($data['template_revision'] ?? null)) {
                    throw ValidationException::withMessages(['template_id' => 'Versi SOP tindakan berubah. Buka ulang dialog sebelum mencatat keputusan.']);
                }
                if ($data['decision'] === 'not_required' && ! $requirement['allowsNotRequired']) {
                    throw ValidationException::withMessages(['decision' => 'Catat keputusan pasien sesuai bentuk persetujuan pada Master Tindakan atau SOP.']);
                }
                if ($data['decision'] === 'not_required' && ! $service->generalConsentPermitsRoutine($visit)) {
                    throw ValidationException::withMessages(['decision' => 'Persetujuan Umum (General Consent) belum aktif atau ditolak pasien. Dokumentasikan Persetujuan Umum terlebih dahulu sebelum menetapkan klasifikasi tindakan rutin.']);
                }
                $latest = $service->latest($procedure);
                if ($data['decision'] === 'oral') {
                    if ($requirement['mode'] === 'written') {
                        throw ValidationException::withMessages(['decision' => 'Master Tindakan atau SOP mewajibkan persetujuan tertulis bertanda tangan untuk tindakan ini.']);
                    }
                    $permitsOral = $template?->mode === 'oral'
                        || ($template?->mode === 'conditional' && ! empty($data['written_trigger_absent']))
                        || ($template === null && $requirement['masterMode'] === 'oral');
                    if (! $permitsOral || in_array($latest?->decision, ['accepted', 'refused', 'withdrawn'], true)) {
                        throw ValidationException::withMessages(['decision' => 'Pastikan SOP atau Master Tindakan mengizinkan persetujuan lisan dan tidak ada keputusan tertulis sebelumnya.']);
                    }
                }
                if (($latest?->id ?? null) !== (isset($data['current_id']) ? (int) $data['current_id'] : null)) {
                    throw ValidationException::withMessages(['current_id' => 'Keputusan tindakan sudah berubah. Muat ulang riwayat.']);
                }
                if ($data['decision'] === 'not_required' && in_array($latest?->decision, ['accepted', 'oral', 'refused', 'withdrawn'], true)) {
                    throw ValidationException::withMessages(['decision' => 'Keputusan pasien sudah tercatat. Catat keputusan baru jika diperlukan untuk rencana ini.']);
                }
                if ($data['decision'] === 'withdrawn' && ! in_array($latest?->decision, ['accepted', 'oral'], true)) {
                    throw ValidationException::withMessages(['decision' => 'Tidak ada persetujuan aktif yang dapat dicabut.']);
                }
                if ($data['decision'] === 'emergency' && $visit->screening?->prioritas_layanan !== 'darurat') {
                    throw ValidationException::withMessages(['decision' => 'Pengecualian darurat memerlukan penilaian klinis darurat yang terdokumentasi.']);
                }
                if ($data['decision'] === 'emergency' && in_array($latest?->decision, ['refused', 'withdrawn'], true)) {
                    throw ValidationException::withMessages(['decision' => 'Penolakan atau pencabutan yang tercatat memerlukan keputusan baru pasien sebelum tindakan dapat diteruskan.']);
                }
                if ($service->hasPendingSignature($procedure)) {
                    throw ValidationException::withMessages(['decision' => 'Selesaikan atau batalkan sesi QR yang masih tercatat.']);
                }
                if ($startSignature) {
                    $token = bin2hex(random_bytes(32));
                    $signing = new ProcedureSignatureSession;
                    $signing->forceFill([
                        'procedure_id' => $procedure->id, 'doctor_id' => $request->user()->id,
                        'token_hash' => hash('sha256', $token),
                        'credentials' => ['token' => $token, 'code' => (string) random_int(100000, 999999)],
                        'expires_at' => now()->addMinutes(5),
                        'snapshot' => [
                            ...collect($data)->except(['signature_password', 'remember_verification', 'return_to_finalization', 'evidence', 'witness_name'])->all(),
                            'return_to_finalization' => (bool) ($data['return_to_finalization'] ?? false),
                            'patient' => $visit->pasien->nama, 'medical_record_number' => $visit->pasien->no_rm,
                            'assigned_doctor_id' => $visit->dokter_id,
                            'signer_name' => $data['signer_relationship'] === 'patient' ? $visit->pasien->nama : $data['signer_name'],
                            'doctor' => $request->user()->name, 'plan' => $service->plan($procedure),
                            'consent_template' => $template?->only(['id', 'version', 'mode', 'sop_reference', 'trigger_condition']),
                            'recorded_by_role' => 'dokter',
                        ],
                    ])->save();
                    $audit->record($request, 'procedure_signature.opened', $visit->pasien_id, $visit->id, ['session_id' => $signing->id]);

                    return;
                }
                $file = $request->file('evidence');
                if ($file) {
                    $path = $file->store('consents/procedures/'.$visit->id, 'local');
                    abort_unless(is_string($path), 503, 'Bukti belum dapat disimpan.');
                }
                $item = InformedConsent::create([
                    'kunjungan_id' => $visit->id, 'tindakan_id' => $procedure->tindakan_id, 'tindakan_kunjungan_id' => $procedure->id,
                    'supersedes_id' => $latest?->id, 'request_id' => $data['request_id'], 'request_hash' => $hash,
                    'jenis' => $data['decision'], 'decision' => $data['decision'], 'text_version' => ProcedureConsentService::VERSION,
                    'procedure_snapshot' => [
                        ...$service->plan($procedure),
                        'recorded_by_role' => 'dokter',
                        ...($requirement['masterMode'] ? ['master_consent_mode' => $requirement['masterMode']] : []),
                        ...($template ? ['consent_template' => [
                            ...$template->only(['id', 'version', 'mode', 'sop_reference', 'trigger_condition']),
                            'revision' => $template->revision(),
                        ]] : []),
                        ...($data['decision'] === 'oral' && $template?->mode === 'conditional' ? ['written_trigger_absent' => true] : []),
                        ...($data['decision'] === 'emergency' ? ['emergency_without_available_signer' => true, 'followup_documentation_required' => true] : []),
                    ], 'plan_hash' => $data['plan_hash'],
                    'explanation' => $data['explanation'] ?? null, 'nama_penandatangan' => $data['signer_name'] ?? null,
                    'hubungan_pasien' => $data['signer_relationship'] ?? null, 'representative_verification' => $data['representative_verification'] ?? null,
                    'witness_name' => $data['witness_name'] ?? null, 'reason' => $data['reason'] ?? null,
                    'evidence_path' => $path, 'evidence_name' => $file ? Str::limit(basename(str_replace('\\', '/', $file->getClientOriginalName())), 200, '') : null,
                    'evidence_sha256' => $evidenceHash, 'recorded_by' => $request->user()->id, 'recorded_at' => now(), 'tanggal' => today(),
                ]);
                $audit->record($request, 'procedure_consent.recorded', $visit->pasien_id, $visit->id, ['procedure_id' => $procedure->id, 'consent_id' => $item->id,
                    'old_values' => ['decision' => $latest?->decision], 'new_values' => ['decision' => $item->decision], 'plan_hash' => $item->plan_hash, 'evidence_sha256' => $evidenceHash]);
            });
        } catch (Throwable $error) {
            if (is_string($path)) {
                Storage::disk('local')->delete($path);
            }
            throw $error;
        }

        return $signing
            ? redirect()->route('procedure-signature.show', $signing)
            : back()->with('success', 'Penilaian dan keputusan tindakan tercatat. Bukti lama tetap tersimpan.');
    }

    public function evidence(Request $request, Kunjungan $kunjungan, TindakanKunjungan $procedure, InformedConsent $consent, ClinicalAuditRecorder $audit): StreamedResponse
    {
        $this->authorizeVisit($request, $kunjungan, $procedure);
        abort_unless((int) $consent->tindakan_kunjungan_id === $procedure->id && $consent->evidence_path && Storage::disk('local')->exists($consent->evidence_path), 404);
        $actualHash = hash_file('sha256', Storage::disk('local')->path($consent->evidence_path));
        abort_unless(is_string($actualHash) && hash_equals((string) $consent->evidence_sha256, $actualHash), 409, 'Integritas bukti tindakan perlu diperiksa.');
        $audit->record($request, 'procedure_consent.download', $kunjungan->pasien_id, $kunjungan->id, ['consent_id' => $consent->id]);

        if ($request->boolean('preview')) {
            return Storage::disk('local')->response($consent->evidence_path, $consent->evidence_name, ['Content-Type' => Storage::disk('local')->mimeType($consent->evidence_path), 'Cache-Control' => 'private, no-store'], 'inline');
        }

        return Storage::disk('local')->download($consent->evidence_path, $consent->evidence_name, ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }
}
