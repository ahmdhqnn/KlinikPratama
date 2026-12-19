<?php

namespace App\Http\Controllers\Stok;

use App\ClinicalAuditRecorder;
use App\ClinicScopeResolver;
use App\Exports\OperationalReportExport;
use App\Http\Controllers\Controller;
use App\InventoryHistoryReport;
use App\Models\ObatBatch;
use App\Models\Poliklinik;
use App\Models\StokMutasi;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class InventoryHistoryController extends Controller
{
    public function index(Request $request, ClinicScopeResolver $clinics, ClinicalAuditRecorder $audit): Response
    {
        [$filters, $depoId, $clinicType] = $this->filtersAndScope($request, $clinics);
        $report = new InventoryHistoryReport;
        $page = $report->query($filters, $depoId, $clinicType)->paginate(20)->withQueryString();
        $isBatch = $filters['jenis_data'] === 'batch';
        $columns = $isBatch ? InventoryHistoryReport::BATCH_COLUMNS : InventoryHistoryReport::MOVEMENT_COLUMNS;
        $audit->record($request, 'inventory_history.view', metadata: ['depo_id' => $depoId, ...$filters]);

        return Inertia::render('stok/persediaan/history', [
            'filters' => $filters,
            'depoBalance' => $depoId !== null,
            'clinics' => $request->user()->isSuperAdmin()
                ? Poliklinik::registrable()->whereNotNull('depo_obat_id')->orderBy('nama')->get(['id', 'nama'])
                    ->map(fn (Poliklinik $clinic): array => ['id' => $clinic->id, 'name' => $clinic->nama])->values()
                : [],
            'columns' => collect($columns)->map(fn (string $label, string $key): array => ['key' => $key, 'label' => $label])->values(),
            'defaultColumns' => $isBatch ? InventoryHistoryReport::BATCH_DEFAULT : InventoryHistoryReport::MOVEMENT_DEFAULT,
            'exportUrl' => route('stok.persediaan.history.export', $filters),
            'rows' => [
                'data' => $page->getCollection()->map(fn (ObatBatch|StokMutasi $record): array => array_combine(array_keys($columns), $report->row($record, array_keys($columns), $request->user()->isAnyAdmin(), $depoId !== null)))->values(),
                'currentPage' => $page->currentPage(), 'lastPage' => $page->lastPage(), 'from' => $page->firstItem(), 'to' => $page->lastItem(),
                'total' => $page->total(), 'previousUrl' => $page->previousPageUrl(), 'nextUrl' => $page->nextPageUrl(),
            ],
        ]);
    }

    public function export(Request $request, ClinicScopeResolver $clinics, ClinicalAuditRecorder $audit): BinaryFileResponse
    {
        [$filters, $depoId, $clinicType] = $this->filtersAndScope($request, $clinics);
        $report = new InventoryHistoryReport;
        $isBatch = $filters['jenis_data'] === 'batch';
        $options = $isBatch ? InventoryHistoryReport::BATCH_COLUMNS : InventoryHistoryReport::MOVEMENT_COLUMNS;
        $data = $request->validate([
            'kolom' => ['sometimes', 'array', 'min:1', 'max:'.count($options)],
            'kolom.*' => ['required', 'string', Rule::in(array_keys($options))],
        ]);
        $columns = array_values(array_unique($data['kolom'] ?? ($isBatch ? InventoryHistoryReport::BATCH_DEFAULT : InventoryHistoryReport::MOVEMENT_DEFAULT)));
        $audit->record($request, 'inventory_history.export', metadata: ['depo_id' => $depoId, 'kolom' => $columns, ...$filters]);

        return Excel::download(new OperationalReportExport(
            $report->query($filters, $depoId, $clinicType),
            array_map(fn (string $key): string => $options[$key], $columns),
            fn (ObatBatch|StokMutasi $record): array => $report->row($record, $columns, $request->user()->isAnyAdmin(), $depoId !== null),
        ), ($isBatch ? 'daftar-batch-persediaan' : 'mutasi-persediaan').'-'.today()->toDateString().'.xlsx');
    }

    private function filtersAndScope(Request $request, ClinicScopeResolver $clinics): array
    {
        $data = $request->validate([
            'jenis_data' => ['nullable', 'in:mutasi,batch'],
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d'],
            'search' => ['nullable', 'string', 'max:100'],
            'jenis_item' => ['nullable', 'in:obat,bhp'],
            'jenis_mutasi' => ['nullable', 'in:masuk,keluar,opname,rusak,pemusnahan,retur,verifikasi_masuk,verifikasi_keluar'],
            'status_batch' => ['nullable', 'in:tersedia,karantina,kosong'],
            'poliklinik_id' => ['nullable', 'integer', 'exists:poliklinik,id'],
        ]);
        $isBatch = ($data['jenis_data'] ?? '') === 'batch';
        $from = $data['dari'] ?? ($isBatch ? '' : today()->startOfMonth()->toDateString());
        $to = $data['sampai'] ?? ($isBatch ? '' : today()->toDateString());
        if ($from !== '' && $to !== '' && $from > $to) {
            throw ValidationException::withMessages(['sampai' => 'Tanggal akhir harus sesudah atau sama dengan tanggal mulai.']);
        }
        $clinicId = $clinics->scopedClinicIdOrFail($request->user());
        if ($clinicId !== null && isset($data['poliklinik_id'])) {
            $clinics->authorizeClinic($request->user(), (int) $data['poliklinik_id']);
        }
        $clinic = $clinicId !== null ? $clinics->clinic($request->user())
            : (isset($data['poliklinik_id']) ? Poliklinik::registrable()->findOrFail($data['poliklinik_id']) : null);
        $depoId = $clinic?->depo_obat_id;
        abort_if($clinic !== null && $depoId === null, 403, 'Depo poli belum ditetapkan.');
        $filters = [
            'jenis_data' => $isBatch ? 'batch' : 'mutasi', 'dari' => $from, 'sampai' => $to,
            'search' => trim($data['search'] ?? ''), 'jenis_item' => $data['jenis_item'] ?? '',
            'jenis_mutasi' => $data['jenis_mutasi'] ?? '', 'status_batch' => $data['status_batch'] ?? '',
            'poliklinik_id' => $clinicId ?? ($data['poliklinik_id'] ?? ''),
        ];

        return [$filters, $depoId === null ? null : (int) $depoId, $request->user()->isSuperAdmin() ? null : $clinic?->jenis];
    }
}
