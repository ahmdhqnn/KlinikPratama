# Poli Scoping, Specific Clinic Services & 2-Way Direct Dispensing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement explicit `super_admin` + poli-scoped `admin` & `pendaftaran` roles, per-clinic `layanan_poli` integrated across all clinical/admin roles, and a stateful 2-way `farmasi_mandiris` (Obat Langsung) workflow between Dokter and Farmasi with real-time notifications and RME-safe aggregate reporting.

**Architecture:** Introduce `users.poliklinik_id` with a centralized `App\ClinicScopeResolver` and explicit `super_admin` role so every controller, middleware, policy, and Inertia sidebar enforces strict clinic isolation without regressions. Add `layanan_poli` managed inside `Master\PoliklinikController` and linked to `kunjungan.layanan_poli_id` across registration, queues, clinical views, prints, reports, and exports. Evolve `farmasi_mandiris` into a 5-state workflow (`menunggu_verifikasi`, `siap_diserahkan`, `diserahkan`, `ditolak`, `dibatalkan`) mediated by `App\DirectMedicineWorkflowService`, deducting FEFO stock and writing immutable `PharmacyDirectReview` exclusively on final pharmacist handover while reusing Inertia shared queue polling and actionable Sonner toasts.

**Tech Stack:** Laravel 13 (PHP 8.3+), PostgreSQL (default) / SQLite `:memory:` (Feature tests) / MySQL-compatible migrations, Inertia.js v3 + React 19 + TypeScript 5.9, Tailwind CSS v4, Radix UI, Lucide Icons, Sonner, Maatwebsite Excel v4, PHPUnit 12, Node `--test`.

**Spec:** [2026-12-08-poli-scoping-and-direct-dispensing-design.md](file:///c:/Project/LARAVEL/klinik-pratama/docs/superpowers/specs/2026-12-08-poli-scoping-and-direct-dispensing-design.md)

## Global Constraints

- Default DB connection is PostgreSQL (`pgsql`); PHPUnit Feature suite runs on SQLite `:memory:`; partial unique index migrations MUST support `sqlite`, `pgsql` (`WHERE is_active`), `mysql`/`mariadb` (virtual generated column), and `sqlsrv`.
- Any migration altering `kunjungan` or `farmasi_mandiris` MUST explicitly restore SQLite `BEFORE DELETE` triggers (`protect_kunjungan_delete`, `protect_farmasi_mandiris_delete`) in both `up()` and `down()`.
- `pharmacy_direct_reviews` is immutable (`UPDATE`/`DELETE` blocked by DB triggers & Eloquent) with a 1:1 unique `farmasi_mandiri_id` and non-null `credential_id` (`pharmacy_staff_credentials`); create it ONLY once during final pharmacist handover.
- RME Privacy: non-clinical roles (`super_admin`, `admin`, `pendaftaran`) MUST NEVER see patient-identifiable direct-dispensing records or open `?bagian=obat-langsung` on Patient Profile; admin direct-dispensing reporting is strictly aggregate-only.
- Canonical `super_admin` emails remain `admin@kemenpar.go.id` (`KemenparPreReleaseSeeder`) and `admin@klinik.com` (`DatabaseSeeder`); Admin Poli use `admin.umum@...` & `admin.gigi@...`; Pendaftaran Poli use `pendaftaran.umum@...` & `pendaftaran.gigi@...`.
- Doctor verification on direct medicines requires BOTH checkboxes (`doctor_clinical_checked` = *"Indikasi, dosis, alergi, interaksi dan kontraindikasi telah diperiksa"*, `doctor_counseling_given` = *"Konseling penggunaan, penyimpanan dan tindak lanjut telah diberikan"*) and NO Signing PIN.
- All active `jenis = 'obat'` items in the clinic's depo (filtered by `Obat::forClinicType`) are eligible for direct dispensing; stock is deducted via FEFO ONLY at pharmacist handover (`status` -> `diserahkan`).
- Polling interval in `app-layout.tsx` is 15 seconds (+ window focus) for `dokter`, `farmasi`, and `perawat`.
- Every `farmasi_mandiris` report, export, patient history list, and print endpoint MUST guard/filter `status = 'diserahkan'` so pending/rejected/cancelled rows never pollute dispensed reports.

## Review Focus

1. **Cross-poli outgoing referral button leak on Patient Profile:** Admin Poli Umum / Pendaftaran Poli Umum viewing a patient with an open outgoing referral to Poli Gigi must NOT see a `"Jadwalkan Poli Gigi"` registration button (pinned in Task 3).
2. **Inactive or cross-poli `layanan_poli_id` on visit edit:** Editing a visit whose previously assigned `layanan_poli_id` is now inactive must succeed when unchanged, while submitting a `layanan_poli_id` belonging to another poliklinik must fail with 422 (pinned in Task 6).
3. **Concurrent / double-dispense & stock drop before handover:** Calling pharmacist handover twice on the same `farmasi_mandiris` or when usable FEFO stock dropped below `jumlah` after doctor approval must abort cleanly without double stock deduction or duplicate `PharmacyDirectReview` (pinned in Task 7 & Task 8).
4. **Doctor viewing Patient Profile for direct-medicine-only patient (0 visits):** A doctor must be able to open `/pelayanan/pasien/{id}` and `?bagian=obat-langsung` for a patient who has a `farmasi_mandiris` row in the doctor's poli even with zero prior `kunjungan`, while still receiving 403/404 for another poli's patient (pinned in Task 9).
5. **SQLite retention trigger survival after migrations:** After running all new migrations on SQLite, executing a raw `DELETE` on `kunjungan` or `farmasi_mandiris` must still fail with the retention trigger error (pinned in Task 5 & Task 7).

---

## File Structure Map

### Backend — Create
- `database/migrations/2026_12_08_100000_add_poli_scoping_to_users_and_super_admin_role.php` — `users.poliklinik_id`, existing admin/pendaftaran upgrade, multi-driver unique slot constraints.
- `database/migrations/2026_12_08_110000_create_layanan_poli_and_link_kunjungan.php` — `layanan_poli` table, `kunjungan.layanan_poli_id`, default clinic services seed, SQLite trigger restore.
- `database/migrations/2026_12_08_120000_upgrade_farmasi_mandiris_for_two_way_verification.php` — stateful columns on `farmasi_mandiris`, nullable `petugas_id`/`diserahkan_pada`, backfill `requested_by`, SQLite trigger restore.
- `app/ClinicScopeResolver.php` — centralized clinic/depo resolution & authorization for all 6 roles.
- `app/Http/Middleware/EnsureSuperAdminRole.php` — strict `super_admin`-only middleware.
- `app/Models/LayananPoli.php` — per-clinic service catalog model.
- `app/DirectMedicineWorkflowService.php` — atomic state transitions for pharmacist request, doctor recommendation, doctor verification (approve/adjust/reject), pharmacist handover (FEFO + review), and cancellation.
- `app/Http/Controllers/DokterObatLangsungController.php` — doctor direct-medicine queue, recommendation, quick verification, cancel, and print endpoints.

### Backend — Modify
- `app/Models/User.php`, `app/Models/Poliklinik.php`, `app/Models/Kunjungan.php`, `app/Models/FarmasiMandiri.php`, `app/StaffAccountAccess.php`, `app/ClinicalWorkflowSettings.php`, `app/PracticeScheduleAccess.php`, `app/AdminClinicalAssistance.php`, `app/PersediaanRecorder.php`, `app/VisitSchedulingService.php`, `app/VisitQueryService.php`, `app/PatientProfileSections.php`, `app/VisitCancellation.php`.
- `app/Policies/KunjunganPolicy.php`, `app/Policies/PatientDocumentPolicy.php`.
- `app/Http/Middleware/EnsureAdminRole.php`, `app/Http/Middleware/EnsureRegistrationRole.php`, `app/Http/Middleware/ProtectClinicalInformation.php`, `app/Http/Middleware/AuditAdminAssistanceFailures.php`, `app/Http/Middleware/HandleInertiaRequests.php`, `app/Http/Middleware/RedirectRegistrationRole.php`.
- `app/Http/Controllers/DashboardController.php`, `UserController.php`, `Master/PoliklinikController.php`, `Master/NakesController.php`, `Master/PharmacyCredentialController.php`, `Master/ObatController.php`, `Stok/PersediaanController.php`, `Pendaftaran/RegistrationController.php`, `Pelayanan/KunjunganController.php`, `Pelayanan/PasienController.php`, `Pelayanan/ScreeningController.php`, `Pelayanan/TindakanPerawatController.php`, `Pelayanan/PemeriksaanController.php`, `Pelayanan/FarmasiController.php`, `PerawatDashboardController.php`, `DokterDashboardController.php`, `FarmasiDashboardController.php`, `FarmasiMandiriController.php`, `AdminReportController.php`, `AggregateClinicalReportController.php`, `LaporanController.php`, `AdminActivityLogController.php`, `AdminAssistanceAuditController.php`, `KepesertaanController.php`.
- `app/Exports/KunjunganExport.php`, `ScreeningExport.php`, `PemeriksaanExport.php`, `FarmasiMandiriExport.php`.
- `routes/web.php`, `database/seeders/DatabaseSeeder.php`, `database/seeders/KemenparPreReleaseSeeder.php`.

### Frontend — Create
- `resources/js/pages/farmasi/pemberian-obat/serahkan.tsx` — pharmacist handover & 5-checkbox review page displaying doctor verification badge & adjustment diff.
- `resources/js/pages/dokter/obat-langsung/index.tsx` — doctor direct-medicine queue (pending verification with quick-verify modal + history/recommendations).
- `resources/js/pages/dokter/obat-langsung/form.tsx` — doctor direct-medicine recommendation form with pre-filled patient & 2 mandatory checkboxes.
- `resources/js/pages/laporan/obat-langsung-agregat.tsx` — RME-safe aggregate direct-dispensing report for Super Admin & Admin Poli.

### Frontend — Modify
- `resources/js/layouts/app-layout.tsx`, `resources/js/lib/navigation.ts`, `resources/js/types/index.ts` (or shared prop types).
- `resources/js/pages/users/index.tsx`, `master/poliklinik/{index,show}.tsx`, `master/nakes/index.tsx`, `master/obat/index.tsx`, `stok/persediaan/*.tsx`.
- `resources/js/components/pendaftaran/visit-fields.tsx`, `resources/js/components/kunjungan/{visit-fields,patient-context-bar}.tsx`, `resources/js/components/dashboard/{visit-table,visit-action-buttons}.tsx`.
- `resources/js/pages/pendaftaran/{dashboard,pendaftaran-baru,edit-kunjungan,kunjungan-per-poli,cetak-antrian,rujukan-internal,jadwal-praktik,laporan-kunjungan}.tsx`, `resources/js/components/pendaftaran/registered-patient-form.tsx`.
- `resources/js/pages/pelayanan/kunjungan/{index,antrian,show,form}.tsx`, `pelayanan/screening/{index,history,show,print}.tsx`, `pelayanan/tindakan/index.tsx`, `pelayanan/pemeriksaan/{index,show}.tsx`, `pelayanan/farmasi/{index,show}.tsx`, `pelayanan/pasien/{show,rekam-medis}.tsx`.
- `resources/js/pages/dokter/{dashboard,patients,appointments}.tsx`, `resources/js/pages/farmasi/{dashboard,laporan,pasien}.tsx`, `resources/js/pages/farmasi/pemberian-obat/{index,form,cetak}.tsx`, `resources/js/pages/admin/laporan/index.tsx`, `resources/js/pages/laporan/{kunjungan,agregat}.tsx`.

---

## Phase 1 — Domain 1: Super Admin, 2 Admin Poli & 2 Pendaftaran Poli

### Task 1: Role Architecture, `users.poliklinik_id` Migration, Multi-Driver Uniqueness, `ClinicScopeResolver`, & Seeders

**Files:**
- Create: `database/migrations/2026_12_08_100000_add_poli_scoping_to_users_and_super_admin_role.php`
- Create: `app/ClinicScopeResolver.php`
- Modify: `app/Models/User.php`
- Modify: `app/StaffAccountAccess.php`
- Modify: `database/seeders/DatabaseSeeder.php`
- Modify: `database/seeders/KemenparPreReleaseSeeder.php`
- Test: `tests/Feature/ClinicScopeAndRoleSlotsTest.php`
- Modify Test: `tests/Feature/StaffAccountAccessTest.php`

**Interfaces:**
- Consumes: `App\Models\Poliklinik::scopeRegistrable()`, `App\PerawatClinicResolver`, `App\FarmasiClinicResolver`.
- Produces:
  - `User::ROLES = ['super_admin', 'admin', 'dokter', 'perawat', 'farmasi', 'pendaftaran']`
  - `User::POLI_SLOT_ROLES = ['admin', 'pendaftaran']`
  - `User::poliklinik(): BelongsTo`, `User::isSuperAdmin(): bool`, `User::isPoliAdmin(): bool`, `User::isAnyAdmin(): bool`, `User::isAdmin(): bool` (returns `isAnyAdmin()`), `User::occupiedRoleSlots(?int $except = null): array{super_admin: bool, admin: list<int>, pendaftaran: list<int>}`
  - `StaffAccountAccess::save(string $role, bool $needsSlot, ?int $except, Closure $save, string $field = 'role', ?int $poliklinikId = null): void`
  - `ClinicScopeResolver::clinicId(User $user): ?int`, `requireClinicId(User $user): int`, `clinic(User $user): ?Poliklinik`, `depoId(User $user): ?int`, `authorizeClinic(User $user, ?int $poliklinikId): void`

- [ ] **Step 1: Write failing tests for role slots, DB uniqueness, and `ClinicScopeResolver`**

Create `tests/Feature/ClinicScopeAndRoleSlotsTest.php`:
```php
public function test_allows_one_super_admin_and_one_admin_and_pendaftaran_per_active_poli(): void
{
    // Create Poli Umum & Poli Gigi; assert 1 active super_admin succeeds, 2nd active super_admin fails at StaffAccountAccess & DB unique level.
    // Assert 1 active admin for PU + 1 active admin for PG succeed; 2nd active admin for PU fails with ValidationException & DB UniqueConstraintViolationException.
    // Assert 1 active pendaftaran for PU + 1 active pendaftaran for PG succeed; 2nd active pendaftaran for PG fails.
}

public function test_clinic_scope_resolver_resolves_and_authorizes_every_role(): void
{
    // super_admin -> clinicId() === null, authorizeClinic(any) passes.
    // admin(PU) & pendaftaran(PU) -> clinicId() === PU->id, authorizeClinic(PU->id) passes, authorizeClinic(PG->id) throws 403.
    // admin(null) -> requireClinicId() throws 403.
}

public function test_kemenpar_seeder_creates_super_admin_two_poli_admins_and_two_registrations_idempotently(): void
{
    // Seed twice; assert admin@kemenpar.go.id is super_admin (poliklinik_id null),
    // admin.umum@kemenpar.go.id & pendaftaran.umum@kemenpar.go.id bound to PU,
    // admin.gigi@kemenpar.go.id & pendaftaran.gigi@kemenpar.go.id bound to PG,
    // and both admin poli accounts have signing PIN configured.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/ClinicScopeAndRoleSlotsTest.php`
Expected: FAIL (class `ClinicScopeResolver` / column `poliklinik_id` / role `super_admin` missing).

- [ ] **Step 3: Implement migration `2026_12_08_100000_add_poli_scoping_to_users_and_super_admin_role.php`**

- Add `poliklinik_id` (`nullable()->after('role')->constrained('poliklinik')->nullOnDelete()`) + index `['role', 'poliklinik_id', 'is_active']`.
- Data upgrade: promote existing `users` with `role = 'admin'` and `poliklinik_id IS NULL` to `role = 'super_admin'`; backfill existing `role = 'pendaftaran'` with `poliklinik_id IS NULL` to active `jenis = 'umum'` clinic if present.
- Drop `users_active_single_role_unique` (plus `active_single_role` virtual column on `mysql`/`mariadb`).
- Create `users_active_super_admin_unique` and `users_active_poli_slot_unique` across `sqlite`/`sqlsrv` (`is_active = 1`), `pgsql` (`is_active`), and `mysql`/`mariadb` (virtual generated columns `active_super_admin_slot` and `active_poli_role_slot`). Implement clean `down()`.

- [ ] **Step 4: Update `app/Models/User.php`, `app/StaffAccountAccess.php`, create `app/ClinicScopeResolver.php`, and update seeders**

- `User`: add `'poliklinik_id'` to `$fillable`, cast `'poliklinik_id' => 'integer'`, add `ROLES`, `POLI_SLOT_ROLES`, `poliklinik()`, `isSuperAdmin()`, `isPoliAdmin()`, `isAnyAdmin()`, `isAdmin()` -> `isAnyAdmin()`, `supportsSigningPin()` includes `'super_admin'`, `occupiedRoleSlots()`, dynamic `role_label` appending clinic name for poli-scoped `admin`/`pendaftaran` when relation loaded/present.
- `StaffAccountAccess`: enforce slot uniqueness per `super_admin` (global) and `(role, poliklinik_id)` for `admin`/`pendaftaran`.
- `ClinicScopeResolver`: implement `clinicId()`, `requireClinicId()`, `clinic()`, `depoId()`, `authorizeClinic()` delegating `perawat`/`farmasi` to existing resolvers and reading `$user->poliklinik_id` for `admin`/`pendaftaran` and `$user->nakes?->poliklinik_id` for `dokter`.
- `DatabaseSeeder` & `KemenparPreReleaseSeeder`: seed canonical `super_admin` (`admin@klinik.com` / `admin@kemenpar.go.id`), 2 `admin` (`admin.umum@...`, `admin.gigi@...` with Signing PIN), and 2 `pendaftaran` (`pendaftaran.umum@...`, `pendaftaran.gigi@...`); remove `where('role', ...)` fallback overwrite in `KemenparPreReleaseSeeder`.
- Update `tests/Feature/StaffAccountAccessTest.php` for the new slot semantics (`super_admin` single global; `admin` & `pendaftaran` single per poli).

- [ ] **Step 5: Run tests to verify they pass**

Run: `php artisan test tests/Feature/ClinicScopeAndRoleSlotsTest.php tests/Feature/StaffAccountAccessTest.php`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add database/migrations/2026_12_08_100000_add_poli_scoping_to_users_and_super_admin_role.php app/ClinicScopeResolver.php app/Models/User.php app/StaffAccountAccess.php database/seeders/ tests/Feature/ClinicScopeAndRoleSlotsTest.php tests/Feature/StaffAccountAccessTest.php
git commit -m "feat: add super_admin role, users.poliklinik_id slots, and ClinicScopeResolver"
```

---

### Task 2: Middleware, Route Boundaries, Policies, & Global Inertia Shared Props

**Files:**
- Create: `app/Http/Middleware/EnsureSuperAdminRole.php`
- Modify: `app/Http/Middleware/EnsureAdminRole.php`
- Modify: `app/Http/Middleware/EnsureRegistrationRole.php`
- Modify: `app/Http/Middleware/ProtectClinicalInformation.php`
- Modify: `app/Http/Middleware/AuditAdminAssistanceFailures.php`
- Modify: `app/Http/Middleware/HandleInertiaRequests.php`
- Modify: `app/ClinicalWorkflowSettings.php`
- Modify: `app/PracticeScheduleAccess.php`
- Modify: `app/AdminClinicalAssistance.php`
- Modify: `app/Policies/KunjunganPolicy.php`
- Modify: `app/Policies/PatientDocumentPolicy.php`
- Modify: `routes/web.php`
- Test: `tests/Feature/SuperAdminVsPoliAdminBoundaryTest.php`
- Modify Tests: `tests/Feature/RouteAccessInventoryTest.php`, `tests/Feature/RoleBoundaryTest.php`, `tests/Feature/ClinicalSecurityHardeningTest.php`

**Interfaces:**
- Consumes: `User::{isSuperAdmin,isPoliAdmin,isAnyAdmin}`, `ClinicScopeResolver`.
- Produces:
  - `EnsureSuperAdminRole` middleware (registered in `RouteAccessInventoryTest` accepted boundary list).
  - `HandleInertiaRequests` shared `auth.user`: `{ id, name, email, role, roleLabel, isSuperAdmin, clinicId, clinicType, clinicName, canManageMedicines, photoUrl, hasSigningPin, mustSetupSigningPin }`.
  - Scoped `adminQueues` for `admin` (unscoped for `super_admin`) and scoped `registrationReferralCount` (`ke_poli_id = clinicId`) for `pendaftaran`.
  - Split `/master/obat` routes: read routes (`index`, `stok`, `export`) allow `super_admin`, `admin`, and `farmasi` (when `canManageMedicines`); write routes (`store`, `update`, `destroy`, `import`) require `EnsureWorkflowAccess:medicine` where `ClinicalWorkflowSettings::canManageMedicines()` returns `true` for `super_admin` and eligible `farmasi`, and **`false` for `admin` (Admin Poli)**.

- [ ] **Step 1: Write failing boundary tests for Super Admin vs Admin Poli vs Pendaftaran Poli**

Create `tests/Feature/SuperAdminVsPoliAdminBoundaryTest.php`:
```php
public function test_poli_admin_is_blocked_from_super_admin_exclusive_routes(): void
{
    // Admin Poli Umum hits GET /setting, GET /master/terminologi-klinis, GET /master/template-persetujuan,
    // POST /persuratan/template, POST /pendaftaran/jadwal-praktik/libur, POST /master/obat,
    // DELETE /kepesertaan/{id}, DELETE /pelayanan/pasien/{id}, POST /pelayanan/pasien/gabung -> all 403.
    // Super Admin accesses them cleanly (non-403).
}

public function test_handle_inertia_requests_scopes_admin_queues_and_registration_referrals_by_poli(): void
{
    // Seed 1 pending examination in PU and 1 in PG; 1 open referral to PU and 1 to PG.
    // Assert Admin Poli Umum receives adminQueues.examinations === 1 (Super Admin === 2).
    // Assert Pendaftaran Poli Umum receives registrationReferralCount === 1 and auth.user.clinicName === 'Poli Umum'.
}

public function test_super_admin_and_poli_admin_still_cannot_open_clinical_pharmacy_routes(): void
{
    // Both super_admin and admin(PU) receive 403 on GET /pelayanan/farmasi and GET /farmasi/pemberian-obat.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/SuperAdminVsPoliAdminBoundaryTest.php`
Expected: FAIL (403 checks fail because Admin Poli currently passes `EnsureAdminRole` on global routes).

- [ ] **Step 3: Implement `EnsureSuperAdminRole`, update middleware, policies, settings, and `routes/web.php`**

- Create `EnsureSuperAdminRole`: `abort_unless($request->user()?->isSuperAdmin(), 403, ...)`.
- `EnsureAdminRole`: `abort_unless($request->user()?->isAnyAdmin(), 403, ...)`.
- `EnsureRegistrationRole`: allow `super_admin`, `admin`, `pendaftaran`.
- `routes/web.php`:
  - Add `super_admin` alongside `admin` in all `EnsureRole:admin,...` groups where Super Admin operates.
  - Move Super-Admin-only routes to `EnsureSuperAdminRole`: `/setting/*`, `/master/terminologi-klinis*`, `/master/template-persetujuan*`, `/persuratan/template*`, `/pendaftaran/jadwal-praktik/libur*`, `/kepesertaan/{kepesertaan}` DELETE, `/pelayanan/pasien/{destroy,gabung,export}`.
  - Split `/master/obat`: GET read routes (`index`, `stok`, `export`) allow `super_admin`, `admin`, or `canManageMedicines`; POST/PUT/DELETE mutations guarded by `EnsureWorkflowAccess:medicine`.
- `ClinicalWorkflowSettings`: `canManageMedicines()` returns `true` for `super_admin`, `false` for `admin`, per-setting for `farmasi`; `canManageMembership()` and `canRecordGeneralConsent()` check `$user->isAnyAdmin()`.
- `PracticeScheduleAccess`: `canManage()` allows `isAnyAdmin()`; `authorizeClinic()` enforces `ClinicScopeResolver::authorizeClinic()` for `admin`, `pendaftaran`, and `perawat`.
- `KunjunganPolicy` & `PatientDocumentPolicy` & `ProtectClinicalInformation` & `AdminClinicalAssistance` & `AuditAdminAssistanceFailures`: recognize `super_admin` alongside `admin` (preserving strict clinical privacy blocks on `pharmacy`, `examination`, `screening`, `nursing`, `history`, and non-administrative documents).
- `HandleInertiaRequests`: resolve `$practiceClinic` via `ClinicScopeResolver::clinic($user)`, share `isSuperAdmin` and `clinicId`, scope `adminQueues` via `NurseQueueCounts::forClinic($clinicId)` + clinic-filtered `examinations`/`handovers` when `isPoliAdmin()`, and scope `registrationReferralCount` to `ke_poli_id = $clinicId`.
- Update `RouteAccessInventoryTest` to accept `EnsureSuperAdminRole` as a valid role boundary middleware.

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test tests/Feature/SuperAdminVsPoliAdminBoundaryTest.php tests/Feature/RouteAccessInventoryTest.php tests/Feature/RoleBoundaryTest.php tests/Feature/ClinicalSecurityHardeningTest.php`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Http/Middleware/ app/Policies/ app/ClinicalWorkflowSettings.php app/PracticeScheduleAccess.php app/AdminClinicalAssistance.php routes/web.php tests/Feature/SuperAdminVsPoliAdminBoundaryTest.php tests/Feature/RouteAccessInventoryTest.php tests/Feature/RoleBoundaryTest.php tests/Feature/ClinicalSecurityHardeningTest.php
git commit -m "feat: enforce Super Admin vs Admin Poli middleware, policies, and scoped Inertia queues"
```

---

### Task 3: Poli-Scoped Backend Controllers (Dashboard, Users, Nakes & SIP/STR, Master/Persediaan, Registration, Pasien, Reports & Audit)

**Files:**
- Modify: `app/Http/Controllers/DashboardController.php`
- Modify: `app/Http/Controllers/UserController.php`
- Modify: `app/Http/Controllers/Master/PoliklinikController.php`
- Modify: `app/Http/Controllers/Master/NakesController.php`
- Modify: `app/Http/Controllers/Master/PharmacyCredentialController.php`
- Modify: `app/Http/Controllers/Master/ObatController.php`
- Modify: `app/Http/Controllers/Stok/PersediaanController.php`
- Modify: `app/Http/Controllers/Pendaftaran/RegistrationController.php`
- Modify: `app/Http/Controllers/Pelayanan/KunjunganController.php`
- Modify: `app/Http/Controllers/Pelayanan/PasienController.php`
- Modify: `app/PatientProfileSections.php`
- Modify: `app/VisitCancellation.php`
- Modify: `app/Http/Controllers/AdminReportController.php`
- Modify: `app/Http/Controllers/AggregateClinicalReportController.php`
- Modify: `app/Http/Controllers/LaporanController.php`
- Modify: `app/Http/Controllers/AdminActivityLogController.php`
- Modify: `app/Http/Controllers/AdminAssistanceAuditController.php`
- Modify: `app/Http/Controllers/Pelayanan/ScreeningController.php`
- Modify: `app/Http/Controllers/Pelayanan/TindakanPerawatController.php`
- Modify: `app/Http/Controllers/Pelayanan/PemeriksaanController.php`
- Modify: `app/Http/Controllers/DokterDashboardController.php`
- Test: `tests/Feature/PoliAdminAndRegistrationScopingTest.php`

**Interfaces:**
- Consumes: `ClinicScopeResolver`, `StaffAccountAccess`, `User::occupiedRoleSlots()`.
- Produces:
  - `UserController` props: `occupiedRoleSlots`, `clinics`, `allowedRoles`, `clinicLocked`, `scopedClinicId`.
  - `RegistrationController` & `KunjunganController` props: `clinicLocked: bool`, `scopedClinicId: ?int` (true for `admin` Poli & `pendaftaran` Poli; false for `super_admin`).
  - `PatientProfileSections` referral actions: `"Jadwalkan ..."` ONLY generated if `$user->isSuperAdmin()` OR `(int) $referral->ke_poli_id === $scopedClinicId` (**Review Focus #1**).

- [ ] **Step 1: Write failing tests covering Admin Poli & Pendaftaran Poli scoping (including Review Focus #1)**

Create `tests/Feature/PoliAdminAndRegistrationScopingTest.php`:
```php
public function test_poli_admin_can_manage_own_poli_users_nakes_and_pharmacist_credentials_but_not_other_poli(): void
{
    // Admin Poli Umum creates perawat/dokter/farmasi/pendaftaran in PU -> 302 success.
    // Admin Poli Umum attempts to create super_admin, admin, or staff in PG -> 403/422.
    // Admin Poli Umum verifies SIP/STR credential for PU pharmacist using Admin Poli Signing PIN -> 302 success; for PG pharmacist -> 403.
}

public function test_poli_admin_and_pendaftaran_cannot_register_edit_or_cancel_visits_for_other_poli(): void
{
    // Pendaftaran PU & Admin PU submit storePasienBaru/storePasienLama/KunjunganController::store with PG poliklinik_id -> 403/422.
    // Trying to edit/cancel/print ticket for a PG visit -> 403/404.
    // Patient search remains global: Pendaftaran PG finds a patient originally registered at PU without duplicating no_rm.
}

public function test_patient_profile_hides_schedule_button_for_outgoing_cross_poli_referral(): void
{
    // Review Focus #1: Patient has visit in PU with open RujukanInternal from PU -> PG.
    // When Pendaftaran PU or Admin PU views /pelayanan/pasien/{id}?bagian=rujukan, no action URL points to pendaftaran-baru for PG.
    // When Pendaftaran PG views /pendaftaran/rujukan-internal, incoming PG referral IS actionable to register.
}

public function test_poli_admin_master_obat_is_read_only_and_persediaan_is_locked_to_own_depo(): void
{
    // Admin PU GET /master/obat -> 200 with canManageMedicines=false & PU-filtered items.
    // Admin PU GET /stok/persediaan -> scoped to DEPO-PU only; mutating a DEPO-PG batch -> 403.
}

public function test_poli_admin_reports_and_audit_logs_are_scoped_to_own_poli(): void
{
    // AggregateClinicalReportController, LaporanController::kunjungan, AdminActivityLogController, AdminAssistanceAuditController,
    // and Screening/Tindakan/Pemeriksaan/Dokter admin reports return only PU rows for Admin PU and all rows for Super Admin.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/PoliAdminAndRegistrationScopingTest.php`
Expected: FAIL.

- [ ] **Step 3: Apply `ClinicScopeResolver` scoping across all listed controllers & services**

- `DashboardController`: scope counts, 7-day chart, and `Obat::withStockAlert($depoId)` to `$clinicId` when `isPoliAdmin()`; allow optional `?poli=umum|gigi` filter for `super_admin`.
- `UserController`: allow `super_admin` all roles; restrict `admin` Poli to managing only `['dokter', 'perawat', 'farmasi', 'pendaftaran']` belonging to their own `poliklinik_id` (both via `users.poliklinik_id` and `nakes.poliklinik_id`); pass `poliklinik_id` validation (`required` for `admin`/`pendaftaran`, `prohibited`/null for `super_admin`) into `StaffAccountAccess::save(...)`.
- `Master\PoliklinikController`: `index()` redirects Admin Poli straight to `master.poliklinik.show($myClinicId)` (or returns only their clinic); `show()`, `storeRuang()`, `updateRuang()`, `storeTindakan()`, `updateTindakan()` call `ClinicScopeResolver::authorizeClinic()`.
- `Master\NakesController` & `Master\PharmacyCredentialController`: scope list & mutations to Admin Poli's `poliklinik_id` (locked on store/update); allow Admin Poli to verify/revoke SIP/STR credentials for pharmacists in their own poli via `authorizeClinic($user, $nakes->poliklinik_id)`.
- `Master\ObatController` & `Stok\PersediaanController`: filter `ObatController::index/stok/export` by `forClinicType` and `$depoId` for Admin Poli (`canManage = false`); lock `PersediaanController` depo selection & batch mutations to `$depoId` for Admin Poli.
- `RegistrationController`, `KunjunganController`, `VisitCancellation`: lock `poliklinik_id` to `$scopedClinicId` for `admin` Poli & `pendaftaran` Poli on all create/edit/update/confirm/cancel/ticket/show/queue/report endpoints; keep `searchPasien` / `searchPatients` global; scope `rujukanInternal()` to `(ke_poli_id = $clinicId OR dari_poli_id = $clinicId)` marking `canRegister` true only when `ke_poli_id === $clinicId`.
- `PasienController` & `PatientProfileSections`: scope `authorizedVisits()` for `admin` Poli & `pendaftaran` Poli to their `poliklinik_id` (while keeping patient identity record accessible globally so cross-poli registration works); enforce Review Focus #1 in `PatientProfileSections::actions()` for `rujukan`.
- `AggregateClinicalReportController`, `LaporanController`, `AdminReportController`, `AdminActivityLogController`, `AdminAssistanceAuditController`, `ScreeningController`, `TindakanPerawatController`, `PemeriksaanController`, `DokterDashboardController`: apply `$clinicId = app(ClinicScopeResolver::class)->clinicId($request->user())` to scope all queries/exports when non-null (Admin Poli) while keeping Super Admin global + filterable.

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test tests/Feature/PoliAdminAndRegistrationScopingTest.php`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Http/Controllers/ app/PatientProfileSections.php app/VisitCancellation.php tests/Feature/PoliAdminAndRegistrationScopingTest.php
git commit -m "feat: scope admin and registration controllers per poliklinik"
```

---

### Task 4: Frontend Navigation, Role Badges, & Poli-Scoped Admin / Pendaftaran UI

**Files:**
- Modify: `resources/js/layouts/app-layout.tsx`
- Modify: `resources/js/lib/navigation.ts`
- Modify: `resources/js/pages/users/index.tsx`
- Modify: `resources/js/pages/master/nakes/index.tsx`
- Modify: `resources/js/pages/master/obat/index.tsx`
- Modify: `resources/js/pages/stok/persediaan/index.tsx`
- Modify: `resources/js/pages/pendaftaran/pendaftaran-baru.tsx`
- Modify: `resources/js/components/pendaftaran/registered-patient-form.tsx`
- Modify: `resources/js/components/pendaftaran/visit-fields.tsx`
- Modify: `resources/js/pages/pendaftaran/edit-kunjungan.tsx`
- Modify: `resources/js/pages/pendaftaran/kunjungan-per-poli.tsx`
- Modify: `resources/js/pages/pendaftaran/rujukan-internal.tsx`
- Modify: `resources/js/pages/pendaftaran/jadwal-praktik.tsx`
- Modify: `resources/js/pages/pelayanan/kunjungan/form.tsx`
- Modify: `resources/js/components/kunjungan/visit-fields.tsx`
- Modify: `resources/js/pages/pelayanan/pasien/index.tsx`
- Modify: `resources/js/pages/pelayanan/pasien/show.tsx`
- Modify: `resources/js/pages/kepesertaan/index.tsx`
- Modify: `resources/js/components/reports/service-report-links.tsx`
- Modify: `resources/js/components/pasien/document-uploader-modal.tsx`
- Modify Test: `tests/frontend-render.test.mjs`

**Interfaces:**
- Consumes: `auth.user.{role, roleLabel, isSuperAdmin, clinicId, clinicType, clinicName, canManageMedicines}` from Task 2; `occupiedRoleSlots`, `allowedRoles`, `clinicLocked`, `scopedClinicId` from Task 3.
- Produces: Distinct `super_admin` and `admin` (Admin Poli) navigation trees, poli-locked forms for Admin Poli & Pendaftaran Poli, read-only Master Obat UI for Admin Poli (without legacy `boleh_diberikan_langsung` restriction checkbox).

- [ ] **Step 1: Add frontend render assertions in `tests/frontend-render.test.mjs`**

Add test cases asserting:
- `AppLayout` renders `Pengaturan klinik`, `Terminologi`, `Poliklinik` for `super_admin`, and renders `Poliklinik saya` (`/master/poliklinik/${clinicId}`) without `Pengaturan klinik`/`Terminologi` for `admin` (Admin Poli), plus displays poli badge for `admin` & `pendaftaran`.
- `master/obat/index.tsx` hides create/edit/import actions when `canManageMedicines === false` and no longer renders the `"Dapat diberikan langsung tanpa pemeriksaan"` blocker checkbox.
- `users/index.tsx` renders poliklinik selector for `admin` & `pendaftaran` roles and restricts role choices to `allowedRoles`.

- [ ] **Step 2: Run frontend test to verify new assertions fail**

Run: `npm run test:frontend`
Expected: FAIL on new assertions.

- [ ] **Step 3: Update layout, navigation, and role-scoped React pages**

- `app-layout.tsx` & `lib/navigation.ts`:
  - Add `super_admin` entry in `navigationByRole` (full clinic-wide menu) and tailor `admin` entry for Admin Poli (`Poliklinik saya` pointing to `/master/poliklinik/${user.clinicId}`, `Pengguna poli`, `Tenaga kesehatan`, `Pasien`, `Kepesertaan`, `Katalog obat`, `Persediaan depo`, `Laporan & analitik`, `Audit & aktivitas`, omitting Super-Admin-only global config menus).
  - Treat `super_admin` and `admin` properly in `roleDashboardHref`, `adminQueues` polling/badges, `service-report-links.tsx`, `document-uploader-modal.tsx`, and `pasien/show.tsx`.
- `users/index.tsx`: support `super_admin`, `admin`, `pendaftaran`, `poliklinik_id` select when role is `admin` or `pendaftaran`, slot availability indicators from `occupiedRoleSlots`.
- `master/obat/index.tsx`: respect `canManageMedicines` to hide global create/edit/import/delete controls for Admin Poli; remove legacy `boleh_diberikan_langsung` checkbox per spec.
- `master/nakes/index.tsx`: lock poliklinik dropdown for Admin Poli; keep SIP/STR credential verification action enabled for Admin Poli.
- `pendaftaran/*` & `pelayanan/kunjungan/*`: honor `clinicLocked` + `scopedClinicId` in `VisitFields`, `pendaftaran-baru`, `registered-patient-form`, `edit-kunjungan`, `kunjungan/form`, `kunjungan-per-poli`, `jadwal-praktik` (hide holiday CRUD unless `canManageHolidays`), and `rujukan-internal` (show register button only when `canRegister`).
- `pelayanan/pasien/index.tsx` & `kepesertaan/index.tsx`: hide global destructive actions (`gabung`, `export semua`, `hapus`) when `!user.isSuperAdmin`.

- [ ] **Step 4: Run TypeScript check and frontend tests**

Run: `npm run types:check; npm run test:frontend`
Expected: PASS (0 TS errors, all frontend tests pass).

- [ ] **Step 5: Commit**

```bash
git add resources/js/ tests/frontend-render.test.mjs
git commit -m "feat: update navigation and UI for Super Admin, Admin Poli, and Pendaftaran Poli"
```

---

## Phase 2 — Domain 2: Master Jenis Layanan Spesifik per Poli & Penyelarasan Lintas Role

### Task 5: `layanan_poli` Migration, Model, Default Seeds, & Master Poliklinik CRUD

**Files:**
- Create: `database/migrations/2026_12_08_110000_create_layanan_poli_and_link_kunjungan.php`
- Create: `app/Models/LayananPoli.php`
- Modify: `app/Models/Poliklinik.php`
- Modify: `app/Models/Kunjungan.php`
- Modify: `app/Http/Controllers/Master/PoliklinikController.php`
- Modify: `routes/web.php`
- Modify: `resources/js/pages/master/poliklinik/show.tsx`
- Modify: `database/seeders/DatabaseSeeder.php`
- Modify: `database/seeders/KemenparPreReleaseSeeder.php`
- Test: `tests/Feature/MasterLayananPoliTest.php`

**Interfaces:**
- Consumes: `ClinicScopeResolver` (Task 1), `EnsureAdminRole` (Task 2).
- Produces:
  - `App\Models\LayananPoli` (`poliklinik()`, `scopeActive()`, `scopeOrdered()`).
  - `Poliklinik::layananPoli(): HasMany`, `Kunjungan::layananPoli(): BelongsTo`.
  - Routes `POST /master/poliklinik/{poliklinik}/layanan` (`master.poliklinik.layanan.store`), `PUT /master/poliklinik/layanan/{layanan}` (`master.poliklinik.layanan.update`).
  - Default codes seeded: PU (`PU-UMUM`, `PU-TIND`, `PU-KONTROL`, `PU-SURAT`), PG (`PG-PERIKSA`, `PG-SCALING`, `PG-TAMBAL`, `PG-CABUT`, `PG-KONTROL`).

- [ ] **Step 1: Write failing tests for `LayananPoli` CRUD, scoping, and SQLite retention trigger (Review Focus #5)**

Create `tests/Feature/MasterLayananPoliTest.php`:
```php
public function test_super_admin_and_own_poli_admin_can_create_and_update_layanan_poli(): void
{
    // Admin PU creates & updates a LayananPoli under PU -> 302 + ClinicalAuditEvent 'master_layanan_poli.created'/'updated'.
    // Admin PU trying to create/update under PG -> 403.
    // Super Admin can manage both PU and PG.
}

public function test_kunjungan_sqlite_delete_trigger_survives_layanan_poli_migration(): void
{
    // Review Focus #5: Attempt DB::table('kunjungan')->where('id', $visit->id)->delete() -> throws QueryException containing 'Catatan klinis dilindungi'.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/MasterLayananPoliTest.php`
Expected: FAIL (table/model/routes missing).

- [ ] **Step 3: Implement migration, models, controller CRUD, routes, seeders, and `master/poliklinik/show.tsx` UI**

- Migration creates `layanan_poli`, adds nullable `layanan_poli_id` FK (`nullOnDelete`) + index `['poliklinik_id', 'layanan_poli_id']` to `kunjungan`, restores SQLite `protect_kunjungan_delete` trigger in both `up()` and `down()`, and idempotently seeds default services for any existing active `umum`/`gigi` clinics.
- `LayananPoli` model + `Poliklinik::layananPoli()` + `Kunjungan::layananPoli()` + `'layanan_poli_id'` in `Kunjungan::$fillable`.
- `Master\PoliklinikController`: eager-load `layananPoli` in `show()` as `clinic.services`, add `storeLayanan` & `updateLayanan` with `ClinicScopeResolver::authorizeClinic()` and `ClinicalAuditRecorder`.
- `resources/js/pages/master/poliklinik/show.tsx`: add **Jenis Layanan Poli** `ReportTableCard` (kode, nama, deskripsi, urutan, status, edit button) + Tambah/Edit `Dialog`, plus header button `Tambah layanan`.
- Update `DatabaseSeeder` & `KemenparPreReleaseSeeder` to ensure default `LayananPoli` and attach `layanan_poli_id` to demo visits.

- [ ] **Step 4: Run tests & TypeScript check**

Run: `php artisan test tests/Feature/MasterLayananPoliTest.php; npm run types:check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add database/migrations/2026_12_08_110000_create_layanan_poli_and_link_kunjungan.php app/Models/LayananPoli.php app/Models/Poliklinik.php app/Models/Kunjungan.php app/Http/Controllers/Master/PoliklinikController.php routes/web.php resources/js/pages/master/poliklinik/show.tsx database/seeders/ tests/Feature/MasterLayananPoliTest.php
git commit -m "feat: add LayananPoli master per clinic with CRUD and default seeds"
```

---

### Task 6: Cross-Role Integration of `layanan_poli` (Registration, Clinical Workspaces, Prints, Reports & Exports)

**Files:**
- Modify: `app/Http/Controllers/Pendaftaran/RegistrationController.php`
- Modify: `app/Http/Controllers/Pelayanan/KunjunganController.php`
- Modify: `app/VisitSchedulingService.php`
- Modify: `app/VisitQueryService.php`
- Modify: `app/Http/Controllers/PerawatDashboardController.php`
- Modify: `app/Http/Controllers/Pelayanan/ScreeningController.php`
- Modify: `app/Http/Controllers/Pelayanan/TindakanPerawatController.php`
- Modify: `app/Http/Controllers/DokterDashboardController.php`
- Modify: `app/Http/Controllers/Pelayanan/PemeriksaanController.php`
- Modify: `app/Http/Controllers/Pelayanan/FarmasiController.php`
- Modify: `app/PatientProfileSections.php`
- Modify: `app/Http/Controllers/Pelayanan/PasienController.php`
- Modify: `app/Http/Controllers/LaporanController.php`
- Modify: `app/Http/Controllers/AggregateClinicalReportController.php`
- Modify: `app/Exports/KunjunganExport.php`
- Modify: `app/Exports/ScreeningExport.php`
- Modify: `app/Exports/PemeriksaanExport.php`
- Modify Frontend:
  - `resources/js/components/pendaftaran/visit-fields.tsx`
  - `resources/js/components/kunjungan/visit-fields.tsx`
  - `resources/js/components/kunjungan/patient-context-bar.tsx`
  - `resources/js/components/dashboard/visit-table.tsx`
  - `resources/js/pages/pendaftaran/{pendaftaran-baru,edit-kunjungan,kunjungan-per-poli,cetak-antrian,dashboard,laporan-kunjungan}.tsx`
  - `resources/js/components/pendaftaran/registered-patient-form.tsx`
  - `resources/js/pages/pelayanan/kunjungan/{index,antrian,show,form}.tsx`
  - `resources/js/pages/pelayanan/screening/{index,history,show,print}.tsx`
  - `resources/js/pages/pelayanan/tindakan/index.tsx`
  - `resources/js/pages/pelayanan/pemeriksaan/{index,show}.tsx`
  - `resources/js/pages/dokter/appointments.tsx`
  - `resources/js/pages/pelayanan/farmasi/{index,show}.tsx`
  - `resources/js/pages/pelayanan/pasien/{show,rekam-medis}.tsx`
  - `resources/js/pages/laporan/{kunjungan,agregat}.tsx`
- Test: `tests/Feature/LayananPoliFlowTest.php`

**Interfaces:**
- Consumes: `LayananPoli`, `Kunjungan::layananPoli()`, `ClinicScopeResolver`.
- Produces:
  - `layanan_poli_id` required on new visits (`storePasienBaru`, `storePasienLama`, `KunjunganController::store`) & reservation confirmation; serialized as `serviceName` / `layananNama` consistently across visit props, prints, context bar, and exports.
  - `AggregateClinicalReportController` supports `group=layanan`.

- [ ] **Step 1: Write failing cross-role integration tests (including Review Focus #2)**

Create `tests/Feature/LayananPoliFlowTest.php`:
```php
public function test_registration_requires_valid_layanan_poli_for_selected_clinic_and_rejects_cross_poli_service(): void
{
    // Review Focus #2: Submitting PG layanan_poli_id for PU registration -> 422.
    // Submitting active PU layanan_poli_id -> 302, persisted on kunjungan.
}

public function test_editing_visit_allows_keeping_previously_assigned_inactive_layanan_poli(): void
{
    // Review Focus #2: Deactivate visit's layanan_poli after creation; update visit doctor/room keeping same layanan_poli_id -> 302 success.
    // Switching to a different inactive layanan_poli_id -> 422.
}

public function test_layanan_poli_appears_across_ticket_screening_examination_pharmacy_profile_and_aggregate_report(): void
{
    // Assert Inertia props include service name on cetak-antrian, screening/show, screening/print,
    // pemeriksaan/show, farmasi/show, pasien/show, and aggregate report group=layanan.
}

public function test_follow_up_reservation_auto_assigns_kontrol_service(): void
{
    // VisitSchedulingService::syncFollowUp() picks active PU-KONTROL service on reservation visit.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/LayananPoliFlowTest.php`
Expected: FAIL.

- [ ] **Step 3: Wire `layanan_poli_id` across backend controllers, scheduling, queries, and Excel exports**

- Validation rule helper: active `layanan_poli` for `$selectedClinicId` on create; on edit allow either active for `$selectedClinicId` OR unchanged `$kunjungan->layanan_poli_id` when clinic did not change.
- `VisitSchedulingService::syncFollowUp()`: pick active `*-KONTROL` service for clinic, else inherit active source `layanan_poli_id`.
- Eager-load `layananPoli:id,kode,nama` and expose `serviceName` (`layanan_poli_id` on edit forms, `clinicServices` list grouped by `poliklinik_id`) across all listed controllers and exports (`KunjunganExport`, `ScreeningExport`, `PemeriksaanExport`).
- Add `layanan_poli_id` filter in `VisitQueryService` and `'layanan'` grouping in `AggregateClinicalReportController`.

- [ ] **Step 4: Wire `Jenis Layanan` UI across registration forms, tickets, clinical views, profile, and reports**

- `VisitFields` (both pendaftaran & kunjungan): required `Jenis layanan` select filtered by `poliklinik_id`, auto-resetting when Super Admin changes clinic.
- Display `serviceName` badge/row in `cetak-antrian.tsx`, `PatientContextBar`, `VisitTable`, `kunjungan/show.tsx`, `kunjungan-per-poli.tsx`, `antrian.tsx`, `screening/{index,history,print}.tsx`, `tindakan/index.tsx`, `pemeriksaan/index.tsx`, `dokter/appointments.tsx`, `farmasi/{index,show}.tsx`, `pasien/{show,rekam-medis}.tsx`, and `laporan/{kunjungan,agregat}.tsx`.

- [ ] **Step 5: Run backend tests, TypeScript check, and frontend tests**

Run: `php artisan test tests/Feature/LayananPoliFlowTest.php; npm run types:check; npm run test:frontend`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/ resources/js/ tests/Feature/LayananPoliFlowTest.php
git commit -m "feat: integrate LayananPoli across registration, clinical workspaces, prints, and reports"
```

---

## Phase 3 — Domain 3: Obat Langsung 2 Arah (Apoteker ↔ Dokter)

### Task 7: Stateful `farmasi_mandiris` Migration, Model, `PersediaanRecorder`, & `DirectMedicineWorkflowService`

**Files:**
- Create: `database/migrations/2026_12_08_120000_upgrade_farmasi_mandiris_for_two_way_verification.php`
- Create: `app/DirectMedicineWorkflowService.php`
- Modify: `app/Models/FarmasiMandiri.php`
- Modify: `app/PersediaanRecorder.php`
- Test: `tests/Feature/DirectMedicineStateMachineTest.php`

**Interfaces:**
- Consumes: `PersediaanRecorder::issueWithoutVisit()`, `PharmacyStaffAccess`, `ClinicalAuditRecorder`, `ClinicScopeResolver`.
- Produces:
  - `FarmasiMandiri` constants: `STATUS_WAITING_VERIFICATION = 'menunggu_verifikasi'`, `STATUS_READY_TO_DISPENSE = 'siap_diserahkan'`, `STATUS_DISPENSED = 'diserahkan'`, `STATUS_REJECTED = 'ditolak'`, `STATUS_CANCELLED = 'dibatalkan'`; `INITIATED_BY_PHARMACY = 'farmasi'`, `INITIATED_BY_DOCTOR = 'dokter'`.
  - `FarmasiMandiri` scopes: `scopeDispensed()`, `scopeWaitingVerification()`, `scopeReadyToDispense()`, `scopeForClinic(?int $clinicId)`.
  - `DirectMedicineWorkflowService`:
    - `requestByPharmacist(Request $request, User $pharmacist, array $data): FarmasiMandiri`
    - `recommendByDoctor(Request $request, User $doctorUser, int $doctorNakesId, array $data): FarmasiMandiri`
    - `verifyByDoctor(Request $request, FarmasiMandiri $record, User $doctorUser, int $doctorNakesId, array $data): FarmasiMandiri`
    - `handoverByPharmacist(Request $request, FarmasiMandiri $record, User $pharmacist, array $data): FarmasiMandiri`
    - `cancel(Request $request, FarmasiMandiri $record, User $actor, string $reason): FarmasiMandiri`

- [ ] **Step 1: Write failing tests for state transitions, all-active-medicines rule, double-dispense guard (Review Focus #3), and SQLite trigger survival (Review Focus #5)**

Create `tests/Feature/DirectMedicineStateMachineTest.php`:
```php
public function test_pharmacist_request_does_not_deduct_stock_until_doctor_verifies_and_pharmacist_hands_over(): void
{
    // Active medicine with boleh_diberikan_langsung = false still allowed!
    // 1. requestByPharmacist -> status='menunggu_verifikasi', stock unchanged, diserahkan_pada=null.
    // 2. verifyByDoctor (approve + 2 checks + adjust qty 10 -> 6, adjust aturan_pakai) -> status='siap_diserahkan', adjusted_from recorded, stock still unchanged.
    // 3. handoverByPharmacist (5 checks + counseling_notes) -> status='diserahkan', stock deducted by 6 (FEFO), PharmacyDirectReview created, diserahkan_pada set.
}

public function test_doctor_recommendation_starts_as_siap_diserahkan_and_requires_both_clinical_checks(): void
{
    // Missing either doctor_clinical_checked or doctor_counseling_given -> ValidationException.
    // Both true -> status='siap_diserahkan', initiated_by_role='dokter', stock unchanged until pharmacist handover.
}

public function test_double_handover_and_insufficient_stock_at_handover_abort_cleanly(): void
{
    // Review Focus #3: Second handoverByPharmacist call fails with ValidationException (422) without deducting stock again or crashing on unique review constraint.
    // Also test stock reduced below record->jumlah between verify and handover -> handover fails cleanly, status stays 'siap_diserahkan'.
}

public function test_farmasi_mandiris_sqlite_delete_trigger_survives_upgrade_migration(): void
{
    // Review Focus #5: Raw DB::table('farmasi_mandiris')->where('id', $record->id)->delete() throws QueryException.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/DirectMedicineStateMachineTest.php`
Expected: FAIL.

- [ ] **Step 3: Implement migration, `FarmasiMandiri`, `PersediaanRecorder`, and `DirectMedicineWorkflowService`**

- Migration adds all 13 columns per Spec Section 7.1, backfills `requested_by = petugas_id` for existing rows, alters `petugas_id` and `diserahkan_pada` to nullable, adds composite indexes, and restores SQLite `protect_farmasi_mandiris_delete` trigger in both `up()` and `down()`.
- `PersediaanRecorder::issueWithoutVisit()`: remove `! $medicine->boleh_diberikan_langsung` rejection (require `$medicine->is_active && $medicine->jenis === 'obat' && $quantity > 0`).
- `DirectMedicineWorkflowService`:
  - Wrap `handoverByPharmacist()` in `DB::transaction` with `FarmasiMandiri::query()->lockForUpdate()->findOrFail($record->id)`, re-assert `status === 'siap_diserahkan' && doctor_clinical_checked && doctor_counseling_given && verified_by !== null`, create immutable `PharmacyDirectReview`, call `PersediaanRecorder::issueWithoutVisit()`, update status/petugas/diserahkan_pada, and record audit events (`pharmacy.direct_requested`, `doctor.direct_medicine_recommended`, `doctor.direct_medicine_approved`, `doctor.direct_medicine_rejected`, `pharmacy.direct_dispensed`, `direct_medicine.cancelled`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test tests/Feature/DirectMedicineStateMachineTest.php`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add database/migrations/2026_12_08_120000_upgrade_farmasi_mandiris_for_two_way_verification.php app/Models/FarmasiMandiri.php app/PersediaanRecorder.php app/DirectMedicineWorkflowService.php tests/Feature/DirectMedicineStateMachineTest.php
git commit -m "feat: upgrade farmasi_mandiris state machine and DirectMedicineWorkflowService"
```

---

### Task 8: Pharmacist 2-Way Direct Dispensing Controller, Routes, Reports & UI (`/farmasi/pemberian-obat`)

**Files:**
- Modify: `app/Http/Controllers/FarmasiMandiriController.php`
- Modify: `app/Http/Controllers/FarmasiDashboardController.php`
- Modify: `app/Exports/FarmasiMandiriExport.php`
- Modify: `routes/web.php`
- Create: `resources/js/pages/farmasi/pemberian-obat/serahkan.tsx`
- Modify: `resources/js/pages/farmasi/pemberian-obat/index.tsx`
- Modify: `resources/js/pages/farmasi/pemberian-obat/form.tsx`
- Modify: `resources/js/pages/farmasi/pemberian-obat/cetak.tsx`
- Modify: `resources/js/pages/farmasi/laporan.tsx`
- Modify: `resources/js/pages/farmasi/pasien.tsx`
- Modify: `resources/js/pages/farmasi/dashboard.tsx`
- Test: `tests/Feature/FarmasiDirectMedicineFlowTest.php`

**Interfaces:**
- Consumes: `DirectMedicineWorkflowService` (Task 7), `FarmasiClinicResolver`.
- Produces:
  - Routes: `GET/POST /farmasi/pemberian-obat/{farmasiMandiri}/serahkan` (`farmasi.pemberian-obat.handover.form` / `.handover`), `POST /farmasi/pemberian-obat/{farmasiMandiri}/batal` (`farmasi.pemberian-obat.cancel`).
  - `FarmasiMandiriController::{report,export,patients,print}` strictly scoped to `status = 'diserahkan'`.

- [ ] **Step 1: Write failing feature tests for pharmacist request, handover, cancel, print, and report filtering**

Create `tests/Feature/FarmasiDirectMedicineFlowTest.php`:
```php
public function test_pharmacist_submits_request_without_deducting_stock_and_cannot_print_before_dispensed(): void
{
    // POST /farmasi/pemberian-obat creates menunggu_verifikasi (redirects to index with flash).
    // GET /farmasi/pemberian-obat/{id}/cetak while menunggu_verifikasi or siap_diserahkan -> 404/409.
}

public function test_pharmacist_completes_handover_for_doctor_approved_record_and_prints_verified_receipt(): void
{
    // GET /serahkan renders doctor verification badge & adjustment diff.
    // POST /serahkan with 5 checkboxes + counseling_notes -> deducts stock, redirects to /cetak, receipt includes doctor verifier name & checks.
}

public function test_direct_dispensing_report_and_export_exclude_pending_rejected_and_cancelled_records(): void
{
    // Seed 1 menunggu_verifikasi, 1 siap_diserahkan, 1 ditolak, 1 dibatalkan, 1 diserahkan.
    // Assert GET /farmasi/laporan/pemberian-langsung and /farmasi/pasien list ONLY the 1 diserahkan record.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/FarmasiDirectMedicineFlowTest.php`
Expected: FAIL.

- [ ] **Step 3: Update `FarmasiMandiriController`, `FarmasiDashboardController`, `FarmasiMandiriExport`, and `routes/web.php`**

- `index()`: return `stats` (`ready`, `waiting`, `todayDispensed`, `allDispensed`), `readyRecords`, `waitingRecords`, and filterable `historyRecords` (`status`, `search`, `dari`, `sampai`).
- `create()` & `store()`: load active clinic medicines (`forClinicType($clinic->jenis)` + `usable_stock` for `$depoId`) and optional active doctors in same poli; delegate `store()` to `DirectMedicineWorkflowService::requestByPharmacist()`; redirect to `farmasi.pemberian-obat.index`.
- `handoverForm()` & `handover()`: authorize clinic & `siap_diserahkan`, show doctor verification & `adjusted_from` diff; delegate POST to `DirectMedicineWorkflowService::handoverByPharmacist()`, redirect to `farmasi.pemberian-obat.cetak`.
- `cancel()`: delegate to `DirectMedicineWorkflowService::cancel()`.
- `print()`: require `status === 'diserahkan'`, include doctor verifier details + 2 clinical checks.
- `report()`, `export()`, `patients()`, `FarmasiMandiriExport`: filter `->dispensed()`, include `Sumber` & `Dokter Verifikator`.
- `FarmasiDashboardController`: pass `readyDirectMedicines` count & quick link to `/farmasi/pemberian-obat`.

- [ ] **Step 4: Build & update Pharmacist React pages**

- `farmasi/pemberian-obat/index.tsx`: 4 `StatCard`s, Section 1 **Siap Diserahkan** (with `"Rekomendasi Dokter"` / `"Disetujui Dokter"` badge, adjustment indicator, CTA `"Siapkan & Serahkan"`), Section 2 **Menunggu Verifikasi Dokter** (with `"Batalkan"` dialog), Section 3 **Riwayat Obat Langsung** (status filter, rejection reason tooltip/note, `"Cetak"` for `diserahkan`).
- `farmasi/pemberian-obat/form.tsx`: clean request-only form (patient + allergy card, all active clinic medicines with stock, qty, aturan pakai, optional target doctor, catatan untuk dokter — NO 5 handover checkboxes).
- Create `farmasi/pemberian-obat/serahkan.tsx`: doctor verification summary card (doctor name, timestamp, 2 green check badges, doctor notes, adjustment diff banner if `adjusted_from`), patient allergy card, recipient inputs, 5 pharmacist review checkboxes + `counseling_notes` textarea, submit CTA `"Konfirmasi Penyerahan & Potong Stok"`.
- Update `farmasi/pemberian-obat/cetak.tsx` (show doctor verifier, 2 clinical checks, source, updated footer wording), `farmasi/laporan.tsx`, `farmasi/pasien.tsx`, and `farmasi/dashboard.tsx`.

- [ ] **Step 5: Run tests & TypeScript check**

Run: `php artisan test tests/Feature/FarmasiDirectMedicineFlowTest.php; npm run types:check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/Http/Controllers/FarmasiMandiriController.php app/Http/Controllers/FarmasiDashboardController.php app/Exports/FarmasiMandiriExport.php routes/web.php resources/js/pages/farmasi/ tests/Feature/FarmasiDirectMedicineFlowTest.php
git commit -m "feat: refactor pharmacist direct dispensing into request and verified handover stages"
```

---

### Task 9: Doctor Direct Medicine Menu, Quick Verification, Recommendation, Tables, & Patient Profile Integration

**Files:**
- Create: `app/Http/Controllers/DokterObatLangsungController.php`
- Modify: `routes/web.php`
- Modify: `app/Http/Middleware/ProtectClinicalInformation.php`
- Modify: `app/Http/Controllers/DokterDashboardController.php`
- Modify: `app/Http/Controllers/Pelayanan/PasienController.php`
- Modify: `app/PatientProfileSections.php`
- Create: `resources/js/pages/dokter/obat-langsung/index.tsx`
- Create: `resources/js/pages/dokter/obat-langsung/form.tsx`
- Modify: `resources/js/pages/dokter/dashboard.tsx`
- Modify: `resources/js/pages/dokter/patients.tsx`
- Modify: `resources/js/pages/dokter/appointments.tsx`
- Modify: `resources/js/components/dashboard/visit-action-buttons.tsx`
- Modify: `resources/js/components/dashboard/visit-table.tsx`
- Modify: `resources/js/pages/pelayanan/pasien/show.tsx`
- Test: `tests/Feature/DokterDirectMedicineFlowTest.php`

**Interfaces:**
- Consumes: `DirectMedicineWorkflowService` (Task 7), `DoctorAccessService`, `ClinicScopeResolver`.
- Produces:
  - Routes under `/dokter/obat-langsung` (`dokter.obat-langsung.{index,create,store,verify,cancel,print}`).
  - `PatientProfileSections::SECTIONS['obat-langsung']` allowed for `['farmasi', 'dokter']` (still 403 for `admin`/`super_admin`/`pendaftaran`).
  - `PasienController::authorizedVisits()` allows `dokter` access when patient has a `FarmasiMandiri` row in doctor's poli even with 0 visits (**Review Focus #4**).

- [ ] **Step 1: Write failing tests for doctor recommendation, quick verify, reject, cancel, and patient profile access (including Review Focus #4)**

Create `tests/Feature/DokterDirectMedicineFlowTest.php`:
```php
public function test_doctor_can_recommend_direct_medicine_and_cancel_before_handover(): void
{
    // POST /dokter/obat-langsung with both clinical checkboxes -> siap_diserahkan (no PIN required).
    // POST /dokter/obat-langsung/{id}/batal -> dibatalkan.
    // Cannot cancel after status becomes diserahkan -> 422.
}

public function test_doctor_can_verify_adjust_or_reject_pharmacist_request_only_in_own_poli(): void
{
    // Doctor PU approves PU request with adjusted qty & 2 checks -> siap_diserahkan.
    // Doctor PU rejects another PU request with reason -> ditolak.
    // Doctor PG attempting to verify PU request -> 403/404.
}

public function test_doctor_can_open_patient_profile_for_direct_medicine_only_patient_while_admin_is_blocked(): void
{
    // Review Focus #4: Patient has 0 kunjungan, 1 FarmasiMandiri in PU.
    // Doctor PU GET /pelayanan/pasien/{id}?bagian=obat-langsung -> 200 with directRecords + directMedicineUrl.
    // Doctor PG GET /pelayanan/pasien/{id} -> 403.
    // Admin PU & Super Admin GET /pelayanan/pasien/{id}?bagian=obat-langsung -> 403.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/DokterDirectMedicineFlowTest.php`
Expected: FAIL.

- [ ] **Step 3: Implement `DokterObatLangsungController`, route registration, `ProtectClinicalInformation`, `DokterDashboardController`, `PasienController`, and `PatientProfileSections`**

- `DokterObatLangsungController`:
  - `index`: stats (`waiting`, `ready`, `dispensedToday`, `myRecommendations`), `pendingRequests` (`menunggu_verifikasi` in doctor's poli where `dokter_id IS NULL OR dokter_id = $doctorId`), filterable `records` history, and depo usable stock map for inline verification qty max.
  - `create`: supports `?pasien_id=` pre-fill + global patient search + allergy card + active clinic/depo medicines (`forClinicType`).
  - `store`, `verify`, `cancel`: delegate to `DirectMedicineWorkflowService`.
  - `print`: guard doctor poli & `status === 'diserahkan'`, render `farmasi/pemberian-obat/cetak` with doctor return URL.
- Register `DokterObatLangsungController` in `ProtectClinicalInformation` under `'examination'`.
- `DokterDashboardController`: add `pendingDirectMedicines` count on `index()`, pass `directMedicineUrl` (`/dokter/obat-langsung/baru?pasien_id={id}`) on `patients()`, `appointments()`, and `recentVisits`.
- `PasienController` & `PatientProfileSections`: update `authorizedVisits()` for `dokter` (allow when `FarmasiMandiri::forClinic($doctorClinicId)->where('pasien_id', $pasien->id)->exists()`), open `SECTIONS['obat-langsung']` to `['farmasi', 'dokter']`, return enriched status/verifier/role-aware action URLs, pass `directMedicineUrl` for `dokter` in `show()`.

- [ ] **Step 4: Create Doctor Direct Medicine UI pages & wire quick actions on dashboard, tables, and Patient Profile**

- Create `resources/js/pages/dokter/obat-langsung/index.tsx`: 4 `StatCard`s, CTA `"Rekomendasikan obat langsung"`, Section 1 **Perlu Verifikasi** with quick-verify `Dialog` (shows patient allergy, medicine, pharmacist notes, editable `jumlah` & `aturan_pakai`, 2 mandatory checkboxes with exact clinical copy from Spec Section 7.3, `doctor_notes`, toggleable **Setujui** vs **Tolak dengan alasan**), Section 2 **Riwayat & Rekomendasi** with status filter, cancel dialog, and print action.
- Create `resources/js/pages/dokter/obat-langsung/form.tsx`: pre-fillable patient picker + allergy alert, active clinic medicine select with usable stock, qty, aturan pakai, doctor notes, 2 mandatory clinical checkboxes.
- Update `dokter/dashboard.tsx` (`FollowUp` banner + `QuickLink`), `dokter/patients.tsx`, `dokter/appointments.tsx`, `visit-action-buttons.tsx` & `visit-table.tsx` (add optional `directMedicineUrl` `Pill` icon action), and `pelayanan/pasien/show.tsx` (header CTA `"Rekomendasikan obat"` for doctor + upgraded `obat-langsung` tab showing status badges, source, doctor verifier & 2 check badges, and role-appropriate action buttons).

- [ ] **Step 5: Run tests & TypeScript check**

Run: `php artisan test tests/Feature/DokterDirectMedicineFlowTest.php; npm run types:check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/Http/Controllers/DokterObatLangsungController.php app/Http/Controllers/DokterDashboardController.php app/Http/Controllers/Pelayanan/PasienController.php app/PatientProfileSections.php app/Http/Middleware/ProtectClinicalInformation.php routes/web.php resources/js/pages/dokter/ resources/js/components/dashboard/ resources/js/pages/pelayanan/pasien/show.tsx tests/Feature/DokterDirectMedicineFlowTest.php
git commit -m "feat: add doctor direct medicine menu, verification flow, table actions, and profile tab"
```

---

### Task 10: Real-Time 2-Way Notifications (Polling, Badges, Toasts) & Admin Aggregate Direct-Dispensing Report

**Files:**
- Modify: `app/Http/Middleware/HandleInertiaRequests.php`
- Modify: `resources/js/layouts/app-layout.tsx`
- Modify: `app/Http/Controllers/AggregateClinicalReportController.php`
- Modify: `app/Http/Controllers/AdminReportController.php`
- Modify: `routes/web.php`
- Create: `resources/js/pages/laporan/obat-langsung-agregat.tsx`
- Modify: `resources/js/pages/admin/laporan/index.tsx`
- Test: `tests/Feature/DirectMedicineNotificationsAndAggregateReportTest.php`

**Interfaces:**
- Consumes: `FarmasiMandiri` scopes (Task 7), `ClinicScopeResolver` (Task 1), `EnsureAdminRole` (Task 2).
- Produces:
  - `doctorQueues`: `{ examinations: int, directMedicinePending: int, notifications: list<{key, kind, title, description, actionLabel, url}> }`.
  - `pharmacyQueues`: `{ handovers: int, directMedicineReady: int, directMedicineWaiting: int, notifications: list<{key, kind, title, description, actionLabel, url}> }`.
  - Routes `GET /admin/laporan/obat-langsung` (`admin.laporan.obat-langsung`) and `GET /admin/laporan/obat-langsung/export` (`admin.laporan.obat-langsung.export`) returning strictly aggregate counts (ZERO patient names or No. RM).

- [ ] **Step 1: Write failing tests for 2-way queue notifications and RME-safe aggregate report**

Create `tests/Feature/DirectMedicineNotificationsAndAggregateReportTest.php`:
```php
public function test_shared_inertia_props_deliver_direct_medicine_badges_and_notifications_to_doctor_and_pharmacy(): void
{
    // PU pharmacist request -> doctor PU gets doctorQueues.directMedicinePending === 1 & notification; doctor PG gets 0.
    // Doctor PU approves/recommends -> pharmacist PU gets pharmacyQueues.directMedicineReady >= 1 & notification; pharmacist PG gets 0.
}

public function test_admin_aggregate_direct_medicine_report_contains_no_patient_identifiers_and_scopes_poli_admin(): void
{
    // Seed dispensed & pending records in PU and PG with identifiable patient name 'Pasien Rahasia'.
    // Admin PU GET /admin/laporan/obat-langsung -> 200, contains PU counts only, response body does NOT contain 'Pasien Rahasia' or no_rm.
    // Super Admin GET /admin/laporan/obat-langsung -> 200, contains both PU & PG counts, still zero patient identifiers.
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test tests/Feature/DirectMedicineNotificationsAndAggregateReportTest.php`
Expected: FAIL.

- [ ] **Step 3: Implement shared notification payloads, layout polling/toasts, and aggregate report**

- `HandleInertiaRequests`:
  - `doctorQueues()`: query `directMedicinePending` count and up to 5 latest `menunggu_verifikasi` items in doctor's poli (`dokter_id IS NULL OR dokter_id = $doctorId`) formatted as actionable notifications pointing to `route('dokter.obat-langsung.index', ['highlight' => $item->id])`.
  - `pharmacyQueues()`: query `directMedicineReady`, `directMedicineWaiting`, and up to 5 latest `siap_diserahkan` (plus recently `ditolak` today) items in pharmacy's poli formatted as actionable notifications pointing to `route('farmasi.pemberian-obat.handover.form', $item)` or `route('farmasi.pemberian-obat.index')`.
- `resources/js/layouts/app-layout.tsx`:
  - Add `Obat langsung` (`/dokter/obat-langsung`) to `dokter` sidebar *Operasional* with `doctorQueues.directMedicinePending` badge.
  - Attach `pharmacyQueues.directMedicineReady` badge to `farmasi` sidebar `Obat langsung`.
  - Add `Laporan obat langsung` (`/admin/laporan/obat-langsung`) to `super_admin` & `admin` sidebars and `admin/laporan/index.tsx`.
  - Change polling interval to **15_000 ms** for `perawat`, `dokter`, and `farmasi`; add `useEffect` toast handlers for `doctorQueues.notifications` (`klinik:doctor-direct-meds:${user.id}`) and `pharmacyQueues.notifications` (`klinik:pharmacy-direct-meds:${user.id}`).
  - Update `getPageTitle` and `breadcrumbLabels` for `/dokter/obat-langsung*`, `/farmasi/pemberian-obat/*/serahkan`, and `/admin/laporan/obat-langsung`.
- `AggregateClinicalReportController::directMedicines()` & `exportDirectMedicines()` + `resources/js/pages/laporan/obat-langsung-agregat.tsx`: aggregate by clinic, status, source (`farmasi` vs `dokter`), and medicine totals (no patient join/name/no_rm).

- [ ] **Step 4: Run tests, TypeScript check, and frontend tests**

Run: `php artisan test tests/Feature/DirectMedicineNotificationsAndAggregateReportTest.php; npm run types:check; npm run test:frontend`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Http/Middleware/HandleInertiaRequests.php app/Http/Controllers/AggregateClinicalReportController.php app/Http/Controllers/AdminReportController.php routes/web.php resources/js/layouts/app-layout.tsx resources/js/pages/admin/laporan/index.tsx resources/js/pages/laporan/obat-langsung-agregat.tsx tests/Feature/DirectMedicineNotificationsAndAggregateReportTest.php
git commit -m "feat: add 2-way direct medicine notifications and RME-safe aggregate report"
```

---

## Phase 4 — Regression Alignment & Full Verification

### Task 11: Align Existing Test Suites & Full End-to-End Verification

**Files:**
- Modify (as needed for updated role/workflow semantics):
  - `tests/Feature/FarmasiInertiaTest.php`
  - `tests/Feature/AdminPharmacyAssistanceTest.php`
  - `tests/Feature/ObatInertiaTest.php`
  - `tests/Feature/WaveOneSecurityAndQueueTest.php`
  - `tests/Feature/PharmacyPoliSeparationTest.php`
  - `tests/Postgres/PostgresLiveCrudAndUploadTest.php`
  - `tests/frontend-render.test.mjs`

**Interfaces:**
- Consumes: All outputs from Tasks 1–10.
- Produces: 100% green PHPUnit suite, TypeScript check, frontend render suite, Vite production build, and clean code formatting.

- [ ] **Step 1: Run the entire PHPUnit suite to identify legacy test assertions needing alignment**

Run: `composer run test`
Inspect any failures caused by:
- Legacy tests creating `User::factory()->create(['role' => 'admin'])` expecting Super Admin behavior (update to `'super_admin'` or bind `poliklinik_id` as appropriate).
- Legacy tests creating `pendaftaran` without `poliklinik_id` or `kunjungan` without `layanan_poli_id`.
- Legacy direct-dispensing tests expecting single-step immediate stock deduction or `boleh_diberikan_langsung` rejection.

- [ ] **Step 2: Align legacy tests while preserving every security & clinical invariant**

Update affected test fixtures/assertions cleanly (never weakening security assertions!). Also update `PostgresLiveCrudAndUploadTest` to verify `admin@kemenpar.go.id` (`super_admin`), `admin.umum@kemenpar.go.id`, `pendaftaran.umum@kemenpar.go.id`, `layanan_poli`, and 2-way `farmasi_mandiris`.

- [ ] **Step 3: Run full verification suite**

Run:
1. `composer run test` — Expected: 0 failures, 0 errors.
2. `npm run types:check` — Expected: exit code 0.
3. `npm run test:frontend` — Expected: 0 failures.
4. `npm run build` — Expected: clean Vite bundle build.
5. `vendor/bin/pint --dirty --test` — Expected: 0 style issues (run `vendor/bin/pint --dirty` if needed).

- [ ] **Step 4: Commit final regression updates**

```bash
git add tests/
git commit -m "test: align regression suites with poli scoping, layanan poli, and 2-way direct dispensing"
```
