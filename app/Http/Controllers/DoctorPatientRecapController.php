<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicScopeResolver;
use App\DateRangeFilter;
use App\DoctorAccessService;
use App\DoctorPatientRecap;
use App\Exports\OperationalReportExport;
use App\Models\Kunjungan;
use App\Models\Poliklinik;
use App\ReportWorkUnit;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class DoctorPatientRecapController extends Controller
{
    public function index(Request $request, DoctorAccessService $doctors, ClinicalAuditRecorder $audit): Response
    {
        [$doctorId, $clinicId, $period, $filters] = $this->scopeAndFilters($request, $doctors);
        $report = new DoctorPatientRecap;
        $base = $report->query($doctorId, $clinicId, $period, $filters);
        $page = (clone $base)->paginate(20)->withQueryString();
        $audit->record($request, 'doctor_patient_recap.view', metadata: ['doctor_id' => $doctorId, 'clinic_id' => $clinicId, 'from' => $period->from, 'to' => $period->to]);

        $route = $doctorId === null ? 'admin.laporan.rekap-pasien' : 'dokter.rekap-pasien';
        $exportFilters = [...$filters, 'dari' => $period->from, 'sampai' => $period->to, 'poliklinik_id' => $clinicId];

        return Inertia::render('dokter/patient-recap', [
            'isAdmin' => $doctorId === null,
            'filters' => $exportFilters,
            'pageUrl' => route($route),
            'exportUrl' => route($route.'.export', $exportFilters),
            'clinics' => $doctorId === null ? Poliklinik::registrable()->when($clinicId !== null, fn ($query) => $query->whereKey($clinicId))->orderBy('nama')->get(['id', 'nama'])->map(fn (Poliklinik $clinic): array => ['id' => $clinic->id, 'name' => $clinic->nama])->values() : [],
            'stats' => ['rows' => $page->total(), 'patients' => (clone $report->query($doctorId, $clinicId, $period, [...$filters, 'granularitas' => 'pasien']))->count()],
            'rows' => [
                'data' => $page->getCollection()->map(fn (Kunjungan $visit, int $index): array => array_combine(array_keys(DoctorPatientRecap::COLUMNS), $report->row($visit, ($page->firstItem() ?? 1) + $index, array_keys(DoctorPatientRecap::COLUMNS))))->values(),
                'currentPage' => $page->currentPage(), 'lastPage' => $page->lastPage(), 'from' => $page->firstItem(), 'to' => $page->lastItem(),
                'total' => $page->total(), 'previousUrl' => $page->previousPageUrl(), 'nextUrl' => $page->nextPageUrl(),
            ],
            'columns' => collect(DoctorPatientRecap::COLUMNS)->map(fn (string $label, string $key): array => ['key' => $key, 'label' => $label])->values(),
            'defaultColumns' => DoctorPatientRecap::DEFAULT_COLUMNS,
            'satkerOptions' => ReportWorkUnit::options(),
        ]);
    }

    public function export(Request $request, DoctorAccessService $doctors, ClinicalAuditRecorder $audit): BinaryFileResponse
    {
        [$doctorId, $clinicId, $period, $filters] = $this->scopeAndFilters($request, $doctors);
        $data = $request->validate([
            'kolom' => ['sometimes', 'array', 'min:1', 'max:'.count(DoctorPatientRecap::COLUMNS)],
            'kolom.*' => ['required', 'string', Rule::in(array_keys(DoctorPatientRecap::COLUMNS))],
        ]);
        $columns = array_values(array_unique($data['kolom'] ?? DoctorPatientRecap::DEFAULT_COLUMNS));
        $report = new DoctorPatientRecap;
        $sequence = 0;
        $audit->record($request, 'doctor_patient_recap.export', metadata: ['doctor_id' => $doctorId, 'clinic_id' => $clinicId, 'from' => $period->from, 'to' => $period->to, 'granularitas' => $filters['granularitas'], 'kolom' => $columns]);

        return Excel::download(new OperationalReportExport(
            $report->query($doctorId, $clinicId, $period, $filters),
            array_map(fn (string $key): string => DoctorPatientRecap::COLUMNS[$key], $columns),
            function (Kunjungan $visit) use ($report, $columns, &$sequence): array {
                $sequence++;

                return $report->row($visit, $sequence, $columns);
            },
        ), 'rekap-pasien-dokter-'.$period->from.'-'.$period->to.'.xlsx');
    }

    private function scopeAndFilters(Request $request, DoctorAccessService $doctors): array
    {
        $isAdmin = $request->user()->isAdmin();
        $doctorId = $isAdmin ? null : $doctors->doctorId($request->user());
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'jenis_kelamin' => ['nullable', 'in:L,P'],
            'kategori' => ['nullable', 'in:asn,pppk,lainnya'],
            'unit_kerja' => ['nullable', 'string', Rule::in(array_keys(ReportWorkUnit::OPTIONS))],
            'granularitas' => ['nullable', 'in:kunjungan,pasien'],
            'poliklinik_id' => ['nullable', 'integer', 'exists:poliklinik,id'],
        ]);
        $requested = DateRangeFilter::fromRequest($request);
        $period = new DateRangeFilter($requested->from ?? today()->startOfMonth()->toDateString(), $requested->to ?? today()->toDateString());
        if ($period->from > $period->to) {
            throw ValidationException::withMessages(['sampai' => 'Tanggal akhir harus sesudah atau sama dengan tanggal mulai.']);
        }
        $scopedClinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());
        $clinicId = $scopedClinicId ?? ($isAdmin ? ($data['poliklinik_id'] ?? null) : null);

        return [$doctorId, $clinicId, $period, [
            'search' => trim($data['search'] ?? ''), 'jenis_kelamin' => $data['jenis_kelamin'] ?? '',
            'kategori' => $data['kategori'] ?? '', 'unit_kerja' => trim($data['unit_kerja'] ?? ''),
            'granularitas' => $data['granularitas'] ?? 'kunjungan',
        ]];
    }
}
