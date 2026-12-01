<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <title>Keputusan tindakan pasien</title>
    @include('partials.theme-init')
    @vite('resources/css/app.css')
</head>
<body class="min-h-screen bg-canvas px-4 py-8 text-neutral-950">
<main class="mx-auto w-full max-w-3xl space-y-6 rounded-2xl bg-surface p-5 sm:p-8">
    <header class="flex items-center gap-3.5 border-b border-neutral-100 pb-4">
        <img src="{{ asset('logo_kemenpar.webp') }}" alt="" class="size-11 shrink-0 object-contain">
        <div class="min-w-0">
            <p class="text-sm font-medium text-neutral-600">Klinik Pratama Kementerian Pariwisata</p>
            <h1 class="mt-0.5 text-xl font-semibold tracking-tight text-neutral-950 sm:text-2xl">Keputusan tindakan pasien</h1>
        </div>
    </header>
    @if ($submitted)
        <p role="status" class="rounded-xl bg-neutral-50 p-4 text-sm leading-6 text-neutral-800">Tanda tangan diterima. Beri tahu perawat saksi agar bukti dapat diselesaikan.</p>
    @elseif (! $snapshot)
        <form class="space-y-4" action="{{ route('procedure-signature.pair', $token) }}" method="post">
            @csrf
            <div class="space-y-1.5">
                <label for="pair-code" class="block text-sm font-medium text-neutral-800">Masukkan kode pendamping 6 digit dari dokter</label>
                <input id="pair-code" name="pair_code" type="text" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="6 digit kode pendamping" required class="h-10 w-full rounded-lg border border-neutral-300 bg-surface px-3 py-2 text-base tracking-widest tabular-nums focus:border-neutral-500 focus:outline-none">
                @error('pair_code')<p role="alert" class="text-sm text-red-700">{{ $message }}</p>@enderror
            </div>
            <div class="flex justify-end">
                <button class="inline-flex h-10 items-center justify-center rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-neutral-50 transition hover:bg-neutral-800">Lihat penjelasan</button>
            </div>
        </form>
    @else
        <div class="rounded-xl bg-neutral-50 p-4 sm:p-5">
            <p class="text-base font-semibold text-neutral-950">{{ $snapshot['plan']['name'] }} {{ $snapshot['plan']['tooth'] ? '· Gigi '.$snapshot['plan']['tooth'] : '' }}</p>
            <p class="mt-1 text-sm text-neutral-600">Jumlah {{ $snapshot['plan']['quantity'] }}{{ $snapshot['plan']['code'] ? ' · Kode '.$snapshot['plan']['code'] : '' }}</p>
            <p class="mt-1 text-sm text-neutral-600">Pasien {{ $snapshot['patient'] }} · Penanda tangan {{ $snapshot['signer_name'] }}</p>
            <p class="mt-1 text-sm text-neutral-600">Hubungan dengan pasien: {{ \App\ProcedureConsentService::RELATIONSHIP_LABELS[$snapshot['signer_relationship']] ?? $snapshot['signer_relationship'] }}</p>
            @if (! empty($snapshot['representative_verification']))
                <p class="mt-1 break-words whitespace-pre-wrap text-sm text-neutral-600">Dasar kewenangan wakil: {{ $snapshot['representative_verification'] }}</p>
            @endif
        </div>
        <dl class="grid gap-4 sm:grid-cols-2">
            @foreach (['indication' => 'Diagnosis dan indikasi', 'method' => 'Cara dan tahapan', 'benefits' => 'Tujuan dan manfaat', 'risks' => 'Risiko dan komplikasi', 'alternatives' => 'Alternatif dan risikonya', 'without_procedure' => 'Konsekuensi bila tidak dilakukan', 'prognosis' => 'Prognosis'] as $key => $label)
                <div class="rounded-xl bg-neutral-50/70 p-3.5 {{ $key === 'prognosis' ? 'sm:col-span-2' : '' }}"><dt class="text-xs font-semibold tracking-wide text-neutral-600 uppercase">{{ $label }}</dt><dd class="mt-1 break-words whitespace-pre-wrap text-sm leading-6 text-neutral-800">{{ $snapshot['explanation'][$key] }}</dd></div>
            @endforeach
        </dl>
        <div class="space-y-1.5 rounded-xl bg-neutral-50 p-4">
            <p class="text-sm font-medium text-neutral-900">Keputusan yang akan dicatat adalah <strong>{{ ['accepted' => 'setuju', 'refused' => 'menolak', 'withdrawn' => 'mencabut persetujuan'][$snapshot['decision']] }}</strong>. Jika berbeda dengan pilihan Anda, beri tahu dokter.</p>
            @if (! empty($snapshot['reason']))
                <p class="break-words whitespace-pre-wrap text-sm text-neutral-700">{{ $snapshot['reason'] }}</p>
            @endif
        </div>
        <form id="signature-form" class="space-y-4 border-t border-neutral-100 pt-5" action="{{ route('procedure-signature.sign', $token) }}" method="post">
            @csrf
            <label class="flex cursor-pointer items-start gap-2.5 text-sm leading-6 text-neutral-800"><input class="mt-1 size-4 shrink-0" type="checkbox" name="confirmed" value="1" required> <span>Saya telah mendapat penjelasan dan mengonfirmasi keputusan di atas.</span></label>
            <div class="space-y-1.5">
                <p id="canvas-label" class="text-sm font-semibold text-neutral-900">Bubuhkan tanda tangan Anda</p>
                <canvas id="signature-pad" aria-labelledby="canvas-label" width="600" height="200" class="w-full touch-none rounded-xl border border-neutral-300 bg-white"></canvas>
                <input type="hidden" id="signature" name="signature">
                <p id="signature-error" role="alert" class="text-sm text-red-700">@error('signature'){{ $message }}@enderror</p>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button type="button" id="clear-signature" class="inline-flex h-10 items-center justify-center rounded-lg border border-neutral-200 bg-surface px-4 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-100">Hapus goresan</button>
                <button type="submit" class="inline-flex h-10 items-center justify-center rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-neutral-50 transition hover:bg-neutral-800">Kirim keputusan</button>
            </div>
        </form>
        <script>
            const pad = document.getElementById('signature-pad');
            const ctx = pad.getContext('2d');
            const strokes = [];
            let activePointer = null;
            function point(event) {
                const rect = pad.getBoundingClientRect();
                return {
                    x: Math.max(0, Math.min(599, Math.round((event.clientX - rect.left) * 600 / rect.width))),
                    y: Math.max(0, Math.min(199, Math.round((event.clientY - rect.top) * 200 / rect.height))),
                };
            }
            pad.addEventListener('pointerdown', (event) => {
                if (activePointer !== null || strokes.length >= 40) return;
                activePointer = event.pointerId;
                pad.setPointerCapture(activePointer);
                strokes.push([point(event)]);
            });
            pad.addEventListener('pointermove', (event) => {
                if (event.pointerId !== activePointer) return;
                const stroke = strokes.at(-1);
                if (stroke.length >= 250) return;
                const previous = stroke.at(-1);
                const next = point(event);
                if (Math.hypot(next.x - previous.x, next.y - previous.y) < 2) return;
                stroke.push(next);
                ctx.beginPath();
                ctx.moveTo(previous.x, previous.y);
                ctx.lineTo(next.x, next.y);
                ctx.lineWidth = 3;
                ctx.lineCap = 'round';
                ctx.stroke();
            });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
                pad.addEventListener(type, (event) => { if (event.pointerId === activePointer) activePointer = null; });
            }
            document.getElementById('clear-signature').addEventListener('click', () => {
                strokes.length = 0;
                activePointer = null;
                ctx.clearRect(0, 0, 600, 200);
                document.getElementById('signature-error').textContent = '';
            });
            document.getElementById('signature-form').addEventListener('submit', (event) => {
                const lines = strokes.filter((stroke) => stroke.length > 1);
                if (new Set(lines.flat().map(({x,y}) => x + ':' + y)).size < 4) {
                    event.preventDefault();
                    document.getElementById('signature-error').textContent = 'Bubuhkan tanda tangan terlebih dahulu.';
                    return;
                }
                document.getElementById('signature').value = JSON.stringify(lines);
                event.submitter.disabled = true;
            });
        </script>
    @endif
</main>
</body>
</html>
