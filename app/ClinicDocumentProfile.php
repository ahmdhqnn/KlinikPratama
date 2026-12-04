<?php

namespace App;

use App\Models\KlinikSetting;
use Illuminate\Support\Facades\Storage;

class ClinicDocumentProfile
{
    public function data(): array
    {
        return $this->profile(KlinikSetting::query()->first());
    }

    private function profile(?KlinikSetting $settings): array
    {
        $customName = trim((string) ($settings?->nama_klinik ?? ''));
        $useDefaultName = $customName === ''
            || strcasecmp($customName, 'Klinik Pratama') === 0
            || str_contains(mb_strtolower($customName), 'ekonomi kreatif');

        return [
            'name' => $useDefaultName ? 'Klinik Pratama Kementerian Pariwisata' : $customName,
            'license' => $settings?->izin_operasional,
            'facilityCode' => $settings?->kode_fasyankes,
            'address' => $settings?->alamat ?: 'Jl. Medan Merdeka Barat No. 17, Gambir, Jakarta Pusat 10110',
            'postalCode' => $settings?->kode_pos ?: '10110',
            'phone' => $settings?->telepon ?: '021 3838142',
            'email' => $settings?->email,
            'website' => $settings?->website,
            'headOfClinic' => $settings?->kepala_klinik,
            'headNip' => $settings?->nip_kepala,
            'logoUrl' => $settings?->logo ? Storage::disk('public')->url($settings->logo) : null,
        ];
    }

    public function forPdf(): array
    {
        $settings = KlinikSetting::query()->first();
        $profile = $this->profile($settings);
        $logoPath = $settings?->logo;
        $disk = Storage::disk('public');
        $left = $logoPath && $disk->exists($logoPath)
            ? $disk->get($logoPath) : file_get_contents(public_path('logo_kemenpar.webp'));

        // Embed local assets so signed PDFs never depend on remote image loading.
        $profile['logoUrl'] = 'data:'.(new \finfo(FILEINFO_MIME_TYPE))->buffer($left).';base64,'.base64_encode($left);
        $profile['wonderfulLogoUrl'] = 'data:image/png;base64,'.base64_encode(file_get_contents(public_path('logo_wonderful.png')));

        return $profile;
    }
}
