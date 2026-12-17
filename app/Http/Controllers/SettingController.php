<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicalSessionSettings;
use App\ClinicalWorkflowSettings;
use App\ClinicQuota;
use App\Models\KlinikSetting;
use App\Models\Poliklinik;
use App\SatusehatReadiness;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SettingController extends Controller
{
    public function index(Request $request): Response
    {
        $setting = KlinikSetting::first() ?? new KlinikSetting;
        $requestedTab = $request->query('tab');
        $initialTab = in_array($requestedTab, ['profil', 'alur-klinis', 'parameter-sistem', 'cadangan-data', 'satusehat'], true) ? $requestedTab : 'profil';

        return Inertia::render('setting/index', [
            'initialTab' => $initialTab,
            'setting' => [
                'namaKlinik' => $setting->nama_klinik ?? '',
                'kodeFasyankes' => $setting->kode_fasyankes ?? '',
                'izinOperasional' => $setting->izin_operasional ?? '',
                'satusehatOrgId' => $setting->satusehat_org_id ?? '',
                'alamat' => $setting->alamat ?? '',
                'kodeProvinsi' => $setting->kode_provinsi ?? '',
                'kodeKabupaten' => $setting->kode_kabupaten ?? '',
                'kodeKecamatan' => $setting->kode_kecamatan ?? '',
                'kodeKelurahan' => $setting->kode_kelurahan ?? '',
                'kodePos' => $setting->kode_pos ?? '',
                'telepon' => $setting->telepon ?? '',
                'email' => $setting->email ?? '',
                'kepalaKlinik' => $setting->kepala_klinik ?? '',
                'nipKepala' => $setting->nip_kepala ?? '',
                'tagline' => $setting->tagline ?? '',
                'website' => $setting->website ?? '',
                'pelaksanaTtv' => $setting->pelaksana_ttv ?? 'perawat',
                'logoUrl' => $setting->logo ? Storage::disk('public')->url($setting->logo) : null,
            ],
            'clinicalWorkflow' => ClinicalWorkflowSettings::resolve($setting->clinical_workflow),
            'sessionIdle' => [
                'configuredMinutes' => $setting->session_idle_minutes,
                'effectiveMinutes' => ClinicalSessionSettings::minutes(),
                'defaultMinutes' => ClinicalSessionSettings::defaultMinutes(),
            ],
            'backupStatus' => $this->backupStatus(),
            'satusehatReadiness' => fn () => app(SatusehatReadiness::class)->recent(),
            'clinicQuotas' => Poliklinik::registrable()->orderBy('nama')->get()->map(fn (Poliklinik $clinic): array => [
                'id' => $clinic->id,
                'name' => $clinic->nama,
                'dailyQuota' => $clinic->daily_quota,
                'mode' => in_array($clinic->quota_mode, ['warning', 'lock'], true) ? $clinic->quota_mode : 'warning',
                'urgentOverrideEnabled' => (bool) $clinic->urgent_override_enabled,
                'urgentReasonRequired' => (bool) $clinic->urgent_reason_required,
                'activeToday' => app(ClinicQuota::class)->activeCount($clinic->id, today()->toDateString()),
            ])->all(),
        ]);
    }

    public function update(Request $request, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $data = $request->validate([
            'nama_klinik' => ['required', 'string', 'max:200'],
            'kode_fasyankes' => ['nullable', 'string', 'max:32'],
            'izin_operasional' => ['nullable', 'string', 'max:100'],
            'satusehat_org_id' => ['nullable', 'string', 'max:64'],
            'alamat' => ['nullable', 'string'],
            'kode_provinsi' => ['nullable', 'digits:2'],
            'kode_kabupaten' => ['nullable', 'digits:4'],
            'kode_kecamatan' => ['nullable', 'digits:6'],
            'kode_kelurahan' => ['nullable', 'digits:10'],
            'kode_pos' => ['nullable', 'digits:5'],
            'telepon' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email'],
            'kepala_klinik' => ['nullable', 'string', 'max:200'],
            'nip_kepala' => ['nullable', 'string', 'max:50'],
            'tagline' => ['nullable', 'string', 'max:200'],
            'website' => ['nullable', 'string', 'max:100'],
            'pelaksana_ttv' => ['sometimes', 'required', 'in:perawat,pendaftaran'],
        ]);

        $setting = KlinikSetting::first();
        $previousFasyankes = $setting?->kode_fasyankes;
        $previousOrgId = $setting?->satusehat_org_id;

        if ($setting) {
            $setting->update($data);
        } else {
            $setting = KlinikSetting::create([
                'pelaksana_ttv' => 'perawat',
                ...$data,
            ]);
        }

        if ($previousFasyankes !== $setting->kode_fasyankes || $previousOrgId !== $setting->satusehat_org_id) {
            $auditRecorder->record($request, 'clinic_setting.profile_updated', null, null, [
                'previous_kode_fasyankes' => $previousFasyankes,
                'kode_fasyankes' => $setting->kode_fasyankes,
                'previous_satusehat_org_id' => $previousOrgId,
                'satusehat_org_id' => $setting->satusehat_org_id,
            ]);
        }

        return back()->with('success', 'Profil klinik berhasil disimpan.');
    }

    public function updateClinicalWorkflow(Request $request, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $validated = $request->validate(ClinicalWorkflowSettings::validationRules());

        $setting = KlinikSetting::first();
        $previousWorkflow = ClinicalWorkflowSettings::resolve($setting?->clinical_workflow);
        $resolvedWorkflow = ClinicalWorkflowSettings::resolve(array_replace($previousWorkflow, $validated['clinical_workflow']));
        $previousPelaksana = $setting?->pelaksana_ttv ?? 'perawat';

        if ($setting) {
            $setting->update([
                'pelaksana_ttv' => $validated['pelaksana_ttv'],
                'clinical_workflow' => $resolvedWorkflow,
            ]);
        } else {
            KlinikSetting::create([
                'nama_klinik' => 'Klinik Pratama Kementerian Pariwisata',
                'pelaksana_ttv' => $validated['pelaksana_ttv'],
                'clinical_workflow' => $resolvedWorkflow,
            ]);
        }

        $auditRecorder->record($request, 'clinic_setting.clinical_workflow_updated', null, null, [
            'previous_pelaksana_ttv' => $previousPelaksana,
            'pelaksana_ttv' => $validated['pelaksana_ttv'],
            'previous_workflow' => $previousWorkflow,
            'clinical_workflow' => $resolvedWorkflow,
        ]);

        return back()->with('success', 'Pengaturan alur pengkajian dan pemeriksaan berhasil disimpan.');
    }

    public function uploadLogo(Request $request): RedirectResponse
    {
        $request->validate([
            'logo' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
        ]);

        $setting = KlinikSetting::first();
        $path = $request->file('logo')->store('clinic', 'public');

        if ($setting) {
            $setting->update(['logo' => $path]);
        } else {
            KlinikSetting::create(['nama_klinik' => 'Klinik Pratama Kementerian Pariwisata', 'logo' => $path]);
        }

        return back()->with('success', 'Logo klinik berhasil diperbarui. Logo lama tetap disimpan untuk arsip surat.');
    }

    public function updateSessionIdle(Request $request, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $validated = $request->validate(['idle_minutes' => ['nullable', 'integer', 'between:5,120']]);
        $setting = KlinikSetting::firstOrCreate([], ['nama_klinik' => 'Klinik Pratama Kementerian Pariwisata']);
        $previous = $setting->session_idle_minutes;
        $setting->update(['session_idle_minutes' => $validated['idle_minutes'] ?? null]);
        $auditRecorder->record($request, 'clinic_setting.session_idle_updated', null, null, [
            'previous_minutes' => $previous,
            'configured_minutes' => $setting->session_idle_minutes,
            'effective_minutes' => ClinicalSessionSettings::minutes(),
        ]);

        return back()->with('success', 'Durasi sesi berhasil disimpan. Nilai baru berlaku pada evaluasi aktivitas berikutnya.');
    }

    public function updateClinicQuota(Request $request, Poliklinik $poliklinik, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        abort_unless($poliklinik->is_active && in_array($poliklinik->jenis, ['umum', 'gigi'], true), 404);
        $data = $request->validate([
            'daily_quota' => ['nullable', 'integer', 'between:1,10000'],
            'quota_mode' => ['required', Rule::in(['warning', 'lock'])],
            'urgent_override_enabled' => ['required', 'boolean'],
            'urgent_reason_required' => ['required', 'boolean'],
        ]);
        $previous = $poliklinik->only(array_keys($data));
        $poliklinik->update($data);
        $auditRecorder->record($request, 'clinic_setting.quota_updated', metadata: [
            'clinic_id' => $poliklinik->id, 'previous' => $previous, 'current' => $poliklinik->only(array_keys($data)),
        ]);

        return back()->with('success', "Aturan kuota {$poliklinik->nama} berhasil disimpan. Kunjungan yang sudah terdaftar tetap berlaku.");
    }

    public function downloadBackup(Request $request, ClinicalAuditRecorder $auditRecorder): StreamedResponse
    {
        $status = $this->backupStatus();
        $name = $status['archive'] ?? null;
        abort_unless(is_string($name) && preg_match('/^clinical-[A-Za-z0-9-]+\.zip$/D', $name)
            && Storage::disk(config('clinical_backup.disk'))->exists($name), 404);

        $auditRecorder->record($request, 'clinic_backup.downloaded', metadata: ['archive' => $name]);

        return Storage::disk(config('clinical_backup.disk'))->download($name, $name, [
            'Content-Type' => 'application/zip',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function backupStatus(): array
    {
        try {
            $disk = Storage::disk(config('clinical_backup.disk'));
            $last = $disk->exists('last-success.json') ? json_decode($disk->get('last-success.json'), true, flags: JSON_THROW_ON_ERROR) : null;
            $restore = $disk->exists('last-restore-test.json') ? json_decode($disk->get('last-restore-test.json'), true, flags: JSON_THROW_ON_ERROR) : null;
            $archive = is_array($last) && is_string($last['archive'] ?? null) && preg_match('/^clinical-[A-Za-z0-9-]+\.zip$/D', $last['archive']) && $disk->exists($last['archive'])
                ? $last['archive'] : null;

            return [
                'scheduled' => (bool) config('clinical_backup.enabled'),
                'archive' => $archive,
                'lastAt' => is_array($last) ? ($last['at'] ?? null) : null,
                'localOnly' => is_array($last) ? ($last['local_only'] ?? true) : true,
                'archiveVerified' => is_array($last) ? ($last['archive_verified'] ?? false) : false,
                'restoreAt' => is_array($restore) ? ($restore['at'] ?? null) : null,
                'restoreArchive' => is_array($restore) ? ($restore['archive'] ?? null) : null,
                'downloadUrl' => $archive ? route('setting.backup.download') : null,
            ];
        } catch (\Throwable) {
            return ['scheduled' => (bool) config('clinical_backup.enabled'), 'archive' => null, 'lastAt' => null, 'localOnly' => true, 'archiveVerified' => false, 'restoreAt' => null, 'restoreArchive' => null, 'downloadUrl' => null];
        }
    }
}
