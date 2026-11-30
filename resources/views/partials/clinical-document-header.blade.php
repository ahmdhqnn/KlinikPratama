<header class="clinical-document-head">
    <div class="clinical-mark"><img class="clinical-logo" src="{{ $clinic['logoUrl'] ?? asset('logo_kemenpar.webp') }}" alt="Kementerian Pariwisata RI"></div>
    <div class="clinical-head-copy">
        <strong>KEMENTERIAN PARIWISATA REPUBLIK INDONESIA</strong>
        <strong>{{ trim(preg_replace('/\s*Kementerian Pariwisata.*$/iu', '', $clinic['name'])) ?: 'Klinik Pratama' }}</strong>
        @if (!empty($clinic['address']))<p>{{ $clinic['address'] }}</p>@endif
        @if (!empty($clinic['phone']) || !empty($clinic['email']))<p>{{ implode(' · ', array_filter([!empty($clinic['phone']) ? 'Telp. '.$clinic['phone'] : null, $clinic['email'] ?? null])) }}</p>@endif
        @if (!empty($clinic['website']))<p>{{ $clinic['website'] }}</p>@endif
        @if (!empty($clinic['license']))<p class="clinical-license">Izin Operasional Klinik Nomor: {{ $clinic['license'] }}</p>@endif
    </div>
    <div class="clinical-mark"><img class="clinical-logo" src="{{ $clinic['wonderfulLogoUrl'] ?? asset('logo_wonderful.png') }}" alt="Wonderful Indonesia"></div>
</header>
