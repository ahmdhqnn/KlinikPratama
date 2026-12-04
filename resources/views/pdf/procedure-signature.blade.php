<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<style>
    @page { margin: 16mm; }
    body { font: 10pt/1.35 "DejaVu Sans", sans-serif; color: #171717; }
    .clinical-document-head { display: table; width: 100%; table-layout: fixed; border-bottom: 2pt double #171717; padding-bottom: 6pt; text-align: center; font-family: Helvetica, sans-serif; }
    .clinical-head-copy, .clinical-mark { display: table-cell; vertical-align: middle; }
    .clinical-mark { width: 24mm; }
    .clinical-logo { width: 22mm; height: auto; }
    .clinical-head-copy strong { display: block; text-transform: uppercase; line-height: 1.2; }
    .clinical-head-copy .clinical-ministry { font-size: 11pt; }
    .clinical-head-copy .clinical-unit { font-size: 13pt; margin-top: 1pt; }
    .clinical-head-copy p { font-size: 8.5pt; line-height: 1.2; margin: 1.5pt 0 0; }
    h1 { font-size: 13pt; text-align: center; text-transform: uppercase; margin: 10pt 0 8pt; }
    p { margin: 2pt 0 4pt; overflow-wrap: break-word; }
    .narrative { white-space: pre-wrap; }
    h2 { font-size: 10pt; margin: 6pt 0 1pt; page-break-after: avoid; }
    .signature { page-break-inside: avoid; border-top: 1pt solid #bbb; margin-top: 8pt; padding-top: 8pt; }
</style>
</head>
<body>
@php
    $headline = trim(preg_replace('/\s*Kementerian Pariwisata.*$/iu', '', $clinic['name'] ?? '')) ?: 'Klinik Pratama';
    $contact = implode(' · ', array_filter([
        !empty($clinic['phone']) ? 'Telp. '.$clinic['phone'] : null,
        $clinic['email'] ?? null,
    ]));
    $registration = implode(' · ', array_filter([
        !empty($clinic['license']) ? 'Izin Operasional Klinik Nomor: '.$clinic['license'] : null,
        !empty($clinic['facilityCode']) ? 'Kode Fasyankes: '.$clinic['facilityCode'] : null,
    ]));
@endphp
<header class="clinical-document-head">
    <div class="clinical-mark"><img class="clinical-logo" src="{{ $clinic['logoUrl'] ?? asset('logo_kemenpar.webp') }}" alt="Kementerian Pariwisata RI"></div>
    <div class="clinical-head-copy">
        <strong class="clinical-ministry">KEMENTERIAN PARIWISATA REPUBLIK INDONESIA</strong>
        <strong class="clinical-unit">{{ $headline }}</strong>
        @if (!empty($clinic['address']))<p>{{ $clinic['address'] }}</p>@endif
        @if ($contact !== '')<p>{{ $contact }}</p>@endif
        @if (!empty($clinic['website']))<p>{{ $clinic['website'] }}</p>@endif
        @if ($registration !== '')<p>{{ $registration }}</p>@endif
    </div>
    <div class="clinical-mark"><img class="clinical-logo" src="{{ $clinic['wonderfulLogoUrl'] ?? asset('logo_wonderful.png') }}" alt="Wonderful Indonesia"></div>
</header>
<h1>Bukti Keputusan Tindakan Pasien</h1>
<p>Pasien {{ $snapshot['patient'] }} · No. RM {{ $snapshot['medical_record_number'] }}<br>
Tindakan {{ $snapshot['plan']['name'] }}{{ $snapshot['plan']['tooth'] ? ' · Gigi '.$snapshot['plan']['tooth'] : '' }} · Jumlah {{ $snapshot['plan']['quantity'] }}{{ !empty($snapshot['plan']['code']) ? ' · Kode '.$snapshot['plan']['code'] : '' }}<br>
Keputusan <strong>{{ ['accepted' => 'Setuju', 'refused' => 'Menolak', 'withdrawn' => 'Mencabut persetujuan'][$snapshot['decision']] }}</strong> · {{ $snapshot['text_version'] }}
@if ($snapshot['consent_template'])<br>SOP {{ $snapshot['consent_template']['sop_reference'] }} · {{ $snapshot['consent_template']['version'] }}@endif</p>
@foreach (['indication' => 'Diagnosis dan indikasi', 'method' => 'Cara dan tahapan', 'benefits' => 'Tujuan dan manfaat', 'risks' => 'Risiko dan komplikasi', 'alternatives' => 'Alternatif dan risikonya', 'without_procedure' => 'Konsekuensi bila tidak dilakukan', 'prognosis' => 'Prognosis'] as $key => $label)
    <h2>{{ $label }}</h2><p class="narrative">{{ $snapshot['explanation'][$key] }}</p>
@endforeach
<h2>Catatan keputusan</h2><p class="narrative">{{ $snapshot['reason'] }}</p>
<div class="signature">
    <strong>{{ $snapshot['signer_name'] }} · {{ \App\ProcedureConsentService::RELATIONSHIP_LABELS[$snapshot['signer_relationship']] ?? $snapshot['signer_relationship'] }}</strong>
    @if (!empty($snapshot['representative_verification']))<p>{{ $snapshot['representative_verification'] }}</p>@endif
    <div><img alt="Tanda tangan pasien atau wakil" style="width: 165pt; height: 55pt" src="{{ $signatureImage }}"></div>
    <p>Ditandatangani {{ $signedAt->format('d-m-Y H:i:s T') }}<br>Dokter {{ $snapshot['doctor'] }}<br>Saksi {{ $witness }} · {{ $issuedAt->format('d-m-Y H:i:s T') }}</p>
</div>
</body>
</html>
