<?php

namespace App\Http\Controllers\Auth;

use App\ClinicalAuditRecorder;
use App\Http\Controllers\Controller;
use App\Models\KlinikSetting;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Inertia\Response;

class LoginController extends Controller
{
    public function showLoginForm(Request $request): Response
    {
        $email = $request->old('email');

        return Inertia::render('auth/login', [
            'email' => is_string($email) ? $email : '',
            'supportContact' => $this->supportContact(),
        ]);
    }

    public function assistance(): Response
    {
        return Inertia::render('auth/bantuan-akses', ['supportContact' => $this->supportContact()]);
    }

    public function login(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ], [
            'email.required' => 'Masukkan email akun Anda.',
            'email.email' => 'Masukkan alamat email yang valid.',
            'password.required' => 'Masukkan kata sandi akun Anda.',
            'password.string' => 'Masukkan kata sandi yang valid.',
        ]);

        if (Auth::attemptWhen(
            [
                'password' => $credentials['password'],
                'is_active' => true,
                fn ($query) => $query->forLoginEmail($credentials['email'])->whereIn('role', User::ROLES),
            ],
            fn (User $user): bool => $user->linkedProfileAllowsAccess(),
        )) {
            $request->session()->regenerate();
            $request->session()->put('clinical_last_activity', now()->timestamp);
            $request->session()->put('clinical_session_version', (int) $request->user()->session_version);
            // Shared clinic workstations may retain a destination requested by another account.
            $request->session()->forget('url.intended');
            app(ClinicalAuditRecorder::class)->record($request, 'auth.login');
            if ($request->user()->must_change_password) {
                return redirect()->route('profile.show');
            }

            $destination = match ($request->user()->role) {
                'pendaftaran' => route('pendaftaran.dashboard'),
                'perawat' => route('perawat.dashboard'),
                'dokter' => route('dokter.dashboard'),
                'farmasi' => route('farmasi.dashboard'),
                default => route('dashboard'),
            };

            return redirect()->to($destination);
        }

        app(ClinicalAuditRecorder::class)->record($request, 'auth.failed_login', metadata: ['outcome' => 'denied']);

        return redirect()->route('login')->withErrors([
            'credentials' => 'Email atau kata sandi tidak cocok. Periksa kembali isian atau buka bantuan akses.',
        ])->onlyInput('email');
    }

    public function logout(Request $request): RedirectResponse
    {
        if ($request->user()) {
            app(ClinicalAuditRecorder::class)->record($request, 'auth.logout');
        }
        Auth::logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }

    /**
     * Official clinic contact from Settings, shown to signed-out staff who need access help.
     *
     * @return array{name: string, phone: ?string, email: ?string, address: ?string, website: ?string}
     */
    private function supportContact(): array
    {
        $setting = KlinikSetting::query()->first(['nama_klinik', 'telepon', 'email', 'alamat', 'website']);
        $email = trim((string) $setting?->email);
        $website = trim((string) $setting?->website);
        if ($website !== '' && ! preg_match('~^https?://~i', $website)) {
            $website = 'https://'.$website;
        }

        return [
            'name' => trim((string) $setting?->nama_klinik) ?: 'Klinik Pratama',
            'phone' => trim((string) $setting?->telepon) ?: null,
            'email' => filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null,
            'address' => trim((string) $setting?->alamat) ?: null,
            'website' => filter_var($website, FILTER_VALIDATE_URL) ? $website : null,
        ];
    }
}
