<?php

namespace App\Http\Controllers;

use App\ClinicalAuditRecorder;
use App\ClinicScopeResolver;
use App\DateRangeFilter;
use App\Exports\OperationalReportExport;
use App\Models\FarmasiMandiri;
use App\Models\Kepesertaan;
use App\Models\Kunjungan;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class AggregateClinicalReportController extends Controller
{
    private function directMedicineFilters(Request $request): array
    {
        $filters = $request->validate(['poli' => ['nullable', 'in:umum,gigi']]);
        $period = DateRangeFilter::fromRequest($request);

        return ['poli' => $filters['poli'] ?? null, 'from' => $period->from, 'to' => $period->to];
    }

    private function directMedicineBase(Request $request, array $filters): Builder
    {
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());

        $query = FarmasiMandiri::query()->join('poliklinik', 'poliklinik.id', '=', 'farmasi_mandiris.poliklinik_id');
        $effectiveDate = $query->getConnection()->getDriverName() === 'pgsql'
            ? 'COALESCE(farmasi_mandiris.diserahkan_pada, farmasi_mandiris.verified_at, farmasi_mandiris.created_at)::date'
            : 'DATE(COALESCE(farmasi_mandiris.diserahkan_pada, farmasi_mandiris.verified_at, farmasi_mandiris.created_at))';

        return $query
            ->when($clinicId !== null, fn (Builder $query) => $query->where('farmasi_mandiris.poliklinik_id', $clinicId))
            ->when($clinicId === null ? $filters['poli'] : null, fn (Builder $query, string $poli) => $query->where('poliklinik.jenis', $poli))
            ->when($filters['from'], fn (Builder $query, string $from) => $query->whereRaw("{$effectiveDate} >= ?", [$from]))
            ->when($filters['to'], fn (Builder $query, string $to) => $query->whereRaw("{$effectiveDate} <= ?", [$to]));
    }

    private function directMedicineRows(Request $request, array $filters): array
    {
        $base = $this->directMedicineBase($request, $filters);
        $statuses = (clone $base)->selectRaw('poliklinik.id as clinic_id, poliklinik.nama as clinic, poliklinik.jenis as clinic_type, farmasi_mandiris.initiated_by_role as source, farmasi_mandiris.status, COUNT(*) as total')
            ->groupBy('poliklinik.id', 'poliklinik.nama', 'poliklinik.jenis', 'farmasi_mandiris.initiated_by_role', 'farmasi_mandiris.status')
            ->orderBy('poliklinik.nama')->orderBy('poliklinik.id')->orderBy('farmasi_mandiris.initiated_by_role')->orderBy('farmasi_mandiris.status')->get()
            ->map(fn ($row): array => ['clinicId' => (int) $row->clinic_id, 'clinic' => $row->clinic, 'clinicType' => $row->clinic_type, 'source' => $row->source, 'status' => $row->status, 'total' => (int) $row->total])->all();
        $medicines = (clone $base)->join('obat', 'obat.id', '=', 'farmasi_mandiris.obat_id')
            ->where('farmasi_mandiris.status', FarmasiMandiri::STATUS_DISPENSED)
            ->selectRaw('poliklinik.id as clinic_id, poliklinik.nama as clinic, poliklinik.jenis as clinic_type, obat.id as medicine_id, obat.kode as medicine_code, obat.nama as medicine, obat.satuan_kecil as unit, SUM(farmasi_mandiris.jumlah) as quantity, COUNT(*) as total')
            ->groupBy('poliklinik.id', 'poliklinik.nama', 'poliklinik.jenis', 'obat.id', 'obat.kode', 'obat.nama', 'obat.satuan_kecil')
            ->orderBy('poliklinik.nama')->orderBy('poliklinik.id')->orderBy('obat.nama')->orderBy('obat.id')->get()
            ->map(fn ($row): array => ['clinicId' => (int) $row->clinic_id, 'clinic' => $row->clinic, 'clinicType' => $row->clinic_type, 'medicineId' => (int) $row->medicine_id, 'medicineCode' => $row->medicine_code, 'medicine' => $row->medicine, 'unit' => $row->unit, 'quantity' => (float) $row->quantity, 'total' => (int) $row->total])->all();

        return [$statuses, $medicines];
    }

    public function directMedicines(Request $request, ClinicalAuditRecorder $audit): Response
    {
        $filters = $this->directMedicineFilters($request);
        [$statuses, $medicines] = $this->directMedicineRows($request, $filters);
        $audit->record($request, 'aggregate_direct_medicine.view', metadata: $filters);

        return Inertia::render('laporan/obat-langsung-agregat', [
            'filters' => ['from' => $filters['from'] ?? '', 'to' => $filters['to'] ?? '', 'clinic' => $request->user()->isSuperAdmin() ? ($filters['poli'] ?? '') : (app(ClinicScopeResolver::class)->clinic($request->user())?->jenis ?? '')],
            'canChooseClinic' => $request->user()->isSuperAdmin(),
            'statuses' => $statuses, 'medicines' => $medicines,
            'exportUrl' => route('admin.laporan.obat-langsung.export', ['dari' => $filters['from'], 'sampai' => $filters['to'], 'poli' => $filters['poli']]),
        ]);
    }

    public function exportDirectMedicines(Request $request, ClinicalAuditRecorder $audit): BinaryFileResponse
    {
        $filters = $this->directMedicineFilters($request);
        $query = $this->directMedicineBase($request, $filters)->selectRaw("poliklinik.id as clinic_id, poliklinik.nama as clinic, poliklinik.jenis as clinic_type, farmasi_mandiris.initiated_by_role as source, farmasi_mandiris.status, obat.id as medicine_id, obat.kode as medicine_code, obat.nama as medicine, obat.satuan_kecil as unit, COUNT(*) as total, SUM(CASE WHEN farmasi_mandiris.status = 'diserahkan' THEN farmasi_mandiris.jumlah ELSE 0 END) as quantity")
            ->join('obat', 'obat.id', '=', 'farmasi_mandiris.obat_id')
            ->groupBy('poliklinik.id', 'poliklinik.nama', 'poliklinik.jenis', 'farmasi_mandiris.initiated_by_role', 'farmasi_mandiris.status', 'obat.id', 'obat.kode', 'obat.nama', 'obat.satuan_kecil')
            ->orderBy('poliklinik.nama')->orderBy('poliklinik.id')->orderBy('farmasi_mandiris.initiated_by_role')->orderBy('farmasi_mandiris.status')->orderBy('obat.nama')->orderBy('obat.id');

        $download = Excel::download(new OperationalReportExport($query, ['Poliklinik', 'Jenis poli', 'Sumber', 'Status', 'Kode obat', 'Nama obat', 'Satuan', 'Jumlah catatan', 'Jumlah diserahkan'],
            fn ($row): array => [$row->clinic, $row->clinic_type, $row->source, $row->status, $row->medicine_code, $row->medicine, $row->unit, (int) $row->total, (float) $row->quantity]),
            'laporan-obat-langsung-'.today()->toDateString().'.xlsx');
        $audit->record($request, 'aggregate_direct_medicine.export', metadata: $filters);

        return $download;
    }

    private function filters(Request $request): array
    {
        $filters = $request->validate([
            'kelompok' => ['nullable', 'in:status,layanan,unit,kepesertaan,pengkajian,pemeriksaan,tindakan,tindakan_perawat,tindakan_dokter,obat,rujukan'],
            'status' => ['nullable', 'in:'.implode(',', Kunjungan::STATUSES)],
            'unit_kerja' => ['nullable', 'string', 'max:255'],
            'kategori' => ['nullable', 'in:asn,lainnya'],
            'status_kepegawaian' => ['nullable', 'in:aktif,nonaktif'],
            'poli' => ['nullable', 'in:umum,gigi'],
        ]);
        $filters['kelompok'] ??= match (true) {
            $request->routeIs('admin.laporan.pengkajian*') => 'pengkajian',
            $request->routeIs('admin.laporan.pemeriksaan*') => 'pemeriksaan',
            $request->routeIs('admin.laporan.tindakan-perawat*') => 'tindakan_perawat',
            $request->routeIs('admin.laporan.dokter*') => $request->route('jenis') === 'obat' ? 'obat' : 'tindakan_dokter',
            default => 'status',
        };
        abort_if(! $request->user()->isAdmin() && ($filters['kelompok'] !== 'status'
            || isset($filters['unit_kerja']) || isset($filters['kategori']) || isset($filters['status_kepegawaian'])), 403);

        return $filters;
    }

    private function rows(Request $request, array $filters): Builder
    {
        $period = DateRangeFilter::fromRequest($request);
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());

        $group = $filters['kelompok'] ?? 'status';
        $column = match ($group) {
            'unit' => "COALESCE(NULLIF(kunjungan.unit_kerja, ''), 'Belum tercatat')",
            'layanan' => "COALESCE(layanan_poli.nama, 'Belum tercatat')",
            'kepesertaan' => "COALESCE(NULLIF(kunjungan.kategori_peserta, ''), 'Belum tercatat')",
            default => 'kunjungan.status',
        };

        return Kunjungan::query()->when($clinicId !== null, fn ($query) => $query->where('kunjungan.poliklinik_id', $clinicId))->join('poliklinik', 'poliklinik.id', '=', 'kunjungan.poliklinik_id')
            ->leftJoin('layanan_poli', 'layanan_poli.id', '=', 'kunjungan.layanan_poli_id')
            ->when($group !== 'rujukan' && $period->from, fn ($query) => $query->whereDate('kunjungan.tanggal', '>=', $period->from))
            ->when($group !== 'rujukan' && $period->to, fn ($query) => $query->whereDate('kunjungan.tanggal', '<=', $period->to))
            ->when($filters['unit_kerja'] ?? null, fn ($query, $unit) => $query->where('kunjungan.unit_kerja', $unit))
            ->when($filters['kategori'] ?? null, fn ($query, $category) => $query->whereIn('kunjungan.kategori_peserta', Kepesertaan::persistedCategoryKeys($category)))
            ->when($filters['status_kepegawaian'] ?? null, fn ($query, $status) => $query->where('kunjungan.hak_layanan_snapshot->status_kepegawaian', $status))
            ->when($filters['status'] ?? null, fn ($query, $status) => $query->where('kunjungan.status', $status))
            ->when($filters['poli'] ?? null, fn ($query, $poli) => $query->where('poliklinik.jenis', $poli))
            ->when($group !== 'status', fn ($query) => $query->where('kunjungan.status', '!=', 'batal')->where('kontrol_pending', false))
            ->when($group === 'pengkajian', fn ($query) => $query->whereHas('screening', fn ($row) => $row->whereNotNull('submitted_at')))
            ->when($group === 'pemeriksaan', fn ($query) => $query->whereHas('pemeriksaan', fn ($row) => $row->whereNotNull('signed_at')))
            ->when(in_array($group, ['tindakan', 'tindakan_perawat', 'tindakan_dokter'], true), fn ($query) => $query->whereHas('tindakanKunjungan', fn ($row) => $row->whereNotNull('performed_at')->when($group !== 'tindakan', fn ($procedure) => $procedure->where('execution_role', substr($group, 9)))))
            ->when($group === 'obat', fn ($query) => $query->whereHas('farmasi', fn ($row) => $row->where('status', 'selesai')->whereHas('items', fn ($item) => $item->where('jumlah_diberikan', '>', 0))))
            ->when($group === 'rujukan', fn ($query) => $query->whereHas('suratMedis', fn ($row) => $row->externalReferral()
                ->when($period->from, fn ($letters, $from) => $letters->whereDate('tanggal', '>=', $from))
                ->when($period->to, fn ($letters, $to) => $letters->whereDate('tanggal', '<=', $to))))
            ->selectRaw("poliklinik.id as clinic_id, poliklinik.nama as clinic, {$column} as status, COUNT(*) as total")
            ->when($group === 'layanan', fn ($query) => $query->addSelect('layanan_poli.id as service_id', 'layanan_poli.kode as service_code'))
            ->groupByRaw("poliklinik.id, poliklinik.nama, {$column}".($group === 'layanan' ? ', layanan_poli.id, layanan_poli.kode' : ''))->orderBy('clinic')->orderBy('poliklinik.id')->orderBy('status')
            ->when($group === 'layanan', fn ($query) => $query->orderBy('layanan_poli.id'));
    }

    public function index(Request $request, ClinicalAuditRecorder $audit): Response
    {
        $period = DateRangeFilter::fromRequest($request);
        $filters = $this->filters($request);
        $rows = $this->rows($request, $filters)->get();
        $audit->record($request, 'aggregate_report.view', metadata: [...$filters, 'from' => $period->from, 'to' => $period->to]);

        return Inertia::render('laporan/agregat', [
            'canChooseGroup' => $request->user()->isAdmin(),
            'filters' => ['from' => $period->from ?? '', 'to' => $period->to ?? '', 'group' => $filters['kelompok'] ?? 'status', 'clinic' => $filters['poli'] ?? '', 'status' => $filters['status'] ?? '', 'unit' => $filters['unit_kerja'] ?? '', 'category' => $filters['kategori'] ?? '', 'employment' => $filters['status_kepegawaian'] ?? ''],
            'rows' => $rows->map(fn ($row) => ['clinicId' => (int) $row->clinic_id, 'clinic' => $row->clinic, 'status' => $row->status, 'serviceId' => $row->service_id, 'serviceCode' => $row->service_code, 'total' => (int) $row->total]),
            'exportUrl' => route('laporan.kunjungan.export', [...$filters, 'dari' => $period->from, 'sampai' => $period->to]),
        ]);
    }

    public function export(Request $request, ClinicalAuditRecorder $audit): BinaryFileResponse
    {
        $filters = $this->filters($request);
        $query = $this->rows($request, $filters);
        $period = DateRangeFilter::fromRequest($request);

        $download = Excel::download(new OperationalReportExport($query, ['Poliklinik', in_array($filters['kelompok'] ?? '', ['unit', 'kepesertaan', 'layanan'], true) ? 'Kelompok' : 'Status', 'Jumlah kunjungan'],
            fn ($row): array => [$row->clinic, $row->service_code ? $row->status.' ('.$row->service_code.')' : $row->status, (int) $row->total]), 'ringkasan-kunjungan-'.today()->toDateString().'.xlsx');
        $audit->record($request, 'aggregate_report.export', metadata: [...$filters, 'from' => $period->from, 'to' => $period->to]);

        return $download;
    }
}
