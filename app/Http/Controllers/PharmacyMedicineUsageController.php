<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\Exports\OperationalReportExport;
use App\FarmasiClinicResolver;
use App\PharmacyMedicineUsageReport;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class PharmacyMedicineUsageController extends Controller
{
    public function index(Request $request, FarmasiClinicResolver $clinics, ClinicalAuditRecorder $audit): Response
    {
        [$filters, $clinicId, $accountId] = $this->scopeAndFilters($request, $clinics);
        $report = new PharmacyMedicineUsageReport;
        $page = $report->query($filters, $clinicId, $accountId)->paginate(20)->withQueryString();
        $audit->record($request, 'pharmacy_medicine_usage.view', metadata: ['clinic_id' => $clinicId, 'account_id' => $accountId, ...$filters]);

        return Inertia::render('farmasi/rekap-obat', [
            'filters' => $filters,
            'personal' => $accountId !== null,
            'canChooseClinic' => $clinicId === null,
            'exportUrl' => route('farmasi.laporan.rekap-obat.export', $filters),
            'columns' => collect(PharmacyMedicineUsageReport::COLUMNS)->map(fn (string $label, string $key): array => ['key' => $key, 'label' => $label])->values(),
            'defaultColumns' => PharmacyMedicineUsageReport::DEFAULT_COLUMNS,
            'rows' => [
                'data' => $page->getCollection()->map(fn (object $row): array => array_combine(array_keys(PharmacyMedicineUsageReport::COLUMNS), $report->row($row, array_keys(PharmacyMedicineUsageReport::COLUMNS))))->values(),
                'currentPage' => $page->currentPage(), 'lastPage' => $page->lastPage(), 'from' => $page->firstItem(), 'to' => $page->lastItem(),
                'total' => $page->total(), 'previousUrl' => $page->previousPageUrl(), 'nextUrl' => $page->nextPageUrl(),
            ],
        ]);
    }

    public function export(Request $request, FarmasiClinicResolver $clinics, ClinicalAuditRecorder $audit): BinaryFileResponse
    {
        [$filters, $clinicId, $accountId] = $this->scopeAndFilters($request, $clinics);
        $data = $request->validate([
            'kolom' => ['sometimes', 'array', 'min:1', 'max:'.count(PharmacyMedicineUsageReport::COLUMNS)],
            'kolom.*' => ['required', 'string', Rule::in(array_keys(PharmacyMedicineUsageReport::COLUMNS))],
        ]);
        $columns = array_values(array_unique($data['kolom'] ?? PharmacyMedicineUsageReport::DEFAULT_COLUMNS));
        $report = new PharmacyMedicineUsageReport;
        $audit->record($request, 'pharmacy_medicine_usage.export', metadata: ['clinic_id' => $clinicId, 'account_id' => $accountId, 'kolom' => $columns, ...$filters]);

        return Excel::download(new OperationalReportExport(
            $report->query($filters, $clinicId, $accountId),
            array_map(fn (string $key): string => PharmacyMedicineUsageReport::COLUMNS[$key], $columns),
            fn (object $row): array => $report->row($row, $columns),
        ), 'rekap-obat-diserahkan-'.$filters['dari'].'-'.$filters['sampai'].'.xlsx');
    }

    private function scopeAndFilters(Request $request, FarmasiClinicResolver $clinics): array
    {
        $data = $request->validate([
            'dari' => ['nullable', 'date_format:Y-m-d'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:dari'],
            'search' => ['nullable', 'string', 'max:100'],
            'sumber' => ['nullable', 'in:semua,resep,langsung'],
            'poli' => ['nullable', 'in:umum,gigi'],
        ]);
        $clinicId = $clinics->scopedClinicIdOrFail($request->user());
        $filters = [
            'dari' => $data['dari'] ?? today()->startOfMonth()->toDateString(),
            'sampai' => $data['sampai'] ?? today()->toDateString(),
            'search' => trim($data['search'] ?? ''),
            'sumber' => $data['sumber'] ?? 'semua',
            'poli' => $clinicId === null ? ($data['poli'] ?? '') : ($clinics->clinicType($request->user()) ?? ''),
        ];
        if ($filters['dari'] > $filters['sampai']) {
            throw ValidationException::withMessages(['sampai' => 'Tanggal akhir harus sesudah atau sama dengan tanggal mulai.']);
        }

        return [$filters, $clinicId, $request->user()->isAdmin() ? null : $request->user()->id];
    }
}
