<?php

namespace App;

use App\Models\DentalSoftTissueFinding;
use App\Models\FarmasiMandiri;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\OdontogramFinding;
use App\Models\PatientDocument;
use App\Models\Poliklinik;
use App\Models\TindakanKunjungan;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Str;

final class PatientProfileSections
{
    private const SECTIONS = [
        'informasi' => ['Informasi pasien', ['super_admin', 'admin', 'pendaftaran', 'dokter', 'perawat', 'farmasi']],
        'kunjungan' => ['Riwayat kunjungan', ['super_admin', 'admin', 'pendaftaran', 'dokter', 'perawat']],
        'kontrol' => ['Kontrol lanjutan', ['super_admin', 'admin', 'pendaftaran', 'dokter', 'perawat']],
        'catatan-medis' => ['Catatan medis', ['dokter', 'perawat']],
        'pengkajian' => ['Pengkajian awal', ['dokter', 'perawat']],
        'odontogram' => ['Odontogram', ['dokter', 'perawat']],
        'jaringan-lunak' => ['Temuan gusi & mukosa oral', ['dokter', 'perawat']],
        'penunjang' => ['Penunjang dan lampiran', ['dokter', 'perawat']],
        'tindakan' => ['Tindakan', ['dokter', 'perawat']],
        'obat' => ['Resep dan penyerahan obat', ['dokter', 'perawat', 'farmasi']],
        'obat-langsung' => ['Pemberian obat langsung', ['farmasi', 'dokter']],
        'persetujuan' => ['Persetujuan dan penolakan', ['super_admin', 'admin', 'pendaftaran', 'dokter', 'perawat']],
        'surat' => ['Surat medis', ['dokter']],
        'rujukan' => ['Rujukan', ['super_admin', 'admin', 'pendaftaran', 'dokter']],
        'pelepasan' => ['Pelepasan informasi', ['pendaftaran', 'dokter']],
        'dokumen' => ['Dokumen pasien', ['super_admin', 'admin', 'pendaftaran', 'dokter', 'perawat']],
    ];

    public function __construct(private GeneralConsentService $generalConsent) {}

    public function load(Request $request, HasMany $visits): array
    {
        $role = $request->user()->role;
        $patient = $visits->getParent();
        $sections = collect(self::SECTIONS)->filter(fn (array $menu): bool => in_array($role, $menu[1], true));
        if ($role === 'dokter' && ! (clone $visits)->exists()) {
            $sections = $sections->only(['informasi', 'obat-langsung']);
        }
        $section = $request->query('bagian', 'informasi');
        abort_unless(is_string($section) && isset(self::SECTIONS[$section]), 404);
        $direct = FarmasiMandiri::query()->whereBelongsTo($patient, 'pasien');
        if ($role === 'farmasi') {
            $pharmacyClinicId = app(FarmasiClinicResolver::class)->scopedClinicIdOrFail($request->user());
            if ($pharmacyClinicId !== null) {
                $direct->forClinic($pharmacyClinicId);
            }
            $visits->where(fn (Builder $query) => $query->where('status', 'farmasi')
                ->orWhereHas('farmasi', fn (Builder $pharmacy) => $pharmacy->where('status', 'selesai')))
                ->whereDate('tanggal', '<=', today());
            abort_unless((clone $visits)->exists() || (clone $direct)->exists(), 404);
        }
        abort_unless($sections->has($section), 403);
        $menu = $sections->map(fn (array $item, string $key): array => [
            'id' => $key,
            'label' => $item[0],
            'url' => route('pelayanan.pasien.show', [$patient, ...($key === 'informasi' ? [] : ['bagian' => $key])]),
        ])->values();
        if (in_array($role, ['dokter', 'perawat'], true) && $sections->has('catatan-medis')) {
            $menu->push(['id' => 'rekam-medis', 'label' => 'Rekam medis lengkap', 'url' => route('pelayanan.pasien.rekam-medis', $patient)]);
        }

        $result = [
            'section' => $section,
            'menu' => $menu,
            'visits' => [],
            'directRecords' => [],
            'pagination' => null,
            'visitTab' => $request->query('visit_tab') === 'upcoming' ? 'upcoming' : 'all',
            'upcomingCount' => 0,
            'visitFilters' => [
                'poli' => $request->string('visit_poli')->toString(),
                'dokter' => $request->string('visit_dokter')->toString(),
                'jenis' => $request->string('visit_jenis')->toString(),
                'status' => $request->string('visit_status')->toString(),
                'tahun' => $request->string('visit_tahun')->toString(),
            ],
            'visitFilterOptions' => [
                'clinics' => [],
                'doctors' => [],
                'years' => [],
            ],
        ];
        if ($section === 'dokumen') {
            return $result;
        }
        if ($section === 'obat-langsung') {
            if ($role === 'dokter') {
                $direct->forClinic(app(ClinicScopeResolver::class)->requireClinicId($request->user()));
            }
            $records = $direct->with(['obat:id,nama,satuan_kecil', 'verifiedBy:id,name', 'petugas:id,name'])->latest('created_at')->latest('id')
                ->paginate(10)->appends(['bagian' => $section]);
            $result['directRecords'] = $records->getCollection()->map(fn (FarmasiMandiri $record): array => [
                'id' => $record->id,
                'number' => $record->nomor,
                'date' => ($record->diserahkan_pada ?? $record->created_at)?->format('d/m/Y H:i'),
                'medicine' => $record->obat?->nama,
                'quantity' => $record->jumlah,
                'unit' => $record->obat?->satuan_kecil,
                'instruction' => $record->aturan_pakai,
                'status' => $record->status,
                'source' => $record->sourceLabel(),
                'doctor' => $record->verifiedBy?->name,
                'doctorClinicalChecked' => $record->doctor_clinical_checked,
                'doctorCounselingGiven' => $record->doctor_counseling_given,
                'pharmacist' => $record->petugas?->name,
                'url' => $record->status === FarmasiMandiri::STATUS_DISPENSED ? route($role === 'dokter' ? 'dokter.obat-langsung.print' : 'farmasi.pemberian-obat.cetak', [$record, 'asal' => 'profil']) : null,
                'verifyUrl' => $role === 'dokter' && $record->status === FarmasiMandiri::STATUS_WAITING_VERIFICATION && ($record->dokter_id === null || (int) $record->dokter_id === (int) $request->user()->nakes?->id) ? route('dokter.obat-langsung.index') : null,
                'handoverUrl' => $role === 'farmasi' && app(PharmacyStaffAccess::class)->current($request->user())?->qualification === 'apoteker'
                    && $record->status === FarmasiMandiri::STATUS_READY_TO_DISPENSE ? route('farmasi.pemberian-obat.handover.form', $record) : null,
            ])->values();
            $result['pagination'] = $this->pagination($records);

            return $result;
        }

        if (in_array($section, ['informasi', 'kunjungan'], true)) {
            $baseVisits = clone $visits;
            $result['upcomingCount'] = (clone $baseVisits)
                ->where('status', 'menunggu')
                ->where(fn (Builder $q) => $q->whereDate('tanggal', '>', today())->orWhere('kontrol_pending', true))
                ->count();
            $clinicIds = (clone $baseVisits)->select('poliklinik_id')->distinct()->pluck('poliklinik_id')->filter()->values();
            $result['visitFilterOptions']['clinics'] = Poliklinik::query()
                ->whereIn('id', $clinicIds)
                ->orderBy('nama')
                ->get(['id', 'nama'])
                ->map(fn ($c): array => ['id' => $c->id, 'name' => $c->nama])
                ->all();
            $doctorIds = (clone $baseVisits)->select('dokter_id')->distinct()->pluck('dokter_id')->filter()->values();
            $result['visitFilterOptions']['doctors'] = Nakes::query()
                ->whereIn('id', $doctorIds)
                ->orderBy('nama')
                ->get(['id', 'nama'])
                ->map(fn ($d): array => ['id' => $d->id, 'name' => $d->nama])
                ->all();
            $result['visitFilterOptions']['years'] = (clone $baseVisits)
                ->select('tanggal')
                ->get()
                ->map(fn ($v): ?string => $v->tanggal?->format('Y'))
                ->filter()
                ->unique()
                ->sortDesc()
                ->values()
                ->all();

            if ($result['visitTab'] === 'upcoming') {
                $visits->where('status', 'menunggu')
                    ->where(fn (Builder $q) => $q->whereDate('tanggal', '>', today())->orWhere('kontrol_pending', true));
            }
            if ($request->filled('visit_poli')) {
                $visits->where('poliklinik_id', $request->integer('visit_poli'));
            }
            if ($request->filled('visit_dokter')) {
                $visits->where('dokter_id', $request->integer('visit_dokter'));
            }
            if ($request->filled('visit_jenis')) {
                match ($request->string('visit_jenis')->toString()) {
                    'kontrol' => $visits->whereNotNull('kontrol_asal_id'),
                    'rujukan_internal' => $visits->whereNull('kontrol_asal_id')->whereNotNull('rujukan_internal_id'),
                    'baru' => $visits->whereNull('kontrol_asal_id')->whereNull('rujukan_internal_id')->where('jenis_pasien', 'baru'),
                    'lama' => $visits->whereNull('kontrol_asal_id')->whereNull('rujukan_internal_id')->where('jenis_pasien', '!=', 'baru'),
                    default => null,
                };
            }
            if ($request->filled('visit_status')) {
                $visits->where('status', $request->string('visit_status')->toString());
            }
            if ($request->filled('visit_tahun') && preg_match('/^\d{4}$/', $request->string('visit_tahun')->toString())) {
                $visits->whereYear('tanggal', (int) $request->string('visit_tahun')->toString());
            }
        }

        $with = ['poliklinik:id,nama,jenis', 'layananPoli:id,kode,nama', 'ruangPoli:id,nama', 'dokter:id,nama,user_id', 'pemeriksaan', 'farmasi:id,kunjungan_id,status'];
        if (in_array($role, ['dokter', 'perawat'], true)) {
            $with[] = 'screening.petugas';
        }
        $with = [...$with, ...match ($section) {
            'odontogram' => ['odontogramFindings.recordedBy', 'pemeriksaan.clinicalNoteVersions'],
            'jaringan-lunak' => ['dentalSoftTissueFindings.recordedBy', 'pemeriksaan.clinicalNoteVersions'],
            'tindakan' => ['tindakanKunjungan.tindakan', 'tindakanKunjungan.performedBy'],
            'obat' => ['resep.resepObat.obat'],
            'penunjang' => ['patientDocuments' => fn ($query) => $query->whereIn('category', PatientDocument::SUPPORTING_CATEGORIES)->with('uploadedBy')],
            'pelepasan' => ['informationReleaseEvents.actor'],
            default => [],
        }];
        $visits->with($with)->latest('tanggal')->latest('id');
        if ($section === 'pelepasan' && $role === 'dokter') {
            $visits->where('dokter_id', app(DoctorAccessService::class)->doctorId($request->user()));
        }
        if (in_array($section, ['persetujuan', 'pelepasan'], true)) {
            $latestVisitId = (clone $visits)->first()?->id;
            $visits->where(function (Builder $query) use ($section, $latestVisitId): void {
                $query->whereKey($latestVisitId);
                if ($section === 'persetujuan') {
                    $query->orWhereHas('informedConsent')
                        ->orWhereHas('tindakanKunjungan', fn (Builder $items) => $items->where('consent_review_required', true)->orWhereHas('informedConsents'));
                } else {
                    $query->orWhereHas('informationReleaseEvents');
                }
            });
        }
        $this->filterVisits($visits, $section, $role);
        if (! in_array($section, ['informasi', 'kunjungan', 'kontrol'], true)) {
            $visits->withCount(['odontogramFindings', 'tindakanKunjungan', 'suratMedis', 'rujukanInternal', 'informedConsent', 'informationReleaseEvents']);
        }
        $records = $section === 'informasi'
            ? $visits->paginate(5, ['*'], 'visit_page')->withQueryString()
            : $visits->paginate(10)->appends($request->only(['bagian', 'visit_tab', 'visit_poli', 'visit_dokter', 'visit_jenis', 'visit_status', 'visit_tahun']));
        $items = $records instanceof LengthAwarePaginator ? $records->getCollection() : $records;
        $canSeeClinical = in_array($role, ['dokter', 'perawat'], true);
        $result['visits'] = $items->map(fn (Kunjungan $visit): array => [
            'id' => $visit->id,
            'number' => $visit->no_kunjungan,
            'date' => $visit->tanggal?->locale('id')->isoFormat('D MMM Y'),
            'time' => $visit->arrived_at?->format('H:i'),
            'clinic' => $visit->poliklinik?->nama ?? 'Belum dicatat', 'serviceName' => $visit->layananPoli?->nama ?? 'Belum diisi',
            'room' => $visit->ruangPoli?->nama,
            'complaint' => $canSeeClinical ? ($visit->isDirectMedicine() && ! $visit->pemeriksaan
                ? $visit->direct_medicine_note : ($visit->screening?->keluhan ?: $visit->pemeriksaan?->anamnesis)) : null,
            'visitType' => $visit->kontrol_asal_id
                ? 'Kontrol'
                : ($visit->rujukan_internal_id ? 'Rujukan internal' : ($visit->jenis_pasien === 'baru' ? 'Baru' : 'Lama')),
            'doctor' => $visit->dokter?->nama ?? 'Belum ditentukan',
            'status' => $visit->status,
            'directMedicine' => $visit->isDirectMedicine() && ! $visit->pemeriksaan,
            'examinationStarted' => $visit->pemeriksaan?->started_at !== null,
            'isReservation' => $visit->status === 'menunggu' && ($visit->isPendingReservation() || $visit->tanggal?->isFuture()),
            'recordSummary' => match ($section) {
                'catatan-medis' => Str::limit($visit->pemeriksaan?->anamnesis ?: 'Catatan pemeriksaan dokter', 140),
                'pengkajian' => Str::limit($visit->screening?->keluhan ?: 'Pengkajian awal tersimpan', 140),
                'odontogram' => ($visit->pemeriksaan?->signed_at && $visit->pemeriksaan->relationLoaded('clinicalNoteVersions') && $visit->pemeriksaan->clinicalNoteVersions->isNotEmpty()
                    ? count($visit->pemeriksaan->clinicalNoteVersions->sortByDesc('version')->first()->payload['odontogram'] ?? [])
                    : $visit->odontogram_findings_count).' temuan odontogram',
                'jaringan-lunak' => ($visit->pemeriksaan?->signed_at && $visit->pemeriksaan->relationLoaded('clinicalNoteVersions') && $visit->pemeriksaan->clinicalNoteVersions->isNotEmpty()
                    ? count($visit->pemeriksaan->clinicalNoteVersions->sortByDesc('version')->first()->payload['dental_soft_tissue_findings'] ?? [])
                    : $visit->dentalSoftTissueFindings->count()).' temuan jaringan lunak',
                'tindakan' => $visit->tindakan_kunjungan_count.' tindakan tercatat',
                'persetujuan' => $visit->informed_consent_count > 0 ? $visit->informed_consent_count.' persetujuan tindakan' : 'Persetujuan umum',
                'surat' => $visit->suratMedis->count().' surat medis',
                'rujukan' => ($visit->rujukan_internal_count + ($role === 'dokter' ? $visit->suratMedis->count() : 0)).' rujukan tercatat',
                'penunjang' => 'Hasil penunjang atau lampiran klinis',
                'obat' => 'Resep atau penyerahan obat',
                'pelepasan' => $visit->information_release_events_count > 0 ? $visit->information_release_events_count.' peristiwa pelepasan' : 'Buka register pelepasan',
                default => null,
            },
            'actions' => $this->actions($visit, $section, $role),
            'records' => $this->specificRecords($visit, $section, $role),
        ])->values();
        $result['pagination'] = $records instanceof LengthAwarePaginator ? $this->pagination($records) : null;
        if ($section === 'persetujuan' && $items->isNotEmpty()) {
            $summary = $this->generalConsent->summary($items->first());
            $result['generalConsent'] = [
                'status' => $summary['status'],
                'recordedAt' => $summary['recordedAt'],
                'versionCurrent' => $summary['versionCurrent'],
            ];
        }

        if ($section === 'odontogram' && $canSeeClinical && $items->isNotEmpty()) {
            $result['cumulativeOdontogram'] = app(PatientOdontogramProjection::class)->forPatient((int) $items->first()->pasien_id);
        }

        return $result;
    }

    private function groupOdontogramRecords(array $findings, array $rows): array
    {
        $groupId = static fn ($finding): ?string => data_get($finding, 'finding_code') === 'calculus' && data_get($finding, 'surface') === 'W'
            ? data_get($finding, 'details.coverage_group_id') : null;
        $groups = collect($findings)->filter(fn ($finding): bool => filled($groupId($finding)))
            ->groupBy($groupId)->filter(fn ($items): bool => $items->count() > 1);
        $seen = [];
        $result = [];

        foreach ($rows as $index => $row) {
            $id = $groupId($findings[$index]);
            if (! $id || ! $groups->has($id)) {
                $result[] = $row;

                continue;
            }
            if (isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            $teeth = $groups[$id]->pluck('tooth_fdi')->unique()->sort()->values();
            $ranges = [];
            foreach ($teeth as $tooth) {
                $last = count($ranges) - 1;
                if ($last >= 0 && $ranges[$last][1][0] === $tooth[0] && (int) $ranges[$last][1][1] + 1 === (int) $tooth[1]) {
                    $ranges[$last][1] = $tooth;
                } else {
                    $ranges[] = [$tooth, $tooth];
                }
            }
            $row['toothRange'] = implode(', ', array_map(fn (array $range): string => $range[0] === $range[1] ? $range[0] : $range[0].'–'.$range[1], $ranges));
            $row['title'] = 'Kalkulus / karang gigi · '.$row['toothRange'];
            $row['category'] = 'Seluruh gigi';
            $row['summary'] = $teeth->count().' gigi · Lihat rincian per gigi di RME';
            unset($row['toothFdi']);
            $result[] = $row;
        }

        return $result;
    }

    private function specificRecords(Kunjungan $visit, string $section, string $role): array
    {
        if (in_array($section, ['informasi', 'kunjungan', 'kontrol'], true)) {
            return [];
        }
        $actions = $this->actions($visit, $section, $role);
        $record = ['label' => 'Rekam medis lengkap', 'url' => route('pelayanan.pasien.rekam-medis', [$visit->pasien_id, 'kunjungan_id' => $visit->id])];
        $specific = fn (string $label): array => ['label' => $label, 'url' => route('pelayanan.pasien.catatan.show', [$visit->pasien_id, $section, $visit->id])];
        $row = fn (string $title, ?string $category, ?string $summary, ?string $author, array $links, ?string $date = null): array => [
            'title' => $title, 'category' => $category, 'summary' => $summary,
            'author' => $author, 'date' => $date ?? $visit->tanggal?->format('d/m/Y'), 'actions' => $links,
        ];
        $doctor = $visit->dokter?->nama;
        $generalConsent = $section === 'persetujuan' ? $this->generalConsent->summary($visit) : null;
        $note = null;
        if (in_array($section, ['catatan-medis', 'odontogram', 'jaringan-lunak', 'penunjang', 'tindakan', 'obat'], true) && $visit->pemeriksaan?->signed_at) {
            $visit->pemeriksaan->loadMissing('clinicalNoteVersions');
            if (! app(ClinicalNoteRecorder::class)->verify($visit->pemeriksaan)) {
                return [$row('Catatan perlu diverifikasi', 'Integritas belum valid', 'Buka detail untuk memeriksa sumber catatan.', $doctor, $actions)];
            }
            $note = $visit->pemeriksaan->clinicalNoteVersions->sortByDesc('version')->first()->payload;
        }
        if ($note !== null && in_array($section, ['odontogram', 'jaringan-lunak', 'tindakan', 'obat'], true)) {
            $key = ['odontogram' => 'odontogram', 'jaringan-lunak' => 'dental_soft_tissue_findings', 'tindakan' => 'treatments', 'obat' => 'prescriptions'][$section];
            $snapshotRows = collect($note[$key] ?? [])->map(fn ($item): array => match ($section) {
                'odontogram' => array_merge(
                    $row('Gigi '.$item['tooth_fdi'], OdontogramFinding::surfaceLabel($item['tooth_fdi'], $item['surface']),
                        implode(' · ', array_filter([OdontogramFinding::findingLabels()[$item['finding_code']] ?? $item['finding_code'], DentalAssessment::detailSummary($item['details'] ?? null), $item['notes'] ?? null])), $doctor, $actions),
                    ['toothFdi' => (string) $item['tooth_fdi']],
                ),
                'jaringan-lunak' => $row(
                    DentalSoftTissueFinding::findingLabels()[$item['finding_code']] ?? $item['finding_code'],
                    filled($item['location'] ?? null) ? 'Lokasi/area' : 'Temuan dicatat',
                    implode(' · ', array_filter([$item['location'] ?? null, $item['notes'] ?? null])),
                    $doctor, $actions,
                ),
                'tindakan' => (function () use ($item, $visit, $doctor, $actions, $row): array {
                    $live = $visit->tindakanKunjungan->firstWhere('id', $item['id'] ?? null);
                    $status = $live?->execution_status ?? ($item['execution_status'] ?? 'recorded');
                    $statusLabel = match ($status) {
                        'completed' => 'Selesai',
                        'in_progress' => 'Dalam pelaksanaan',
                        'cancelled' => 'Dibatalkan',
                        'pending' => 'Menunggu pelaksanaan',
                        default => 'Rencana tindakan final',
                    };
                    $location = DentalCatalog::formatLocation(
                        $live?->dental_region ?? ($item['dental_region'] ?? null),
                        $live?->tooth_fdi ?? ($item['tooth_fdi'] ?? null),
                        $live?->tooth_fdis ?? ($item['tooth_fdis'] ?? null),
                        $live?->surfaces ?? ($item['surfaces'] ?? null),
                        $live?->tooth_surfaces ?? ($item['tooth_surfaces'] ?? null)
                    );

                    return $row(
                        $item['name'],
                        $statusLabel,
                        implode(' · ', array_filter([$item['code'] ?? null, $location, $live?->execution_result, $item['note'] ?? null])),
                        $live?->performedBy?->name ?? $doctor,
                        $actions,
                        $live?->performed_at?->format('d/m/Y H:i')
                    );
                })(),
                'obat' => $row($item['name'], ! empty($item['external']) ? 'Resep luar' : 'Resep klinik',
                    trim(($item['quantity'] ?? '').' '.($item['unit'] ?? '')).' · '.($item['instructions'] ?? 'Aturan pakai belum dicatat'),
                    $doctor, $role === 'farmasi' ? $actions : [$specific('Lihat resep dan penyerahan'), $record]),
            })->all();

            if ($section === 'odontogram') {
                $snapshotRows = $this->groupOdontogramRecords($note[$key] ?? [], $snapshotRows);
            }

            return $snapshotRows ?: [$row(self::SECTIONS[$section][0], 'Riwayat tersimpan', 'Buka detail untuk riwayat versi dan entri dibatalkan.', $doctor, $role === 'farmasi' ? $actions : [$specific('Lihat detail'), $record])];
        }

        return match ($section) {
            'pengkajian' => [$row('Pengkajian awal '.($visit->poliklinik?->nama ?? ''),
                $visit->screening?->submitted_at ? 'Terkirim' : ($visit->screening?->started_at || in_array($visit->status, ['menunggu', 'screening'], true) ? 'Draf' : 'Catatan tersimpan'), $visit->screening?->keluhan,
                $visit->screening?->petugas?->nama, [...$actions, $record], $visit->screening?->submitted_at?->format('d/m/Y H:i'))],
            'catatan-medis' => [$row('Catatan pemeriksaan dokter', $visit->pemeriksaan?->signed_at ? 'Final' : 'Draf',
                $note !== null ? ($note['anamnesis'] ?? null) : $visit->pemeriksaan?->anamnesis, $doctor, $actions)],
            'odontogram' => $this->groupOdontogramRecords($visit->odontogramFindings->all(), $visit->odontogramFindings->map(fn ($item): array => array_merge(
                $row('Gigi '.$item->tooth_fdi,
                    OdontogramFinding::surfaceLabel($item->tooth_fdi, $item->surface),
                    implode(' · ', array_filter([OdontogramFinding::findingLabels()[$item->finding_code] ?? $item->finding_code, DentalAssessment::detailSummary($item->details), $item->notes])),
                    $item->recordedBy?->name, $actions),
                ['toothFdi' => (string) $item->tooth_fdi],
            ))->all()) ?: [$row('Odontogram kunjungan', 'Riwayat tersimpan', $visit->pemeriksaan?->ringkasan_odontogram ?: 'Buka detail untuk entri dibatalkan.', $doctor, $actions)],
            'jaringan-lunak' => $visit->dentalSoftTissueFindings->map(fn (DentalSoftTissueFinding $item): array => $row(
                DentalSoftTissueFinding::findingLabels()[$item->finding_code] ?? $item->finding_code,
                filled($item->location) ? 'Lokasi/area' : 'Temuan dicatat', implode(' · ', array_filter([$item->location, $item->notes])),
                $item->recordedBy?->name ?? $doctor, $actions, $item->created_at?->format('d/m/Y H:i'),
            ))->all() ?: [$row('Temuan gusi & mukosa oral', 'Belum ada temuan aktif', 'Data yang dibatalkan tersimpan pada riwayat entri.', $doctor, $actions)],
            'tindakan' => $visit->tindakanKunjungan->map(fn ($item): array => $row(
                $item->nama_tindakan ?? $item->nama_tindakan_manual ?? $item->tindakan?->nama ?? 'Tindakan medis',
                match ($item->execution_status) {
                    'completed' => 'Selesai', 'in_progress' => 'Dalam pelaksanaan', 'cancelled' => 'Dibatalkan', default => 'Direncanakan'
                },
                implode(' · ', array_filter([$item->kode_icd9cm, $item->tooth_fdi ? 'Gigi '.$item->tooth_fdi : null, $item->execution_result, $item->catatan])),
                $item->performedBy?->name ?? $doctor, $actions, $item->performed_at?->format('d/m/Y H:i')))->all() ?: [$row('Riwayat tindakan', 'Entri dibatalkan', 'Buka detail untuk alasan dan petugas pembatalan.', $doctor, $actions)],
            'obat' => $visit->resep?->resepObat->map(fn ($item): array => $row($item->nama_obat ?: ($item->obat?->nama ?? 'Obat'),
                $item->is_resep_luar ? 'Resep luar' : 'Resep klinik',
                trim($item->jumlah.' '.$item->satuan).' · '.($item->aturan_pakai ?: 'Aturan pakai belum dicatat').($visit->farmasi?->status === 'selesai' ? ' · Layanan farmasi selesai' : ''), $doctor,
                $role === 'farmasi' ? $actions : [$specific('Lihat resep dan penyerahan'), $record]))->all()
                ?: [$row('Riwayat resep', 'Tidak ada resep aktif', 'Buka detail untuk riwayat resep dan pembatalan.', $doctor, $role === 'farmasi' ? $actions : [$specific('Lihat resep dan penyerahan'), $record])],
            'penunjang' => [
                ...collect($note !== null ? ($note['supporting_exams'] ?? []) : ($visit->pemeriksaan?->supporting_exams ?? []))->filter(fn ($value) => filled($value))->map(fn ($value, $key): array => $row(
                    ['laboratory' => 'Laboratorium', 'rapid' => 'Pemeriksaan cepat', 'radiology' => 'Radiologi', 'results' => 'Hasil penunjang'][$key] ?? 'Pemeriksaan penunjang',
                    'Hasil pemeriksaan', is_scalar($value) ? (string) $value : collect($value)->flatten()->filter(fn ($part) => is_scalar($part))->implode(' · '), $doctor, $actions))->values()->all(),
                ...collect($visit->attachmentSummaries())->map(fn ($item): array => $row($item['name'], 'Lampiran klinis', $item['note'], null,
                    [['label' => 'Lihat / unduh lampiran', 'url' => $item['downloadUrl'], 'native' => true], $record]))->all(),
                ...collect($visit->attachmentSummaries(true))->map(fn ($item): array => $row($item['name'], 'Lampiran diarsipkan', $item['voidReason'], null,
                    [$specific('Lihat arsip lampiran')]))->all(),
                ...$visit->patientDocuments->whereNull('archived_at')->map(fn ($item): array => $row($item->title, $item->categoryLabel(), $item->notes,
                    $item->uploadedBy?->name, array_values(array_filter([
                        auth()->user()->can('preview', $item) ? ['label' => 'Lihat dokumen', 'url' => route('pelayanan.pasien.documents.preview', [$visit->pasien_id, $item]), 'native' => true] : null,
                        auth()->user()->can('download', $item) ? ['label' => 'Unduh dokumen', 'url' => route('pelayanan.pasien.documents.download', [$visit->pasien_id, $item]), 'native' => true] : null,
                        $specific('Lihat penunjang dan lampiran'),
                    ])), $item->document_date?->format('d/m/Y')))->values()->all(),
            ],
            'surat' => $visit->suratMedis->map(fn ($item): array => $row($item->nomor_surat ?: 'Surat medis',
                ucfirst(str_replace('_', ' ', $item->jenis)), $item->konten ? Str::limit($item->konten, 140) : null, $item->dokter?->nama ?? $doctor,
                [['label' => 'Lihat / cetak surat', 'url' => route('persuratan.surat.cetak', [$item, 'asal' => 'profil'])]], $item->tanggal?->format('d/m/Y')))->all(),
            'rujukan' => [
                ...($role === 'dokter' ? $visit->suratMedis->map(fn ($item): array => $row(
                    $item->nomor_surat ?: 'Surat rujukan', 'Rujukan eksternal', null, $doctor,
                    [['label' => 'Lihat / cetak rujukan', 'url' => route('persuratan.surat.cetak', [$item, 'asal' => 'profil-rujukan'])]]))->all() : []),
                ...$visit->rujukanInternal->values()->map(fn ($item, $index): array => $row(
                    $item->kePoli?->nama ?? 'Poliklinik tujuan', 'Rujukan internal',
                    ($item->nomor_surat ?: 'Nomor belum tersedia').' · '.ucfirst($item->statusLayanan()), $doctor,
                    [$actions[($role === 'dokter' ? $visit->suratMedis->count() : 0) + $index]]))->all(),
            ],
            'persetujuan' => [
                $row('Persetujuan umum', 'Persetujuan umum', match ($generalConsent['status']) {
                    'accepted' => 'Disetujui', 'refused' => 'Ditolak', 'withdrawn' => 'Dicabut', 'invalid' => 'Perlu verifikasi integritas', default => 'Belum terdokumentasi',
                }, null, [$actions[0]], $generalConsent['recordedAt']),
                ...($visit->relationLoaded('tindakanKunjungan') ? $visit->tindakanKunjungan->values()->map(function ($procedure, $index) use ($row, $actions): array {
                    $consent = $procedure->informedConsents->sortByDesc('id')->first();

                    return $row($actions[$index + 1]['label'], 'Persetujuan tindakan', match ($consent?->decision) {
                        'accepted' => 'Disetujui',
                        'oral' => 'Disetujui lisan',
                        'not_required' => 'Tercakup Persetujuan Umum',
                        'emergency' => 'Tindakan gawat darurat',
                        'refused' => 'Ditolak',
                        'withdrawn' => 'Dicabut',
                        default => 'Belum terdokumentasi',
                    }, $consent?->recordedBy?->name, [$actions[$index + 1]], $consent?->recorded_at?->format('d/m/Y H:i'));
                })->all() : []),
            ],
            'pelepasan' => $visit->informationReleaseEvents->sortByDesc('version')->unique('request_id')->values()->map(fn ($item): array => $row('Permintaan '.Str::limit($item->request_id, 8, ''),
                match ($item->state) {
                    'requested' => 'Diminta', 'authorized' => 'Diotorisasi', 'denied' => 'Ditolak', 'revoked' => 'Dicabut', 'delivered' => 'Diserahkan', default => 'Tercatat'
                },
                $item->data['purpose'] ?? null, $item->actor?->name, $actions, $item->recorded_at?->format('d/m/Y H:i')))->all()
                ?: [$row('Register pelepasan informasi', 'Belum ada permintaan', null, null, $actions)],
            default => [],
        };
    }

    private function filterVisits(HasMany $visits, string $section, string $role): void
    {
        match ($section) {
            'kontrol' => $visits->where(fn (Builder $query) => $query->whereNotNull('kontrol_asal_id')->orWhere('kontrol_pending', true)),
            'catatan-medis' => $visits->whereHas('pemeriksaan'),
            'pengkajian' => $visits->whereHas('screening'),
            'odontogram' => $visits->where(fn (Builder $query) => $query->whereHas('odontogramFindings', fn ($items) => $items->withoutGlobalScope('active_clinical_entries'))
                ->orWhereHas('pemeriksaan', fn ($exam) => $exam->whereNotNull('ringkasan_odontogram')->where('ringkasan_odontogram', '!=', ''))),
            'jaringan-lunak' => $visits->where(fn (Builder $query) => $query->whereHas('dentalSoftTissueFindings', fn ($items) => $items->withoutGlobalScope('active_clinical_entries'))
                ->orWhereHas('pemeriksaan.clinicalNoteVersions', fn (Builder $versions) => $versions->whereJsonLength('payload->dental_soft_tissue_findings', '>', 0))),
            'penunjang' => $visits->where(fn (Builder $query) => $query->whereJsonLength('lampiran', '>', 0)
                ->orWhereHas('patientDocuments', fn ($documents) => $documents->whereNull('archived_at')->whereIn('category', PatientDocument::SUPPORTING_CATEGORIES))
                ->orWhereHas('pemeriksaan', fn (Builder $exam) => $exam->where(fn (Builder $results) => $results
                    ->where('supporting_exams->laboratory', '!=', '')->orWhere('supporting_exams->rapid', '!=', '')
                    ->orWhere('supporting_exams->radiology', '!=', '')->orWhere('supporting_exams->results', '!=', '')))),
            'tindakan' => $visits->whereHas('tindakanKunjungan', fn ($items) => $items->withoutGlobalScope('active_clinical_entries')),
            'obat' => $visits->whereHas('resep.resepObat', fn ($items) => $items->withoutGlobalScope('active_clinical_entries')),
            'persetujuan' => in_array($role, ['dokter', 'perawat'], true)
                ? $visits->with(['tindakanKunjungan' => fn (HasMany $items) => $items
                    ->where(fn (Builder $item) => $item->where('consent_review_required', true)->orWhereHas('informedConsents'))
                    ->with(['tindakan:id,nama', 'informedConsents.recordedBy'])])
                : null,
            'surat' => $visits->whereHas('suratMedis', fn (Builder $letters) => $letters->where('jenis', '!=', 'rujukan'))
                ->with(['suratMedis' => fn (HasMany $letters) => $letters->where('jenis', '!=', 'rujukan')->with('dokter:id,nama')]),
            'rujukan' => $visits->where(fn (Builder $query) => $query->whereHas('rujukanInternal')
                ->when($role === 'dokter', fn (Builder $doctor) => $doctor->orWhereHas('suratMedis', fn (Builder $letters) => $letters->where('jenis', 'rujukan'))))
                ->with(['rujukanInternal.kePoli', 'rujukanInternal.kunjunganTujuanTerakhir',
                    ...($role === 'dokter' ? ['suratMedis' => fn (HasMany $letters) => $letters->where('jenis', 'rujukan')] : [])]),
            default => null,
        };
    }

    private function actions(Kunjungan $visit, string $section, string $role): array
    {
        $action = fn (string $label, string $name, mixed $parameters): array => ['label' => $label, 'url' => route($name, $parameters)];
        $record = fn (string $label): array => $action($label, 'pelayanan.pasien.rekam-medis', [
            $visit->pasien_id, 'kunjungan_id' => $visit->id,
        ]);
        $pharmacy = fn (): array => $visit->farmasi?->status === 'selesai'
            ? $action('Lihat penyerahan', 'farmasi.pasien.kunjungan', [$visit, 'asal' => 'profil'])
            : $action('Buka layanan farmasi', 'pelayanan.farmasi.show', $visit);
        $letter = fn ($item): array => $action($item->nomor_surat ?: 'Lihat surat', 'persuratan.surat.cetak', [$item, 'asal' => $section === 'rujukan' ? 'profil-rujukan' : 'profil']);

        return match ($section) {
            'informasi', 'kunjungan', 'kontrol' => [match ($role) {
                'dokter' => $visit->status !== 'batal' && $visit->tanggal && ! $visit->tanggal->isFuture() && ! $visit->isPendingReservation()
                    ? $action('Detail layanan', 'pelayanan.pemeriksaan.show', $visit)
                    : $record('Lihat riwayat'),
                'farmasi' => $pharmacy(),
                'pendaftaran' => $action('Detail kunjungan', 'pendaftaran.kunjungan.show', $visit),
                default => $action('Detail kunjungan', 'pelayanan.kunjungan.show', $visit),
            }],
            'catatan-medis', 'odontogram', 'jaringan-lunak', 'penunjang', 'tindakan' => [
                ['label' => 'Lihat '.self::SECTIONS[$section][0], 'url' => route('pelayanan.pasien.catatan.show', [$visit->pasien_id, $section, $visit->id])],
                $record('Rekam medis lengkap'),
            ],
            'pengkajian' => [in_array($visit->poliklinik?->jenis, ['umum', 'gigi'], true)
                ? $action('Dokumen pengkajian awal', 'pelayanan.screening.print', [$visit, 'asal' => 'profil'])
                : $record('Lihat pengkajian')],
            'obat' => [$role === 'farmasi' ? $pharmacy() : $record('Lihat riwayat resep')],
            'persetujuan' => [
                $action('Persetujuan umum', 'general-consent.show', [$visit, 'asal' => 'profil']),
                ...($visit->relationLoaded('tindakanKunjungan') ? $visit->tindakanKunjungan->map(fn (TindakanKunjungan $procedure): array => $action(
                    $procedure->nama_tindakan ?? $procedure->nama_tindakan_manual ?? $procedure->tindakan?->nama ?? 'Persetujuan tindakan',
                    'procedure-consent.show', [$visit, $procedure, 'asal' => 'profil'],
                ))->all() : []),
            ],
            'surat' => $visit->suratMedis->map($letter)->all(),
            'rujukan' => [
                ...($role === 'dokter' ? $visit->suratMedis->map($letter)->all() : []),
                ...$visit->rujukanInternal->map(function ($referral) use ($action, $visit, $role): array {
                    $referral->setRelation('kunjungan', $visit);
                    $label = $referral->kePoli?->nama ?? 'Rujukan internal';
                    $status = match ($referral->statusLayanan()) {
                        'terdaftar' => 'Terdaftar', 'dilayani' => 'Dilayani', 'selesai' => 'Selesai', 'batal' => 'Batal',
                        default => 'Menunggu',
                    };
                    if ($role === 'dokter') {
                        return $action($label.' · '.$status, 'persuratan.rujukan.cetak', [$referral, 'asal' => 'profil-rujukan']);
                    }
                    if ($referral->canRegisterDestination() && (auth()->user()->isSuperAdmin() || $referral->ke_poli_id === app(ClinicScopeResolver::class)->requireClinicId(auth()->user()))) {
                        return $action('Jadwalkan '.$label, 'pendaftaran.pendaftaran-baru', ['rujukan_internal_id' => $referral->id]);
                    }

                    return ['label' => $label.' · '.$status, 'url' => $referral->kunjunganTujuanTerakhir && (auth()->user()->isSuperAdmin() || $referral->ke_poli_id === app(ClinicScopeResolver::class)->requireClinicId(auth()->user()))
                        ? route('pendaftaran.kunjungan.show', $referral->kunjunganTujuanTerakhir) : null];
                })->all(),
            ],
            'pelepasan' => [$action('Buka register pelepasan', 'information-release.show', $visit)],
        };
    }

    private function pagination(LengthAwarePaginator $records): array
    {
        return [
            'currentPage' => $records->currentPage(),
            'lastPage' => $records->lastPage(),
            'from' => $records->firstItem(),
            'to' => $records->lastItem(),
            'total' => $records->total(),
            'previousUrl' => $records->previousPageUrl(),
            'nextUrl' => $records->nextPageUrl(),
        ];
    }
}
