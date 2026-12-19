<?php

namespace App\Http\Controllers;

use App\ClinicScopeResolver;
use App\Models\Kunjungan;
use App\Models\Obat;
use Inertia\Inertia;
use Inertia\Response;

class AdminReportController extends Controller
{
    public function index(): Response
    {
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail(request()->user());
        $clinic = $clinicId !== null ? app(ClinicScopeResolver::class)->clinic(request()->user()) : null;
        $groups = [
            ['title' => 'Pelayanan dan persediaan', 'description' => 'Ringkasan operasional tanpa rincian klinis pasien.', 'reports' => [
                ['title' => 'Ringkasan pelayanan', 'description' => 'Rekap kunjungan per poliklinik dan status, dengan filter periode dan ekspor Excel.', 'href' => route('laporan.kunjungan')],
                ['title' => 'Daftar kunjungan', 'description' => 'Rincian kunjungan pasien dengan filter periode, poli, dokter, layanan, dan pilihan kolom.', 'href' => route('laporan.daftar-kunjungan')],
                ['title' => 'Stok obat dan BHP', 'description' => 'Posisi stok obat dan BHP, batas minimum, serta ekspor Excel.', 'href' => route('laporan.stok')],
                ['title' => 'Mutasi dan batch persediaan', 'description' => 'Riwayat mutasi per periode dan posisi batch lintas obat atau BHP.', 'href' => route('stok.persediaan.history')],
                ['title' => 'Rekap obat diserahkan', 'description' => 'Jumlah bersih per obat dari resep dan pemberian langsung, dengan rincian retur.', 'href' => route('farmasi.laporan.rekap-obat')],
                ['title' => 'Obat langsung', 'description' => 'Rekap status, sumber permintaan, dan pemakaian obat per poli tanpa identitas pasien.', 'href' => route('admin.laporan.obat-langsung')],
            ]],
            ['title' => 'Kepesertaan dan pelayanan klinis', 'description' => 'Rekap agregat dengan filter periode dan ekspor Excel.', 'reports' => [
                ['title' => 'Rekap pasien dokter', 'description' => 'Daftar pasien atau kunjungan pemeriksaan final dengan identitas, demografi, status peserta, dan satker.', 'href' => route('admin.laporan.rekap-pasien')],
                ['title' => 'Kunjungan per unit kerja', 'description' => 'Unit kerja tercatat pada data kunjungan.', 'href' => route('laporan.kunjungan', ['kelompok' => 'unit'])],
                ['title' => 'Kategori peserta', 'description' => 'Distribusi kunjungan menurut kategori peserta tercatat.', 'href' => route('laporan.kunjungan', ['kelompok' => 'kepesertaan'])],
                ...($clinic?->jenis !== 'gigi' ? [['title' => 'Kategori penyakit Poli Umum', 'description' => 'Jumlah diagnosis final menurut kategori penyakit yang tercatat.', 'href' => route('laporan.kunjungan', ['kelompok' => 'kategori_penyakit'])]] : []),
                ...($clinic?->jenis !== 'umum' ? [['title' => 'Lokasi gigi Poli Gigi', 'description' => 'Jumlah diagnosis final menurut nomor gigi FDI yang tercatat.', 'href' => route('laporan.kunjungan', ['kelompok' => 'gigi_fdi'])]] : []),
                ['title' => 'Diagnosis terbanyak', 'description' => 'Rekap kode ICD-10 dengan batas agregasi yang berlaku.', 'href' => route('pendaftaran.laporan-top-diagnosa')],
                ['title' => 'Pengkajian dan pemeriksaan', 'description' => 'Pilih pengkajian dikirim atau pemeriksaan ditandatangani.', 'href' => route('laporan.kunjungan', ['kelompok' => 'pengkajian'])],
                ['title' => 'Tindakan terlaksana', 'description' => 'Jumlah kunjungan dengan tindakan yang tercatat sudah dilakukan.', 'href' => route('laporan.kunjungan', ['kelompok' => 'tindakan'])],
                ['title' => 'Rujukan keluar', 'description' => 'Jumlah kunjungan dengan surat rujukan keluar.', 'href' => route('laporan.kunjungan', ['kelompok' => 'rujukan'])],
            ]],
        ];

        $totalReports = collect($groups)->sum(fn (array $group): int => count($group['reports']));

        return Inertia::render('admin/laporan', [
            'groups' => $groups,
            'stats' => [
                'totalReports' => $totalReports,
                'categories' => count($groups),
                'visitsThisMonth' => Kunjungan::query()->when($clinicId !== null, fn ($query) => $query->where('poliklinik_id', $clinicId))->whereBetween('tanggal', [today()->startOfMonth(), today()])->count(),
                'activeMedicines' => Obat::forClinicType($clinic?->jenis)->where('is_active', true)->count(),
            ],
        ]);
    }
}
