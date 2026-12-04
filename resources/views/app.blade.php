<!DOCTYPE html>
<html lang="id" class="min-h-full">

<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" type="image/webp" href="{{ asset('logo_kemenpar.webp') }}">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <script>
        (() => {
            let savedTheme;
            try { savedTheme = localStorage.getItem('clinic-theme'); } catch {}
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            document.documentElement.classList.toggle('dark', savedTheme === 'dark' || (savedTheme !== 'light' && prefersDark));
        })();
    </script>
    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/app.tsx'])
    @inertiaHead
</head>

<body class="min-h-full font-sans antialiased">
    @inertia
    <div class="clinic-bootstrap grid min-h-dvh place-items-center bg-surface p-6 text-center print:hidden"
        role="status">
        <div class="flex max-w-sm flex-col items-center">
            <img src="{{ asset('logo_kemenpar.webp') }}" alt="Kementerian Pariwisata"
                class="mb-5 size-24 object-contain sm:size-32">
            <h1 class="text-lg font-semibold text-neutral-950">Memuat aplikasi</h1>
            <p class="mt-2 text-sm leading-6 text-neutral-600">Menyiapkan halaman klinik.</p>
            <progress aria-label="Memuat aplikasi" class="mt-6 h-1 w-32 accent-neutral-700"></progress>
        </div>
    </div>
    <noscript>
        <style>
            .clinic-bootstrap {
                display: none;
            }
        </style>
        <p class="p-4 text-neutral-900">Aktifkan JavaScript untuk membuka aplikasi klinik.</p>
    </noscript>
</body>

</html>
