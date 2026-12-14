<?php

namespace Tests;

use App\GeneralConsentService;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\PharmacyStaffCredential;
use App\Models\Poliklinik;
use App\Models\User;
use App\PharmacyClinicalReviewService;
use App\PharmacyStaffAccess;
use App\ProcedureCodingReview;
use App\ProcedureConsentService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\ParallelTesting;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    protected function refreshApplication(): void
    {
        parent::refreshApplication();

        // Independent PHPUnit runs otherwise clean the same Storage::fake root.
        // Keep Laravel's native worker token when running through ParaTest.
        if (! ParallelTesting::token()) {
            ParallelTesting::resolveTokenUsing(static fn () => 'pid_'.getmypid());
            config(['view.compiled' => storage_path('framework/testing/views-pid_'.getmypid())]);
        }

        // A cached config (`artisan optimize`) makes phpunit's forced env vars
        // inert, so the suite would run against the clinical database and
        // RefreshDatabase would truncate it. Refuse to run instead.
        $connection = (string) config('database.default');
        $database = (string) config("database.connections.{$connection}.database");
        if ($database !== ':memory:' && ! str_ends_with($database, '_test')) {
            throw new RuntimeException("Test database must be ':memory:' or end with '_test'; refusing to run against '{$connection}:{$database}'.");
        }
    }

    /**
     * Simulate a database-owner compromise by removing a guard trigger. The
     * syntax is driver specific, and tests only ever run this to prove the
     * application detects tampering; runtime accounts never hold DDL rights.
     */
    protected function dropGuardTrigger(string $table, string $operation = 'update'): void
    {
        $name = 'protect_'.$table.'_'.$operation;

        match ($this->app['db']->connection()->getDriverName()) {
            'pgsql' => $this->app['db']->unprepared("DROP TRIGGER {$name} ON {$table}"),
            default => $this->app['db']->unprepared("DROP TRIGGER {$name}"),
        };
    }

    /**
     * Assert the database refuses a mutation, tolerating PostgreSQL's rule that
     * an error aborts the enclosing transaction. Each attempt runs under its own
     * savepoint, which is rolled back on failure so the surrounding test
     * transaction stays usable.
     */
    protected function assertDatabaseRejects(callable $mutation, string $message): void
    {
        $connection = $this->app['db']->connection();
        $level = $connection->transactionLevel();
        $driver = $connection->getDriverName();
        $savepoint = 'rejects_'.($level + 1);

        // `transaction()` would RELEASE the savepoint on success, which
        // PostgreSQL refuses once the transaction is aborted.
        $connection->statement($driver === 'sqlite' ? "SAVEPOINT {$savepoint}" : "SAVEPOINT {$savepoint}");

        try {
            $mutation();
        } catch (QueryException $exception) {
            $connection->statement($driver === 'sqlite' ? "ROLLBACK TO {$savepoint}" : "ROLLBACK TO SAVEPOINT {$savepoint}");
            $connection->statement($driver === 'sqlite' ? "RELEASE {$savepoint}" : "RELEASE SAVEPOINT {$savepoint}");
            $this->assertStringContainsString($message, $exception->getMessage());

            return;
        }

        $connection->statement($driver === 'sqlite' ? "ROLLBACK TO {$savepoint}" : "ROLLBACK TO SAVEPOINT {$savepoint}");
        $connection->statement($driver === 'sqlite' ? "RELEASE {$savepoint}" : "RELEASE SAVEPOINT {$savepoint}");
        $this->fail('Mutasi bukti klinis seharusnya ditolak database.');
    }

    protected function activeAdmin(): User
    {
        return User::query()->where('role', 'admin')->where('is_active', true)->first()
            ?? User::factory()->create(['role' => 'admin']);
    }

    protected function verifySyntheticPharmacyStaff(User $pharmacist, ?int $poliklinikId = null): void
    {
        $resolvedClinicId = $poliklinikId
            ?? Poliklinik::registrable()->value('id')
            ?? Poliklinik::firstOrCreate(['kode' => 'SYNTH-UMUM'], ['nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true])->id;
        $profile = Nakes::where('user_id', $pharmacist->id)->first();
        $profile ??= Nakes::create(['kode' => 'FARM-TEST-'.$pharmacist->id, 'nama' => 'Apoteker sintetis', 'kategori' => 'medis',
            'jabatan' => 'farmasi', 'user_id' => $pharmacist->id, 'poliklinik_id' => $resolvedClinicId, 'is_active' => true]);
        $profile->update([
            'no_sip' => $profile->no_sip ?: 'SIP-SYNTHETIC',
            'no_str' => $profile->no_str ?: 'STR-SYNTHETIC-'.$profile->id,
            ...($poliklinikId !== null ? ['poliklinik_id' => $poliklinikId] : ($profile->poliklinik_id === null && $resolvedClinicId !== null ? ['poliklinik_id' => $resolvedClinicId] : [])),
        ]);
        if (! app(PharmacyStaffAccess::class)->current($pharmacist)) {
            $admin = User::query()->where('role', 'super_admin')->where('is_active', true)->first()
                ?? User::factory()->create(['role' => 'super_admin', 'is_active' => true]);
            $this->actingAs($admin)->post(route('master.nakes.pharmacy-credential.store', $profile), [
                'current_id' => PharmacyStaffCredential::where('nakes_id', $profile->id)->max('id'),
                'qualification' => 'apoteker', 'reference' => 'Dokumen dan penugasan apoteker sintetis diperiksa untuk fixture.',
                'valid_until' => today()->addMonth()->toDateString(), 'documents_verified' => true, 'signature_password' => 'password',
            ])->assertRedirect()->assertSessionHasNoErrors();
        }
        $this->actingAs($pharmacist);
    }

    protected function reviewSyntheticPharmacyPlan(Kunjungan $visit, User $pharmacist): void
    {
        $this->verifySyntheticPharmacyStaff($pharmacist, $visit->poliklinik_id);
        $service = app(PharmacyClinicalReviewService::class);
        $this->actingAs($pharmacist)->post(route('pelayanan.farmasi.review.store', $visit), [
            'source_hash' => $service->hash($visit->fresh()), 'current_id' => $service->latest($visit)?->id,
            'decision' => 'approved', 'administrative_review' => true, 'pharmaceutical_review' => true, 'clinical_review' => true,
            'notes' => 'Resep dan rencana penyerahan sintetis diperiksa oleh apoteker fixture.',
            'clarification' => 'not_needed', 'signature_password' => 'password',
        ])->assertRedirect()->assertSessionHasNoErrors();
    }

    protected function syntheticPharmacyHandover(): array
    {
        return ['recipient_name' => 'Pasien sintetis', 'recipient_relationship' => 'Pasien sendiri', 'recipient_verified' => true,
            'counseling_completed' => true, 'counseling_notes' => 'Petunjuk penggunaan, penyimpanan dan tindak lanjut dipahami pasien sintetis.'];
    }

    protected function syntheticDirectPharmacyReview(): array
    {
        return ['administrative_review' => true, 'pharmaceutical_review' => true, 'clinical_review' => true,
            'recipient_verified' => true, 'counseling_completed' => true,
            'counseling_notes' => 'Petunjuk penggunaan, penyimpanan dan tindak lanjut dipahami pasien sintetis.'];
    }

    protected function recordSyntheticGeneralConsent(Kunjungan $visit, User $registrar): void
    {
        Storage::fake('local');
        $this->actingAs($registrar)->post(route('general-consent.store', $visit), [
            'request_id' => (string) Str::uuid(), 'current_id' => null,
            'decision' => 'accepted', 'text_version' => GeneralConsentService::VERSION,
            'signer_name' => 'Pasien Sintetis', 'signer_relationship' => 'patient', 'explained' => true,
            'evidence' => UploadedFile::fake()->createWithContent('consent-sintetis.pdf', "%PDF-1.4\nBukti sintetis\n%%EOF"),
        ])->assertSessionHasNoErrors();
    }

    /**
     * Explicitly classify synthetic low-risk procedures used by a test fixture.
     * Production code never calls this helper and no patient decision is manufactured.
     */
    protected function classifySyntheticProceduresAsNotRequiringConsent(Kunjungan $visit, User $doctor): void
    {
        $this->actingAs($doctor);
        foreach ($visit->tindakanKunjungan()->where('consent_review_required', true)->orderBy('id')->get() as $procedure) {
            if ($procedure->coding_status === 'unresolved' && blank($procedure->kode_icd9cm)) {
                $this->post(route('pelayanan.pemeriksaan.tindakan.coding', [$visit, $procedure]), [
                    'revision' => app(ProcedureCodingReview::class)->revision($procedure),
                    'classification' => 'not_applicable', 'reviewed' => true,
                    'reason' => 'Fixture perawatan suportif tanpa prosedur medis berkode, ditinjau dokter sintetis.',
                ])->assertSessionHasNoErrors();
                $procedure->refresh();
            }
            if ($procedure->informedConsents()->exists()) {
                continue;
            }
            $this->post(route('procedure-consent.store', [$visit, $procedure]), [
                'request_id' => (string) Str::uuid(), 'current_id' => null,
                'plan_hash' => app(ProcedureConsentService::class)->planHash($procedure),
                'text_version' => ProcedureConsentService::VERSION,
                'decision' => 'not_required', 'signature_password' => 'password', 'explained' => true,
                'reason' => 'Fixture tindakan risiko rendah yang ditinjau eksplisit oleh dokter sintetis.',
                'explanation' => [
                    'indication' => 'Indikasi fixture telah ditinjau', 'method' => 'Metode fixture telah ditinjau',
                    'benefits' => 'Manfaat fixture telah ditinjau', 'risks' => 'Risiko fixture telah ditinjau',
                    'alternatives' => 'Alternatif fixture telah ditinjau', 'without_procedure' => 'Konsekuensi fixture telah ditinjau',
                    'prognosis' => 'Prognosis fixture telah ditinjau',
                ],
            ])->assertSessionHasNoErrors();
        }
    }

    protected function expandSyntheticDiagnosisPopulation(Kunjungan $visit, int $additionalPatients = 4): void
    {
        $visit->load(['pasien', 'pemeriksaan.diagnosa']);
        for ($index = 0; $index < $additionalPatients; $index++) {
            $patient = $visit->pasien->replicate();
            $patient->no_rm = $visit->pasien->no_rm.'-POP-'.$visit->id.'-'.$index;
            $patient->nik = null;
            $patient->nip = null;
            $patient->kepesertaan_id = null;
            $patient->save();
            $copy = $visit->replicate();
            $copy->no_kunjungan = $visit->no_kunjungan.'-POP-'.$index;
            $copy->pasien_id = $patient->id;
            $copy->save();
            $examination = $visit->pemeriksaan->replicate();
            $examination->kunjungan_id = $copy->id;
            $examination->save();
            foreach ($visit->pemeriksaan->diagnosa as $diagnosis) {
                $row = $diagnosis->replicate();
                $row->pemeriksaan_id = $examination->id;
                $row->save();
            }
        }
    }

    protected function beginNursingAssessment(Kunjungan $visit): static
    {
        $current = $visit->fresh(['screening']);
        if (in_array($current->status, ['menunggu', 'screening'], true) && ! $current->screening?->started_at) {
            $staff = Nakes::where('poliklinik_id', $current->poliklinik_id)
                ->whereIn('jabatan', ['perawat', 'bidan', 'terapis_gigi'])->where('is_active', true)->first();
            $this->post(route('pelayanan.screening.start', $visit), [
                'petugas_id' => $staff?->id, 'assistance_reason' => 'Memulai pengkajian untuk pengujian alur pelayanan',
            ]);
        }

        return $this;
    }
}
