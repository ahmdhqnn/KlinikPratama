<?php

namespace App\Http\Controllers\Master;

use App\ClinicalAuditRecorder;
use App\ClinicalWorkflowSettings;
use App\ClinicScopeResolver;
use App\Exports\ImportTemplateWorkbook;
use App\Exports\ObatExport;
use App\FarmasiClinicResolver;
use App\Http\Controllers\Controller;
use App\Http\Controllers\Stok\PersediaanController;
use App\Imports\ObatImport;
use App\Models\FarmasiItem;
use App\Models\FarmasiMandiri;
use App\Models\Obat;
use App\Models\ResepObat;
use App\Models\StokMutasi;
use App\PersediaanRecorder;
use App\Rules\PrescriptionQuantities;
use App\Rules\UniqueMedicineName;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Maatwebsite\Excel\Validators\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ObatController extends Controller
{
    public function index(Request $request): Response
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'jenis' => ['nullable', 'in:obat,bhp'],
            'status' => ['nullable', 'in:aktif,nonaktif'],
            'stok_rendah' => ['nullable', 'boolean'],
        ]);
        $resolver = app(ClinicScopeResolver::class);
        $clinicId = $resolver->scopedClinicIdOrFail($request->user());
        $clinic = $clinicId !== null ? $resolver->clinic($request->user()) : null;
        $depoId = $clinic?->depo_obat_id;
        abort_if($clinicId !== null && $depoId === null, 403, 'Depo poli belum ditetapkan.');
        $base = Obat::forClinicType($clinic?->jenis)->withSum(['batches as depo_stock' => fn ($query) => $query->forDepo($depoId)], 'stok');
        $obat = (clone $base)
            ->when($filters['search'] ?? null, fn ($query, string $search) => $query->where(fn ($subquery) => $subquery
                ->where('nama', 'like', "%{$search}%")
                ->orWhere('kode', 'like', "%{$search}%")
                ->orWhere('kode_kfa', 'like', "%{$search}%")))
            ->when($filters['jenis'] ?? null, fn ($query, string $type) => $query->where('jenis', $type))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('is_active', $status === 'aktif'))
            ->when(filter_var($filters['stok_rendah'] ?? false, FILTER_VALIDATE_BOOL), fn ($query) => $query->lowUsableStock($depoId))
            ->orderBy('nama')
            ->paginate(10)
            ->withQueryString();

        return Inertia::render('master/obat/index', [
            'canManageMedicines' => ClinicalWorkflowSettings::canManageMedicines($request->user()),
            'canManage' => ClinicalWorkflowSettings::canManageMedicines($request->user()),
            'stats' => [
                'total' => (clone $base)->count(),
                'obat' => (clone $base)->where('jenis', 'obat')->count(),
                'bhp' => (clone $base)->where('jenis', 'bhp')->count(),
                'lowStock' => (clone $base)->where('is_active', true)->lowUsableStock($depoId)->count(),
            ],
            'medicines' => [
                'data' => $obat->getCollection()->map(fn (Obat $medicine): array => [
                    'id' => $medicine->id,
                    'code' => $medicine->kode,
                    'kfaCode' => $medicine->kode_kfa,
                    'kfaPoaCode' => $medicine->kode_kfa_poa,
                    'kfaPovCode' => $medicine->kode_kfa_pov,
                    'kfaName' => $medicine->nama_kfa,
                    'dosageFormCode' => $medicine->kode_bentuk_sediaan,
                    'dosageFormName' => $medicine->nama_bentuk_sediaan,
                    'name' => $medicine->nama,
                    'largeUnit' => $medicine->satuan_besar,
                    'smallUnit' => $medicine->satuan_kecil,
                    'unitConversion' => (float) $medicine->konversi_satuan,
                    'stock' => $depoId !== null ? (float) $medicine->depo_stock : (float) $medicine->stok,
                    'minimumStock' => (float) $medicine->stok_minimum,
                    'indication' => $medicine->indikasi,
                    'ingredients' => $medicine->kandungan,
                    'type' => $medicine->jenis,
                    'active' => $medicine->is_active,
                    'directDispensingAllowed' => $medicine->boleh_diberikan_langsung,
                    'isHighAlert' => (bool) $medicine->is_high_alert,
                    'isLasa' => (bool) $medicine->is_lasa,
                    'defaultRoute' => $medicine->rute_default,
                    'quantityChoices' => $medicine->pilihan_jumlah,
                ])->values(),
                'currentPage' => $obat->currentPage(),
                'lastPage' => $obat->lastPage(),
                'perPage' => $obat->perPage(),
                'total' => $obat->total(),
                'from' => $obat->firstItem(),
                'to' => $obat->lastItem(),
                'previousUrl' => $obat->previousPageUrl(),
                'nextUrl' => $obat->nextPageUrl(),
            ],
            'filters' => [
                'search' => $filters['search'] ?? '',
                'type' => $filters['jenis'] ?? '',
                'status' => $filters['status'] ?? '',
                'lowStock' => filter_var($filters['stok_rendah'] ?? false, FILTER_VALIDATE_BOOL),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'kode' => ['required', 'string', 'max:30', 'unique:obat,kode'],
            'kode_kfa' => ['nullable', 'string', 'max:30'],
            'kode_kfa_poa' => ['nullable', 'string', 'max:32'],
            'kode_kfa_pov' => ['nullable', 'string', 'max:32'],
            'nama_kfa' => ['nullable', 'string', 'max:255'],
            'kode_bentuk_sediaan' => ['nullable', 'string', 'max:32'],
            'nama_bentuk_sediaan' => ['nullable', 'string', 'max:100'],
            'nama' => ['required', 'string', 'max:200', new UniqueMedicineName(isset($obat) ? $obat->id : null)],
            'satuan_besar' => ['nullable', 'string', 'max:50'],
            'satuan_kecil' => ['required', 'string', 'max:50'],
            'pilihan_jumlah' => ['nullable', new PrescriptionQuantities],
            'konversi_satuan' => ['required', 'numeric', 'min:1'],
            'indikasi' => ['nullable', 'string'],
            'kandungan' => ['nullable', 'string'],
            'stok' => ['sometimes', 'integer', 'in:0'],
            'stok_minimum' => ['required', 'integer', 'min:0'],
            'jenis' => ['required', 'in:obat,bhp'],
            'is_active' => ['boolean'],
            'boleh_diberikan_langsung' => ['boolean'],
            'is_high_alert' => ['sometimes', 'boolean'],
            'is_lasa' => ['sometimes', 'boolean'],
            'rute_default' => ['nullable', 'in:oral,topikal,tetes_mata,tetes_telinga,inhalasi,sublingual,injeksi,lainnya'],
        ]);

        $data['pilihan_jumlah'] = $data['jenis'] === 'obat' ? PrescriptionQuantities::parse($data['pilihan_jumlah'] ?? null) : [];
        $data['is_active'] = $request->boolean('is_active');
        $data['boleh_diberikan_langsung'] = $request->boolean('boleh_diberikan_langsung') && $data['jenis'] === 'obat';
        $data['is_high_alert'] = $request->boolean('is_high_alert') && $data['jenis'] === 'obat';
        $data['is_lasa'] = $request->boolean('is_lasa') && $data['jenis'] === 'obat';
        $data['nama'] = preg_replace('/\s+/u', ' ', trim($data['nama']));
        try {
            DB::transaction(function () use ($request, $data): void {
                $medicine = Obat::create($data);
                app(ClinicalAuditRecorder::class)->record($request, 'medicine.created', metadata: ['medicine_id' => $medicine->id]);
            });
        } catch (UniqueConstraintViolationException) {
            throw \Illuminate\Validation\ValidationException::withMessages(['nama' => 'Kode atau nama obat/BHP sudah digunakan. Muat ulang dan gunakan item yang ada.']);
        }

        return back()->with('success', 'Item obat/BHP berhasil ditambahkan.');
    }

    public function update(Request $request, Obat $obat): RedirectResponse
    {
        $data = $request->validate([
            'kode' => ['required', 'string', 'max:30', "unique:obat,kode,{$obat->id}"],
            'kode_kfa' => ['nullable', 'string', 'max:30'],
            'kode_kfa_poa' => ['nullable', 'string', 'max:32'],
            'kode_kfa_pov' => ['nullable', 'string', 'max:32'],
            'nama_kfa' => ['nullable', 'string', 'max:255'],
            'kode_bentuk_sediaan' => ['nullable', 'string', 'max:32'],
            'nama_bentuk_sediaan' => ['nullable', 'string', 'max:100'],
            'nama' => ['required', 'string', 'max:200', new UniqueMedicineName(isset($obat) ? $obat->id : null)],
            'satuan_besar' => ['nullable', 'string', 'max:50'],
            'satuan_kecil' => ['required', 'string', 'max:50'],
            'pilihan_jumlah' => ['nullable', new PrescriptionQuantities],
            'konversi_satuan' => ['required', 'numeric', 'min:1'],
            'indikasi' => ['nullable', 'string'],
            'kandungan' => ['nullable', 'string'],
            'stok_minimum' => ['required', 'integer', 'min:0'],
            'jenis' => ['required', 'in:obat,bhp'],
            'is_active' => ['boolean'],
            'boleh_diberikan_langsung' => ['boolean'],
            'is_high_alert' => ['sometimes', 'boolean'],
            'is_lasa' => ['sometimes', 'boolean'],
            'rute_default' => ['nullable', 'in:oral,topikal,tetes_mata,tetes_telinga,inhalasi,sublingual,injeksi,lainnya'],
        ]);

        $data['pilihan_jumlah'] = $data['jenis'] === 'obat' ? PrescriptionQuantities::parse($data['pilihan_jumlah'] ?? null) : [];
        $data['is_active'] = $request->boolean('is_active');
        $data['boleh_diberikan_langsung'] = $request->boolean('boleh_diberikan_langsung') && $data['jenis'] === 'obat';
        $data['is_high_alert'] = $request->boolean('is_high_alert') && $data['jenis'] === 'obat';
        $data['is_lasa'] = $request->boolean('is_lasa') && $data['jenis'] === 'obat';
        $data['nama'] = preg_replace('/\s+/u', ' ', trim($data['nama']));
        try {
            DB::transaction(function () use ($request, $obat, $data): void {
                $obat = Obat::whereKey($obat->id)->lockForUpdate()->firstOrFail();
                if ($obat->jenis !== $data['jenis'] && $this->isReferencedInTransactions($obat)) {
                    throw \Illuminate\Validation\ValidationException::withMessages([
                        'jenis' => 'Jenis obat/BHP tidak dapat diubah karena sudah memiliki riwayat transaksi atau persediaan.',
                    ]);
                }
                $obat->update($data);
                app(ClinicalAuditRecorder::class)->record($request, 'medicine.updated', metadata: ['medicine_id' => $obat->id]);
            });
        } catch (UniqueConstraintViolationException) {
            throw \Illuminate\Validation\ValidationException::withMessages(['nama' => 'Kode atau nama obat/BHP sudah digunakan. Muat ulang dan gunakan item yang ada.']);
        }

        return back()->with('success', 'Item obat/BHP berhasil diperbarui.');
    }

    public function destroy(Request $request, Obat $obat): RedirectResponse
    {
        DB::transaction(function () use ($request, $obat): void {
            $obat = Obat::whereKey($obat->id)->lockForUpdate()->firstOrFail();
            if ((float) $obat->stok > 0 || $obat->batches()->where('stok', '>', 0)->exists()
                || $this->isReferencedInTransactions($obat)) {
                throw \Illuminate\Validation\ValidationException::withMessages(['obat' => 'Item memiliki stok atau riwayat pelayanan/persediaan. Nonaktifkan item untuk mempertahankan jejak klinis.']);
            }
            $obat->delete();
            app(ClinicalAuditRecorder::class)->record($request, 'medicine.deleted', metadata: ['medicine_id' => $obat->id]);
        });

        return back()->with('success', 'Item obat/BHP berhasil dihapus.');
    }

    private function isReferencedInTransactions(Obat $obat): bool
    {
        return $obat->stokMutasi()->exists()
            || $obat->tindakanBhp()->exists()
            || ResepObat::withoutGlobalScope('active_clinical_entries')->where('obat_id', $obat->id)->exists()
            || FarmasiItem::withoutGlobalScope('active_clinical_entries')->where('obat_id', $obat->id)->exists()
            || FarmasiMandiri::where('obat_id', $obat->id)->exists();
    }

    public function stok(Obat $obat): Response
    {
        if (! request()->user()->isSuperAdmin()) {
            return app(PersediaanController::class)->show(request(), $obat, app(FarmasiClinicResolver::class));
        }

        $mutasi = StokMutasi::where('obat_id', $obat->id)
            ->latest('id')
            ->paginate(10)
            ->withQueryString();

        return Inertia::render('master/obat/stok', [
            'medicine' => [
                'id' => $obat->id,
                'code' => $obat->kode,
                'name' => $obat->nama,
                'stock' => (float) $obat->stok,
                'minimumStock' => (float) $obat->stok_minimum,
                'unit' => $obat->satuan_kecil,
            ],
            'movements' => [
                'data' => $mutasi->getCollection()->map(fn (StokMutasi $movement): array => [
                    'id' => $movement->id,
                    'date' => $movement->created_at?->toIso8601String(),
                    'type' => $movement->jenis,
                    'quantity' => (float) $movement->jumlah,
                    'stockBefore' => (float) $movement->stok_sebelum,
                    'stockAfter' => (float) $movement->stok_sesudah,
                    'description' => request()->user()?->isAnyAdmin() && in_array($movement->referensi_type, ['Farmasi', 'FarmasiMandiri', 'FarmasiRetur', 'FarmasiMandiriRetur', 'TindakanBhp'], true)
                        ? 'Mutasi pelayanan tercatat'
                        : $movement->keterangan,
                ])->values(),
                'currentPage' => $mutasi->currentPage(),
                'lastPage' => $mutasi->lastPage(),
                'perPage' => $mutasi->perPage(),
                'total' => $mutasi->total(),
                'from' => $mutasi->firstItem(),
                'to' => $mutasi->lastItem(),
                'previousUrl' => $mutasi->previousPageUrl(),
                'nextUrl' => $mutasi->nextPageUrl(),
            ],
        ]);
    }

    public function tambahStok(Request $request, Obat $obat): RedirectResponse
    {
        return app(PersediaanController::class)->receive(
            $request,
            $obat,
            app(PersediaanRecorder::class),
            app(FarmasiClinicResolver::class),
        );
    }

    public function export(): BinaryFileResponse
    {
        $resolver = app(ClinicScopeResolver::class);
        $clinicId = $resolver->scopedClinicIdOrFail(request()->user());
        $clinic = $clinicId !== null ? $resolver->clinic(request()->user()) : null;
        abort_if($clinicId !== null && $clinic?->depo_obat_id === null, 403, 'Depo poli belum ditetapkan.');

        return Excel::download(new ObatExport($clinic?->jenis, $clinic?->depo_obat_id), 'data-obat-'.date('Y-m-d').'.xlsx');
    }

    public function import(Request $request): RedirectResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv'],
        ]);

        try {
            $import = new ObatImport;
            DB::transaction(function () use ($import, $request): void {
                Excel::import($import, $request->file('file'));
                if ($import->count > 0) {
                    app(ClinicalAuditRecorder::class)->record($request, 'medicine.imported', metadata: ['count' => $import->count]);
                }
            });
            if ($import->count === 0) {
                return back()->with('error', 'Berkas belum berisi data obat/BHP. Isi lembar Data mulai baris 2 pada template.');
            }

            return back()->with('success', 'Data obat dan BHP berhasil diimpor.');
        } catch (ValidationException $e) {
            $firstFailure = $e->failures()[0] ?? null;
            $message = $firstFailure
                ? 'Baris '.$firstFailure->row().': '.($firstFailure->errors()[0] ?? 'Data tidak sesuai format.')
                : 'Periksa format dan kelengkapan baris impor obat.';

            return back()->with('error', 'Gagal mengimpor data: '.$message);
        } catch (\Throwable $exception) {
            report($exception);

            return back()->with('error', 'Gagal mengimpor data: periksa keunikan kode/nama obat dan kesesuaian format template.');
        }
    }

    public function template(): BinaryFileResponse
    {
        return Excel::download(ImportTemplateWorkbook::medicine(), 'template-import-obat.xlsx');
    }
}
