<?php

namespace App\Http\Controllers\Pelayanan;

use App\AdminClinicalAssistance;
use App\CancelledClinicalEntries;
use App\ClinicalAnswer;
use App\ClinicalAuditRecorder;
use App\ClinicalCodingService;
use App\ClinicalExaminationScope;
use App\ClinicalNoteRecorder;
use App\ClinicalSafetyService;
use App\ClinicalSigningVerification;
use App\ClinicalWorkflowSettings;
use App\ClinicDocumentProfile;
use App\ClinicScopeResolver;
use App\CorrespondenceService;
use App\DentalAssessment;
use App\DentalCatalog;
use App\DoctorAccessService;
use App\GeneralAssessment;
use App\GeneralDiseaseCategory;
use App\GeneralFindingSource;
use App\Http\Controllers\Controller;
use App\MedicalDocumentVerificationService;
use App\MedicalLetterData;
use App\Models\ClinicalTerminology;
use App\Models\CorrespondenceTemplate;
use App\Models\DentalSoftTissueFinding;
use App\Models\Diagnosa;
use App\Models\Icd10;
use App\Models\Kunjungan;
use App\Models\Obat;
use App\Models\OdontogramFinding;
use App\Models\Poliklinik;
use App\Models\ProcedureConsentTemplate;
use App\Models\ResepObat;
use App\Models\Tindakan;
use App\Models\TindakanKunjungan;
use App\PatientAllergyHistory;
use App\PatientClinicalHistory;
use App\PatientOdontogramProjection;
use App\ProcedureCodingReview;
use App\ProcedureConsentService;
use App\Rules\BodyMapPayload;
use App\Rules\ClinicalSigningCredential;
use App\VisitCareWorkflow;
use App\VisitNurseAssignments;
use App\VisitQueryService;
use App\VisitSchedulingService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PemeriksaanController extends Controller
{
    public function __construct(private DoctorAccessService $doctorAccess, private PatientAllergyHistory $allergies, private PatientClinicalHistory $clinicalHistory) {}

    public function index(Request $request, ClinicalNoteRecorder $noteRecorder): Response
    {
        $filters = (new VisitQueryService)->filters($request);
        $doctorId = auth()->user()->role === 'dokter' ? $this->currentDoctorId() : null;
        $clinicId = app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user());
        $canSelectClinic = $request->user()->isSuperAdmin();
        $date = $filters['tanggal'] ?? '';
        $claimDate = $date ?: today()->toDateString();
        $visitQuery = $this->doctorAccess->visibleVisits($request->user(), $claimDate)
            ->when($clinicId !== null, fn ($query) => $query->where('poliklinik_id', $clinicId))
            ->whereIn('status', ['pemeriksaan', ...Kunjungan::POST_EXAMINATION_STATUSES])
            ->where(fn ($query) => $query->whereDoesntHave('layananPoli', fn ($service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))
                ->orWhereHas('pemeriksaan'))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('status', $status))
            ->when($canSelectClinic ? ($filters['poliklinik_id'] ?? null) : null, fn ($query, int|string $clinicId) => $query->where('poliklinik_id', $clinicId));
        $kunjungan = (clone $visitQuery)
            ->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening', 'pemeriksaan.diagnosa', 'pemeriksaan.clinicalNoteVersions'])
            ->when($filters['search'] ?? null, fn ($query, string $search) => $query->where(fn ($matches) => $matches
                ->where('no_kunjungan', 'like', "%{$search}%")
                ->orWhereHas('pasien', fn ($patients) => $patients
                    ->where(fn ($names) => $names->where('nama', 'like', "%{$search}%")->orWhere('no_rm', 'like', "%{$search}%")))))
            ->when($date, fn ($query) => $query->whereDate('tanggal', $date))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(10)
            ->withQueryString();

        $todayQueue = (clone $visitQuery)->with(['pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening', 'pemeriksaan.diagnosa', 'pemeriksaan.clinicalNoteVersions'])
            ->whereDate('tanggal', '<=', today())->where('status', 'pemeriksaan')
            ->orderByRaw("coalesce((select case prioritas_layanan when 'darurat' then 0 when 'segera' then 1 else 2 end from screening where screening.kunjungan_id = kunjungan.id), 2) asc")
            ->orderBy('created_at')->orderBy('id')->paginate(10, ['*'], 'today_page')->withQueryString();

        $patientIds = $kunjungan->getCollection()->pluck('pasien_id')->merge($todayQueue->getCollection()->pluck('pasien_id'))->unique();
        $recordPatientIds = Kunjungan::query()->where('dokter_id', $doctorId)
            ->whereIn('pasien_id', $patientIds)
            ->distinct()->pluck('pasien_id')->map(fn ($id): int => (int) $id)->all();

        $todayVisits = $this->doctorAccess->visibleVisits($request->user(), today()->toDateString())->when($clinicId !== null, fn ($query) => $query->where('poliklinik_id', $clinicId))->whereDate('tanggal', today())
            ->where(fn ($query) => $query->whereDoesntHave('layananPoli', fn ($service) => $service->whereIn('kode', ['PU-OBAT', 'PG-OBAT']))->orWhereHas('pemeriksaan'));
        $mapVisit = fn (Kunjungan $visit): array => [
            'id' => $visit->id,
            'number' => $visit->no_kunjungan,
            'date' => $visit->tanggal?->format('d/m/Y'),
            'patient' => $visit->pasien?->nama ?? 'Belum diisi',
            'medicalRecordNumber' => $visit->pasien?->no_rm ?? 'Belum diisi',
            'gender' => $visit->pasien?->jenis_kelamin,
            'clinic' => $visit->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $visit->layananPoli?->nama ?? 'Belum diisi', 'serviceCode' => $visit->layananPoli?->kode,
            'doctor' => $visit->dokter?->nama,
            'priority' => $visit->screening?->submitted_at ? $visit->screening->prioritas_layanan : null,
            'canClaim' => $doctorId !== null && $visit->dokter_id === null,
            'status' => $visit->status,
            'examinationStarted' => $visit->pemeriksaan?->started_at !== null,
            'canExamine' => $visit->canOpenExamination(),
            'diagnosisCount' => $visit->pemeriksaan?->diagnosa->count() ?? 0,
            'recordUrl' => ($doctorId !== null && in_array((int) $visit->pasien_id, $recordPatientIds, true)) ? route('pelayanan.pasien.rekam-medis', $visit->pasien_id) : null,
            'letterUrl' => $doctorId !== null && in_array($visit->status, Kunjungan::POST_EXAMINATION_STATUSES, true)
                && $visit->pemeriksaan?->signed_at && $noteRecorder->verify($visit->pemeriksaan)
                ? route('persuratan.surat.create', $visit)
                : null,
        ];

        return Inertia::render('pelayanan/pemeriksaan/index', [
            'canIssueLetters' => $request->user()->role === 'dokter',
            'stats' => [
                'total' => (clone $todayVisits)->whereIn('status', ['pemeriksaan', ...Kunjungan::POST_EXAMINATION_STATUSES])->count(),
                'waiting' => (clone $todayVisits)->where('status', 'pemeriksaan')->whereDoesntHave('pemeriksaan')->count(),
                'inProgress' => (clone $todayVisits)->where('status', 'pemeriksaan')->whereHas('pemeriksaan', fn ($query) => $query->whereNull('signed_at'))->count(),
                'completed' => (clone $todayVisits)->whereHas('pemeriksaan', fn ($query) => $query->whereNotNull('signed_at'))->count(),
            ],
            'visits' => [
                'data' => $kunjungan->getCollection()->map($mapVisit)->values(),
                'currentPage' => $kunjungan->currentPage(),
                'lastPage' => $kunjungan->lastPage(),
                'from' => $kunjungan->firstItem(),
                'to' => $kunjungan->lastItem(),
                'total' => $kunjungan->total(),
                'previousUrl' => $kunjungan->previousPageUrl(),
                'nextUrl' => $kunjungan->nextPageUrl(),
            ],
            'todayVisits' => [
                'data' => $todayQueue->getCollection()->map($mapVisit)->values(),
                'currentPage' => $todayQueue->currentPage(),
                'lastPage' => $todayQueue->lastPage(),
                'from' => $todayQueue->firstItem(),
                'to' => $todayQueue->lastItem(),
                'total' => $todayQueue->total(),
                'previousUrl' => $todayQueue->previousPageUrl(),
                'nextUrl' => $todayQueue->nextPageUrl(),
            ],
            'canSelectClinic' => $canSelectClinic,
            'clinics' => $canSelectClinic
                ? Poliklinik::registrable()->orderBy('nama')->get(['id', 'nama'])->map(fn (Poliklinik $c): array => ['id' => $c->id, 'name' => $c->nama])->values()
                : [],
            'clinicId' => $canSelectClinic ? (string) ($filters['poliklinik_id'] ?? '') : '',
            'date' => $date,
            'search' => $filters['search'] ?? '',
            'status' => $filters['status'] ?? '',
        ]);
    }

    public function show(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder, ClinicalNoteRecorder $noteRecorder, ProcedureConsentService $procedureConsent): Response|RedirectResponse
    {
        $this->authorizeVisit($kunjungan);
        if ($kunjungan->isDirectMedicine() && ! $kunjungan->pemeriksaan()->exists()) {
            abort_unless($request->user()->role === 'dokter', 404);

            return redirect()->route($kunjungan->status === 'pemeriksaan' ? 'dokter.obat-langsung.create' : 'dokter.obat-langsung.index',
                $kunjungan->status === 'pemeriksaan' ? ['kunjungan_id' => $kunjungan->id] : []);
        }
        $auditRecorder->record($request, 'clinical_examination.view', $kunjungan->pasien_id, $kunjungan->id);
        $kunjungan->load([
            'pasien', 'poliklinik', 'layananPoli:id,kode,nama', 'dokter', 'screening.submittedBy',
            'pemeriksaan.diagnosa', 'pemeriksaan.dokter', 'pemeriksaan.signedBy', 'pemeriksaan.clinicalNoteVersions.actor', 'resep.resepObat.obat',
            'tindakanKunjungan.tindakan', 'tindakanKunjungan.informedConsents', 'suratMedis.template',
            'rujukanInternal.dariPoli', 'rujukanInternal.kePoli', 'rujukanInternal.kunjunganTujuanTerakhir',
            'rujukanMasuk.dariPoli', 'rujukanMasuk.kunjungan',
            'informedConsent', 'odontogramFindings', 'dentalSoftTissueFindings', 'rujukanInternal.template',
        ]);

        $tindakanList = Tindakan::where('is_active', true)->where('poliklinik_id', $kunjungan->poliklinik_id)
            ->where('kategori', 'medis')
            ->when($kunjungan->poliklinik?->jenis === 'gigi', fn ($query) => $query->whereNotIn('kode', ['PG-TDK-03', 'PG-TDK-04']))
            ->orderBy('nama')->get();
        $sopTemplates = ProcedureConsentTemplate::withTrashed()
            ->where('clinic_type', $kunjungan->poliklinik?->jenis)
            ->whereNotNull('published_at')
            ->latest('published_at')->latest('id')->get()
            ->unique(fn (ProcedureConsentTemplate $template): string => $template->code.'|'.$template->release)
            ->reject(fn (ProcedureConsentTemplate $template): bool => $template->trashed());
        $sopTerms = ClinicalTerminology::query()
            ->where('code_system', 'icd9cm_procedure')->where('code_type', 'procedure')->where('is_active', true)
            ->whereIn('code', $sopTemplates->pluck('code')->unique()->all())->get()
            ->keyBy(fn (ClinicalTerminology $term): string => $term->code.'|'.$term->release);
        $publishedSopProcedures = $sopTemplates->map(function (ProcedureConsentTemplate $template) use ($sopTerms): ?array {
            $term = $sopTerms->get($template->code.'|'.$template->release);

            return $term ? [
                'id' => $term->id,
                'code' => $term->code,
                'display' => $term->display,
                'clinicName' => $template->procedureName($term->display),
                'release' => $term->release,
                'sopReference' => $template->sop_reference,
                'sopVersion' => $template->version,
                'sopMode' => $template->mode,
                'sopModeLabel' => ProcedureConsentService::EFFECTIVE_MODE_LABELS[$template->mode],
            ] : null;
        })->filter()->sortBy('display')->values();
        $diagnosisCodeSystems = collect([
            ['value' => 'icd10_who', 'label' => 'ICD-10 WHO'],
        ]);
        $visitDepoId = $kunjungan->poliklinik?->depo_obat_id;
        $obatList = Obat::withSum(['batches as usable_stock' => fn ($query) => $query->usable()->forDepo($visitDepoId)], 'stok')
            ->withMin(['batches as earliest_usable_expiry' => fn ($query) => $query->usable()->forDepo($visitDepoId)], 'expired_at')
            ->where('is_active', true)->where('jenis', 'obat')->forClinicType($kunjungan->poliklinik?->jenis)->orderBy('nama')->get();
        $poliklinikList = Poliklinik::registrable()->orderBy('nama')->get();
        $latestNote = $kunjungan->pemeriksaan?->clinicalNoteVersions->sortBy('version')->last();
        $noteIntegrityValid = $kunjungan->pemeriksaan?->signed_at ? $noteRecorder->verify($kunjungan->pemeriksaan) : null;
        $effectiveNote = $noteIntegrityValid ? $latestNote->payload : null;
        $isDentalClinic = $kunjungan->poliklinik?->jenis === 'gigi';
        $physicalExam = ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['pemeriksaan_fisik'] ?? null) : $kunjungan->pemeriksaan?->pemeriksaan_fisik);
        $extraoralExam = ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['pemeriksaan_ekstraoral'] ?? null) : $kunjungan->pemeriksaan?->pemeriksaan_ekstraoral);
        $dentalObjective = $isDentalClinic ? collect([$extraoralExam, $physicalExam])->filter()->unique()->implode("\n") ?: null : $physicalExam;
        $allergyHistory = $this->allergies->forVisit($kunjungan)['riwayat_alergi'];
        $clinicalHistory = $this->clinicalHistory->forVisit($kunjungan);
        $firstRecordedValue = static function (?string ...$values): ?string {
            foreach ($values as $value) {
                $recordedValue = ClinicalAnswer::normalize($value);
                if ($recordedValue !== null) {
                    return $recordedValue;
                }
            }

            return null;
        };
        $nurseGeneral = $kunjungan->poliklinik?->jenis === 'umum' && $kunjungan->screening?->submitted_at
            ? $kunjungan->screening->general_assessment ?? [] : [];
        $nurseCurrentIllness = null;
        if ($kunjungan->screening?->submitted_at) {
            if ($kunjungan->poliklinik?->jenis === 'umum') {
                $nurseCurrentIllness = GeneralAssessment::currentIllnessNarrative(
                    $nurseGeneral,
                    $kunjungan->screening->keluhan,
                    $kunjungan->screening->lama_keluhan,
                    $kunjungan->screening->keluhan_tambahan,
                    $kunjungan->screening->skala_nyeri,
                );
            } elseif ($kunjungan->poliklinik?->jenis === 'gigi') {
                $dentalParts = array_filter([
                    filled($kunjungan->screening->lokasi_nyeri_gigi) ? 'Lokasi keluhan: '.$kunjungan->screening->lokasi_nyeri_gigi : null,
                    filled($kunjungan->screening->durasi_keluhan_gigi) ? 'Pola/durasi: '.$kunjungan->screening->durasi_keluhan_gigi : null,
                    ! empty($kunjungan->screening->pemicu_nyeri_gigi) ? 'Pemicu: '.implode(', ', $kunjungan->screening->pemicu_nyeri_gigi) : null,
                    $kunjungan->screening->skala_nyeri !== null ? 'Skala nyeri: '.$kunjungan->screening->skala_nyeri.'/10' : null,
                ]);
                $nurseCurrentIllness = $dentalParts !== [] ? implode('. ', $dentalParts).'.' : null;
            }
        }
        $nurseDentalHistory = $kunjungan->poliklinik?->jenis === 'gigi' && $kunjungan->screening?->submitted_at
            ? $kunjungan->screening->handoverSummary()
            : [];
        $nurseDentalSubjective = null;
        if ($nurseDentalHistory !== []) {
            $screening = $kunjungan->screening;
            $nurseDentalSubjective = collect([
                'Keluhan menurut pengkajian perawat' => $screening->keluhan,
                'Keluhan tambahan' => $screening->keluhan_tambahan,
                'Lama keluhan' => $screening->lama_keluhan,
                'Skala nyeri' => $screening->skala_nyeri !== null ? $screening->skala_nyeri.'/10' : null,
                'Riwayat kesehatan yang dilaporkan' => $screening->reportedMedicalHistory(),
                'Obat yang dilaporkan' => $nurseDentalHistory['Obat yang digunakan'] ?? null,
                'Kebiasaan gigi dan mulut' => $nurseDentalHistory['Kebiasaan terkait gigi dan mulut'] ?? null,
                'Riwayat perawatan gigi di luar klinik' => $nurseDentalHistory['Riwayat perawatan gigi di luar klinik'] ?? null,
            ])->filter(fn ($value): bool => ClinicalAnswer::normalize((string) $value) !== null)
                ->map(fn ($value, string $label): string => $label.': '.rtrim(trim((string) $value), '. ').'.')
                ->implode(' ');
        }
        $examinationFormDefaults = [
            'reviewOfSystems' => is_array($effectiveNote) ? ($effectiveNote['review_of_systems'] ?? []) : ($kunjungan->pemeriksaan?->review_of_systems ?? []),
            'anamnesis' => is_array($effectiveNote)
                ? ClinicalAnswer::normalize($effectiveNote['anamnesis'] ?? null)
                : $firstRecordedValue($kunjungan->pemeriksaan?->anamnesis, $nurseDentalSubjective, $kunjungan->screening?->keluhan),
            'localComplaint' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['keluhan_lokal'] ?? null) : $kunjungan->pemeriksaan?->keluhan_lokal),
            'currentHistory' => is_array($effectiveNote)
                ? ClinicalAnswer::normalize($effectiveNote['riwayat_penyakit_sekarang'] ?? null)
                : ClinicalAnswer::normalize($kunjungan->pemeriksaan?->riwayat_penyakit_sekarang),
            'pastHistory' => is_array($effectiveNote)
                ? ClinicalAnswer::normalize($effectiveNote['riwayat_penyakit_dahulu'] ?? null)
                : $clinicalHistory['riwayat_penyakit'],
            'familyHistory' => is_array($effectiveNote)
                ? ClinicalAnswer::normalize($effectiveNote['riwayat_penyakit_keluarga'] ?? null)
                : $clinicalHistory['riwayat_penyakit_keluarga'],
            'allergyHistory' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_alergi'] ?? null) : $allergyHistory),
        ];
        $nurseExtraoral = collect([
            'Simetri wajah' => $nurseDentalHistory['Visual ekstraoral awal perawat - simetri wajah'] ?? null,
            'Pembengkakan' => $nurseDentalHistory['Visual ekstraoral awal perawat - pembengkakan'] ?? null,
            'Observasi awal' => $nurseDentalHistory['Catatan visual ekstraoral awal perawat'] ?? null,
        ])->filter()->map(fn (string $value, string $label): string => $label.': '.$value)->implode("\n");
        $nurseMedication = collect([
            $nurseDentalHistory['Kategori obat yang dilaporkan'] ?? null,
            $nurseDentalHistory['Obat yang digunakan'] ?? null,
        ])->filter()->implode("\n");
        foreach ([
            'riwayat_obat' => $kunjungan->poliklinik?->jenis === 'umum' ? ($kunjungan->screening?->handoverSummary()['Obat yang digunakan'] ?? null) : $nurseMedication,
            'riwayat_perawatan_gigi' => $nurseDentalHistory['Riwayat perawatan gigi di luar klinik.'] ?? $nurseDentalHistory['Riwayat perawatan gigi di luar klinik'] ?? $nurseDentalHistory['Riwayat perawatan gigi di luar klinik ini'] ?? $nurseDentalHistory['Riwayat perawatan gigi'] ?? null,
            'kebiasaan_gigi' => $nurseDentalHistory['Kebiasaan terkait gigi dan mulut'] ?? null,
            'pemeriksaan_ekstraoral' => $nurseExtraoral,
        ] as $field => $nurseValue) {
            $examinationFormDefaults[$field] = is_array($effectiveNote)
                ? ClinicalAnswer::normalize($effectiveNote[$field] ?? null)
                : $firstRecordedValue($kunjungan->pemeriksaan?->getAttribute($field), $nurseValue);
        }
        $odontogram = is_array($effectiveNote)
            ? ($effectiveNote['odontogram'] ?? [])
            : ($noteIntegrityValid === false ? [] : $kunjungan->odontogramFindings->map(fn (OdontogramFinding $finding): array => [
                'tooth_fdi' => $finding->tooth_fdi,
                'surface' => $finding->surface,
                'finding_code' => $finding->finding_code,
                'notes' => $finding->notes,
                'details' => $finding->details,
                'detailSummary' => DentalAssessment::detailSummary($finding->details),
            ])->all());
        $dentalSoftTissueFindings = is_array($effectiveNote)
            ? ($effectiveNote['dental_soft_tissue_findings'] ?? [])
            : ($noteIntegrityValid === false ? [] : $kunjungan->dentalSoftTissueFindings->map(fn (DentalSoftTissueFinding $finding): array => [
                'id' => $finding->id,
                'finding_code' => $finding->finding_code,
                'location' => $finding->location,
                'notes' => $finding->notes,
            ])->all());

        $assistedWrite = app(AdminClinicalAssistance::class)->latestWrite($kunjungan);

        return Inertia::render('pelayanan/pemeriksaan/show', [
            'initialTab' => is_string($request->query('tab')) ? $request->query('tab') : null,
            'resumeFinalization' => $request->user()->role === 'dokter'
                && $request->boolean('finalisasi')
                && in_array($kunjungan->status, ['pemeriksaan', 'tindakan'], true)
                && $kunjungan->pemeriksaan !== null
                && $kunjungan->pemeriksaan?->signed_at === null,
            'signingVerified' => $request->user()->role === 'dokter'
                && app(ClinicalSigningVerification::class)->isVerified($request, $kunjungan),
            'visit' => [
                'cancelledDraftEntries' => app(CancelledClinicalEntries::class)->forVisit($kunjungan),
                'id' => $kunjungan->id,
                'attachments' => $kunjungan->attachmentSummaries(),
                'attachmentArchive' => $kunjungan->attachmentSummaries(true),
                'number' => $kunjungan->no_kunjungan,
                'status' => $kunjungan->status,
                'examinationStarted' => $kunjungan->pemeriksaan?->started_at !== null,
                'screeningSubmitted' => $kunjungan->screening?->submitted_at !== null,
                'screeningRevision' => $kunjungan->screening?->revisionToken(),
                'nurseAssignments' => app(VisitNurseAssignments::class)->summary($kunjungan),
                'nurseAssignmentRevision' => app(VisitNurseAssignments::class)->revision($kunjungan),
                'nurseCandidates' => app(VisitNurseAssignments::class)->candidates($kunjungan->poliklinik_id),
                'dentalEscalationRequired' => $kunjungan->screening?->dental_vitals_unmeasurable || $kunjungan->screening?->prioritas_layanan === 'darurat',
                'doctorId' => $kunjungan->dokter_id,
                'canClaim' => auth()->user()->role === 'dokter' && $kunjungan->dokter_id === null,
                'isReservation' => $kunjungan->status === 'menunggu' && $kunjungan->tanggal?->isAfter(today()),
                'recordUrl' => ($kunjungan->dokter_id !== null && auth()->user()->role === 'dokter' && (int) $kunjungan->dokter_id === $this->doctorAccess->doctorId(auth()->user())) ? route('pelayanan.pasien.rekam-medis', $kunjungan->pasien_id) : null,
                'clinicId' => $kunjungan->poliklinik_id,
                'clinicType' => $kunjungan->poliklinik?->jenis,
                'clinic' => $kunjungan->poliklinik?->nama ?? 'Belum diisi', 'serviceName' => $kunjungan->layananPoli?->nama ?? 'Belum diisi', 'serviceCode' => $kunjungan->layananPoli?->kode,
                'patient' => [
                    'id' => $kunjungan->pasien->id,
                    'name' => $kunjungan->pasien->nama,
                    'medicalRecordNumber' => $kunjungan->pasien->no_rm,
                    'gender' => $kunjungan->pasien->jenis_kelamin,
                    'age' => $kunjungan->pasien->umur,
                    'bloodType' => $kunjungan->pasien->golongan_darah,
                    'allergies' => $allergyHistory,
                    'maternal' => app(ClinicalSafetyService::class)->maternalSummary($kunjungan->screening, $kunjungan->pasien),
                ],
                'examinationFormDefaults' => $examinationFormDefaults,
                'screening' => $kunjungan->screening ? [
                    'summary' => $kunjungan->screening->handoverSummary(),
                    'systemAssessment' => $nurseGeneral['systems'] ?? [],
                    'systolic' => $kunjungan->screening->td_sistole,
                    'diastolic' => $kunjungan->screening->td_diastole,
                    'pulse' => $kunjungan->screening->nadi,
                    'temperature' => $kunjungan->screening->suhu,
                    'oxygenSaturation' => $kunjungan->screening->spo2,
                    'weight' => $kunjungan->screening->berat_badan,
                    'height' => $kunjungan->screening->tinggi_badan,
                    'bmi' => $kunjungan->screening->imt,
                    'bmiCategory' => app(ClinicalSafetyService::class)->imtCategory($kunjungan->screening->imt, $kunjungan->pasien?->umur),
                    'dentalHypertensionAlert' => $kunjungan->poliklinik?->jenis === 'gigi' && (($kunjungan->screening->td_sistole ?? 0) >= 180 || ($kunjungan->screening->td_diastole ?? 0) >= 110),
                    'respiration' => $kunjungan->screening->respirasi,
                    'complaint' => $kunjungan->screening->keluhan,
                    'medicalHistory' => ClinicalAnswer::normalize($kunjungan->screening->reportedMedicalHistory()),
                    'familyHistory' => ClinicalAnswer::normalize($kunjungan->screening->riwayat_penyakit_keluarga),
                    'allergyHistory' => ClinicalAnswer::normalize($kunjungan->screening->riwayat_alergi),
                    'waistCircumference' => $kunjungan->screening->lingkar_perut,
                    'painScale' => $kunjungan->screening->skala_nyeri,
                    'fallRisk' => $kunjungan->screening->risiko_jatuh,
                    'triage' => $kunjungan->screening->kesimpulan_triase,
                    'priority' => $kunjungan->screening->prioritas_layanan,
                    'vitalsUnmeasurable' => (bool) $kunjungan->screening->vitals_unmeasurable,
                    'dentalPainLocation' => ClinicalAnswer::normalize($kunjungan->screening->lokasi_nyeri_gigi),
                    'dentalPainTriggers' => $kunjungan->screening->pemicu_nyeri_gigi ?? [],
                    'dentalPainDuration' => ClinicalAnswer::normalize($kunjungan->screening->durasi_keluhan_gigi),
                    'dentalMedicalRisks' => $kunjungan->screening->risiko_medis_gigi ?? [],
                    'dentalInfectionHistory' => $kunjungan->screening->riwayat_infeksi_gigi ?? [],
                    'dentalNotes' => ClinicalAnswer::normalize($kunjungan->screening->catatan_medis_gigi),
                ] : null,
                'examination' => $kunjungan->pemeriksaan ? [
                    'doctorId' => $kunjungan->pemeriksaan->dokter_id,
                    'startedAt' => ($kunjungan->pemeriksaan->started_at ?? $kunjungan->pemeriksaan->created_at)?->locale('id')->isoFormat('D MMMM Y HH:mm'),
                    'anamnesis' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['anamnesis'] ?? null) : $kunjungan->pemeriksaan->anamnesis),
                    'localComplaint' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['keluhan_lokal'] ?? null) : $kunjungan->pemeriksaan->keluhan_lokal),
                    'currentHistory' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_penyakit_sekarang'] ?? null) : $kunjungan->pemeriksaan->riwayat_penyakit_sekarang),
                    'pastHistory' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_penyakit_dahulu'] ?? null) : $kunjungan->pemeriksaan->riwayat_penyakit_dahulu),
                    'familyHistory' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_penyakit_keluarga'] ?? null) : $kunjungan->pemeriksaan->riwayat_penyakit_keluarga),
                    'allergyHistory' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_alergi'] ?? null) : $kunjungan->pemeriksaan->riwayat_alergi),
                    'physicalExam' => $dentalObjective,
                    'repeatVitals' => [
                        'systolic' => is_array($effectiveNote) ? ($effectiveNote['td_sistole_ulang'] ?? null) : $kunjungan->pemeriksaan->td_sistole_ulang,
                        'diastolic' => is_array($effectiveNote) ? ($effectiveNote['td_diastole_ulang'] ?? null) : $kunjungan->pemeriksaan->td_diastole_ulang,
                        'pulse' => is_array($effectiveNote) ? ($effectiveNote['nadi_ulang'] ?? null) : $kunjungan->pemeriksaan->nadi_ulang,
                        'temperature' => is_array($effectiveNote) ? ($effectiveNote['suhu_ulang'] ?? null) : $kunjungan->pemeriksaan->suhu_ulang,
                    ],
                    'findingDraft' => $kunjungan->poliklinik?->jenis === 'gigi' && ! $kunjungan->pemeriksaan->signed_at && $request->user()->role === 'dokter' && $kunjungan->dokter_id === $this->currentDoctorId()
                        ? $kunjungan->pemeriksaan->dental_finding_draft : null,
                    'odontogramSummary' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['ringkasan_odontogram'] ?? null) : $kunjungan->pemeriksaan->ringkasan_odontogram),
                    'physicalSystems' => is_array($effectiveNote) ? ($effectiveNote['pemeriksaan_fisik_terstruktur'] ?? []) : ($kunjungan->pemeriksaan->pemeriksaan_fisik_terstruktur ?? []),
                    'bodyMap' => is_array($effectiveNote) ? ($effectiveNote['body_map'] ?? null) : $kunjungan->pemeriksaan->body_map,
                    'riwayat_obat' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_obat'] ?? null) : $kunjungan->pemeriksaan->riwayat_obat),
                    'riwayat_perawatan_gigi' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['riwayat_perawatan_gigi'] ?? null) : $kunjungan->pemeriksaan->riwayat_perawatan_gigi),
                    'kebiasaan_gigi' => ClinicalAnswer::normalize(is_array($effectiveNote) ? ($effectiveNote['kebiasaan_gigi'] ?? null) : $kunjungan->pemeriksaan->kebiasaan_gigi),
                    'supportingExams' => is_array($effectiveNote) ? ($effectiveNote['supporting_exams'] ?? []) : ($kunjungan->pemeriksaan?->supporting_exams ?? []),
                    'reviewOfSystems' => is_array($effectiveNote) ? ($effectiveNote['review_of_systems'] ?? []) : ($kunjungan->pemeriksaan?->review_of_systems ?? []),
                    'clinicalAssessment' => is_array($effectiveNote) ? ($effectiveNote['clinical_assessment'] ?? []) : ($kunjungan->pemeriksaan?->clinical_assessment ?? []),
                    'socialHistory' => is_array($effectiveNote) ? ($effectiveNote['riwayat_sosial'] ?? null) : $kunjungan->pemeriksaan?->riwayat_sosial,
                    'finalCondition' => is_array($effectiveNote) ? ($effectiveNote['kondisi_akhir'] ?? null) : $kunjungan->pemeriksaan?->kondisi_akhir,
                    'disposition' => is_array($effectiveNote) ? ($effectiveNote['disposisi'] ?? null) : $kunjungan->pemeriksaan?->disposisi,
                    'dentalFollowUp' => is_array($effectiveNote) ? ($effectiveNote['dental_follow_up'] ?? null) : $kunjungan->pemeriksaan?->dental_follow_up,
                    'dentalFollowUpNotes' => is_array($effectiveNote) ? ($effectiveNote['dental_follow_up_notes'] ?? null) : $kunjungan->pemeriksaan?->dental_follow_up_notes,
                    'nursingReview' => $effectiveNote['nursing_review'] ?? null,
                    'dentalReview' => is_array($effectiveNote) ? ($effectiveNote['dental_review'] ?? null) : null,
                    'extraoralExam' => $isDentalClinic ? null : $extraoralExam,
                    'differentialDiagnosis' => is_array($effectiveNote) ? ($effectiveNote['diagnosis_banding'] ?? null) : $kunjungan->pemeriksaan->diagnosis_banding,
                    'followUpDate' => is_array($effectiveNote) ? ($effectiveNote['kontrol_berikutnya'] ?? null) : $kunjungan->pemeriksaan->kontrol_berikutnya?->toDateString(),
                    'notes' => is_array($effectiveNote) ? ($effectiveNote['catatan'] ?? null) : $kunjungan->pemeriksaan->catatan,
                    'nonPharmacological' => is_array($effectiveNote) ? ($effectiveNote['non_farmakologis'] ?? null) : $kunjungan->pemeriksaan->non_farmakologis,
                    'education' => is_array($effectiveNote) ? ($effectiveNote['edukasi'] ?? null) : $kunjungan->pemeriksaan->edukasi,
                    'status' => $kunjungan->pemeriksaan->status,
                    'integrityValid' => $noteIntegrityValid,
                    'signedAt' => $kunjungan->pemeriksaan->signed_at?->locale('id')->isoFormat('D MMMM Y HH:mm'),
                    'after48Hours' => $kunjungan->pemeriksaan->signed_at?->copy()->addHours(48)->isPast() ?? false,
                    'signedBy' => $kunjungan->pemeriksaan->signedBy?->name,
                    'versions' => $kunjungan->pemeriksaan->clinicalNoteVersions->sortBy('version')->map(fn ($version): array => [
                        'version' => $version->version,
                        'kind' => $version->kind,
                        'reason' => $version->reason,
                        'actor' => $version->actor?->name,
                        'recordedAt' => $version->recorded_at?->locale('id')->isoFormat('D MMMM Y HH:mm'),
                        'anamnesis' => $version->payload['anamnesis'] ?? null,
                        'physicalExam' => $isDentalClinic
                            ? (collect([
                                ClinicalAnswer::normalize($version->payload['pemeriksaan_ekstraoral'] ?? null),
                                ClinicalAnswer::normalize($version->payload['pemeriksaan_fisik'] ?? null),
                            ])->filter()->unique()->implode("\n") ?: null)
                            : ($version->payload['pemeriksaan_fisik'] ?? null),
                        'odontogramSummary' => $version->payload['ringkasan_odontogram'] ?? null,
                        'dentalFollowUp' => $version->payload['dental_follow_up'] ?? null,
                        'dentalFollowUpNotes' => $version->payload['dental_follow_up_notes'] ?? null,
                        'followUpDate' => $version->payload['kontrol_berikutnya'] ?? null,
                        'differentialDiagnosis' => $version->payload['diagnosis_banding'] ?? null,
                        'localComplaint' => $version->payload['keluhan_lokal'] ?? null,
                        'bodyMap' => $version->payload['body_map'] ?? null,
                        'notes' => $version->payload['catatan'] ?? null,
                        'education' => $version->payload['edukasi'] ?? null,
                        'nonPharmacological' => $version->payload['non_farmakologis'] ?? null,
                        'encounterScopeMode' => $version->payload['clinical_assessment']['encounter_scope']['mode'] ?? null,
                        'clinicalAssessmentSummary' => ClinicalWorkflowSettings::summarizeDoctorAssessment($version->payload['clinical_assessment'] ?? null),
                        'odontogram' => collect($version->payload['odontogram'] ?? [])->map(fn (array $finding): array => [
                            'toothFdi' => $finding['tooth_fdi'],
                            'surface' => $finding['surface'],
                            'findingCode' => $finding['finding_code'],
                            'notes' => $finding['notes'] ?? null,
                            'details' => $finding['details'] ?? null,
                            'detailSummary' => DentalAssessment::detailSummary($finding['details'] ?? null),
                        ])->values()->all(),
                        'oralSoftTissueFindings' => collect($version->payload['dental_soft_tissue_findings'] ?? [])->map(fn (array $finding): array => [
                            'findingCode' => $finding['finding_code'],
                            'findingLabel' => DentalSoftTissueFinding::findingLabels()[$finding['finding_code']] ?? $finding['finding_code'],
                            'location' => $finding['location'] ?? '',
                            'notes' => $finding['notes'] ?? null,
                        ])->values()->all(),
                    ])->values(),
                ] : null,
                'diagnoses' => collect(is_array($effectiveNote) ? ($effectiveNote['diagnoses'] ?? []) : ($noteIntegrityValid === false ? [] : $kunjungan->pemeriksaan?->diagnosa))->values()->map(fn ($diagnosis, int $index): array => [
                    'id' => is_array($diagnosis) ? ($diagnosis['id'] ?? $index + 1) : $diagnosis->id,
                    'code' => is_array($diagnosis) ? ($diagnosis['code'] ?? null) : $diagnosis->kode_icd10,
                    'codeSystem' => is_array($diagnosis) ? ($diagnosis['code_system'] ?? null) : $diagnosis->code_system,
                    'codeRelease' => is_array($diagnosis) ? ($diagnosis['code_release'] ?? null) : $diagnosis->code_release,
                    'codingStatus' => is_array($diagnosis) ? ($diagnosis['coding_status'] ?? 'legacy') : $diagnosis->coding_status,
                    'codingUnresolvedReason' => is_array($diagnosis) ? ($diagnosis['coding_unresolved_reason'] ?? null) : $diagnosis->coding_unresolved_reason,
                    'name' => is_array($diagnosis) ? $diagnosis['name'] : $diagnosis->nama_diagnosa,
                    'codingDisplay' => is_array($diagnosis) ? ($diagnosis['coding_display'] ?? null) : $diagnosis->coding_display,
                    'note' => is_array($diagnosis) ? ($diagnosis['note'] ?? null) : $diagnosis->keterangan,
                    'type' => is_array($diagnosis) ? $diagnosis['type'] : $diagnosis->jenis,
                    'diseaseCategory' => GeneralDiseaseCategory::label(
                        is_array($diagnosis) ? ($diagnosis['disease_category'] ?? null) : $diagnosis->disease_category,
                        is_array($diagnosis) ? ($diagnosis['disease_category_other'] ?? null) : $diagnosis->disease_category_other
                    ),
                    'toothFdi' => is_array($diagnosis) ? ($diagnosis['tooth_fdi'] ?? null) : $diagnosis->tooth_fdi,
                    'dentalRegion' => is_array($diagnosis) ? ($diagnosis['dental_region'] ?? null) : $diagnosis->dental_region,
                    'locationLabel' => DentalCatalog::formatLocation(
                        is_array($diagnosis) ? ($diagnosis['dental_region'] ?? null) : $diagnosis->dental_region,
                        is_array($diagnosis) ? ($diagnosis['tooth_fdi'] ?? null) : $diagnosis->tooth_fdi,
                        null,
                        is_array($diagnosis) ? ($diagnosis['surfaces'] ?? []) : ($diagnosis->surfaces ?? [])
                    ),
                    'sourceFindingCode' => is_array($diagnosis) ? ($diagnosis['source_finding_code'] ?? null) : $diagnosis->source_finding_code,
                    'sourceBodyFindingId' => is_array($diagnosis) ? ($diagnosis['source_body_finding_id'] ?? null) : $diagnosis->source_body_finding_id,
                    'sourceBodyFindingCurrent' => blank(is_array($diagnosis) ? ($diagnosis['source_body_finding_id'] ?? null) : $diagnosis->source_body_finding_id)
                        || GeneralFindingSource::matches(
                            is_array($effectiveNote) ? ($effectiveNote['body_map'] ?? null) : $kunjungan->pemeriksaan?->body_map,
                            is_array($diagnosis) ? ($diagnosis['source_body_finding_id'] ?? null) : $diagnosis->source_body_finding_id,
                            is_array($diagnosis) ? ($diagnosis['source_body_finding_hash'] ?? null) : $diagnosis->source_body_finding_hash
                        ),
                    'surfaces' => is_array($diagnosis) ? ($diagnosis['surfaces'] ?? []) : ($diagnosis->surfaces ?? []),
                ]),
                'treatments' => collect(is_array($effectiveNote) ? ($effectiveNote['treatments'] ?? []) : ($noteIntegrityValid === false ? [] : $kunjungan->tindakanKunjungan))->values()->map(function ($item, int $index) use ($kunjungan, $procedureConsent): array {
                    $id = is_array($item) ? ($item['id'] ?? $index + 1) : $item->id;
                    $model = $kunjungan->tindakanKunjungan->firstWhere('id', $id);

                    return [
                        'id' => $id,
                        'name' => is_array($item) ? $item['name'] : ($item->nama_tindakan ?? $item->nama_tindakan_manual ?? $item->tindakan?->nama ?? 'Tindakan dihapus'),
                        'code' => is_array($item) ? ($item['code'] ?? null) : $item->kode_icd9cm,
                        'codeSystem' => is_array($item) ? ($item['code_system'] ?? null) : $item->code_system,
                        'codeRelease' => is_array($item) ? ($item['code_release'] ?? null) : $item->code_release,
                        'quantity' => is_array($item) ? $item['quantity'] : $item->jumlah,
                        'toothFdi' => is_array($item) ? ($item['tooth_fdi'] ?? null) : $item->tooth_fdi,
                        'dentalRegion' => is_array($item) ? ($item['dental_region'] ?? null) : $item->dental_region,
                        'toothFdis' => is_array($item) ? ($item['tooth_fdis'] ?? []) : ($item->tooth_fdis ?? []),
                        'surfaces' => is_array($item) ? ($item['surfaces'] ?? null) : $item->surfaces,
                        'toothSurfaces' => data_get($item, 'tooth_surfaces') ?? [],
                        'locationLabel' => DentalCatalog::formatLocation(
                            is_array($item) ? ($item['dental_region'] ?? null) : $item->dental_region,
                            is_array($item) ? ($item['tooth_fdi'] ?? null) : $item->tooth_fdi,
                            is_array($item) ? ($item['tooth_fdis'] ?? null) : $item->tooth_fdis,
                            is_array($item) ? ($item['surfaces'] ?? null) : $item->surfaces,
                            data_get($item, 'tooth_surfaces')
                        ),
                        'note' => is_array($item) ? ($item['note'] ?? null) : $item->catatan,
                        'executionRole' => is_array($item) ? ($item['execution_role'] ?? 'dokter') : $item->execution_role,
                        'codingStatus' => is_array($item) ? ($item['coding_status'] ?? 'legacy') : $item->coding_status,
                        'codingRevision' => $model ? app(ProcedureCodingReview::class)->revision($model) : null,
                        'completed' => $model && ($model->performed_at !== null || $model->execution_status === 'completed'),
                        'consent' => $model ? $procedureConsent->summary($model) : null,
                        'inlineConsentUrl' => $model && $kunjungan->poliklinik?->jenis === 'gigi' ? route('pelayanan.pemeriksaan.tindakan.consent-inline', $model) : null,
                    ];
                })->values(),
                'odontogram' => collect($odontogram)->map(fn (array $finding): array => [
                    'toothFdi' => $finding['tooth_fdi'],
                    'surface' => $finding['surface'],
                    'findingCode' => $finding['finding_code'],
                    'notes' => $finding['notes'] ?? null,
                    'details' => $finding['details'] ?? null,
                    'detailSummary' => DentalAssessment::detailSummary($finding['details'] ?? null),
                ])->values(),
                'oralSoftTissueFindings' => collect($dentalSoftTissueFindings)->values()->map(fn (array $finding, int $index): array => [
                    'id' => $finding['id'] ?? 'snapshot-'.$index,
                    'findingCode' => $finding['finding_code'],
                    'findingLabel' => DentalSoftTissueFinding::findingLabels()[$finding['finding_code']] ?? $finding['finding_code'],
                    'location' => $finding['location'] ?? '',
                    'notes' => $finding['notes'] ?? null,
                ]),
                'prescription' => [
                    'status' => $kunjungan->resep?->status,
                    'items' => $kunjungan->resep?->resepObat->map(fn (ResepObat $item) => [
                        'id' => $item->id,
                        'medicineId' => $item->obat_id,
                        'name' => $item->nama_obat,
                        'ingredients' => $item->obat?->kandungan,
                        'isHighAlert' => (bool) $item->obat?->is_high_alert,
                        'isLasa' => (bool) $item->obat?->is_lasa,
                        'allergyOverrideReason' => $item->allergy_override_reason,
                        'allergyMatchedTerm' => $item->allergy_matched_term,
                        'type' => $item->jenis,
                        'quantity' => $item->jumlah,
                        'unit' => $item->satuan,
                        'instructions' => $item->aturan_pakai,
                        'external' => $item->is_resep_luar,
                    ])->values() ?? collect(),
                    'printUrl' => $kunjungan->poliklinik?->jenis === 'gigi' && $kunjungan->resep?->resepObat->isNotEmpty() ? route('pelayanan.pemeriksaan.resep.cetak', $kunjungan).'?cakupan=semua' : ($kunjungan->resep?->resepObat->contains('is_resep_luar', true) ? route('pelayanan.pemeriksaan.resep.cetak', $kunjungan) : null),
                ],
                'letters' => $kunjungan->suratMedis->map(fn ($letter) => [
                    'id' => $letter->id,
                    'type' => $letter->jenis,
                    'number' => $letter->nomor_surat,
                    'content' => $letter->konten,
                    'date' => $letter->tanggal?->format('d/m/Y'),
                    'printUrl' => route('persuratan.surat.cetak', $letter).'?asal=pemeriksaan',
                ])->values(),
                'incomingReferral' => $kunjungan->rujukanMasuk ? [
                    'number' => $kunjungan->rujukanMasuk->nomor_surat,
                    'fromClinic' => $kunjungan->rujukanMasuk->document_data['fromClinic'] ?? $kunjungan->rujukanMasuk->dariPoli?->nama,
                    'originVisit' => $kunjungan->rujukanMasuk->kunjungan?->no_kunjungan,
                    'note' => $kunjungan->rujukanMasuk->catatan,
                    'content' => $kunjungan->rujukanMasuk->konten_surat,
                ] : null,
                'referrals' => $kunjungan->rujukanInternal->map(fn ($referral) => [
                    'id' => $referral->id,
                    'fromClinic' => $referral->dariPoli?->nama,
                    'toClinic' => $referral->kePoli?->nama,
                    'notes' => $referral->catatan,
                    'status' => $referral->statusLayanan(),
                    'destinationVisit' => $referral->kunjunganTujuanTerakhir?->no_kunjungan,
                    'number' => $referral->nomor_surat,
                    'content' => $referral->konten_surat,
                    'printUrl' => route('persuratan.rujukan.cetak', $referral).'?asal=pemeriksaan',
                ])->values(),
            ],
            'assistanceReview' => $assistedWrite && ! $kunjungan->pemeriksaan?->signed_at ? ['auditId' => $assistedWrite->id, 'operator' => $assistedWrite->operator, 'lastEditedAt' => $assistedWrite->occurred_at, 'draftHash' => $kunjungan->pemeriksaan ? app(AdminClinicalAssistance::class)->draftHash($kunjungan, $kunjungan->pemeriksaan) : null] : null,
            'assistance' => ['isAdmin' => $request->user()->isAdmin(), 'active' => app(AdminClinicalAssistance::class)->active($request, $kunjungan)],
            'examinerName' => $kunjungan->pemeriksaan?->dokter?->nama ?? $kunjungan->dokter?->nama,
            'diagnosisCodeSystems' => $diagnosisCodeSystems,
            'generalDiseaseCategories' => $kunjungan->poliklinik?->jenis === 'umum' ? GeneralDiseaseCategory::OPTIONS : [],
            'codingDowntimeActive' => (bool) config('clinical_coding.downtime_active', false),
            'procedureCatalogAvailable' => ClinicalTerminology::query()->where('code_system', 'icd9cm_procedure')
                ->where('code_type', 'procedure')->where('is_active', true)->exists(),
            'procedureSearchUrl' => route('pelayanan.icd9cm.search'),
            'publishedSopProcedures' => $publishedSopProcedures,
            'sopDraftCount' => ProcedureConsentTemplate::query()->where('clinic_type', $kunjungan->poliklinik?->jenis)
                ->whereNull('published_at')->count(),
            'treatments' => $tindakanList->map(fn (Tindakan $treatment) => [
                'id' => $treatment->id,
                'code' => $treatment->kode,
                'name' => $treatment->nama,
                'icd9Code' => $treatment->kode_icd9,
                'canDelegateToNurse' => (bool) $treatment->can_delegate_to_nurse,
                'consentMode' => $treatment->consentMode(),
                'consentModeLabel' => $treatment->consentModeLabel(),
                'defaultDentalRegion' => $treatment->default_dental_region,
            ]),
            'medicines' => $obatList->map(function (Obat $medicine): array {
                $earliestExpiry = $medicine->earliest_usable_expiry ? Carbon::parse($medicine->earliest_usable_expiry) : null;
                $nearExpiry = $earliestExpiry && $earliestExpiry->lte(today()->addDays(30)) ? $earliestExpiry->format('d/m/Y') : null;

                return [
                    'id' => $medicine->id,
                    'name' => $medicine->nama,
                    'stock' => (float) $medicine->usable_stock,
                    'unit' => $medicine->satuan_kecil, 'quantityChoices' => $medicine->prescriptionQuantities(), 'code' => $medicine->kode,
                    'ingredients' => $medicine->kandungan,
                    'isHighAlert' => (bool) $medicine->is_high_alert,
                    'isLasa' => (bool) $medicine->is_lasa,
                    'nearExpiryDate' => $nearExpiry,
                ];
            }),
            'clinics' => $poliklinikList->where('id', '!=', $kunjungan->poliklinik_id)->map(fn (Poliklinik $clinic) => [
                'id' => $clinic->id,
                'name' => $clinic->nama,
            ])->values(),
            'priorOdontogram' => $isDentalClinic ? app(PatientOdontogramProjection::class)->forPatient($kunjungan->pasien_id, $kunjungan->id) : [],
            'dentalOptions' => [
                'detailOptions' => DentalAssessment::detailOptions(),
                'teeth' => OdontogramFinding::toothCodes(),
                'surfaces' => OdontogramFinding::surfaceLabels(),
                'findings' => OdontogramFinding::findingLabels(),
                'wholeToothFindings' => OdontogramFinding::wholeToothFindings(),
                'catalog' => $kunjungan->poliklinik?->jenis === 'gigi' ? DentalCatalog::frontendPayload() : null,
                'diagnosisCatalog' => $kunjungan->poliklinik?->jenis === 'gigi' ? ClinicalTerminology::query()->where('is_active', true)->where('code_type', 'diagnosis')->where('code_system', 'icd10_who')
                    ->whereIn('code', [
                        'K00.6', 'K01.1', 'K02.0', 'K02.1', 'K02.2', 'K02.8', 'K02.9', 'K03.6',
                        'K04.0', 'K04.01', 'K04.1', 'K04.4', 'K04.5', 'K04.6', 'K04.7',
                        'K05.0', 'K05.1', 'K05.2', 'K05.3', 'K05.6', 'K06.0', 'K07.3', 'K07.6', 'K08.1', 'K08.3',
                        'K09.0', 'K09.1', 'K09.2', 'K10.2', 'K11.6', 'K12.0', 'K12.1', 'K12.2', 'K12.3',
                        'K13.2', 'K13.4', 'K14.9', 'S02.5',
                    ])
                    ->orderBy('code')->orderByDesc('updated_at')->get()->unique('code')->map(fn (ClinicalTerminology $term): array => ['code' => $term->code, 'name' => $term->display, 'codeSystem' => $term->code_system, 'release' => $term->release])->values()->all() : [],
            ],
            'oralSoftTissueOptions' => DentalSoftTissueFinding::findingLabels(),
            'today' => today()->toDateString(),
            'correspondenceTemplates' => CorrespondenceTemplate::query()->where('is_active', true)->orderBy('nama')->get()
                ->map(fn (CorrespondenceTemplate $template): array => [
                    'id' => $template->id,
                    'name' => $template->nama,
                    'type' => $template->jenis,
                    'content' => $template->isi,
                ])->values(),
            'workflowSettings' => ClinicalWorkflowSettings::current(),
        ]);
    }

    public function assist(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $audit): RedirectResponse
    {
        abort_unless(ClinicalWorkflowSettings::canAdminAssistExamination($request->user()), 403);
        app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $kunjungan->poliklinik_id);
        if (is_string($request->input('reason'))) {
            $request->merge(['reason' => trim($request->input('reason'))]);
        }
        $data = $request->validate(['reason' => ['required', 'string', 'min:15', 'max:1000']]);
        DB::transaction(function () use ($request, $kunjungan, $audit, $data): void {
            $visit = Kunjungan::query()->whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            app(ClinicScopeResolver::class)->authorizeClinic($request->user(), $visit->poliklinik_id);
            app(VisitSchedulingService::class)->ensureServiceDate($visit);
            abort_unless($visit->status === 'pemeriksaan' && $visit->canOpenExamination() && ! $visit->pemeriksaan?->signed_at && $visit->pemeriksaan?->status !== 'selesai', 422, 'Bantuan hanya untuk pemeriksaan yang masih dapat diisi.');
            abort_unless($visit->dokter?->is_active && $visit->dokter->jabatan === 'dokter', 422, 'Tetapkan dokter penanggung jawab aktif melalui kunjungan terlebih dahulu.');
            abort_unless($visit->poliklinik?->is_active && in_array($visit->poliklinik->jenis, ['umum', 'gigi'], true), 422);
            DB::table('admin_clinical_assistances')->updateOrInsert(
                ['actor_id' => $request->user()->id, 'kunjungan_id' => $visit->id],
                ['dokter_id' => $visit->dokter_id, 'poliklinik_id' => $visit->poliklinik_id, 'service_date' => $visit->tanggal->toDateString(), 'reason' => trim($data['reason']), 'expires_at' => now()->addHours(2), 'created_at' => now(), 'updated_at' => now()],
            );
            $audit->record($request, 'admin_assistance.started', $visit->pasien_id, $visit->id, ['doctor_id' => $visit->dokter_id, 'reason' => trim($data['reason'])]);
        });

        return back()->with('success', 'Bantuan draf aktif selama dua jam. Finalisasi dilakukan dokter penanggung jawab.');
    }

    public function start(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        DB::transaction(function () use ($request, $kunjungan, $auditRecorder): void {
            $visit = Kunjungan::query()->whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            app(VisitSchedulingService::class)->ensureServiceDate($visit);
            $this->authorizeVisit($visit);
            abort_if($visit->isDirectMedicine() && ! $visit->pemeriksaan()->exists(), 422,
                'Asesmen layanan obat langsung dilakukan melalui menu Obat langsung.');
            $doctorId = $request->user()->isAdmin() ? $visit->dokter_id : $this->currentDoctorId();

            if ($visit->dokter_id === null) {
                $visit->update(['dokter_id' => $doctorId]);
                $visit->pemeriksaan()->update(['dokter_id' => $doctorId]);
                $auditRecorder->record($request, 'clinical_examination.visit_claim', $visit->pasien_id, $visit->id);
            }

            $this->authorizeMutableVisit($visit);
            $examination = $visit->pemeriksaan()->firstOrCreate(
                ['kunjungan_id' => $visit->id],
                ['dokter_id' => $doctorId, 'status' => 'draft', 'started_at' => now()],
            );

            if ($examination->wasRecentlyCreated || $examination->started_at === null) {
                if ($examination->started_at === null) {
                    $examination->update(['started_at' => now()]);
                }
                $auditRecorder->record($request, 'clinical_examination.started', $visit->pasien_id, $visit->id, ['screening_revision' => $visit->screening?->revisionToken(), 'screening_submitted_at' => $visit->screening?->submitted_at?->toIso8601String()]);
            }
        });

        return redirect()->route('pelayanan.pemeriksaan.show', $kunjungan)->with('success', 'Pemeriksaan telah dimulai. Silakan lengkapi catatan pemeriksaan pasien.');
    }

    public function claim(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $doctorId = $this->currentDoctorId();

        DB::transaction(function () use ($request, $kunjungan, $auditRecorder, $doctorId): void {
            $lockedVisit = Kunjungan::query()->whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            app(VisitSchedulingService::class)->ensureServiceDate($lockedVisit);
            abort_unless($lockedVisit->status === 'pemeriksaan', 422, 'Kunjungan belum berada pada tahap pemeriksaan dokter.');

            if ($lockedVisit->dokter_id === $doctorId) {
                return;
            }

            abort_if($lockedVisit->dokter_id !== null, 409, 'Kunjungan sudah diambil oleh dokter lain.');
            abort_unless($this->isDoctorScheduledForVisit($doctorId, $lockedVisit), 403, 'Anda tidak memiliki jadwal pada poli dan tanggal kunjungan ini.');

            $lockedVisit->update(['dokter_id' => $doctorId]);
            $lockedVisit->pemeriksaan()->update(['dokter_id' => $doctorId]);
            $auditRecorder->record($request, 'clinical_examination.visit_claim', $lockedVisit->pasien_id, $lockedVisit->id);
        });

        return back()->with('success', 'Kunjungan berhasil dimasukkan ke antrean pemeriksaan Anda.');
    }

    public function store(Request $request, Kunjungan $kunjungan): RedirectResponse|JsonResponse
    {
        return DB::transaction(function () use ($request, $kunjungan): RedirectResponse|JsonResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.store', $kunjungan->pasien_id, $kunjungan->id);
            $this->authorizeMutableVisit($kunjungan);
            $data = $this->validateExamination($request, $kunjungan);

            $data['kunjungan_id'] = $kunjungan->id;
            $data['dokter_id'] = auth()->user()->role === 'dokter'
                ? $this->currentDoctorId()
                : $kunjungan->dokter_id;
            $data['status'] = 'draft';

            if ($request->expectsJson() && $request->has('dental_finding_draft')) {
                abort_unless($request->user()->role === 'dokter' && $kunjungan->poliklinik?->jenis === 'gigi' && $kunjungan->pemeriksaan, 403);
                $draft = $request->validate([
                    'dental_finding_draft' => ['nullable', 'array:tooth_fdi,surfaces,finding_code,notes,details'],
                    'dental_finding_draft.tooth_fdi' => ['required_with:dental_finding_draft', 'string', Rule::in(OdontogramFinding::toothCodes())],
                    'dental_finding_draft.surfaces' => ['required_with:dental_finding_draft', 'array', 'list', 'min:1', 'max:5'],
                    'dental_finding_draft.surfaces.*' => ['string', 'distinct', Rule::in(array_keys(OdontogramFinding::surfaceLabels()))],
                    'dental_finding_draft.finding_code' => ['required_with:dental_finding_draft', Rule::in(array_keys(OdontogramFinding::findingLabels()))],
                    'dental_finding_draft.notes' => ['nullable', 'string', 'max:2000'],
                    'dental_finding_draft.details' => ['nullable', 'array', 'max:24'],
                    'dental_finding_draft.details.*' => ['nullable', 'string', 'max:3000'],
                ])['dental_finding_draft'];
                if ($draft === []) {
                    throw ValidationException::withMessages(['dental_finding_draft' => 'Pilih elemen gigi terlebih dahulu.']);
                }
                $this->saveExaminationDraft($kunjungan, $data);
                if ($kunjungan->pemeriksaan->dental_finding_draft !== $draft) {
                    $kunjungan->pemeriksaan->forceFill(['dental_finding_draft' => $draft])->save();
                }

                return response()->json(['saved' => true]);
            }

            $this->saveExaminationDraft($kunjungan, $data);

            if ($request->expectsJson()) {
                return response()->json(['saved' => true]);
            }

            return back()->with('success', 'Data pemeriksaan berhasil disimpan.');
        });
    }

    public function update(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        return DB::transaction(function () use ($request, $kunjungan): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.update', $kunjungan->pasien_id, $kunjungan->id);
            $this->authorizeMutableVisit($kunjungan);
            $data = $this->validateExamination($request, $kunjungan);

            $data['dokter_id'] = auth()->user()->role === 'dokter'
                ? $this->currentDoctorId()
                : $kunjungan->dokter_id;
            $this->saveExaminationDraft($kunjungan, $data);

            return back()->with('success', 'Data pemeriksaan berhasil diperbarui.');
        });
    }

    private function saveExaminationDraft(Kunjungan $visit, array $data): void
    {
        $examination = $visit->pemeriksaan()->firstOrNew();
        $previousDate = $examination->kontrol_berikutnya?->toDateString();
        if (array_key_exists('clinical_assessment', $data)) {
            $existing = is_array($examination->clinical_assessment) ? $examination->clinical_assessment : [];
            $incoming = is_array($data['clinical_assessment']) ? $data['clinical_assessment'] : [];
            $data['clinical_assessment'] = ClinicalWorkflowSettings::normalizeDoctorAssessment(array_merge($existing, $incoming));
        }
        $examination->fill($data)->save();

        if (array_key_exists('kontrol_berikutnya', $data) || array_key_exists('catatan', $data)) {
            app(VisitSchedulingService::class)->syncFollowUp(
                $visit, $examination->kontrol_berikutnya?->toDateString(), $examination->catatan, $previousDate,
            );
        }
    }

    public function storeDiagnosa(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        return DB::transaction(function () use ($request, $kunjungan): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.storeDiagnosa', $kunjungan->pasien_id, $kunjungan->id);
            $this->authorizeMutableVisit($kunjungan);
            $manual = $request->boolean('is_manual');
            $isDental = $kunjungan->poliklinik?->jenis === 'gigi';
            $allowDentalManual = $isDental && (bool) (ClinicalWorkflowSettings::current()['gigi_allow_manual_coding'] ?? true);
            $data = $request->validate([
                'is_manual' => ['sometimes', 'boolean'],
                'kode_icd10' => [$manual ? 'prohibited' : 'required', 'nullable', 'string', 'max:100'],
                'code_system' => ['sometimes', 'nullable', 'string', 'max:100'],
                'code_release' => ['sometimes', 'nullable', 'string', 'max:100'],
                'nama_diagnosa' => ['required', 'string', 'max:255'],
                'keterangan' => ['nullable', 'string', 'max:2000'],
                'jenis' => ['required', 'in:utama,tambahan'],
                'disease_category' => ['nullable', Rule::prohibitedIf($isDental), Rule::in(array_keys(GeneralDiseaseCategory::OPTIONS))],
                'disease_category_other' => ['nullable', Rule::prohibitedIf($isDental || $request->input('disease_category') !== 'lainnya'), 'string', 'max:100', Rule::requiredIf(! $isDental && $request->input('disease_category') === 'lainnya')],
                'source_body_finding_id' => ['nullable', Rule::prohibitedIf($isDental), 'string', 'max:64'],
                'tooth_fdi' => ['nullable', Rule::prohibitedIf(! $isDental), Rule::in(OdontogramFinding::toothCodes())],
                'dental_region' => ['nullable', Rule::prohibitedIf(! $isDental), Rule::in(DentalCatalog::REGIONS)],
                'surfaces' => ['sometimes', 'array', 'max:6', Rule::prohibitedIf(! $isDental)],
                'surfaces.*' => ['required', 'string', 'distinct', Rule::in(array_keys(OdontogramFinding::surfaceLabels()))],
                'source_finding_code' => ['nullable', Rule::in([...array_keys(OdontogramFinding::findingLabels()), 'pulpal', 'periapical'])],
            ]);
            $data['nama_diagnosa'] = ClinicalAnswer::normalize(preg_replace('/\s+/u', ' ', trim($data['nama_diagnosa'])));
            if ($data['nama_diagnosa'] === null) {
                throw ValidationException::withMessages(['nama_diagnosa' => 'Tuliskan diagnosis yang ditetapkan dokter.']);
            }
            if (! $isDental && ($data['disease_category'] ?? null) === 'lainnya'
                && ClinicalAnswer::normalize($data['disease_category_other'] ?? null) === null) {
                throw ValidationException::withMessages(['disease_category_other' => 'Tuliskan kategori penyakit lainnya secara spesifik.']);
            }
            $codeSystem = $manual ? 'manual' : ($data['code_system'] ?? 'icd10_who');
            $codingDisplay = null;
            if ($manual) {
                $data['kode_icd10'] = null;
                $data['code_release'] = null;
                $data['coding_status'] = $allowDentalManual ? 'manual' : 'unresolved';
                $data['coding_unresolved_reason'] = $allowDentalManual ? null : 'Diagnosis manual belum dipetakan ke katalog ICD-10 WHO.';
            } else {
                if ($codeSystem === 'manual') {
                    throw ValidationException::withMessages(['code_system' => 'Gunakan pilihan input diagnosis manual untuk diagnosis tanpa kode.']);
                }
                $catalog = ClinicalTerminology::query()->where('code_system', $codeSystem)->where('code_type', 'diagnosis')->where('is_active', true);
                if ($codeSystem === 'icd9cm_procedure') {
                    throw ValidationException::withMessages(['code_system' => 'Kode prosedur ICD-9-CM harus dicatat pada tindakan, bukan diagnosis.']);
                }
                if (in_array($codeSystem, ['icd10_who', 'icd10_cm'], true) && preg_match('/^[A-Z]/i', $data['kode_icd10']) !== 1) {
                    throw ValidationException::withMessages(['kode_icd10' => 'Kode diagnosis ICD-10 harus diawali huruf. Catat kode prosedur ICD-9-CM pada tindakan.']);
                }
                if ($codeSystem !== 'icd10_who') {
                    throw ValidationException::withMessages(['code_system' => 'Diagnosis baru wajib menggunakan katalog ICD-10 WHO. Kode sistem lain hanya dipertahankan pada arsip lama.']);
                }
                if ($catalog->exists()) {
                    $canonical = (clone $catalog)->where('code', $data['kode_icd10'])
                        ->when($data['code_release'] ?? null, fn ($query, string $release) => $query->where('release', $release))
                        ->orderByDesc('updated_at')->first();
                    if (! $canonical) {
                        throw ValidationException::withMessages(['kode_icd10' => 'Kode tidak ditemukan pada katalog terminologi yang dipilih.']);
                    }
                    $codingDisplay = $canonical->display;
                    if (! $isDental) {
                        $data['nama_diagnosa'] = $canonical->display;
                    }
                    $data['code_release'] = $canonical->release;
                    $data['coding_status'] = filled($canonical->release) ? 'verified' : 'unresolved';
                    $data['coding_unresolved_reason'] = filled($canonical->release) ? null : 'Versi rilis katalog ICD-10 WHO belum dicatat.';
                } else {
                    $data['coding_status'] = 'unresolved';
                    $data['coding_unresolved_reason'] = 'Katalog ICD-10 WHO aktif belum tersedia; kode belum terverifikasi.';
                }
            }

            $pemeriksaan = $kunjungan->pemeriksaan()->firstOrCreate(['kunjungan_id' => $kunjungan->id], ['status' => 'draft', 'dokter_id' => $kunjungan->dokter_id]);
            $bodyFindingId = $isDental ? null : ($data['source_body_finding_id'] ?? null);
            $bodyFinding = GeneralFindingSource::find($pemeriksaan->body_map, $bodyFindingId);
            if ($bodyFindingId && ! $bodyFinding) {
                throw ValidationException::withMessages(['source_body_finding_id' => 'Temuan asal sudah berubah. Tinjau pemeriksaan dan pilih kembali temuan.']);
            }

            $tooth = $data['tooth_fdi'] ?? null;
            $dentalRegion = $data['dental_region'] ?? null;
            $surfaces = $data['surfaces'] ?? [];
            if ((! $tooth && $surfaces !== []) || (in_array('W', $surfaces, true) && count($surfaces) > 1)) {
                throw ValidationException::withMessages(['surfaces' => 'Pilih gigi terlebih dahulu dan gunakan seluruh gigi atau permukaan spesifik secara terpisah.']);
            }
            if ($tooth && filled($data['source_finding_code'] ?? null)) {
                $sourceFindings = $kunjungan->odontogramFindings()->where('tooth_fdi', $tooth)->get();
                if ($sourceFindings->isEmpty() || ! $sourceFindings->contains(fn (OdontogramFinding $finding): bool => DentalAssessment::matchesDiagnosisSource($finding->toArray(), $data['source_finding_code']))) {
                    throw ValidationException::withMessages(['source_finding_code' => 'Temuan asal berubah. Tinjau pemeriksaan dan susun kembali diagnosis.']);
                }
                $specificSurfaces = array_values(array_diff($surfaces, ['W']));
                if (array_diff($specificSurfaces, $sourceFindings->pluck('surface')->all()) !== []) {
                    throw ValidationException::withMessages(['surfaces' => 'Permukaan diagnosis tidak sesuai temuan asal. Tinjau kembali Pemeriksaan & odontogram.']);
                }
            }
            if (! $tooth && filled($data['source_finding_code'] ?? null)) {
                throw ValidationException::withMessages(['source_finding_code' => 'Sumber temuan gigi memerlukan konteks gigi.']);
            }
            $duplicate = $pemeriksaan->diagnosa()->where('code_system', $codeSystem)->where('tooth_fdi', $tooth)->where('dental_region', $dentalRegion);
            if ($manual || $isDental) {
                $duplicate->whereRaw('LOWER(nama_diagnosa) = ?', [mb_strtolower($data['nama_diagnosa'])]);
            } else {
                $duplicate->where('kode_icd10', $data['kode_icd10']);
            }
            $existing = $duplicate->first();
            if ($existing && ! $tooth) {
                throw ValidationException::withMessages([$manual ? 'nama_diagnosa' : 'kode_icd10' => 'Diagnosis ini sudah tercatat. Hapus entri sebelumnya jika perlu dikoreksi.']);
            }
            if ($data['jenis'] === 'utama') {
                $pemeriksaan->diagnosa()->where('jenis', 'utama')->update(['jenis' => 'tambahan']);
            }

            $surfaces = collect(['M', 'O', 'D', 'V', 'L', 'W'])->filter(fn (string $surface): bool => in_array($surface, [...($existing?->surfaces ?? []), ...$surfaces], true))->values()->all();
            if (count($surfaces) > 1) {
                $surfaces = array_values(array_diff($surfaces, ['W']));
            }
            $note = ClinicalAnswer::normalize($data['keterangan'] ?? null);
            if ($tooth) {
                $stripLocation = fn (?string $text): ?string => ClinicalAnswer::normalize(preg_replace('/^Gigi '.preg_quote($tooth, '/').'(?: \([^)]*\))?(?:[. —:]+)?/u', '', $text ?? ''));
                $notes = collect([$stripLocation($existing?->keterangan), $stripLocation($note)])
                    ->flatMap(fn (?string $text): array => explode("\n", $text ?? ''))->map(fn (string $text): string => trim($text))->filter()->unique()->implode("\n");
                $surfaceLabel = implode('', $surfaces);
                $surfaceLabel = $surfaceLabel === 'OD' ? 'DO' : $surfaceLabel;
                $note = 'Gigi '.$tooth.($surfaces ? ' ('.$surfaceLabel.')' : '').($notes ? ' — '.$notes : '');
                if (mb_strlen($note) > 2000) {
                    throw ValidationException::withMessages(['keterangan' => 'Gabungan catatan diagnosis melebihi 2000 karakter. Ringkas catatan sebelum disimpan.']);
                }
            }
            $attributes = [
                'kode_icd10' => $data['kode_icd10'],
                'code_system' => $codeSystem,
                'code_release' => $data['code_release'] ?? null,
                'nama_diagnosa' => $data['nama_diagnosa'],
                'coding_display' => $codingDisplay,
                'keterangan' => $note,
                'jenis' => $data['jenis'] === 'utama' || $existing?->jenis === 'utama' ? 'utama' : 'tambahan',
                'disease_category' => $isDental ? null : ($data['disease_category'] ?? null),
                'disease_category_other' => ! $isDental && ($data['disease_category'] ?? null) === 'lainnya' ? ClinicalAnswer::normalize($data['disease_category_other'] ?? null) : null,
                'source_body_finding_id' => $bodyFindingId,
                'source_body_finding_hash' => $bodyFinding ? GeneralFindingSource::fingerprint($bodyFinding) : null,
                'tooth_fdi' => $tooth,
                'dental_region' => $dentalRegion,
                'source_finding_code' => $data['source_finding_code'] ?? $existing?->source_finding_code,
                'surfaces' => $surfaces,
                'coding_status' => $data['coding_status'],
                'coding_unresolved_reason' => $data['coding_unresolved_reason'],
                'coding_verified_by' => $data['coding_status'] === 'verified' ? $request->user()->id : null,
                'coding_verified_at' => $data['coding_status'] === 'verified' ? now() : null,
            ];
            if ($existing) {
                $existing->update($attributes);
            } else {
                $pemeriksaan->diagnosa()->create($attributes);
            }

            return back()->with('success', $existing ? 'Permukaan dan catatan digabung ke diagnosis gigi yang sudah tercatat.' : 'Diagnosis berhasil ditambahkan.');
        });
    }

    public function reviewProcedureCoding(Request $request, Kunjungan $kunjungan, TindakanKunjungan $procedure): RedirectResponse
    {
        if (is_string($request->input('reason'))) {
            $request->merge(['reason' => trim($request->input('reason'))]);
        }

        return DB::transaction(function () use ($request, $kunjungan, $procedure): RedirectResponse {
            $visit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            abort_unless((int) $procedure->kunjungan_id === $visit->id, 404);
            $this->authorizeMutableVisit($visit);
            $procedure = $visit->tindakanKunjungan()->whereKey($procedure->id)->lockForUpdate()->firstOrFail();
            abort_if($procedure->performed_at !== null || $procedure->execution_status === 'completed', 409, 'Tindakan sudah dilaksanakan; koreksi harus melalui versi klinis.');
            if (app(ProcedureConsentService::class)->hasPendingSignature($procedure)) {
                throw ValidationException::withMessages(['revision' => 'Selesaikan atau batalkan sesi tanda tangan tindakan sebelum mengubah coding.']);
            }
            $data = $request->validate([
                'revision' => ['required', 'string', 'size:64'],
                'classification' => ['required', Rule::in(['mapped', 'not_applicable'])],
                'terminology_id' => ['required_if:classification,mapped', 'nullable', 'integer', Rule::prohibitedIf($request->input('classification') === 'not_applicable')],
                'reason' => ['required', 'string', $request->input('classification') === 'not_applicable' ? 'min:10' : 'min:1', 'max:2000'], 'reviewed' => ['required', 'accepted'],
            ]);
            $service = app(ProcedureCodingReview::class);
            if (! hash_equals($service->revision($procedure), $data['revision'])) {
                throw ValidationException::withMessages(['revision' => 'Rencana atau coding tindakan berubah. Muat ulang sebelum meninjau.']);
            }
            $term = null;
            if ($data['classification'] === 'mapped') {
                $term = ClinicalTerminology::query()->whereKey($data['terminology_id'])->where('code_system', 'icd9cm_procedure')
                    ->where('code_type', 'procedure')->where('is_active', true)->lockForUpdate()->first();
                if (! $term || blank($term->release)) {
                    throw ValidationException::withMessages(['terminology_id' => 'Pilih prosedur ICD-9-CM aktif dengan versi rilis.']);
                }
            }
            $before = $service->revision($procedure);
            $procedure->update([
                'kode_icd9cm' => $term?->code, 'code_system' => $term?->code_system, 'code_release' => $term?->release,
                'coding_status' => $term ? 'verified' : 'not_applicable', 'coding_display' => $term?->display, 'coding_review_reason' => trim($data['reason']),
                'coding_reviewed_by' => $request->user()->id, 'coding_reviewed_at' => now(),
            ]);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.procedure_coding_review', $visit->pasien_id, $visit->id, [
                'procedure_id' => $procedure->id, 'previous_hash' => $before, 'content_hash' => $service->revision($procedure),
            ]);

            return back()->with('success', 'Review coding tindakan tersimpan. Tinjau ulang consent bila kode rencana berubah.');
        });
    }

    public function primaryDiagnosa(Request $request, Diagnosa $diagnosa): RedirectResponse
    {
        DB::transaction(function () use ($request, $diagnosa): void {
            $visit = Kunjungan::whereKey($diagnosa->pemeriksaan->kunjungan_id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($visit);
            $selected = $visit->pemeriksaan->diagnosa()->whereKey($diagnosa->id)->firstOrFail();
            $visit->pemeriksaan->diagnosa()->where('jenis', 'utama')->update(['jenis' => 'tambahan']);
            $selected->update(['jenis' => 'utama']);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.primaryDiagnosa', $visit->pasien_id, $visit->id);
        });

        return back()->with('success', 'Diagnosis utama kunjungan diperbarui.');
    }

    public function destroyDiagnosa(Diagnosa $diagnosa): RedirectResponse
    {
        return DB::transaction(function () use ($diagnosa): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($diagnosa->pemeriksaan->kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record(request(), 'clinical_draft.destroyDiagnosa', $kunjungan->pasien_id, $kunjungan->id);
            $this->authorizeMutableVisit($diagnosa->load('pemeriksaan.kunjungan')->pemeriksaan->kunjungan);
            $diagnosa->cancelClinicalEntry(request(), 1);

            return back()->with('success', 'Diagnosis dibatalkan; catatan asli tetap tersimpan.');
        });
    }

    public function storeResep(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        return DB::transaction(function () use ($request, $kunjungan): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.storeResep', $kunjungan->pasien_id, $kunjungan->id);
            $this->authorizeMutableVisit($kunjungan);
            $isExternal = $request->boolean('is_resep_luar');
            $data = $request->validate([
                'obat_id' => [$isExternal ? 'nullable' : 'required', 'exists:obat,id'],
                'nama_obat' => [$isExternal ? 'required' : 'nullable', 'string', 'max:255'],
                'jumlah' => $isExternal ? ['required', 'numeric', 'min:0.01'] : ['required', 'integer', 'min:1'],
                'satuan' => ['nullable', 'string'],
                'aturan_pakai' => ['nullable', 'string'],
                'frekuensi' => ['nullable', 'integer', 'between:1,24'],
                'periode' => ['nullable', 'integer', 'between:1,30'],
                'periode_unit' => ['nullable', 'in:d,h,wk'],
                'dosis_sekali_pakai' => ['nullable', 'numeric', 'between:0.01,999.99'],
                'dosis_unit' => ['nullable', 'string', 'max:32'],
                'rute_pemberian' => ['nullable', 'in:oral,topikal,tetes_mata,tetes_telinga,inhalasi,sublingual,injeksi,lainnya'],
                'waktu_pakai' => ['nullable', 'in:sesudah_makan,sebelum_makan,bersama_makan,bila_perlu,sebelum_tidur'],
                'durasi_hari' => ['nullable', 'integer', 'between:1,365'],
                'catatan' => ['nullable', 'string'],
                'allergy_override_reason' => ['nullable', 'string', 'max:2000'],
                'jenis' => ['required', 'in:jadi'],
                'is_resep_luar' => ['sometimes', 'boolean'],
            ], [
                'jenis.in' => 'Fitur resep racikan multi-komponen dijadwalkan pada fase pengembangan berikutnya. Gunakan Obat jadi atau Resep luar.',
            ]);
            $safety = app(ClinicalSafetyService::class);
            $data['aturan_pakai'] = $safety->composeDosageInstruction($data);
            if (blank($data['aturan_pakai'])) {
                throw ValidationException::withMessages([
                    'aturan_pakai' => 'Aturan pakai (signa) wajib diisi atau lengkapi frekuensi dan dosis pakai.',
                ]);
            }
            $data['catatan'] = filled($data['catatan'] ?? null) ? trim($data['catatan']) : null;
            $data['allergy_override_reason'] = filled($data['allergy_override_reason'] ?? null) ? trim($data['allergy_override_reason']) : null;
            $data['is_resep_luar'] = $isExternal;
            if ($data['is_resep_luar']) {
                $data['obat_id'] = null;
            }

            $duplicateWarning = null;
            DB::transaction(function () use ($request, $data, $kunjungan, $safety, &$duplicateWarning): void {
                $resep = $kunjungan->resep()->firstOrCreate(
                    ['kunjungan_id' => $kunjungan->id],
                    [
                        'no_resep' => 'RSP-'.now()->format('Ymd').'-'.str_pad($kunjungan->id, 4, '0', STR_PAD_LEFT),
                        'dokter_id' => auth()->user()->role === 'dokter' ? $this->currentDoctorId() : $kunjungan->dokter_id,
                        'status' => 'menunggu',
                    ]
                );

                abort_unless($resep->status === 'menunggu', 422, 'Resep yang sudah diproses tidak dapat diubah.');

                $obat = ! empty($data['obat_id']) ? Obat::whereKey($data['obat_id'])->forClinicType($kunjungan->poliklinik?->jenis)->lockForUpdate()->firstOrFail() : null;
                $isResepLuar = (bool) ($data['is_resep_luar'] ?? false);
                if (! $isResepLuar && $obat && blank($obat->satuan_kecil)) {
                    throw ValidationException::withMessages(['obat_id' => 'Satuan obat belum ditetapkan. Lengkapi satuan pada master obat sebelum meresepkan.']);
                }
                if (! $isResepLuar && (! $obat || ! $obat->is_active || $obat->jenis !== 'obat')) {
                    throw ValidationException::withMessages(['obat_id' => 'Pilih obat aktif dari persediaan klinik.']);
                }

                if ($obat && $resep->resepObat()->where('obat_id', $obat->id)->where('is_resep_luar', false)->exists()) {
                    throw ValidationException::withMessages(['obat_id' => 'Obat ini sudah ada dalam resep. Ubah atau hapus item yang sudah tercatat.']);
                }

                if ($isResepLuar) {
                    $normalizedName = mb_strtolower(preg_replace('/\s+/u', ' ', trim((string) ($data['nama_obat'] ?? ''))));
                    $normalizedRule = mb_strtolower(preg_replace('/\s+/u', ' ', trim((string) ($data['aturan_pakai'] ?? ''))));
                    $duplicateExternal = $resep->resepObat()
                        ->where('is_resep_luar', true)
                        ->get(['nama_obat', 'aturan_pakai'])
                        ->contains(fn ($existing): bool => mb_strtolower(preg_replace('/\s+/u', ' ', trim((string) $existing->nama_obat))) === $normalizedName
                            && mb_strtolower(preg_replace('/\s+/u', ' ', trim((string) $existing->aturan_pakai))) === $normalizedRule);

                    if ($duplicateExternal) {
                        throw ValidationException::withMessages(['nama_obat' => 'Item resep luar yang sama sudah tercatat dalam resep ini.']);
                    }
                }

                if ($obat) {
                    $duplicateMatch = $safety->detectDuplicateIngredient($obat, $resep->resepObat()->with('obat')->get());
                    if ($duplicateMatch !== null) {
                        $duplicateWarning = "Perhatian duplikasi terapi: obat yang ditambahkan memiliki kandungan aktif serupa dengan {$duplicateMatch} pada resep kunjungan ini. Tinjau kembali kesesuaian dosis.";
                    }
                }

                $kunjungan->loadMissing(['pasien.allergies', 'pemeriksaan', 'screening']);
                $effectiveAllergyText = ClinicalAnswer::normalize($kunjungan->pemeriksaan?->riwayat_alergi)
                    ?? $this->allergies->forVisit($kunjungan)['riwayat_alergi'];
                $matchedAllergy = $safety->detectDrugAllergyConflict(
                    $effectiveAllergyText,
                    $kunjungan->pasien?->allergies ?? [],
                    $obat,
                    $isResepLuar ? ($data['nama_obat'] ?? null) : null,
                );

                if ($matchedAllergy !== null && mb_strlen((string) ($data['allergy_override_reason'] ?? '')) < 10) {
                    throw ValidationException::withMessages([
                        'allergy_override_reason' => "Peringatan alergi obat: terdeteksi kecocokan dengan riwayat alergi pasien ({$matchedAllergy}). Pilih terapi alternatif atau isi alasan pertimbangan klinis minimal 10 karakter.",
                    ]);
                }

                $item = $resep->resepObat()->create([
                    'obat_id' => $data['obat_id'] ?? null,
                    'nama_obat' => $isResepLuar ? $data['nama_obat'] : $obat->nama,
                    'jumlah' => $data['jumlah'],
                    'satuan' => $isResepLuar ? ($data['satuan'] ?? null) : $obat->satuan_kecil,
                    'aturan_pakai' => $data['aturan_pakai'],
                    'frekuensi' => $data['frekuensi'] ?? null,
                    'periode' => $data['periode'] ?? ($data['frekuensi'] ?? null ? 1 : null),
                    'periode_unit' => $data['periode_unit'] ?? ($data['frekuensi'] ?? null ? 'd' : null),
                    'dosis_sekali_pakai' => $data['dosis_sekali_pakai'] ?? null,
                    'dosis_unit' => $data['dosis_unit'] ?? null,
                    'rute_pemberian' => $data['rute_pemberian'] ?? $obat?->rute_default,
                    'waktu_pakai' => $data['waktu_pakai'] ?? null,
                    'durasi_hari' => $data['durasi_hari'] ?? null,
                    'catatan' => $data['catatan'] ?? null,
                    'allergy_override_reason' => $matchedAllergy !== null ? $data['allergy_override_reason'] : null,
                    'allergy_matched_term' => $matchedAllergy,
                    'jenis' => $data['jenis'],
                    'is_resep_luar' => $isResepLuar,
                    'stok_dikurangi' => false,
                ]);

                if ($matchedAllergy !== null) {
                    app(ClinicalAuditRecorder::class)->record($request, 'clinical_cds.allergy_override', $kunjungan->pasien_id, $kunjungan->id, [
                        'resep_obat_id' => $item->id,
                        'medicine_name' => $item->nama_obat,
                        'matched_allergy' => $matchedAllergy,
                        'override_reason' => $data['allergy_override_reason'],
                    ]);
                }
            });

            $response = back()->with('success', 'Obat berhasil ditambahkan ke resep.');

            return $duplicateWarning !== null ? $response->with('warning', $duplicateWarning) : $response;
        });
    }

    public function destroyResep(ResepObat $resepObat): RedirectResponse
    {
        return DB::transaction(function () use ($resepObat): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($resepObat->resep->kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record(request(), 'clinical_draft.destroyResep', $kunjungan->pasien_id, $kunjungan->id);
            $resepObat->load('resep.kunjungan', 'obat');
            $this->authorizeMutableVisit($resepObat->resep->kunjungan);
            abort_unless($resepObat->resep->status === 'menunggu', 422, 'Resep yang sudah diproses tidak dapat diubah.');

            DB::transaction(function () use ($resepObat): void {
                abort_if($resepObat->stok_dikurangi, 422, 'Rekonsiliasi reservasi stok lama sebelum menghapus resep.');
                $resepObat->cancelClinicalEntry(request(), 1);
            });

            return back()->with('success', 'Item resep dibatalkan; catatan asli tetap tersimpan.');
        });
    }

    public function storeTindakan(Request $request, Kunjungan $kunjungan): RedirectResponse
    {
        return DB::transaction(function () use ($request, $kunjungan): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            app(ClinicalAuditRecorder::class)->record($request, 'clinical_draft.storeTindakan', $kunjungan->pasien_id, $kunjungan->id);
            $this->authorizeMutableVisit($kunjungan);
            $isDental = $kunjungan->poliklinik?->jenis === 'gigi';
            $allowDentalManual = $isDental && (bool) (ClinicalWorkflowSettings::current()['gigi_allow_manual_coding'] ?? true);
            $data = $request->validate([
                'terminology_id' => ['nullable', 'integer'],
                'tindakan_id' => ['nullable', 'integer', 'exists:tindakan,id'],
                'nama_tindakan_manual' => ['nullable', 'string', 'min:3', 'max:255'],
                'execution_role' => ['sometimes', 'required', Rule::in(['perawat', 'dokter'])],
                'location_scope' => ['nullable', Rule::prohibitedIf(! $isDental), Rule::in(['general', 'arch', 'tooth'])],
                'jumlah' => ['required', 'integer', 'min:1'],
                'catatan' => ['nullable', 'string', 'max:2000'],
                'tooth_fdi' => ['nullable', Rule::in(OdontogramFinding::toothCodes())],
                'dental_region' => ['nullable', Rule::prohibitedIf(! $isDental), Rule::in(DentalCatalog::REGIONS)],
                'tooth_fdis' => ['nullable', 'array', 'max:52'],
                'tooth_fdis.*' => ['required', 'distinct', Rule::in(OdontogramFinding::toothCodes())],
                'surfaces' => ['nullable', 'string', 'max:50'],
                'tooth_surfaces' => ['nullable', 'array', 'max:52', Rule::prohibitedIf(! $isDental)],
                'tooth_surfaces.*' => ['array', 'list', 'max:5'],
                'tooth_surfaces.*.*' => ['required', 'string', Rule::in(['M', 'O', 'D', 'V', 'L'])],
            ]);
            $data['catatan'] = filled($data['catatan'] ?? null) ? trim($data['catatan']) : null;

            $hasTerminology = filled($data['terminology_id'] ?? null);
            $hasClinicTreatment = filled($data['tindakan_id'] ?? null);
            $hasManualName = filled($data['nama_tindakan_manual'] ?? null);
            if ((! $hasTerminology && ! $hasClinicTreatment && ! $hasManualName)
                || ($hasManualName && ($hasTerminology || $hasClinicTreatment))) {
                throw ValidationException::withMessages(['tindakan_id' => 'Pilih tindakan ICD-9-CM, tindakan klinik, atau isi nama tindakan manual. Nama manual tidak dapat digabung dengan pilihan katalog.']);
            }

            $terminology = null;
            if ($hasTerminology) {
                $terminology = ClinicalTerminology::query()->where('code_system', 'icd9cm_procedure')
                    ->where('code_type', 'procedure')->where('is_active', true)->find($data['terminology_id']);
                if (! $terminology) {
                    throw ValidationException::withMessages(['terminology_id' => 'Pilih kode prosedur ICD-9-CM yang masih aktif dari hasil pencarian.']);
                }
            }

            $toothFdis = collect($data['tooth_fdis'] ?? [])
                ->when(filled($data['tooth_fdi'] ?? null), fn ($teeth) => $teeth->push($data['tooth_fdi']))
                ->unique()
                ->values();
            $dentalRegion = $data['dental_region'] ?? null;

            $surfaces = collect(explode(',', $data['surfaces'] ?? ''))
                ->map(fn (string $surface): string => strtoupper(trim($surface)))
                ->filter()->unique()->values();
            if ($surfaces->isNotEmpty() && ($toothFdis->count() !== 1
                || $surfaces->diff(array_keys(OdontogramFinding::surfaceLabels()))->isNotEmpty()
                || ($surfaces->contains('W') && $surfaces->count() > 1))) {
                throw ValidationException::withMessages(['surfaces' => 'Permukaan harus merujuk satu gigi. Catat permukaan masing-masing gigi di odontogram; seluruh gigi tidak digabung dengan permukaan tertentu.']);
            }
            $data['surfaces'] = $surfaces->isEmpty() ? null : $surfaces->sort()->implode(',');
            $toothSurfaces = $data['tooth_surfaces'] ?? [];
            foreach ($toothSurfaces as $tooth => $values) {
                if (! $toothFdis->containsStrict((string) $tooth)) {
                    throw ValidationException::withMessages(['tooth_surfaces' => 'Permukaan harus merujuk elemen tindakan yang dipilih.']);
                }
                $toothSurfaces[$tooth] = array_values(array_intersect(['M', 'O', 'D', 'V', 'L'], $values));
            }
            if ($toothSurfaces !== [] && $surfaces->isNotEmpty()) {
                throw ValidationException::withMessages(['tooth_surfaces' => 'Gunakan permukaan per elemen atau format lama, bukan keduanya.']);
            }
            ksort($toothSurfaces);

            abort_if(($toothFdis->isNotEmpty() || filled($dentalRegion)) && ! $isDental, 422, 'Lokasi gigi hanya untuk kunjungan Poli Gigi.');

            $tindakanId = null;
            $tindakanCode = null;
            $manualName = null;
            $treatmentName = $terminology?->display;
            if ($terminology !== null) {
                $publishedSop = ProcedureConsentTemplate::withTrashed()
                    ->where('code', $terminology->code)->where('release', $terminology->release)
                    ->where('clinic_type', $kunjungan->poliklinik?->jenis)->whereNotNull('published_at')
                    ->latest('published_at')->latest('id')->first();
                if ($publishedSop !== null && ! $publishedSop->trashed()) {
                    $treatmentName = $publishedSop->procedureName($terminology->display);
                }
            }
            $executionRole = $data['execution_role'] ?? ($isDental ? 'dokter' : 'perawat');
            if ($hasClinicTreatment) {
                $tindakan = Tindakan::query()->where('is_active', true)->findOrFail($data['tindakan_id']);
                if ($tindakan->kategori !== 'medis') {
                    throw ValidationException::withMessages(['tindakan_id' => 'Layanan laboratorium tidak tersedia. Pilih tindakan klinik yang aktif.']);
                }
                abort_unless($tindakan->poliklinik_id === $kunjungan->poliklinik_id, 422, 'Tindakan tidak tersedia di poliklinik kunjungan ini.');
                if ($terminology && filled($tindakan->kode_icd9) && $tindakan->kode_icd9 !== $terminology->code) {
                    throw ValidationException::withMessages(['tindakan_id' => 'Kode ICD-9-CM tindakan klinik berbeda dari prosedur yang dipilih. Pilih tindakan yang sesuai atau simpan tanpa tautan tindakan klinik.']);
                }
                if ($executionRole === 'perawat' && $tindakan->can_delegate_to_nurse === false) {
                    throw ValidationException::withMessages(['execution_role' => 'Tindakan ini hanya boleh dilaksanakan oleh dokter dan tidak dapat didelegasikan ke perawat.']);
                }
                $tindakanId = $tindakan->id;
                $tindakanCode = $tindakan->kode;
                $treatmentName = $tindakan->nama;
                if ($terminology === null && filled($tindakan->kode_icd9)) {
                    $terminology = ClinicalTerminology::query()
                        ->where('code_system', 'icd9cm_procedure')
                        ->where('code_type', 'procedure')
                        ->where('is_active', true)
                        ->where('code', $tindakan->kode_icd9)
                        ->latest('id')
                        ->first();
                }
                if ($isDental && blank($data['location_scope'] ?? null) && blank($dentalRegion) && $toothFdis->isEmpty() && in_array($tindakan->default_dental_region, DentalCatalog::REGIONS, true)) {
                    $dentalRegion = $tindakan->default_dental_region;
                }
            } elseif ($hasManualName) {
                $manualName = ClinicalAnswer::normalize(preg_replace('/\s+/u', ' ', trim($data['nama_tindakan_manual'])));
                if ($manualName === null || mb_strlen($manualName) < 3) {
                    throw ValidationException::withMessages(['nama_tindakan_manual' => 'Tuliskan tindakan yang dilakukan, minimal 3 karakter.']);
                }
            }

            if ($isDental && filled($data['location_scope'] ?? null)) {
                $scope = $data['location_scope'];
                if ($scope === 'tooth' && ($toothFdis->isEmpty() || filled($dentalRegion))) {
                    throw ValidationException::withMessages(['tooth_fdis' => 'Pilih minimal satu elemen gigi; tindakan per gigi tidak digabung dengan cakupan rahang.']);
                }
                if ($scope === 'arch' && (blank($dentalRegion) || $toothFdis->isNotEmpty())) {
                    throw ValidationException::withMessages(['dental_region' => 'Pilih cakupan rahang; jangan gabungkan dengan daftar elemen gigi.']);
                }
                if ($scope === 'general' && (filled($dentalRegion) || $toothFdis->isNotEmpty())) {
                    throw ValidationException::withMessages(['location_scope' => 'Pilih cakupan per gigi atau rahang untuk menyertakan lokasi tindakan.']);
                }
            }

            if ($isDental && $tindakanCode === 'PG-TDK-19' && ($data['location_scope'] ?? null) !== 'arch') {
                throw ValidationException::withMessages(['location_scope' => 'Pilih rahang atau kuadran sebagai cakupan Pembersihan Karang Gigi.']);
            }

            $isStandardScaling = $isDental && in_array($treatmentName, ['Pembersihan Karang Gigi RA', 'Pembersihan Karang Gigi RB'], true);
            $isScaling = $isStandardScaling || ($isDental && $tindakanCode === 'PG-TDK-19');
            if ($isStandardScaling
                && in_array($dentalRegion, ['RA', 'RB', 'RA+RB'], true)) {
                $treatmentName = 'Pembersihan Karang Gigi '.($dentalRegion === 'RA+RB' ? 'RA & RB' : $dentalRegion);
            }

            $singleToothFdi = $toothFdis->count() === 1 ? $toothFdis->first() : null;
            $storedToothFdis = $toothFdis->isNotEmpty() ? $toothFdis->all() : null;
            $codingStatus = $terminology && filled($terminology->release)
                ? 'verified'
                : ($allowDentalManual ? 'manual' : 'unresolved');

            $duplicate = $kunjungan->tindakanKunjungan()->where('tooth_fdi', $singleToothFdi);
            if ($isScaling) {
                $overlappingRegions = match ($dentalRegion) {
                    'RA' => ['RA', 'RA+RB', 'Q1', 'Q2'],
                    'RB' => ['RB', 'RA+RB', 'Q3', 'Q4'],
                    'RA+RB' => ['RA', 'RB', 'RA+RB', 'Q1', 'Q2', 'Q3', 'Q4'],
                    'Q1' => ['Q1', 'RA', 'RA+RB'],
                    'Q2' => ['Q2', 'RA', 'RA+RB'],
                    'Q3' => ['Q3', 'RB', 'RA+RB'],
                    'Q4' => ['Q4', 'RB', 'RA+RB'],
                    default => [$dentalRegion],
                };
                $duplicate->whereIn('dental_region', $overlappingRegions);
            } else {
                $duplicate->where('dental_region', $dentalRegion);
            }
            if ($isScaling) {
                $duplicate->whereIn('nama_tindakan', ['Pembersihan Karang Gigi', 'Pembersihan Karang Gigi RA', 'Pembersihan Karang Gigi RB', 'Pembersihan Karang Gigi RA & RB']);
            } elseif ($tindakanId !== null) {
                $duplicate->where('tindakan_id', $tindakanId);
            } elseif ($terminology !== null) {
                $duplicate->where('kode_icd9cm', $terminology->code);
            } else {
                $duplicate->whereRaw('LOWER(TRIM(nama_tindakan_manual)) = ?', [mb_strtolower($manualName)]);
            }
            if ($duplicate->get()->contains(fn (TindakanKunjungan $item): bool => collect($item->tooth_fdis ?? ($item->tooth_fdi ? [$item->tooth_fdi] : []))->sort()->values()->all() === $toothFdis->sort()->values()->all())) {
                throw ValidationException::withMessages(['tindakan_id' => 'Tindakan yang sama pada lokasi ini sudah tercatat. Ubah jumlah pada item yang sudah ada.']);
            }

            $kunjungan->tindakanKunjungan()->create([
                'tindakan_id' => $tindakanId,
                'nama_tindakan_manual' => $manualName,
                'execution_role' => $executionRole,
                'execution_status' => 'pending',
                'consent_review_required' => true,
                'coding_status' => $codingStatus,
                'coding_display' => $terminology?->display,
                'coding_reviewed_by' => $codingStatus === 'verified' ? $request->user()->id : null,
                'coding_reviewed_at' => $codingStatus === 'verified' ? now() : null,
                'nama_tindakan' => $treatmentName ?? $manualName,
                'kode_icd9cm' => $terminology?->code,
                'code_system' => $terminology?->code_system,
                'code_release' => $terminology?->release,
                'dokter_id' => $kunjungan->dokter_id,
                'jumlah' => $data['jumlah'],
                'tooth_fdi' => $singleToothFdi,
                'dental_region' => $dentalRegion,
                'tooth_fdis' => $storedToothFdis,
                'tooth_surfaces' => $toothSurfaces ?: null,
                'surfaces' => $toothFdis->isNotEmpty() && filled($data['surfaces'] ?? null) ? trim($data['surfaces']) : null,
                'catatan' => $data['catatan'] ?? null,
            ]);

            $message = $toothFdis->count() > 1
                ? 'Tindakan berhasil ditambahkan ke '.$toothFdis->count().' gigi.'
                : 'Tindakan berhasil ditambahkan.';

            return back()->with('success', $message);
        });
    }

    public function startDoctorProcedure(Request $request, Kunjungan $kunjungan, TindakanKunjungan $procedure, ProcedureConsentService $consent, ClinicalAuditRecorder $audit): RedirectResponse
    {
        $data = $request->validate(['consent_id' => ['required', 'integer'], 'confirmed' => ['required', 'accepted']]);

        return DB::transaction(function () use ($request, $kunjungan, $procedure, $consent, $audit, $data): RedirectResponse {
            $visit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($visit);
            $procedure = $visit->tindakanKunjungan()->whereKey($procedure->id)->lockForUpdate()->firstOrFail();
            $current = $consent->ensureCanPerform($procedure);
            if (! $consent->requiresDoctorStart($procedure, $current) || $current->id !== (int) $data['consent_id']) {
                throw ValidationException::withMessages(['procedure_consent' => 'Status persetujuan berubah. Tinjau kembali tindakan sebelum memulai.']);
            }

            if ($procedure->doctor_started_at === null || $procedure->doctor_start_consent_id !== $current->id) {
                $now = now();
                $procedure->update(['doctor_started_at' => $now, 'started_at' => $procedure->started_at ?? $now, 'doctor_start_consent_id' => $current->id]);
                $audit->record($request, 'procedure.doctor_started', $visit->pasien_id, $visit->id, [
                    'procedure_id' => $procedure->id, 'consent_id' => $current->id,
                ]);
            }

            return back()->with('success', 'Mulai tindakan dokter tercatat.');
        });
    }

    public function destroyTindakan(TindakanKunjungan $tindakanKunjungan): RedirectResponse
    {
        return DB::transaction(function () use ($tindakanKunjungan): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($tindakanKunjungan->kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($kunjungan);
            $tindakanKunjungan = $kunjungan->tindakanKunjungan()->whereKey($tindakanKunjungan->id)->lockForUpdate()->firstOrFail();
            if ($tindakanKunjungan->performed_at !== null || $tindakanKunjungan->execution_status === 'completed') {
                throw ValidationException::withMessages(['reason' => 'Tindakan sudah dilaksanakan. Catat koreksi melalui rekam medis.']);
            }
            if (app(ProcedureConsentService::class)->hasPendingSignature($tindakanKunjungan)) {
                throw ValidationException::withMessages(['reason' => 'Buka Persetujuan tindakan untuk menyelesaikan atau membatalkan sesi tanda tangan sebelum membatalkan rencana.']);
            }
            app(ClinicalAuditRecorder::class)->record(request(), 'clinical_draft.destroyTindakan', $kunjungan->pasien_id, $kunjungan->id);
            $tindakanKunjungan->cancelClinicalEntry(request(), 1);

            return back()->with('success', 'Rencana tindakan dibatalkan; catatan asli tetap tersimpan.');
        });
    }

    public function storeSurat(Request $request, Kunjungan $kunjungan, CorrespondenceService $correspondence, ClinicalNoteRecorder $noteRecorder): RedirectResponse
    {
        abort_unless($request->user()->role === 'dokter', 403, 'Finalisasi, koreksi final dan penerbitan dokumen dilakukan dokter penanggung jawab.');

        return DB::transaction(function () use ($request, $kunjungan, $correspondence, $noteRecorder): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeVisit($kunjungan);
            if ($kunjungan->pemeriksaan?->signed_at !== null) {
                abort_unless($noteRecorder->verify($kunjungan->pemeriksaan), 422, 'Keutuhan catatan pemeriksaan perlu diverifikasi sebelum surat diterbitkan.');
            }
            app(ClinicalAuditRecorder::class)->record($request, 'medical_letter.issue', $kunjungan->pasien_id, $kunjungan->id);
            $data = $request->validate([
                'request_id' => ['nullable', 'uuid'],
                'jenis' => ['required', Rule::in(MedicalLetterData::TYPES)],
                'konten' => ['nullable', 'string', 'max:10000'],
                'catatan' => ['nullable', 'string', 'max:2000'],
                'tanggal' => ['required', 'date'],
                'surat_template_id' => ['nullable', 'exists:correspondence_templates,id'],
            ]);
            if (! empty($data['request_id'])) {
                $existingLetter = $kunjungan->suratMedis()
                    ->where('jenis', $data['jenis'])
                    ->get(['id', 'document_data'])
                    ->first(fn ($letter): bool => ($letter->document_data['request_id'] ?? null) === $data['request_id']);

                if ($existingLetter) {
                    return back()->with('success', 'Surat medis sudah tercatat.');
                }
            }
            $details = app(MedicalLetterData::class)->validate($request);

            $template = filled($data['surat_template_id'] ?? null)
                ? CorrespondenceTemplate::query()->where('is_active', true)->lockForUpdate()->findOrFail($data['surat_template_id'])
                : null;
            if ($template && $template->jenis !== $data['jenis']) {
                throw ValidationException::withMessages(['surat_template_id' => 'Template tidak sesuai dengan jenis surat.']);
            }

            $kunjungan->loadMissing(['pasien', 'dokter']);
            $date = Carbon::parse($data['tanggal']);
            $template ??= $correspondence->defaultTemplate($data['jenis']);
            $number = $correspondence->nextNumber($template, $date);
            $snapshot = app(MedicalLetterData::class)->snapshot($kunjungan, $kunjungan->dokter, $date);
            $content = filled($data['konten'] ?? null) ? $data['konten'] : $template?->isi;
            if ($content !== null) {
                $content = $correspondence->renderText($content, [
                    '[anamnesis]' => $snapshot['clinical']['anamnesis'] ?? '',
                    '[diagnosis]' => implode('; ', $snapshot['clinical']['diagnoses']),
                    '[terapi]' => $snapshot['clinical']['therapy'],
                    '[nomor]' => (string) ($number ?? ''),
                    '[pasien]' => $kunjungan->pasien->nama,
                    '[no_rm]' => $kunjungan->pasien->no_rm,
                    '[dokter]' => $kunjungan->dokter?->nama ?? 'Dokter klinik',
                    '[poli]' => $kunjungan->poliklinik?->nama ?? '',
                    '[tanggal]' => $date->locale('id')->isoFormat('D MMMM Y'),
                ]);
            }

            $letter = $kunjungan->suratMedis()->create([
                'dokter_id' => $kunjungan->dokter_id,
                'surat_template_id' => $template?->id,
                'jenis' => $data['jenis'],
                'konten' => $content,
                'nomor_surat' => $number,
                'tanggal' => $date,
                'document_data' => $snapshot + ['details' => $details] + (! empty($data['request_id']) ? ['request_id' => $data['request_id']] : []),
            ]);
            app(MedicalDocumentVerificationService::class)->issue($letter, $request->user());

            return back()->with('success', 'Surat medis berhasil dibuat.');
        }, attempts: 5);
    }

    public function storeRujukan(Request $request, Kunjungan $kunjungan, CorrespondenceService $correspondence): RedirectResponse
    {
        abort_unless($request->user()->role === 'dokter', 403, 'Finalisasi, koreksi final dan penerbitan dokumen dilakukan dokter penanggung jawab.');

        return DB::transaction(function () use ($request, $kunjungan, $correspondence): RedirectResponse {
            $kunjungan = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeVisit($kunjungan);
            if ($kunjungan->pemeriksaan?->signed_at) {
                app(VisitSchedulingService::class)->ensureServiceDate($kunjungan);
                abort_if($kunjungan->status === 'batal', 422, 'Kunjungan dibatalkan.');
                abort_unless(app(ClinicalNoteRecorder::class)->verify($kunjungan->pemeriksaan), 422, 'Keutuhan catatan pemeriksaan perlu diverifikasi sebelum rujukan diterbitkan.');
            } else {
                $this->authorizeMutableVisit($kunjungan);
            }
            app(ClinicalAuditRecorder::class)->record($request, 'internal_referral.issue', $kunjungan->pasien_id, $kunjungan->id);
            $data = $request->validate([
                'ke_poli_id' => ['required', 'integer', Rule::exists('poliklinik', 'id')->where('is_active', true)->whereIn('jenis', ['umum', 'gigi'])->whereNull('deleted_at')],
                'catatan' => ['nullable', 'string', 'max:5000'],
                'konten_surat' => ['nullable', 'string', 'max:10000'],
                'surat_template_id' => ['nullable', 'exists:correspondence_templates,id'],
            ]);

            $targetClinic = Poliklinik::registrable()->findOrFail($data['ke_poli_id']);
            if ($targetClinic->id === $kunjungan->poliklinik_id) {
                throw ValidationException::withMessages(['ke_poli_id' => 'Poliklinik tujuan harus berbeda dengan poli asal.']);
            }
            $openReferral = $kunjungan->rujukanInternal()->where('ke_poli_id', $targetClinic->id)
                ->where('status', 'menunggu')->whereDoesntHave('kunjunganTujuan', fn ($query) => $query->where('status', 'selesai'))->exists();
            if ($openReferral) {
                throw ValidationException::withMessages(['ke_poli_id' => 'Rujukan ke poli ini masih aktif. Gunakan rujukan yang sudah diterbitkan.']);
            }

            $template = filled($data['surat_template_id'] ?? null)
                ? CorrespondenceTemplate::query()->where('is_active', true)->lockForUpdate()->findOrFail($data['surat_template_id'])
                : null;
            if ($template && $template->jenis !== 'rujukan_internal') {
                throw ValidationException::withMessages(['surat_template_id' => 'Pilih template rujukan internal.']);
            }

            $kunjungan->loadMissing(['pasien', 'dokter', 'poliklinik', 'layananPoli:id,kode,nama', 'pemeriksaan']);
            $date = now();
            $template ??= $correspondence->defaultTemplate('rujukan_internal');
            $number = $correspondence->nextNumber($template, $date);
            $snapshot = app(MedicalLetterData::class)->snapshot($kunjungan, $kunjungan->dokter, $date);
            $content = filled($data['konten_surat'] ?? null) ? $data['konten_surat'] : $template?->isi;
            if ($content !== null) {
                $content = $correspondence->renderText($content, [
                    '[anamnesis]' => $snapshot['clinical']['anamnesis'] ?? '',
                    '[diagnosis]' => implode('; ', $snapshot['clinical']['diagnoses']),
                    '[terapi]' => $snapshot['clinical']['therapy'],
                    '[nomor]' => (string) ($number ?? ''),
                    '[pasien]' => $kunjungan->pasien->nama,
                    '[no_rm]' => $kunjungan->pasien->no_rm,
                    '[dokter]' => $kunjungan->dokter?->nama ?? 'Dokter klinik',
                    '[poli]' => $kunjungan->poliklinik->nama,
                    '[poli_tujuan]' => $targetClinic->nama,
                    '[tanggal]' => $date->locale('id')->isoFormat('D MMMM Y'),
                ]);
            }

            $kunjungan->rujukanInternal()->create([
                'dari_poli_id' => $kunjungan->poliklinik_id,
                'ke_poli_id' => $targetClinic->id,
                'surat_template_id' => $template?->id,
                'nomor_surat' => $number,
                'konten_surat' => $content,
                'document_data' => $snapshot + ['fromClinic' => $kunjungan->poliklinik->nama, 'toClinic' => $targetClinic->nama],
                'catatan' => $data['catatan'] ?? null,
                'status' => 'menunggu',
            ]);

            return back()->with('success', 'Rujukan internal berhasil dibuat.');
        }, attempts: 5);
    }

    public function selesai(Request $request, Kunjungan $kunjungan, ClinicalNoteRecorder $noteRecorder, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        abort_unless($request->user()->role === 'dokter', 403, 'Finalisasi, koreksi final dan penerbitan dokumen dilakukan dokter penanggung jawab.');
        $usesPin = $request->user()?->supportsSigningPin() && ($request->user()?->hasSigningPin() || $request->user()?->must_setup_signing_pin);
        $verification = app(ClinicalSigningVerification::class);
        $alreadyVerified = $verification->isVerified($request, $kunjungan);
        $request->validate([
            'signature_password' => [Rule::requiredIf(! $alreadyVerified), 'nullable', new ClinicalSigningCredential('Kata sandi akun tidak sesuai; pemeriksaan belum ditandatangani.')],
        ], [
            'signature_password.required' => $usesPin
                ? 'Masukkan PIN pengesahan klinis pribadi Anda untuk menandatangani pemeriksaan.'
                : 'Masukkan kata sandi akun Anda untuk menandatangani pemeriksaan.',
        ]);
        if (filled($request->input('signature_password'))) {
            $verification->remember($request, $kunjungan);
        }

        $request->validate([
            'review_final_plan' => ['required', 'accepted'],
            'nursing_clarification' => ['nullable', 'string', 'max:3000'],
        ], [
            'review_final_plan.required' => 'Konfirmasi diagnosis banding, edukasi, dan tindak lanjut sebelum menandatangani.',
            'review_final_plan.accepted' => 'Konfirmasi diagnosis banding, edukasi, dan tindak lanjut sebelum menandatangani.',
        ]);

        $nextStatus = DB::transaction(function () use ($request, $kunjungan, $noteRecorder, $auditRecorder): string {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($lockedVisit);
            $assistedWrite = app(AdminClinicalAssistance::class)->latestWrite($lockedVisit);
            app(ProcedureConsentService::class)->ensureNoPendingSignature($lockedVisit);
            if ($assistedWrite) {
                $request->validate([
                    'review_admin_assistance' => ['required', 'accepted'],
                    'assistance_review_id' => ['required', 'integer', Rule::in([$assistedWrite->id])],
                ], [
                    'review_admin_assistance.required' => 'Tinjau dan konfirmasi draf bantuan admin sebelum menandatangani.',
                    'review_admin_assistance.accepted' => 'Tinjau dan konfirmasi draf bantuan admin sebelum menandatangani.',
                    'assistance_review_id.in' => 'Draf bantuan admin telah berubah. Muat ulang halaman dan tinjau kembali.',
                ]);
            }
            $examination = $lockedVisit->pemeriksaan()->lockForUpdate()->first();
            abort_unless($examination, 422, 'Simpan hasil pemeriksaan sebelum menyelesaikan kunjungan.');
            if ($examination->dental_finding_draft !== null) {
                throw ValidationException::withMessages(['dental_findings' => 'Simpan atau batalkan draf temuan odontogram sebelum menandatangani.']);
            }
            if ($assistedWrite) {
                $request->validate(['assistance_review_hash' => ['required', 'string', Rule::in([app(AdminClinicalAssistance::class)->draftHash($lockedVisit, $examination)])]], ['assistance_review_hash.in' => 'Isi draf telah berubah. Muat ulang halaman dan tinjau kembali.']);
            }
            abort_unless(ClinicalAnswer::normalize($examination->anamnesis) !== null, 422, 'Anamnesis wajib diisi sebelum finalisasi.');
            $hasPhysicalFinding = ClinicalAnswer::normalize($examination->pemeriksaan_fisik) !== null
                || filled($examination->pemeriksaan_fisik_terstruktur)
                || BodyMapPayload::hasContent($examination->body_map)
                || ClinicalAnswer::normalize($examination->pemeriksaan_ekstraoral) !== null
                || $lockedVisit->odontogramFindings()->exists();
            $nonPhysical = ClinicalExaminationScope::validate($examination->clinical_assessment, $hasPhysicalFinding, $examination->catatan, $examination->edukasi);
            abort_unless($hasPhysicalFinding || $nonPhysical, 422, 'Catat setidaknya satu temuan pemeriksaan fisik sebelum finalisasi.');
            abort_unless($examination->diagnosa()->where('jenis', 'utama')->count() === 1, 422, 'Pastikan tepat satu diagnosis utama sebelum finalisasi.');
            app(ClinicalCodingService::class)->finalize($request, $lockedVisit, $examination);
            if ($lockedVisit->poliklinik?->jenis === 'gigi') {
                $screening = $lockedVisit->screening;
                $workflow = ClinicalWorkflowSettings::current();
                $followUpInput = $request->validate([
                    'dental_follow_up' => ['nullable', Rule::in(array_keys(DentalCatalog::FOLLOW_UP_OPTIONS))],
                    'dental_follow_up_notes' => ['nullable', 'string', 'max:2000'],
                ]);
                if (filled($followUpInput['dental_follow_up'] ?? null) || array_key_exists('dental_follow_up_notes', $followUpInput)) {
                    $nextFollowUp = $followUpInput['dental_follow_up'] ?? $examination->dental_follow_up;
                    $this->saveExaminationDraft($lockedVisit, [
                        'dental_follow_up' => $nextFollowUp,
                        'dental_follow_up_notes' => array_key_exists('dental_follow_up_notes', $followUpInput)
                            ? ClinicalAnswer::normalize($followUpInput['dental_follow_up_notes'])
                            : $examination->dental_follow_up_notes,
                        'disposisi' => $nextFollowUp === 'rujuk_foto' ? 'rujukan' : ($nextFollowUp ? 'pulang' : $examination->disposisi),
                        'kontrol_berikutnya' => $nextFollowUp === 'kontrol' ? $examination->kontrol_berikutnya : null,
                    ]);
                    $examination->refresh();
                }
                if ($examination->dental_follow_up === 'rujuk_foto' && blank($examination->dental_follow_up_notes)) {
                    throw ValidationException::withMessages(['dental_follow_up_notes' => 'Catat jenis foto dan tujuan rujukan sebelum menyelesaikan pemeriksaan.']);
                }
                if ($examination->dental_follow_up === 'kontrol' && ! $examination->kontrol_berikutnya && blank($examination->dental_follow_up_notes)) {
                    throw ValidationException::withMessages(['dental_follow_up_notes' => 'Catat rencana kontrol atau pilih tanggal kontrol.']);
                }

                $dentalScope = $nonPhysical ? [] : $request->validate([
                    'dental_scope' => ['nullable', Rule::in(['follow_up', 'emergency', 'single_focus', 'special_condition'])],
                    'dental_scope_reason' => ['exclude_without:dental_scope', 'required', 'string', 'max:2000'],
                    'dental_focus' => ['exclude_without:dental_scope', 'required', 'string', 'max:2000'],
                    'dental_follow_up_plan' => ['exclude_without:dental_scope', 'required', 'string', 'max:2000'],
                    'dental_prior_chart' => [Rule::excludeIf($request->input('dental_scope') !== 'follow_up'), 'required', 'string', 'max:1000'],
                ]);
                $escalation = null;
                if ($screening?->dental_vitals_unmeasurable || $screening?->prioritas_layanan === 'darurat') {
                    $escalation = $request->validate([
                        'dental_escalation_decision' => ['required', Rule::in(['deferred', 'stabilized', 'referred', 'reassessed'])],
                        'dental_escalation_note' => ['required', 'string', 'max:2000'],
                    ]);
                }
                if (filled($dentalScope['dental_scope'] ?? null)) {
                    if (blank($examination->riwayat_penyakit_sekarang) || ! $examination->diagnosa()
                        ->where('jenis', 'utama')->whereNotNull('kode_icd10')->whereIn('code_system', ['icd10_who', 'icd10_cm'])->exists()
                        || $lockedVisit->tindakanKunjungan()->where('execution_role', 'dokter')->where(fn ($query) => $query
                            ->whereNull('kode_icd9cm')->orWhere('kode_icd9cm', ''))->exists()) {
                        throw ValidationException::withMessages(['dental_scope' => 'Simpan RPS, diagnosis utama ICD-10, dan kode ICD-9-CM untuk tindakan dokter yang dilakukan sebelum menandatangani pemeriksaan terbatas.']);
                    }
                }
                $request->validate(['review_dental_assessment' => ['required', 'accepted']], ['review_dental_assessment.required' => 'Konfirmasi asesmen dokter gigi sebelum menandatangani.', 'review_dental_assessment.accepted' => 'Konfirmasi asesmen dokter gigi sebelum menandatangani.']);
                if ($request->has('screening_revision')) {
                    $request->validate([
                        'screening_revision' => ['required', 'string', Rule::in([$lockedVisit->screening?->revisionToken()])],
                    ], ['screening_revision.in' => 'Pengkajian perawat berubah. Muat ulang dan tinjau sebelum menandatangani.']);
                }
                $dentalFindings = $lockedVisit->odontogramFindings()->get();
                foreach ($examination->diagnosa()->whereNotNull('tooth_fdi')->whereNotNull('source_finding_code')->get() as $diagnosis) {
                    $source = $dentalFindings->where('tooth_fdi', $diagnosis->tooth_fdi);
                    $specificSurfaces = array_diff($diagnosis->surfaces ?? [], ['W']);
                    if ($source->isEmpty() || array_diff($specificSurfaces, $source->pluck('surface')->all()) !== []
                        || ! $source->contains(fn (OdontogramFinding $finding): bool => DentalAssessment::matchesDiagnosisSource($finding->toArray(), $diagnosis->source_finding_code))) {
                        throw ValidationException::withMessages(['dental_diagnoses' => 'Temuan asal diagnosis gigi '.$diagnosis->tooth_fdi.' sudah berubah. Tinjau pemeriksaan dan susun ulang diagnosis yang terkait.']);
                    }
                }
                if ((bool) ($workflow['gigi_caries_details_required'] ?? false)) {
                    foreach ($dentalFindings as $finding) {
                        $missing = DentalAssessment::missingCariesDetails($finding->toArray());
                        if ($missing !== []) {
                            throw ValidationException::withMessages(['dental_findings' => 'Gigi '.$finding->tooth_fdi.': lengkapi '.implode(', ', $missing).'.']);
                        }
                    }
                }
            }

            if ($lockedVisit->poliklinik?->jenis === 'umum' && ! $lockedVisit->isDirectMedicine()) {
                if ($examination->disposisi === null) {
                    $examination->forceFill(['disposisi' => 'pulang'])->save();
                }
                foreach ($examination->diagnosa()->whereNotNull('source_body_finding_id')->get() as $diagnosis) {
                    if (! GeneralFindingSource::matches($examination->body_map, $diagnosis->source_body_finding_id, $diagnosis->source_body_finding_hash)) {
                        throw ValidationException::withMessages(['general_diagnoses' => 'Temuan asal diagnosis Poli Umum sudah berubah. Tinjau pemeriksaan, lalu susun ulang diagnosis yang terkait.']);
                    }
                }
                $request->validate([
                    'review_nursing_assessment' => ['required', 'accepted'],
                    'screening_revision' => ['required', 'string', Rule::in([$lockedVisit->screening?->revisionToken()])],
                ], ['review_nursing_assessment.required' => 'Verifikasi pengkajian perawat sebelum menandatangani.', 'review_nursing_assessment.accepted' => 'Verifikasi pengkajian perawat sebelum menandatangani.', 'screening_revision.in' => 'Pengkajian perawat berubah. Muat ulang dan tinjau sebelum menandatangani.']);
                if (($lockedVisit->screening?->vitals_unmeasurable || $lockedVisit->screening?->prioritas_layanan === 'darurat')
                    && ClinicalAnswer::normalize($examination->catatan) === null
                    && ClinicalAnswer::normalize($request->input('nursing_clarification')) === null) {
                    throw ValidationException::withMessages(['catatan' => 'Catat penilaian ulang dan tindak lanjut pada Rencana / catatan dokter sebelum menandatangani.']);
                }
            }

            $allProcedures = $lockedVisit->tindakanKunjungan()->with('tindakan.bhp.obat')->orderBy('id')->lockForUpdate()->get();
            $consentService = app(ProcedureConsentService::class);
            foreach ($allProcedures as $procedure) {
                $decision = $consentService->ensureCanPerform($procedure);
                if ($consentService->requiresDoctorStart($procedure, $decision)
                    && ($procedure->doctor_started_at === null || $procedure->doctor_start_consent_id !== $decision->id)) {
                    throw ValidationException::withMessages(['procedure_start' => 'Catat mulai tindakan '.$consentService->plan($procedure)['name'].' sebelum menandatangani pemeriksaan.']);
                }
            }
            $procedures = $allProcedures->where('execution_role', 'dokter');
            if ($procedures->isNotEmpty()) {
                $request->validate(['review_performed_procedures' => ['required', 'accepted']], [
                    'review_performed_procedures.required' => 'Konfirmasi bahwa seluruh tindakan dokter yang dicatat benar-benar telah dilakukan.',
                    'review_performed_procedures.accepted' => 'Konfirmasi bahwa seluruh tindakan dokter yang dicatat benar-benar telah dilakukan.',
                ]);
            }
            $proceduresToComplete = $procedures->filter(fn (TindakanKunjungan $procedure): bool => $procedure->performed_at === null && $procedure->execution_status !== 'completed');
            $supplyIds = $proceduresToComplete->flatMap(fn (TindakanKunjungan $procedure) => $procedure->tindakan?->bhp->pluck('obat_id') ?? collect())->unique()->sort()->values();
            Obat::whereIn('id', $supplyIds)->orderBy('id')->lockForUpdate()->get();
            foreach ($proceduresToComplete as $procedure) {
                app(VisitCareWorkflow::class)->consumeSupplies($procedure, $lockedVisit, $request->user());
                $now = now();
                $procedure->update([
                    'execution_status' => 'completed',
                    'performed_by' => $request->user()->id,
                    'performed_by_nakes_id' => $lockedVisit->dokter_id,
                    'started_at' => $procedure->started_at ?? $procedure->doctor_started_at ?? $now,
                    'performed_at' => $now,
                    'execution_result' => $procedure->catatan,
                ]);
            }

            $lockedVisit->unsetRelation('tindakanKunjungan');
            if ($lockedVisit->perawatAssignments()->exists() || $request->has('nurse_assignment_revision')) {
                $request->validate([
                    'nurse_assignment_revision' => ['required', 'string', Rule::in([app(VisitNurseAssignments::class)->revision($lockedVisit)])],
                ], ['nurse_assignment_revision.in' => 'Penugasan perawat berubah. Muat ulang sebelum menandatangani.']);
            }
            $payload = $noteRecorder->snapshot($lockedVisit, $examination);
            $payload['nursing_review'] = [
                'reviewed_by' => $request->user()->id, 'reviewed_at' => now()->toIso8601String(),
                'received_by' => $request->user()->id, 'received_at' => now()->toIso8601String(),
                'status' => 'verified',
                'screening_revision' => $lockedVisit->screening?->revisionToken(),
                'screening' => $lockedVisit->screening?->attributesToArray(),
                'handover' => $lockedVisit->screening?->handoverSummary() ?? [],
                'clarification' => ClinicalAnswer::normalize($request->input('nursing_clarification'))
                    ?? (($lockedVisit->screening?->vitals_unmeasurable || $lockedVisit->screening?->prioritas_layanan === 'darurat') ? ClinicalAnswer::normalize($examination->catatan) : null),
            ];
            $payload['performed_procedures_review'] = $procedures->isNotEmpty() ? ['reviewed_by' => $request->user()->id, 'reviewed_at' => now()->toIso8601String(), 'procedure_ids' => $procedures->modelKeys()] : null;
            $payload['final_plan_review'] = ['reviewed_by' => $request->user()->id, 'reviewed_at' => now()->toIso8601String(), 'next_control_required' => $examination->kontrol_berikutnya !== null];
            if ($lockedVisit->poliklinik?->jenis === 'gigi') {
                $screening = $lockedVisit->screening;
                $payload['dental_review'] = [
                    'reviewed_by' => $request->user()->id,
                    'reviewed_at' => now()->toIso8601String(),
                    'scope' => $dentalScope,
                    'escalation' => $escalation,
                    'screening_id' => $screening?->id,
                    'submitted_at' => $screening?->submitted_at?->toIso8601String(),
                    'nurse_observation' => $screening?->dentalObservationSummary() ?? [],
                    'handover' => $screening?->handoverSummary() ?? [],
                ];
            }
            $finalVersion = $noteRecorder->recordFinal($examination, $payload, $request->user()->id);
            $examination->update([
                'status' => 'selesai',
                'signed_by_user_id' => $request->user()->id,
                'signed_at' => now(),
                'signature_path_snapshot' => $request->user()->signature_path,
            ]);
            $prescription = $lockedVisit->resep;
            if ($prescription && $prescription->clinic_snapshot === null) {
                $prescription->update(['clinic_snapshot' => app(ClinicDocumentProfile::class)->data()]);
            }
            $this->allergies->remember($lockedVisit, $examination->riwayat_alergi);

            // Refresh internal referral snapshots with finalized clinical diagnosis and therapy
            foreach ($lockedVisit->rujukanInternal()->with(['dariPoli', 'kePoli'])->get() as $referral) {
                $refSnapshot = app(MedicalLetterData::class)->snapshot($lockedVisit->fresh(), $lockedVisit->dokter, $referral->created_at ?? now());
                $referral->update([
                    'document_data' => $refSnapshot + [
                        'fromClinic' => $referral->dariPoli?->nama ?? $lockedVisit->poliklinik?->nama,
                        'toClinic' => $referral->kePoli?->nama,
                    ],
                ]);
            }

            app(VisitCareWorkflow::class)->advance($lockedVisit);

            if ($assistedWrite) {
                $auditRecorder->record($request, 'admin_assistance.reviewed', $lockedVisit->pasien_id, $lockedVisit->id, [
                    'last_admin_write_id' => $assistedWrite->id,
                    'operator_id' => $assistedWrite->actor_id,
                    'clinical_note_version_id' => $finalVersion->id,
                    'content_hash' => $finalVersion->content_hash,
                ]);
            }
            $auditRecorder->record($request, 'clinical_examination.finalize', $lockedVisit->pasien_id, $lockedVisit->id);

            return $lockedVisit->status;
        });

        $verification->forget($request);

        $message = match ($nextStatus) {
            'tindakan' => 'Pemeriksaan selesai. Pasien diteruskan ke perawat untuk tindakan.',
            'farmasi' => 'Pemeriksaan selesai. Pasien diteruskan ke farmasi untuk resep klinik.',
            'selesai' => 'Pemeriksaan selesai. Kunjungan pasien telah selesai.',
            default => 'Pemeriksaan selesai. Status kunjungan telah diperbarui.',
        };

        return redirect()->route('pelayanan.pemeriksaan.index')->with('success', $message);
    }

    public function addendum(Request $request, Kunjungan $kunjungan, ClinicalNoteRecorder $noteRecorder, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        abort_unless($request->user()->role === 'dokter', 403, 'Finalisasi, koreksi final dan penerbitan dokumen dilakukan dokter penanggung jawab.');
        $this->authorizeVisit($kunjungan);
        $isGeneralClinic = $kunjungan->poliklinik?->jenis === 'umum';
        $isDentalClinic = $kunjungan->poliklinik?->jenis === 'gigi';
        $data = $request->validate([
            'reason' => ['required', 'string', 'min:1', 'max:2000'],
            'anamnesis' => ['sometimes', 'nullable', 'string'],
            ...$this->generalExaminationRules($isGeneralClinic),
            'keluhan_lokal' => ['sometimes', Rule::excludeIf(! $isGeneralClinic), 'nullable', 'string', 'max:10000'],
            'riwayat_penyakit_sekarang' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'riwayat_penyakit_dahulu' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'riwayat_penyakit_keluarga' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'riwayat_obat' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'riwayat_perawatan_gigi' => ['sometimes', Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'kebiasaan_gigi' => ['sometimes', Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'riwayat_alergi' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'pemeriksaan_fisik' => ['sometimes', 'nullable', 'string'],
            ...ClinicalWorkflowSettings::doctorAssessmentRules($isGeneralClinic, $isDentalClinic),
            'ringkasan_odontogram' => ['sometimes', Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'pemeriksaan_fisik_terstruktur' => ['sometimes', Rule::excludeIf(! $isGeneralClinic), 'nullable', 'array'],
            'pemeriksaan_fisik_terstruktur.*' => ['nullable', 'string', 'max:3000'],
            'body_map' => ['sometimes', Rule::excludeIf(! $isGeneralClinic), 'nullable', new BodyMapPayload],
            'pemeriksaan_ekstraoral' => ['sometimes', Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'td_sistole_ulang' => ['sometimes', 'nullable', 'integer', 'between:50,300'],
            'td_diastole_ulang' => ['sometimes', 'nullable', 'integer', 'between:30,200'],
            'nadi_ulang' => ['sometimes', 'nullable', 'integer', 'between:30,250'],
            'suhu_ulang' => ['sometimes', 'nullable', 'numeric', 'between:32,43'],
            'diagnosis_banding' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'catatan' => ['sometimes', 'nullable', 'string'],
            'edukasi' => ['sometimes', 'nullable', 'string'],
            'non_farmakologis' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'kontrol_berikutnya' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'dental_follow_up' => ['sometimes', Rule::excludeIf(! $isDentalClinic), 'nullable', Rule::in(array_keys(DentalCatalog::FOLLOW_UP_OPTIONS))],
            'dental_follow_up_notes' => ['sometimes', Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:2000'],
        ]);
        $fields = array_intersect_key($data, array_flip([
            'supporting_exams', 'review_of_systems', 'clinical_assessment', 'riwayat_sosial', 'kondisi_akhir', 'disposisi',
            'riwayat_obat', 'riwayat_perawatan_gigi', 'kebiasaan_gigi',
            'anamnesis', 'keluhan_lokal', 'riwayat_penyakit_sekarang', 'riwayat_penyakit_dahulu',
            'riwayat_penyakit_keluarga', 'riwayat_alergi', 'pemeriksaan_fisik',
            'pemeriksaan_fisik_terstruktur', 'pemeriksaan_ekstraoral', 'ringkasan_odontogram', 'body_map',
            'td_sistole_ulang', 'td_diastole_ulang', 'nadi_ulang', 'suhu_ulang',
            'diagnosis_banding', 'catatan', 'edukasi', 'non_farmakologis', 'kontrol_berikutnya', 'dental_follow_up', 'dental_follow_up_notes',
        ]));
        if ($fields === []) {
            throw ValidationException::withMessages(['reason' => 'Isi setidaknya satu bagian catatan yang dikoreksi.']);
        }
        if (mb_strlen(trim($data['reason'])) < 1) {
            throw ValidationException::withMessages(['reason' => 'Alasan koreksi wajib diisi.']);
        }

        DB::transaction(function () use ($request, $kunjungan, $noteRecorder, $auditRecorder, $data, $fields, $isDentalClinic): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeVisit($lockedVisit);
            abort_unless(in_array($lockedVisit->status, Kunjungan::POST_EXAMINATION_STATUSES, true), 422, 'Kunjungan tidak dalam status yang dapat dikoreksi.');
            $examination = $lockedVisit->pemeriksaan()->lockForUpdate()->first();
            abort_unless($examination?->signed_at, 422, 'Catatan lama belum difinalisasi dengan versi yang dapat dikoreksi.');
            abort_unless($noteRecorder->verify($examination), 422, 'Integritas riwayat catatan tidak valid; koreksi dihentikan.');
            $isLateAddendum = $examination->signed_at->copy()->addHours(48)->isPast();
            if ($isLateAddendum && ! $request->boolean('late_correction_acknowledged')) {
                throw ValidationException::withMessages([
                    'late_correction_acknowledged' => 'Koreksi melewati batas 2x24 jam sejak finalisasi (PMK No. 24 Tahun 2022 Pasal 37). Konfirmasi tata kelola koreksi terlambat sebelum menyimpan addendum.',
                ]);
            }
            $latestVersion = $examination->clinicalNoteVersions()->latest('version')->firstOrFail();
            $payload = $latestVersion->payload;

            foreach ($fields as $field => $value) {
                $normalized = is_string($value) ? ClinicalAnswer::normalize($value) : $value;
                if ($field === 'pemeriksaan_fisik_terstruktur' && is_array($normalized)) {
                    $normalized = collect($normalized)
                        ->map(fn (mixed $entry): ?string => filled($entry) ? trim((string) $entry) : null)
                        ->filter(fn (?string $entry): bool => $entry !== null)
                        ->all();
                }
                if ($field === 'anamnesis' && blank($normalized)) {
                    throw ValidationException::withMessages([$field => 'Bagian klinis utama tidak boleh dikosongkan.']);
                }

                if ($field === 'body_map' && is_array($normalized)) {
                    $normalized = BodyMapPayload::hasContent($normalized) ? BodyMapPayload::normalize($normalized) : null;
                }
                if ($field === 'clinical_assessment' && is_array($normalized)) {
                    $existingAssessment = is_array($payload['clinical_assessment'] ?? null) ? $payload['clinical_assessment'] : [];
                    $normalized = ClinicalWorkflowSettings::normalizeDoctorAssessment(array_merge($existingAssessment, $normalized));
                }
                $payload[$field] = blank($normalized) ? null : $normalized;
            }

            $dentalFollowUpChanged = $isDentalClinic && (
                (array_key_exists('dental_follow_up', $fields) && ($payload['dental_follow_up'] ?? null) !== ($latestVersion->payload['dental_follow_up'] ?? null))
                || (array_key_exists('dental_follow_up_notes', $fields) && ($payload['dental_follow_up_notes'] ?? null) !== ($latestVersion->payload['dental_follow_up_notes'] ?? null))
            );
            $dentalObjectiveChanged = $isDentalClinic
                && array_key_exists('pemeriksaan_fisik', $fields)
                && ($payload['pemeriksaan_fisik'] ?? null) !== ($latestVersion->payload['pemeriksaan_fisik'] ?? null);

            if ($dentalObjectiveChanged) {
                $payload['pemeriksaan_ekstraoral'] = null;
            }

            if ($dentalFollowUpChanged) {
                $followUp = $payload['dental_follow_up'] ?? null;
                $followUpNotes = ClinicalAnswer::normalize($payload['dental_follow_up_notes'] ?? null);
                $followUpDate = $payload['kontrol_berikutnya'] ?? null;

                if ($followUp === 'rujuk_foto' && blank($followUpNotes)) {
                    throw ValidationException::withMessages(['dental_follow_up_notes' => 'Catat jenis foto dan tujuan rujukan sebelum menyimpan addendum.']);
                }
                if ($followUp === 'kontrol' && blank($followUpDate) && blank($followUpNotes)) {
                    throw ValidationException::withMessages(['dental_follow_up_notes' => 'Catat rencana kontrol atau pilih tanggal kontrol.']);
                }
                if ($followUp !== 'kontrol') {
                    $payload['kontrol_berikutnya'] = null;
                }
                $payload['disposisi'] = $followUp === 'rujuk_foto' ? 'rujukan' : 'pulang';
            }

            $hasPhysicalFinding = ClinicalAnswer::normalize($payload['pemeriksaan_fisik'] ?? null) !== null
                || filled($payload['pemeriksaan_fisik_terstruktur'] ?? null)
                || BodyMapPayload::hasContent($payload['body_map'] ?? null)
                || ClinicalAnswer::normalize($payload['pemeriksaan_ekstraoral'] ?? null) !== null
                || ! empty($payload['odontogram']);
            $nonPhysical = ClinicalExaminationScope::validate($payload['clinical_assessment'] ?? null, $hasPhysicalFinding, $payload['catatan'] ?? null, $payload['edukasi'] ?? null);
            if (! $nonPhysical && $lockedVisit->poliklinik?->jenis === 'gigi' && (array_key_exists('pemeriksaan_fisik', $fields) || array_key_exists('pemeriksaan_ekstraoral', $fields))) {
                if (ClinicalAnswer::normalize($payload['pemeriksaan_fisik'] ?? null) === null && ClinicalAnswer::normalize($payload['pemeriksaan_ekstraoral'] ?? null) === null) {
                    throw ValidationException::withMessages(['pemeriksaan_fisik' => 'Catatan objektif dokter tidak boleh dikosongkan melalui addendum.']);
                }
            }
            if (! $hasPhysicalFinding && ! $nonPhysical) {
                throw ValidationException::withMessages(['pemeriksaan_fisik' => 'Catat setidaknya satu temuan pemeriksaan fisik.']);
            }

            if ($payload === $latestVersion->payload) {
                throw ValidationException::withMessages(['reason' => 'Tidak ada perubahan catatan untuk dibuatkan addendum.']);
            }

            if (array_key_exists('kontrol_berikutnya', $fields) || array_key_exists('catatan', $fields) || array_key_exists('dental_follow_up', $fields)) {
                app(VisitSchedulingService::class)->syncFollowUp(
                    $lockedVisit, $payload['kontrol_berikutnya'] ?? null, $payload['catatan'] ?? null, $latestVersion->payload['kontrol_berikutnya'] ?? null,
                );
            }
            if ($dentalFollowUpChanged || array_key_exists('kontrol_berikutnya', $fields) || array_key_exists('disposisi', $fields)) {
                $examination->forceFill([
                    'dental_follow_up' => $payload['dental_follow_up'] ?? $examination->dental_follow_up,
                    'dental_follow_up_notes' => $payload['dental_follow_up_notes'] ?? $examination->dental_follow_up_notes,
                    'kontrol_berikutnya' => $payload['kontrol_berikutnya'] ?? null,
                    'disposisi' => $payload['disposisi'] ?? $examination->disposisi,
                ])->save();
            }
            $noteRecorder->recordAddendum($examination, $payload, $request->user()->id, trim($data['reason']));
            if (array_key_exists('riwayat_alergi', $fields)) {
                $this->allergies->remember($lockedVisit, $payload['riwayat_alergi']);
            }
            $auditRecorder->record($request, $isLateAddendum ? 'clinical_examination.late_addendum_48h' : 'clinical_examination.addendum', $lockedVisit->pasien_id, $lockedVisit->id);
        });

        return back()->with('success', 'Addendum tersimpan tanpa mengubah catatan final sebelumnya.');
    }

    public function storeSoundTeeth(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeMutableVisit($kunjungan);
        $data = $request->validate([
            'teeth' => ['required', 'array', 'min:1', 'max:52'],
            'teeth.*' => ['required', 'string', 'distinct', Rule::in(OdontogramFinding::toothCodes())],
            'confirmed' => ['required', 'accepted'],
            'mixed_dentition_verified' => ['sometimes', 'boolean'],
        ]);
        DB::transaction(function () use ($request, $kunjungan, $auditRecorder, $data): void {
            $visit = Kunjungan::with('pasien')->whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($visit);
            abort_unless($visit->poliklinik?->jenis === 'gigi', 422);
            if ($visit->pasien?->umur !== null && $visit->pasien->umur < 14 && ! $request->boolean('mixed_dentition_verified')) {
                throw ValidationException::withMessages([
                    'mixed_dentition_verified' => 'Pasien berusia di bawah 14 tahun (fase gigi bercampur). Konfirmasi bahwa gigi belum erupsi atau gigi sulung telah dipisahkan sebelum menandai gigi lain sehat.',
                ]);
            }
            $recorded = $visit->odontogramFindings()->pluck('tooth_fdi')->all();
            $teeth = array_diff($data['teeth'], $recorded);
            foreach ($teeth as $tooth) {
                $visit->odontogramFindings()->create(['tooth_fdi' => $tooth, 'surface' => 'W', 'finding_code' => 'sound', 'notes' => 'Sehat setelah diperiksa dokter.', 'recorded_by_user_id' => $request->user()->id]);
            }
            $auditRecorder->record($request, 'odontogram.sound_batch', $visit->pasien_id, $visit->id, ['teeth' => array_values($teeth)]);
        });

        return back()->with('success', 'Gigi yang telah diperiksa ditandai sehat. Temuan sebelumnya tetap dipertahankan.');
    }

    public function storeOdontogram(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeMutableVisit($kunjungan);
        $data = $this->validateDentalFinding($request);

        DB::transaction(function () use ($request, $kunjungan, $data, $auditRecorder): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Odontogram hanya untuk kunjungan Poli Gigi.');

            if ($data['finding_code'] === 'caries' && ! in_array('W', $data['surfaces'], true)) {
                $lockedVisit->odontogramFindings()->where('tooth_fdi', $data['tooth_fdi'])
                    ->where('surface', 'W')->where('finding_code', 'caries')->get()
                    ->each(fn (OdontogramFinding $finding) => $finding->voidClinicalEntry($request->user(), 'Temuan seluruh gigi dirinci menjadi temuan permukaan.'));
            }
            if ($data['finding_code'] !== 'sound' && ! in_array('W', $data['surfaces'], true)) {
                $lockedVisit->odontogramFindings()->where('tooth_fdi', $data['tooth_fdi'])
                    ->where('surface', 'W')->where('finding_code', 'sound')->get()
                    ->each(fn (OdontogramFinding $finding) => $finding->voidClinicalEntry($request->user(), 'Temuan sehat diganti dengan temuan pemeriksaan spesifik.'));
            }
            foreach ($data['surfaces'] as $surface) {
                $data['surface'] = $surface;
                $otherFindings = $lockedVisit->odontogramFindings()->where('tooth_fdi', $data['tooth_fdi'])->where('surface', '!=', $data['surface'])->get();
                if ($otherFindings->contains(fn (OdontogramFinding $finding): bool => in_array($finding->finding_code, ['missing', 'unerupted'], true))
                    || (in_array($data['finding_code'], ['missing', 'unerupted'], true) && $otherFindings->isNotEmpty())) {
                    throw ValidationException::withMessages(['finding_code' => 'Gigi hilang / belum erupsi tidak dapat memiliki temuan permukaan lain. Koreksi temuan yang bertentangan dahulu.']);
                }
                $existing = $lockedVisit->odontogramFindings()->where('tooth_fdi', $data['tooth_fdi'])->where('surface', $surface)->first();
                $existing?->voidClinicalEntry($request->user(), 'Diganti dengan revisi temuan pada gigi dan permukaan yang sama.');
                $lockedVisit->odontogramFindings()->create([
                    'tooth_fdi' => $data['tooth_fdi'], 'surface' => $surface,
                    'finding_code' => $data['finding_code'], 'notes' => $data['notes'] ?? null, 'details' => $data['details'] ?? null, 'recorded_by_user_id' => $request->user()->id,
                ]);
            }
            if (($lockedVisit->pemeriksaan?->dental_finding_draft['tooth_fdi'] ?? null) === $data['tooth_fdi']) {
                $lockedVisit->pemeriksaan->forceFill(['dental_finding_draft' => null])->save();
            }
            $auditRecorder->record($request, 'odontogram.draft_update', $lockedVisit->pasien_id, $lockedVisit->id);
        });

        return back()->with('success', 'Temuan odontogram tersimpan.');
    }

    public function storeCalculusCoverage(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeMutableVisit($kunjungan);
        $data = $request->validate([
            'scope' => ['required', Rule::in(['ra', 'rb', 'ra_rb', 'selected'])],
            'dentition' => ['sometimes', Rule::in(['all', 'permanent', 'primary'])],
            'group_id' => ['nullable', 'uuid'],
            'delete_group' => ['sometimes', 'boolean'],
            'reason' => ['nullable', 'string', 'max:2000'],
            'teeth' => ['nullable', 'array', 'max:52'],
            'teeth.*' => ['required', 'string', 'distinct', Rule::in(OdontogramFinding::toothCodes())],
        ]);
        $scope = $data['scope'];
        $dentition = $data['dentition'] ?? 'all';
        $groupId = $data['group_id'] ?? null;
        $deleteGroup = (bool) ($data['delete_group'] ?? false);
        if ($groupId !== null && $scope !== 'selected') {
            throw ValidationException::withMessages(['scope' => 'Perubahan kelompok menggunakan pilihan beberapa gigi.']);
        }
        if ($deleteGroup && ($groupId === null || ! empty($data['teeth']))) {
            throw ValidationException::withMessages(['group_id' => 'Pilih kelompok yang akan dibatalkan tanpa daftar gigi baru.']);
        }
        if (! $deleteGroup && $scope === 'selected' && empty($data['teeth'])) {
            throw ValidationException::withMessages(['teeth' => 'Pilih minimal satu elemen gigi.']);
        }
        if ($scope !== 'selected' && ! empty($data['teeth'])) {
            throw ValidationException::withMessages(['teeth' => 'Daftar gigi hanya digunakan untuk cakupan pilihan beberapa gigi.']);
        }
        $teeth = $deleteGroup ? [] : ($scope === 'selected'
            ? array_values(array_unique($data['teeth']))
            : DentalCatalog::teethForArchCoverage($scope, $dentition));
        if (! $deleteGroup && array_diff($teeth, DentalCatalog::teethForDentition($dentition)) !== []) {
            throw ValidationException::withMessages(['teeth' => 'Elemen pilihan tidak sesuai jenis gigi yang sedang ditampilkan.']);
        }

        $result = DB::transaction(function () use ($request, $kunjungan, $scope, $dentition, $groupId, $deleteGroup, $teeth, $data, $auditRecorder): array {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Temuan kalkulus hanya untuk kunjungan Poli Gigi.');

            $activeGroup = $groupId === null ? collect() : $lockedVisit->odontogramFindings()
                ->where('surface', 'W')->where('finding_code', 'calculus')->whereNotNull('active_slot')->get()
                ->filter(fn (OdontogramFinding $finding): bool => ($finding->details['coverage_group_id'] ?? null) === $groupId);
            if ($groupId !== null && $activeGroup->isEmpty()) {
                throw ValidationException::withMessages(['group_id' => 'Kelompok kalkulus sudah berubah atau tidak ditemukan. Muat ulang pemeriksaan.']);
            }
            $removed = $activeGroup->reject(fn (OdontogramFinding $finding): bool => in_array($finding->tooth_fdi, $teeth, true));
            if ($removed->isNotEmpty() && blank(trim((string) ($data['reason'] ?? '')))) {
                throw ValidationException::withMessages(['reason' => 'Alasan perubahan atau pembatalan cakupan wajib diisi.']);
            }
            $removed->each(fn (OdontogramFinding $finding) => $finding->voidClinicalEntry($request->user(), trim($data['reason'])));

            $existingByTooth = $lockedVisit->odontogramFindings()
                ->whereIn('tooth_fdi', $teeth)
                ->where('surface', 'W')
                ->whereNotNull('active_slot')
                ->get()
                ->keyBy('tooth_fdi');
            $recordGroupId = $groupId ?? (string) Str::uuid();
            $saved = 0;
            $alreadyRecorded = 0;
            $skipped = 0;

            foreach ($teeth as $tooth) {
                $existing = $existingByTooth->get($tooth);
                if ($existing?->finding_code === 'calculus') {
                    if (($existing->details['coverage_group_id'] ?? null) === $recordGroupId) {
                        $alreadyRecorded++;
                    } else {
                        $skipped++;
                    }

                    continue;
                }
                if ($existing && $existing->finding_code !== 'sound') {
                    $skipped++;

                    continue;
                }
                $existing?->voidClinicalEntry($request->user(), 'Diganti dengan temuan kalkulus pada cakupan rahang.');
                $lockedVisit->odontogramFindings()->create([
                    'tooth_fdi' => $tooth,
                    'surface' => 'W',
                    'finding_code' => 'calculus',
                    'details' => ['coverage_group_id' => $recordGroupId, 'coverage_scope' => $scope],
                    'recorded_by_user_id' => $request->user()->id,
                ]);
                $saved++;
            }

            $auditRecorder->record($request, 'odontogram.calculus_coverage', $lockedVisit->pasien_id, $lockedVisit->id, [
                'scope' => $scope,
                'dentition' => $dentition,
                'operation' => $deleteGroup ? 'delete' : ($groupId === null ? 'create' : 'update'),
                'group_id' => $recordGroupId,
                'requested_count' => count($teeth),
                'saved_count' => $saved,
                'already_calculus_count' => $alreadyRecorded,
                'skipped_count' => $skipped,
                'removed_count' => $removed->count(),
            ]);

            return ['saved' => $saved, 'alreadyRecorded' => $alreadyRecorded, 'skipped' => $skipped, 'removed' => $removed->count(), 'deleted' => $deleteGroup];
        });

        $parts = [];
        if ($result['deleted']) {
            return back()->with('success', "Kelompok kalkulus dibatalkan pada {$result['removed']} gigi. Riwayat tiap temuan tetap tersimpan.");
        }
        if ($result['saved'] > 0) {
            $parts[] = "Kalkulus dicatat pada {$result['saved']} gigi";
        }
        if ($result['removed'] > 0) {
            $parts[] = "Kalkulus dibatalkan pada {$result['removed']} gigi";
        }
        if ($result['alreadyRecorded'] > 0) {
            $parts[] = "{$result['alreadyRecorded']} gigi sudah memiliki temuan kalkulus";
        }
        if ($result['skipped'] > 0) {
            $parts[] = "Temuan lama pada {$result['skipped']} gigi dipertahankan dan tidak ditimpa";
        }
        if ($parts === []) {
            $parts[] = 'Tidak ada gigi yang dapat diperbarui pada cakupan ini';
        }

        return back()->with('success', implode('. ', $parts).'.');
    }

    public function storeDentalSoftTissueFinding(Request $request, Kunjungan $kunjungan, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeMutableVisit($kunjungan);
        abort_unless($kunjungan->poliklinik?->jenis === 'gigi', 422, 'Temuan gusi dan mukosa hanya untuk kunjungan Poli Gigi.');
        $data = $this->validateDentalSoftTissueFinding($request);

        DB::transaction(function () use ($request, $kunjungan, $auditRecorder, $data): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Temuan gusi dan mukosa hanya untuk kunjungan Poli Gigi.');
            $finding = $lockedVisit->dentalSoftTissueFindings()->create([
                ...$data,
                'recorded_by_user_id' => $request->user()->id,
            ]);
            $auditRecorder->record($request, 'dental.soft_tissue.create', $lockedVisit->pasien_id, $lockedVisit->id, [
                'finding_id' => $finding->id,
                'finding_code' => $finding->finding_code,
            ]);
        });

        return back()->with('success', 'Temuan gusi dan mukosa oral tersimpan.');
    }

    public function updateDentalSoftTissueFinding(Request $request, Kunjungan $kunjungan, DentalSoftTissueFinding $finding, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeMutableVisit($kunjungan);
        abort_unless($kunjungan->poliklinik?->jenis === 'gigi', 422, 'Temuan gusi dan mukosa hanya untuk kunjungan Poli Gigi.');
        $data = $this->validateDentalSoftTissueFinding($request);

        DB::transaction(function () use ($request, $kunjungan, $finding, $auditRecorder, $data): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Temuan gusi dan mukosa hanya untuk kunjungan Poli Gigi.');
            $current = $lockedVisit->dentalSoftTissueFindings()->whereKey($finding->id)->firstOrFail();
            $previousCode = $current->finding_code;
            $current->update($data);
            $auditRecorder->record($request, 'dental.soft_tissue.update', $lockedVisit->pasien_id, $lockedVisit->id, [
                'finding_id' => $current->id,
                'finding_code_before' => $previousCode,
                'finding_code_after' => $current->finding_code,
            ]);
        });

        return back()->with('success', 'Temuan gusi dan mukosa oral diperbarui.');
    }

    public function destroyDentalSoftTissueFinding(Request $request, Kunjungan $kunjungan, DentalSoftTissueFinding $finding, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeMutableVisit($kunjungan);
        abort_unless($kunjungan->poliklinik?->jenis === 'gigi', 422, 'Temuan gusi dan mukosa hanya untuk kunjungan Poli Gigi.');
        $reason = $request->input('reason');
        $request->merge(['reason' => is_string($reason) ? trim($reason) : $reason]);
        $data = $request->validate(['reason' => ['required', 'string', 'min:1', 'max:1000']]);

        DB::transaction(function () use ($request, $kunjungan, $finding, $auditRecorder, $data): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeMutableVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Temuan gusi dan mukosa hanya untuk kunjungan Poli Gigi.');
            $current = $lockedVisit->dentalSoftTissueFindings()->whereKey($finding->id)->firstOrFail();
            $current->voidClinicalEntry($request->user(), $data['reason']);
            $auditRecorder->record($request, 'dental.soft_tissue.cancel', $lockedVisit->pasien_id, $lockedVisit->id, [
                'finding_id' => $current->id,
                'finding_code' => $current->finding_code,
            ]);
        });

        return back()->with('success', 'Temuan dibatalkan; riwayat klinis tetap tersimpan.');
    }

    /** @return array{finding_code: string, location: string, notes: ?string} */
    private function validateDentalSoftTissueFinding(Request $request): array
    {
        foreach (['finding_code', 'location', 'notes'] as $field) {
            $value = $request->input($field);
            if (is_string($value)) {
                $request->merge([$field => trim($value)]);
            }
        }

        $data = $request->validate([
            'finding_code' => ['required', Rule::in(array_keys(DentalSoftTissueFinding::findingLabels()))],
            'location' => [Rule::requiredIf($request->input('finding_code') !== 'sariawan'), 'nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ], ['location.required' => 'Lokasi/area wajib diisi untuk jenis temuan ini.']);

        $data['location'] = trim((string) ($data['location'] ?? ''));

        return $data;
    }

    public function destroyOdontogram(Request $request, Kunjungan $kunjungan, ClinicalNoteRecorder $noteRecorder, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        $this->authorizeVisit($kunjungan);
        $data = $request->validate([
            'all' => ['prohibited'],
            'findings' => ['sometimes', 'required', 'array', 'min:1', 'max:312'],
            'findings.*' => ['required', 'array:tooth_fdi,surface'],
            'findings.*.tooth_fdi' => ['required', Rule::in(OdontogramFinding::toothCodes())],
            'findings.*.surface' => ['required', Rule::in(array_keys(OdontogramFinding::surfaceLabels()))],
            'confirmed' => $request->has('findings') ? ['required', 'accepted'] : ['sometimes', 'boolean'],
            'tooth_fdi' => [Rule::requiredIf(! $request->has('findings')), 'nullable', Rule::in(OdontogramFinding::toothCodes())],
            'surface' => [Rule::requiredIf(! $request->has('findings')), 'nullable', Rule::in(array_keys(OdontogramFinding::surfaceLabels()))],
            'reason' => ['nullable', 'string', 'min:1', 'max:2000'],
        ]);

        $targets = $data['findings'] ?? [['tooth_fdi' => $data['tooth_fdi'], 'surface' => $data['surface']]];
        $keys = collect($targets)->map(fn (array $finding): string => $finding['tooth_fdi'].'-'.$finding['surface'])->unique();
        if ($keys->count() !== count($targets)) {
            throw ValidationException::withMessages(['findings' => 'Temuan yang dipilih tidak boleh berulang.']);
        }

        DB::transaction(function () use ($request, $kunjungan, $noteRecorder, $auditRecorder, $data, $keys): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Odontogram hanya untuk kunjungan Poli Gigi.');

            $examination = $lockedVisit->pemeriksaan()->lockForUpdate()->first();
            if (! $examination?->signed_at) {
                $this->authorizeMutableVisit($lockedVisit);
                $reason = trim((string) ($data['reason'] ?? ''));
                if ($reason === '') {
                    throw ValidationException::withMessages(['reason' => 'Alasan pembatalan temuan wajib diisi.']);
                }
                $findings = $lockedVisit->odontogramFindings()->get()->filter(fn (OdontogramFinding $finding): bool => $keys->contains($finding->tooth_fdi.'-'.$finding->surface));
                if ($findings->count() !== $keys->count()) {
                    throw ValidationException::withMessages(['findings' => 'Sebagian temuan sudah berubah atau tidak ditemukan. Muat ulang pemeriksaan dan pilih kembali.']);
                }
                $findings->each(fn (OdontogramFinding $finding) => $finding->voidClinicalEntry($request->user(), $reason));
                $auditRecorder->record($request, isset($data['findings']) ? 'odontogram.draft_undo_selected' : 'odontogram.draft_undo', $lockedVisit->pasien_id, $lockedVisit->id);

                return;
            }

            abort_unless($request->user()->role === 'dokter', 403);
            $reason = trim((string) ($data['reason'] ?? ''));
            if ($reason === '') {
                throw ValidationException::withMessages(['reason' => 'Alasan pembatalan temuan final wajib diisi.']);
            }

            abort_unless(in_array($lockedVisit->status, Kunjungan::POST_EXAMINATION_STATUSES, true), 422, 'Kunjungan tidak dalam status yang dapat dikoreksi.');
            abort_unless($noteRecorder->verify($examination), 422, 'Integritas riwayat catatan tidak valid; koreksi dihentikan.');

            $latestVersion = $examination->clinicalNoteVersions()->latest('version')->firstOrFail();
            $payload = $latestVersion->payload;
            $findings = collect($payload['odontogram'] ?? []);
            $matchingFindings = $findings->filter(fn (array $finding): bool => $keys->contains($finding['tooth_fdi'].'-'.$finding['surface']));
            if ($matchingFindings->count() !== $keys->count()) {
                throw ValidationException::withMessages(['findings' => 'Sebagian temuan sudah berubah atau tidak ditemukan. Muat ulang pemeriksaan dan pilih kembali.']);
            }
            $payload['odontogram'] = $findings
                ->reject(fn (array $finding): bool => $keys->contains($finding['tooth_fdi'].'-'.$finding['surface']))
                ->values()->all();
            $noteRecorder->recordAddendum($examination, $payload, $request->user()->id, $reason);
            $auditRecorder->record($request, isset($data['findings']) ? 'odontogram.addendum_undo_selected' : 'odontogram.addendum_undo', $lockedVisit->pasien_id, $lockedVisit->id);
        });

        return back()->with('success', 'Temuan dibatalkan; riwayat versi sebelumnya tetap tersimpan.');
    }

    public function addendumOdontogram(Request $request, Kunjungan $kunjungan, ClinicalNoteRecorder $noteRecorder, ClinicalAuditRecorder $auditRecorder): RedirectResponse
    {
        abort_unless($request->user()->role === 'dokter', 403, 'Finalisasi, koreksi final dan penerbitan dokumen dilakukan dokter penanggung jawab.');
        $this->authorizeVisit($kunjungan);
        $data = $this->validateDentalFinding($request);
        if (! DentalAssessment::hasCompleteCariesDetails($data)) {
            throw ValidationException::withMessages(['details' => 'Lengkapi rincian karies dan permukaan spesifik sebelum menyimpan addendum.']);
        }
        $reason = trim($request->validate(['reason' => ['required', 'string', 'min:1', 'max:2000']])['reason']);
        if ($reason === '') {
            throw ValidationException::withMessages(['reason' => 'Alasan koreksi wajib diisi.']);
        }

        DB::transaction(function () use ($request, $kunjungan, $noteRecorder, $auditRecorder, $data, $reason): void {
            $lockedVisit = Kunjungan::whereKey($kunjungan->id)->lockForUpdate()->firstOrFail();
            $this->authorizeVisit($lockedVisit);
            abort_unless($lockedVisit->poliklinik?->jenis === 'gigi', 422, 'Odontogram hanya untuk kunjungan Poli Gigi.');
            abort_unless(in_array($lockedVisit->status, Kunjungan::POST_EXAMINATION_STATUSES, true), 422, 'Kunjungan tidak dalam status yang dapat dikoreksi.');
            $examination = $lockedVisit->pemeriksaan()->lockForUpdate()->first();
            abort_unless($examination?->signed_at, 422, 'Odontogram belum difinalisasi.');
            abort_unless($noteRecorder->verify($examination), 422, 'Integritas riwayat catatan tidak valid; koreksi dihentikan.');
            $isLateAddendum = $examination->signed_at->copy()->addHours(48)->isPast();
            if ($isLateAddendum && ! $request->boolean('late_correction_acknowledged')) {
                throw ValidationException::withMessages([
                    'late_correction_acknowledged' => 'Koreksi melewati batas 2x24 jam sejak finalisasi (PMK No. 24 Tahun 2022 Pasal 37). Konfirmasi tata kelola koreksi terlambat sebelum menyimpan addendum odontogram.',
                ]);
            }

            $latestVersion = $examination->clinicalNoteVersions()->latest('version')->firstOrFail();
            $payload = $latestVersion->payload;
            $findings = collect($payload['odontogram'] ?? []);
            foreach ($data['surfaces'] as $surface) {
                if ($data['finding_code'] !== 'sound' && $surface !== 'W') {
                    $findings = $findings->reject(fn (array $finding): bool => $finding['tooth_fdi'] === $data['tooth_fdi'] && $finding['surface'] === 'W' && $finding['finding_code'] === 'sound');
                }
                $data['surface'] = $surface;
                $replacement = [
                    'tooth_fdi' => $data['tooth_fdi'],
                    'surface' => $data['surface'],
                    'finding_code' => $data['finding_code'],
                    'notes' => $data['notes'] ?? null,
                    'details' => $data['details'] ?? null,
                ];
                $otherFindings = $findings->filter(fn (array $finding): bool => $finding['tooth_fdi'] === $data['tooth_fdi'] && $finding['surface'] !== $data['surface']);
                if ($otherFindings->contains(fn (array $finding): bool => in_array($finding['finding_code'], ['missing', 'unerupted'], true))
                    || (in_array($data['finding_code'], ['missing', 'unerupted'], true) && $otherFindings->isNotEmpty())) {
                    throw ValidationException::withMessages(['finding_code' => 'Koreksi temuan permukaan yang bertentangan dengan status seluruh gigi terlebih dahulu.']);
                }
                $existing = $findings->first(fn (array $finding): bool => $finding['tooth_fdi'] === $data['tooth_fdi'] && $finding['surface'] === $data['surface']);
                if ($existing === $replacement) {
                    continue;
                }

                $findings = $findings
                    ->reject(fn (array $finding): bool => $finding['tooth_fdi'] === $data['tooth_fdi'] && $finding['surface'] === $data['surface'])
                    ->push($replacement)
                    ->sortBy(fn (array $finding): string => $finding['tooth_fdi'].$finding['surface'])
                    ->values();
            }
            $payload['odontogram'] = $findings->all();
            if ($payload === $latestVersion->payload) {
                throw ValidationException::withMessages(['finding_code' => 'Temuan sama dengan versi terakhir.']);
            }
            $noteRecorder->recordAddendum($examination, $payload, $request->user()->id, $reason);
            $auditRecorder->record($request, 'odontogram.addendum', $lockedVisit->pasien_id, $lockedVisit->id);
        });

        return back()->with('success', 'Addendum odontogram tersimpan; temuan final awal tetap ada.');
    }

    public function searchIcd9cm(Request $request): JsonResponse
    {
        $filters = $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']]);
        $search = trim($filters['q']);
        $codeSearch = preg_match('/^\d{3,4}$/', $search) === 1
            ? substr($search, 0, 2).'.'.substr($search, 2)
            : $search;
        $keywords = preg_split('/\s+/u', $search, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $results = ClinicalTerminology::query()
            ->where('code_system', 'icd9cm_procedure')
            ->where('code_type', 'procedure')
            ->where('is_active', true)
            ->where(function ($query) use ($codeSearch, $keywords): void {
                $query->where('code', 'like', '%'.addcslashes($codeSearch, '\\%_').'%')
                    ->orWhere(function ($query) use ($keywords): void {
                        foreach ($keywords as $keyword) {
                            $query->where('display', 'like', '%'.addcslashes($keyword, '\\%_').'%');
                        }
                    });
            })
            ->orderBy('code')->orderByDesc('updated_at')->orderByDesc('id')
            ->limit(20)->get(['id', 'code', 'display', 'release']);

        return response()->json($results);
    }

    public function searchIcd10(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'q' => ['required', 'string', 'min:2', 'max:100'],
            'code_system' => ['nullable', 'string', 'max:100'],
        ]);
        $query = $filters['q'];
        $system = $filters['code_system'] ?? 'icd10_who';
        $keywords = collect(preg_split('/[^\pL\pN.-]+/u', $query) ?: [])
            ->map(fn (string $term): string => trim($term))
            ->filter(fn (string $term): bool => mb_strlen($term) >= 3)
            ->unique()->take(6)->values();
        $catalog = ClinicalTerminology::query()
            ->where('code_system', $system)
            ->where('is_active', true)
            ->where('code_type', 'diagnosis');
        $hasActiveCatalog = (clone $catalog)->exists();
        $matches = $catalog
            ->where(function ($builder) use ($query, $keywords): void {
                $builder->where('code', 'like', '%'.addcslashes($query, '\\%_').'%');
                foreach ($keywords as $keyword) {
                    $builder->orWhere('display', 'like', '%'.addcslashes($keyword, '\\%_').'%');
                }
            })
            ->orderByDesc('updated_at')
            ->orderBy('code')
            ->limit(50)
            ->get(['id', 'code as kode', 'display as nama', 'release'])
            ->map(fn ($item): array => ['id' => $item->id, 'kode' => $item->kode, 'nama' => $item->nama, 'code_system' => $system, 'release' => $item->release])
            ->unique('kode')->take(10)->values();

        $results = $hasActiveCatalog || $system !== 'icd10_who'
            ? $matches
            : Icd10::query()->where(function ($builder) use ($query, $keywords): void {
                $builder->where('kode', 'like', '%'.addcslashes($query, '\\%_').'%');
                foreach ($keywords as $keyword) {
                    $builder->orWhere('nama', 'like', '%'.addcslashes($keyword, '\\%_').'%');
                }
            })
                ->orderBy('kode')->limit(10)->get(['kode', 'nama'])
                ->map(fn (Icd10 $item): array => ['kode' => $item->kode, 'nama' => $item->nama, 'code_system' => 'icd10_who', 'release' => '']);

        return response()->json($results);
    }

    private function currentDoctorId(): int
    {
        return $this->doctorAccess->doctorId(auth()->user());
    }

    /**
     * @return array<int, int>
     */
    private function scheduledClinicIds(int $doctorId, string $date): array
    {
        return $this->doctorAccess->scheduledClinicIds($doctorId, $date);
    }

    private function isDoctorScheduledForVisit(int $doctorId, Kunjungan $kunjungan): bool
    {
        return in_array($kunjungan->poliklinik_id, $this->scheduledClinicIds($doctorId, $kunjungan->tanggal->toDateString()), true);
    }

    private function authorizeVisit(Kunjungan $kunjungan): void
    {
        $user = auth()->user();
        if ($user->role === 'admin' && ClinicalWorkflowSettings::canAdminAssistExamination($user)) {
            app(ClinicScopeResolver::class)->authorizeClinic($user, $kunjungan->poliklinik_id);

            return;
        }
        abort_unless($user->role === 'dokter', 403);
        $doctorId = $this->currentDoctorId();
        $isAssigned = $kunjungan->dokter_id === $doctorId;
        $canClaim = $kunjungan->dokter_id === null
            && $kunjungan->status === 'pemeriksaan'
            && $this->isDoctorScheduledForVisit($doctorId, $kunjungan);

        abort_unless($isAssigned || $canClaim, 403, 'Kunjungan bukan tanggung jawab atau jadwal dokter ini.');
    }

    private function authorizeMutableVisit(Kunjungan $kunjungan): void
    {
        app(VisitSchedulingService::class)->ensureServiceDate($kunjungan);
        app(AdminClinicalAssistance::class)->authorizeDraft(request(), $kunjungan);
        $this->authorizeVisit($kunjungan);

        if (auth()->user()->role === 'dokter') {
            abort_unless($kunjungan->dokter_id === $this->currentDoctorId(), 409, 'Mulai pemeriksaan terlebih dahulu sebelum mencatat pemeriksaan.');
        }

        abort_unless(
            $kunjungan->status === 'pemeriksaan' && $kunjungan->canOpenExamination()
                && $kunjungan->pemeriksaan?->status !== 'selesai' && ! $kunjungan->pemeriksaan?->signed_at,
            422,
            match (true) {
                (bool) $kunjungan->pemeriksaan?->signed_at, $kunjungan->pemeriksaan?->status === 'selesai' => 'Pemeriksaan telah difinalisasi dan tidak dapat diubah langsung.',
                $kunjungan->status === 'pemeriksaan' && ! $kunjungan->canOpenExamination() => 'Selesaikan pengkajian awal sebelum mencatat pemeriksaan dokter.',
                $kunjungan->status === 'menunggu', $kunjungan->status === 'screening' => 'Selesaikan pengkajian awal sebelum mencatat pemeriksaan dokter.',
                $kunjungan->status === 'batal' => 'Kunjungan dibatalkan dan tidak dapat dilanjutkan.',
                default => 'Kunjungan tidak berada pada tahap pemeriksaan dokter.',
            }
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function generalExaminationRules(bool $enabled): array
    {
        return [
            'supporting_exams' => [Rule::excludeIf(! $enabled), 'nullable', 'array:laboratory,rapid,radiology,results'],
            'supporting_exams.*' => ['nullable', 'string', 'max:5000'],
            ...GeneralAssessment::systemRules('review_of_systems', GeneralAssessment::ROS),
            'review_of_systems' => [Rule::excludeIf(! $enabled), 'nullable', 'array:'.implode(',', array_keys(GeneralAssessment::ROS))],
            'riwayat_sosial' => [Rule::excludeIf(! $enabled), 'nullable', 'string', 'max:5000'],
            'kondisi_akhir' => ['nullable', 'string', 'max:3000'],
            'disposisi' => ['nullable', Rule::in(['pulang', 'observasi', 'rujukan'])],
        ];
    }

    private function validateExamination(Request $request, Kunjungan $kunjungan): array
    {
        $isGeneralClinic = $kunjungan->poliklinik?->jenis === 'umum';
        $isDentalClinic = $kunjungan->poliklinik?->jenis === 'gigi';
        $data = $request->validate([
            'section' => ['sometimes', 'required', Rule::in(['anamnesis', 'pemeriksaan', 'diagnosis', 'rencana'])],
            'riwayat_obat' => ['nullable', 'string', 'max:5000'],
            'riwayat_perawatan_gigi' => [Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'kebiasaan_gigi' => [Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'anamnesis' => ['nullable', 'string', 'max:10000'],
            ...$this->generalExaminationRules($isGeneralClinic),
            ...ClinicalWorkflowSettings::doctorAssessmentRules($isGeneralClinic, $isDentalClinic),
            'keluhan_lokal' => ['sometimes', Rule::excludeIf($kunjungan->poliklinik?->jenis !== 'umum'), 'nullable', 'string', 'max:10000'],
            'riwayat_penyakit_sekarang' => ['nullable', 'string', 'max:10000'],
            'riwayat_penyakit_dahulu' => ['nullable', 'string', 'max:10000'],
            'riwayat_penyakit_keluarga' => ['nullable', 'string', 'max:10000'],
            'riwayat_alergi' => ['nullable', 'string', 'max:5000'],
            'pemeriksaan_fisik' => ['nullable', 'string', 'max:10000'],
            'td_sistole_ulang' => ['nullable', 'integer', 'between:50,300'],
            'td_diastole_ulang' => ['nullable', 'integer', 'between:30,200'],
            'nadi_ulang' => ['nullable', 'integer', 'between:30,250'],
            'suhu_ulang' => ['nullable', 'numeric', 'between:32,43'],
            'ringkasan_odontogram' => [Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'pemeriksaan_fisik_terstruktur' => [Rule::excludeIf(! $isGeneralClinic), 'nullable', 'array'],
            'pemeriksaan_fisik_terstruktur.*' => ['nullable', 'string', 'max:3000'],
            'body_map' => ['sometimes', Rule::excludeIf(! $isGeneralClinic), 'nullable', new BodyMapPayload],
            'pemeriksaan_ekstraoral' => [Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:5000'],
            'diagnosis_banding' => ['nullable', 'string', 'max:5000'],
            'catatan' => ['nullable', 'string', 'max:5000'],
            'edukasi' => ['nullable', 'string', 'max:5000'],
            'non_farmakologis' => ['nullable', 'string', 'max:5000'],
            'kontrol_berikutnya' => ['nullable', 'date_format:Y-m-d'],
            'dental_follow_up' => [Rule::excludeIf(! $isDentalClinic), 'nullable', Rule::in(array_keys(DentalCatalog::FOLLOW_UP_OPTIONS))],
            'general_follow_up' => [Rule::excludeIf(! $isGeneralClinic), 'nullable', Rule::in(['selesai', 'kontrol', 'rujukan', 'observasi'])],
            'dental_follow_up_notes' => [Rule::excludeIf(! $isDentalClinic), 'nullable', 'string', 'max:2000'],
        ]);

        if ($isDentalClinic && filled($data['dental_follow_up'] ?? null)) {
            $data['disposisi'] = $data['dental_follow_up'] === 'rujuk_foto' ? 'rujukan' : 'pulang';
            if ($data['dental_follow_up'] !== 'kontrol') {
                $data['kontrol_berikutnya'] = null;
            }
        }
        if ($isGeneralClinic && filled($data['general_follow_up'] ?? null)) {
            $followUp = $data['general_follow_up'];
            if ($followUp === 'kontrol' && blank($data['kontrol_berikutnya'] ?? null)) {
                throw ValidationException::withMessages(['kontrol_berikutnya' => 'Pilih tanggal kontrol sebelum menyimpan tindak lanjut.']);
            }
            $data['disposisi'] = $followUp === 'rujukan' ? 'rujukan' : ($followUp === 'observasi' ? 'observasi' : 'pulang');
            if ($followUp !== 'kontrol') {
                $data['kontrol_berikutnya'] = null;
            }
            unset($data['general_follow_up']);
        }

        $section = $data['section'] ?? null;
        unset($data['section']);
        if ($section !== null) {
            $sectionFields = match ($section) {
                'anamnesis' => ['review_of_systems', 'clinical_assessment', 'riwayat_sosial', 'riwayat_obat', 'riwayat_perawatan_gigi', 'kebiasaan_gigi', 'anamnesis', 'keluhan_lokal', 'riwayat_penyakit_sekarang', 'riwayat_penyakit_dahulu', 'riwayat_penyakit_keluarga', 'riwayat_alergi'],
                'pemeriksaan' => ['supporting_exams', 'clinical_assessment', 'pemeriksaan_fisik', 'td_sistole_ulang', 'td_diastole_ulang', 'nadi_ulang', 'suhu_ulang', 'pemeriksaan_fisik_terstruktur', 'pemeriksaan_ekstraoral', 'ringkasan_odontogram', 'body_map'],
                'diagnosis' => ['diagnosis_banding'],
                'rencana' => ['kondisi_akhir', 'disposisi', 'dental_follow_up', 'dental_follow_up_notes', 'kontrol_berikutnya', 'catatan', 'edukasi', 'non_farmakologis'],
            };
            $data = array_intersect_key($data, array_flip($sectionFields));
        }

        foreach ($data as $field => $value) {
            if ($field === 'body_map' && is_array($value)) {
                $data[$field] = BodyMapPayload::hasContent($value) ? BodyMapPayload::normalize($value) : null;
            }
            if (is_string($value)) {
                $data[$field] = ClinicalAnswer::normalize($value);
            }

            if ($field === 'pemeriksaan_fisik_terstruktur' && is_array($value)) {
                $systems = collect($value)
                    ->map(fn (mixed $entry): ?string => filled($entry) ? trim((string) $entry) : null)
                    ->filter(fn (?string $entry): bool => $entry !== null)
                    ->all();
                $data[$field] = $systems === [] ? null : $systems;
            }
        }

        if ($section === null || $section === 'anamnesis') {
            $history = $this->clinicalHistory->forVisit($kunjungan);
            foreach (['riwayat_penyakit_dahulu' => 'riwayat_penyakit', 'riwayat_penyakit_keluarga' => 'riwayat_penyakit_keluarga'] as $field => $source) {
                if (blank($data[$field] ?? null)) {
                    $data[$field] = $history[$source];
                }
            }
        }
        if (($section === null || $section === 'anamnesis') && blank($data['riwayat_alergi'] ?? null)) {
            $data['riwayat_alergi'] = $this->allergies->forVisit($kunjungan)['riwayat_alergi'];
        }

        return $data;
    }

    /**
     * @return array{tooth_fdi: string, surface: string, finding_code: string, notes?: string|null, details?: array<string, mixed>}
     */
    private function validateDentalFinding(Request $request): array
    {
        $detailRules = [];
        foreach (['vitality', 'percussion', 'palpation'] as $test) {
            $detailRules['details.'.$test] = ['nullable', Rule::in(['positive', 'negative', 'unknown'])];
        }
        $detailRules['details.mobility'] = ['nullable', Rule::in(['M0', 'M1', 'M2', 'M3', 'unknown'])];
        foreach (DentalAssessment::detailOptions() as $key => $options) {
            $detailRules['details.'.$key] = ['nullable', Rule::in(array_keys($options))];
        }
        $data = $request->validate([
            ...$detailRules,
            'details' => ['nullable', 'array:icdas,activity,site,depth,root_severity,black_class,pulpal,periapical,assessment,vitality,percussion,palpation,mobility,eruption,position,morphology,endodontic,prosthesis,material,restoration_state,prosthesis_region,prosthesis_span'],
            'details.prosthesis_span' => ['nullable', 'string', 'max:200'],
            'details.assessment' => ['nullable', 'string', 'max:3000'],
            'tooth_fdi' => ['required', Rule::in(OdontogramFinding::toothCodes())],
            'surface' => ['required', Rule::in(array_keys(OdontogramFinding::surfaceLabels()))],
            'surfaces' => ['sometimes', 'required', 'array', 'min:1', 'max:5'],
            'surfaces.*' => ['required', 'string', 'distinct', Rule::in(array_keys(OdontogramFinding::surfaceLabels()))],
            'finding_code' => ['required', Rule::in(array_keys(OdontogramFinding::findingLabels()))],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $data['surfaces'] = $data['surfaces'] ?? [$data['surface']];
        if (! in_array($data['surface'], $data['surfaces'], true) || (in_array('W', $data['surfaces'], true) && count($data['surfaces']) > 1)) {
            throw ValidationException::withMessages(['surface' => 'Pilih permukaan spesifik atau seluruh gigi secara terpisah.']);
        }
        if (in_array($data['finding_code'], ['missing', 'unerupted'], true) && $data['surfaces'] !== ['W']) {
            throw ValidationException::withMessages(['surface' => 'Gigi hilang atau belum erupsi berlaku untuk seluruh gigi.']);
        }
        if (in_array($data['finding_code'], OdontogramFinding::wholeToothFindings(), true) && $data['surfaces'] !== ['W']) {
            throw ValidationException::withMessages(['surface' => 'Kondisi ini dicatat untuk seluruh gigi. Gunakan rincian penyerta bila terdapat lesi pada permukaan tertentu.']);
        }
        if ($data['finding_code'] === 'retained_primary' && (int) $data['tooth_fdi'][0] < 5) {
            throw ValidationException::withMessages(['tooth_fdi' => 'Persistensi dicatat pada nomor FDI gigi sulung (kuadran 5–8).']);
        }
        $data['notes'] = filled($data['notes'] ?? null) ? trim($data['notes']) : null;
        $data['details'] = array_filter($data['details'] ?? [], fn (mixed $value): bool => filled($value));
        if ($data['finding_code'] !== 'caries') {
            $data['details'] = array_intersect_key($data['details'], array_flip(['pulpal', 'periapical', 'assessment', 'vitality', 'percussion', 'palpation', 'mobility', 'eruption', 'position', 'morphology', 'endodontic', 'prosthesis', 'material', 'restoration_state', 'prosthesis_region', 'prosthesis_span']));
        }
        if (($data['details']['site'] ?? null) !== 'root') {
            unset($data['details']['root_severity']);
        }
        $defaults = [
            'partial_erupted' => ['eruption' => 'partial'], 'impacted' => ['eruption' => 'impacted'], 'retained_primary' => ['eruption' => 'retained_primary'],
            'non_vital' => ['endodontic' => 'non_vital'], 'root_canal' => ['endodontic' => 'treated'], 'crown' => ['prosthesis' => 'crown'],
            'bridge_pontic' => ['prosthesis' => 'pontic'], 'bridge_abutment' => ['prosthesis' => 'abutment'], 'implant' => ['prosthesis' => 'implant'],
            'sealant' => ['restoration_state' => 'sealant'], 'temporary_restoration' => ['restoration_state' => 'temporary'],
        ];
        foreach ($defaults[$data['finding_code']] ?? [] as $key => $value) {
            if (isset($data['details'][$key]) && $data['details'][$key] !== $value && ! ($data['finding_code'] === 'root_canal' && $data['details'][$key] === 'in_progress')) {
                throw ValidationException::withMessages(['details.'.$key => 'Rincian penyerta tidak sesuai dengan kondisi utama yang dipilih.']);
            }
            $data['details'][$key] ??= $value;
        }
        foreach (['malposition' => 'position', 'anomaly' => 'morphology', 'removable_denture' => 'prosthesis'] as $finding => $key) {
            if ($data['finding_code'] === $finding && ! isset($data['details'][$key])) {
                throw ValidationException::withMessages(['details.'.$key => 'Pilih rincian kondisi yang ditemukan sebelum menyimpan.']);
            }
        }
        if ($data['finding_code'] === 'removable_denture' && ! in_array($data['details']['prosthesis'] ?? '', ['partial_denture', 'complete_denture'], true)) {
            throw ValidationException::withMessages(['details.prosthesis' => 'Pilih gigi tiruan sebagian atau lengkap.']);
        }
        if (in_array($data['details']['prosthesis'] ?? '', ['implant', 'pontic', 'partial_denture', 'complete_denture'], true)
            && (in_array($data['finding_code'], ['caries', 'non_vital', 'root_canal'], true) || filled($data['details']['endodontic'] ?? null) || filled($data['details']['pulpal'] ?? null) || filled($data['details']['vitality'] ?? null))) {
            throw ValidationException::withMessages(['details.prosthesis' => 'Karies, pulpa, sensibilitas, dan PSA dicatat pada gigi alami, bukan implan, pontik, atau gigi tiruan lepasan. Pisahkan konteks gigi yang diperiksa.']);
        }
        if (in_array($data['finding_code'], ['implant', 'bridge_pontic', 'removable_denture', 'missing', 'unerupted'], true)
            && array_intersect(['pulpal', 'periapical', 'endodontic', 'vitality', 'percussion', 'palpation', 'mobility'], array_keys($data['details']))) {
            throw ValidationException::withMessages(['details' => 'Rincian tes gigi alami tidak berlaku pada jenis temuan ini. Catat observasi yang relevan pada catatan pemeriksaan.']);
        }
        if (($data['details']['endodontic'] ?? null) === 'non_vital' && isset($data['details']['pulpal']) && ! in_array($data['details']['pulpal'], ['necrosis', 'uncertain'], true)) {
            throw ValidationException::withMessages(['details.pulpal' => 'Tinjau diagnosis pulpa yang bertentangan dengan kondisi non-vital.']);
        }
        if (in_array($data['details']['endodontic'] ?? '', ['treated', 'in_progress'], true) && isset($data['details']['pulpal']) && ! in_array($data['details']['pulpal'], ['previously_treated', 'uncertain'], true)) {
            throw ValidationException::withMessages(['details.pulpal' => 'Tinjau status pulpa pada gigi yang memiliki riwayat PSA.']);
        }
        if (($data['details']['eruption'] ?? null) === 'retained_primary' && (int) $data['tooth_fdi'][0] < 5) {
            throw ValidationException::withMessages(['details.eruption' => 'Persistensi berlaku untuk gigi sulung.']);
        }
        $isUpper = in_array((int) $data['tooth_fdi'][0], [1, 2, 5, 6], true);
        if (isset($data['details']['prosthesis_region']) && $data['details']['prosthesis_region'] !== ($isUpper ? 'upper' : 'lower')) {
            throw ValidationException::withMessages(['details.prosthesis_region' => 'Regio prostesis harus sesuai rahang gigi yang dicatat.']);
        }
        if (filled($data['details']['prosthesis_span'] ?? null)) {
            $span = array_values(array_unique(preg_split('/[\s,;]+/', trim($data['details']['prosthesis_span']), -1, PREG_SPLIT_NO_EMPTY)));
            if (array_diff($span, OdontogramFinding::toothCodes()) !== [] || ! in_array($data['tooth_fdi'], $span, true)
                || collect($span)->contains(fn (string $tooth): bool => in_array((int) $tooth[0], [1, 2, 5, 6], true) !== $isUpper)) {
                throw ValidationException::withMessages(['details.prosthesis_span' => 'Gunakan nomor FDI dipisahkan koma pada rahang yang sama dan sertakan gigi aktif. Contoh: 14, 15, 16.']);
            }
            $data['details']['prosthesis_span'] = implode(', ', $span);
        }
        if (isset($data['details']['assessment'])) {
            $data['details']['assessment'] = trim($data['details']['assessment']);
        }

        if (in_array($data['finding_code'], ['missing', 'unerupted'], true) && $data['surface'] !== 'W') {
            throw ValidationException::withMessages(['surface' => 'Temuan gigi hilang atau belum erupsi berlaku untuk seluruh gigi.']);
        }

        return $data;
    }
}
