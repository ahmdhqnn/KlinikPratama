# Poli Gigi Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Revamp the Poli Gigi clinical workflow end-to-end—delivering a focused Perawat Gigi (TGM) screening form, a single-screen Dokter Poli Gigi examination workspace with RA/RB/quadrant/tooth odontogram selection, 22 RME dental diagnoses & 16 RME dental procedures with editable ICD-10/ICD-9-CM and manual fallback, hybrid inline oral/general consent, flexible Master Data/SOP/Settings, and aligned RME/print/Excel exports.

**Architecture:** Separate the Dokter Poli Gigi single-screen UI into modular React components (`resources/js/components/pemeriksaan/dental-*.tsx`) invoked from `pemeriksaan/show.tsx` only when `poliklinik.jenis === 'gigi'`, preserving Poli Umum untouched while reusing its exact UI primitives (`Card`, `Badge`, `Button`, `SearchSelect`, `MedicineQuantity`, `PatientContextBar`). Add minimal nullable schema columns (`dental_region`, `tooth_fdis`, `coding_display`, `dental_follow_up`, `dental_follow_up_notes`, `default_dental_region`) so multi-tooth and whole-arch (`RA`/`RB`) procedures store cleanly in 1 row and 1 informed consent without breaking historical records.

**Tech Stack:** Laravel 13 (PHP 8.3+), Inertia.js v3, React 19 (TypeScript 5.9), Tailwind CSS v4, PHPUnit 12, Maatwebsite Excel.

**Spec:** `docs/superpowers/specs/2026-12-12-poli-gigi-revamp-design.md`

## Global Constraints

- **No Ekraf / Kementerian column:** Keep existing `WorkUnit::CODES` (`SETMEN`, `D1`, `D2`, `D3`, `D4`, `D5`, `PT`, `Magang`) + `Umum / Non-Pegawai` / `Lainnya` unchanged.
- **Zero regression to Poli Umum:** Poli Umum screening, examination (`pemeriksaan/show.tsx`), `GeneralAssessment`, and `GeneralDiagnosisSuggestions` must remain behaviorally intact.
- **UI Consistency:** Both Perawat Gigi and Dokter Gigi must share the same visual design system, spacing, cards, badges, sticky header context bar, and clinical alert patterns as Poli Umum.
- **Backward Compatibility:** Historical `screening`, `odontogram_findings`, `diagnosa`, `tindakan_kunjungan`, and `informed_consent` rows must continue to render and validate cleanly.
- **Opsi 1A (Flexible Coding):** 22 RME dental diagnoses and 16 RME dental procedures prefill editable ICD-10/ICD-9-CM defaults from `clinical_terminologies`; manual entries without ICD finalize directly for Poli Gigi when `gigi_allow_manual_coding` is enabled, tagged `coding_status = 'manual'`.
- **Opsi 2A (Hybrid Inline Consent):** `general_consent` and `oral` dental procedures support quick inline confirmation on the procedure card; `written` invasive procedures continue using `procedure-consent.show`.

## Review Focus

1. **Historical consent `plan_hash` stability:** Adding `dental_region` and `tooth_fdis` to `ProcedureConsentService::planHash()` must produce the exact same hash as before when both are `null`, so previously signed consents are never invalidated (tested in Task 2).
2. **Duplicate WHO ICD-10 code across distinct RME diagnoses:** Selecting *Pulpitis Akut* (`K04.0`) and *Pulpitis Kronis* (`K04.0`) must preserve each Indonesian RME label in `diagnosa.nama_diagnosa` while storing WHO canonical text in `coding_display` (tested in Task 5).
3. **Inline consent security boundary:** Attempting to call the inline consent endpoint for a `written` invasive procedure (e.g., Pencabutan Gigi Tetap `23.09` or PSA `23.70`) must be rejected with HTTP 422, forcing `procedure-consent.show` (tested in Task 5).
4. **Maternal prescribing safety separation:** Checking `Hamil` without `Menyusui` (or vice versa) in Perawat Gigi *Keterangan Penunjang* must set only `status_kehamilan` or only `status_menyusui` so `ClinicalSafetyService::maternalSummary()` never misflags both (tested in Task 3).
5. **Multi-tooth / arch scaling single-row & no-odontogram finalization:** Saving `Pembersihan Karang Gigi RA` (`dental_region = 'RA'`) without any `odontogram_findings` row must create exactly 1 `tindakan_kunjungan` row and allow clean finalization after inline oral consent (tested in Task 5).

---

### Task 1: Schema Migrations, `DentalCatalog`, Model Extensions, & Idempotent Seeder

**Files:**
- Create: `database/migrations/2026_12_12_100000_add_dental_revamp_columns.php`
- Create: `app/DentalCatalog.php`
- Create: `database/seeders/DentalCatalogSeeder.php`
- Modify: `app/Models/TindakanKunjungan.php`
- Modify: `app/Models/Diagnosa.php`
- Modify: `app/Models/Pemeriksaan.php`
- Modify: `app/Models/Tindakan.php`
- Modify: `database/seeders/KemenparPreReleaseSeeder.php`
- Test: `tests/Feature/DentalCatalogAndSchemaTest.php`

**Interfaces:**
- Produces:
  - `App\DentalCatalog::REGIONS`: `['RA', 'RB', 'RA+RB', 'Q1', 'Q2', 'Q3', 'Q4']`
  - `App\DentalCatalog::DEFAULT_REGION_OPTIONS`: `['general', 'tooth', 'RA', 'RB', 'RA+RB']`
  - `App\DentalCatalog::FOLLOW_UP_OPTIONS`: `['selesai', 'kontrol', 'rujuk_foto']`
  - `App\DentalCatalog::diagnoses(): array` (22 RME dental diagnoses with `key`, `label`, `default_icd10`, `icd10_display`)
  - `App\DentalCatalog::procedures(): array` (16 RME dental procedures with `code`, `label`, `default_icd9cm`, `icd9cm_display`, `default_dental_region`, `consent_mode`, `can_delegate_to_nurse`)
  - `App\DentalCatalog::formatLocation(?string $region, ?string $toothFdi, ?array $toothFdis = null, ?array $surfaces = null): ?string`
  - `App\DentalCatalog::frontendPayload(): array`
  - Columns: `tindakan_kunjungan.dental_region`, `tindakan_kunjungan.tooth_fdis`, `diagnosa.dental_region`, `diagnosa.coding_display`, `pemeriksaan.dental_follow_up`, `pemeriksaan.dental_follow_up_notes`, `tindakan.default_dental_region`

- [ ] **Step 1: Write the failing test**

Create `tests/Feature/DentalCatalogAndSchemaTest.php` asserting:
- `DentalCatalog::diagnoses()` returns 22 items including `IP`, `HP`, `Pulpitis Akut`, `Pulpitis Kronis`, `Calculus`, `TMJ`.
- `DentalCatalog::procedures()` returns 16 items including `Pembersihan Karang Gigi RA` (`default_dental_region = 'RA'`, `consent_mode = 'oral'`, `can_delegate_to_nurse = true`), `Pembersihan Karang Gigi RB` (`default_dental_region = 'RB'`), and `Pencabutan Gigi Tetap (Anesthesi Topical / Injeksi)` (`consent_mode = 'written'`, `can_delegate_to_nurse = false`).
- `DentalCatalog::formatLocation('RA', null, null, null)` returns `'Rahang Atas (RA)'` and `formatLocation(null, '16', ['16'], ['O', 'M'])` returns `'Gigi 16 (O, M)'`.
- Running `DentalCatalogSeeder` twice is idempotent, seeds active `clinical_terminologies` (`icd10_who` & `icd9cm_procedure`) and 16 Poli Gigi `tindakan` rows, and preserves an admin-customized `consent_mode` on re-run.
- New columns (`dental_region`, `tooth_fdis`, `coding_display`, `dental_follow_up`, `dental_follow_up_notes`, `default_dental_region`) persist and cast cleanly on their Eloquent models.

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test --filter=DentalCatalogAndSchemaTest`
Expected: FAIL (`Class "App\DentalCatalog" not found` / missing columns).

- [ ] **Step 3: Create migration, `App\DentalCatalog`, model updates, and `DentalCatalogSeeder`**

- Create `database/migrations/2026_12_12_100000_add_dental_revamp_columns.php` with nullable columns on `tindakan_kunjungan`, `diagnosa`, `pemeriksaan`, and `tindakan` (guarded with `Schema::hasColumn` for safe re-runs).
- Implement `app/DentalCatalog.php` with all 22 diagnoses, 16 procedures, region labels, tooth expansion, and `formatLocation()`.
- Update `$fillable` and `$casts` (`tooth_fdis => 'array'`) on `TindakanKunjungan`, `Diagnosa`, `Pemeriksaan`, and `Tindakan`.
- Implement `database/seeders/DentalCatalogSeeder.php` (using `firstOrCreate` on `tindakan` by `(poliklinik_id, kode)` so existing admin edits are never overwritten, and `updateOrCreate` on `clinical_terminologies` for active release) and call it from `KemenparPreReleaseSeeder`.

- [ ] **Step 4: Run test to verify it passes**

Run: `php artisan test --filter=DentalCatalogAndSchemaTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add database/migrations/2026_12_12_100000_add_dental_revamp_columns.php app/DentalCatalog.php database/seeders/DentalCatalogSeeder.php database/seeders/KemenparPreReleaseSeeder.php app/Models/TindakanKunjungan.php app/Models/Diagnosa.php app/Models/Pemeriksaan.php app/Models/Tindakan.php tests/Feature/DentalCatalogAndSchemaTest.php
git commit -m "feat(gigi): add dental catalog, region schema, and idempotent seeder"
```

---

### Task 2: Master Data, SOP / Consent Templates, & Clinic Workflow Settings Flexibility

**Files:**
- Modify: `app/ClinicalWorkflowSettings.php`
- Modify: `app/ProcedureConsentService.php`
- Modify: `app/Models/ProcedureConsentTemplate.php`
- Modify: `app/Http/Controllers/ProcedureConsentTemplateController.php`
- Modify: `app/Http/Controllers/Master/PoliklinikController.php`
- Modify: `resources/js/lib/clinical-workflow.ts`
- Modify: `resources/js/pages/setting/index.tsx`
- Modify: `resources/js/pages/master/poliklinik/show.tsx`
- Test: `tests/Feature/DentalSettingsAndSopFlexibilityTest.php`

**Interfaces:**
- Consumes: `App\DentalCatalog::DEFAULT_REGION_OPTIONS`, `tindakan.default_dental_region`, `tindakan_kunjungan.dental_region`, `tindakan_kunjungan.tooth_fdis`
- Produces:
  - `ClinicalWorkflowSettings` defaults: `gigi_anthropometry_mode => 'lengkap'`, `gigi_mucosa_observation => 'dokter'`, `gigi_associated_symptoms => 'nonaktif'`, `gigi_additional_assessment => 'nonaktif'`, `gigi_caries_details_required => false`, `gigi_inline_consent => true`, `gigi_allow_manual_coding => true`
  - `ProcedureConsentService::planHash(TindakanKunjungan $procedure): string` (backward-compatible when `dental_region === null && empty($toothFdis)`)
  - `ProcedureConsentTemplate` supports `'general_consent'` mode; archived templates no longer escalate new procedures to `'written'`

- [ ] **Step 1: Write the failing test**

Create `tests/Feature/DentalSettingsAndSopFlexibilityTest.php` asserting:
- `ClinicalWorkflowSettings::defaults()` has the leaner Poli Gigi defaults (`gigi_anthropometry_mode = 'lengkap'`, `gigi_mucosa_observation = 'dokter'`, `gigi_associated_symptoms = 'nonaktif'`, `gigi_additional_assessment = 'nonaktif'`) and the 3 new boolean toggles (`gigi_caries_details_required = false`, `gigi_inline_consent = true`, `gigi_allow_manual_coding = true`), and SuperAdmin can toggle them via `setting.update`.
- `ProcedureConsentService::planHash()` produces the exact legacy hash when `dental_region` and `tooth_fdis` are null, and produces a distinct hash when `dental_region` changes from `'RA'` to `'RB'`.
- Archiving a published `ProcedureConsentTemplate` does NOT escalate `effectiveRequirement()` to `'written'` for a new procedure whose master `consent_mode` is `'oral'`.
- `ProcedureConsentTemplate` accepts `'general_consent'` mode.
- Admin can create/update a Poli Gigi `Tindakan` with `default_dental_region = 'RA'`, reuse a soft-deleted `kode`, and `PoliklinikController::show()` passes `active_sop_consent_mode` indicator when a published SOP overrides `consent_mode`.

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test --filter=DentalSettingsAndSopFlexibilityTest`
Expected: FAIL.

- [ ] **Step 3: Implement backend & frontend updates for settings, SOP, and Master Tindakan**

- Update `app/ClinicalWorkflowSettings.php`, `resources/js/lib/clinical-workflow.ts`, and `resources/js/pages/setting/index.tsx` with the updated defaults and 3 new Poli Gigi toggles.
- Update `app/ProcedureConsentService.php` (`planHash()` backward-compatible extension; stop `sop_archived` from forcing `written` on new visits), `app/Models/ProcedureConsentTemplate.php`, and `app/Http/Controllers/ProcedureConsentTemplateController.php` (allow `general_consent`).
- Update `app/Http/Controllers/Master/PoliklinikController.php` (`default_dental_region` validation/persistence, `withoutTrashed()` unique rule on `kode`, attach active SOP override metadata) and `resources/js/pages/master/poliklinik/show.tsx` (region select for Poli Gigi + SOP override badge).

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test --filter="DentalSettingsAndSopFlexibilityTest|ClinicalWorkflowSettingsTest|ProcedureConsentFlowTest"`
Expected: PASS (adjust any existing test expectation that asserted old Poli Gigi defaults if needed).

- [ ] **Step 5: Commit**

```powershell
git add app/ClinicalWorkflowSettings.php app/ProcedureConsentService.php app/Models/ProcedureConsentTemplate.php app/Http/Controllers/ProcedureConsentTemplateController.php app/Http/Controllers/Master/PoliklinikController.php resources/js/lib/clinical-workflow.ts resources/js/pages/setting/index.tsx resources/js/pages/master/poliklinik/show.tsx tests/Feature/DentalSettingsAndSopFlexibilityTest.php
git commit -m "feat(gigi): add workflow flexibility toggles, SOP archive fix, and master dental region"
```

---

### Task 3: Perawat Gigi (TGM) Backend — Lean Validation, Keterangan Penunjang, & Employment Context

**Files:**
- Modify: `app/Http/Requests/StoreScreeningRequest.php`
- Modify: `app/Http/Controllers/Pelayanan/ScreeningController.php`
- Test: `tests/Feature/DentalNursingScreeningRevampTest.php`

**Interfaces:**
- Produces:
  - `ScreeningController::show()` & `print()` include `patient_context` employment metadata: `nip`, `telepon`, `unit_kerja`, `status_pegawai_label` (`ASN (PNS / PPPK)` | `NON ASN` | `Lainnya`).
  - `StoreScreeningRequest`: for Poli Gigi final submit, requires `keluhan`, `td_sistole`, `td_diastole`, `suhu` (unless `dental_vitals_unmeasurable`); makes `nadi`, `respirasi`, `lama_keluhan`, `sumber_informasi` optional (defaults `sumber_informasi` to `'pasien'`); allows `dental_medication_categories` containing `'anticoagulant'` without requiring free-text `riwayat_obat`; auto-derives `status_riwayat_penyakit` from `risiko_medis_gigi`.

- [ ] **Step 1: Write the failing test**

Create `tests/Feature/DentalNursingScreeningRevampTest.php` asserting:
- Perawat Gigi can finalize a Poli Gigi screening with only `keluhan`, `td_sistole`, `td_diastole`, `suhu`, `kebiasaan_gigi_opsi`, `risiko_medis_gigi` (`['hipertensi']`), `diagnosa_asuhan_gigi`, and **no** `nadi`, `respirasi`, `lama_keluhan`, or `sumber_informasi`.
- Checking `Minum Pengencer Darah` (`dental_medication_categories = ['anticoagulant']`) succeeds without filling free-text `riwayat_obat`.
- Checking `Hamil` (`status_kehamilan = 'hamil'`) without `Menyusui` sets ONLY `status_kehamilan = 'hamil'` and leaves `status_menyusui` null/tidak, and `ClinicalSafetyService::maternalSummary()` flags pregnancy only.
- `ScreeningController::show()` and `print()` return `nip`, `telepon`, `unit_kerja`, and formatted `status_pegawai_label` (`ASN (PNS / PPPK)` for `asn`/`pppk`, `NON ASN` for `staf`/`tenaga_penunjang`/`magang`).
- Poli Umum screening still requires `nadi` and `respirasi` (zero regression).

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test --filter=DentalNursingScreeningRevampTest`
Expected: FAIL (validation errors on missing `nadi`, `respirasi`, `riwayat_obat`, missing employment props).

- [ ] **Step 3: Update `StoreScreeningRequest` and `ScreeningController`**

- Relax Poli Gigi mandatory fields in `app/Http/Requests/StoreScreeningRequest.php` (keeping Poli Umum untouched), default `sumber_informasi` to `'pasien'` for dental, allow `dental_medication_categories` without forcing `riwayat_obat`, and auto-sync `status_riwayat_penyakit` from `risiko_medis_gigi`.
- Expose `nip`, `telepon`, `unit_kerja`, and `status_pegawai_label` in `ScreeningController::show()` and `print()`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test --filter="DentalNursingScreeningRevampTest|SpecialtyScreeningTest|ScreeningWorkflowTest"`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add app/Http/Requests/StoreScreeningRequest.php app/Http/Controllers/Pelayanan/ScreeningController.php tests/Feature/DentalNursingScreeningRevampTest.php
git commit -m "feat(gigi): streamline dental nurse validation and expose employee context"
```

---

### Task 4: Perawat Gigi (TGM) Frontend UI & Print — Specific, Consistent Pattern

**Files:**
- Modify: `resources/js/components/kunjungan/patient-context-bar.tsx`
- Modify: `resources/js/pages/pelayanan/screening/show.tsx`
- Modify: `resources/js/pages/pelayanan/screening/print.tsx`

**Interfaces:**
- Consumes: `patient_context` employment fields (`nip`, `telepon`, `unit_kerja`, `status_pegawai_label`) from Task 3; `ClinicalWorkflowSettings` dental defaults from Task 2.

- [ ] **Step 1: Update `PatientContextBar` and `screening/print.tsx`**

- Display compact badges/metadata for `NIP`, `Status Pegawai`, `No. WA`, and `Unit Kerja` when present in `PatientContextBar` (same visual badge/meta style used across Poli Umum & Gigi).
- In `screening/print.tsx`, show the employment context row, render `Keterangan Penunjang` (`Hamil`, `Menyusui`, `Minum Pengencer Darah`), and use label **"Perawat Gigi / TGM"** when `poliklinik.jenis === 'gigi'`.

- [ ] **Step 2: Refine Poli Gigi layout in `resources/js/pages/pelayanan/screening/show.tsx`**

- Keep the exact same card/header/sticky-bar visual language as Poli Umum while making `isDental` Ringkas mode focused and fast:
  - Staff label: **"Perawat Gigi / TGM"**.
  - **Tanda Vital:** Highlight `Tekanan Darah` & `Suhu` as required; mark `Nadi`, `Respirasi`, `SpO2` as optional.
  - **Kebiasaan:** 1 direct block (`Merokok`, `Minum Teh / Kopi`, `Minum Alkohol`, `Tidak`, `Lainnya`).
  - **Riwayat Penyakit & Alergi:** Direct 1-step checkboxes (`Jantung`, `Darah Tinggi / Hipertensi`, `Diabetes`, `Kelainan Pembekuan Darah`, `Kanker`, `Gastritis / Maag / GERD`, `Hepatitis`, `Lainnya`, `Tidak Ada`) without 2-step gating; hide duplicate `riwayat_infeksi_gigi` in Ringkas unless historical data exists.
  - **Keterangan Penunjang:** 1 compact block with separate checkboxes `Hamil`, `Menyusui`, `Minum Pengencer Darah`, `Tidak Ada` mapped cleanly to `status_kehamilan`, `status_menyusui`, and `dental_medication_categories`.
  - **Diagnosa Kesehatan Gigi dan Mulut (9 item):** Positioned directly below Keterangan Penunjang in Ringkas.
  - **Triase Umum 7 item:** Collapsible in Poli Gigi with default `triase_perawat = 'hijau'`.
  - Preserve standalone **Pelaksanaan DHE** and **Ringkasan & Serah Terima** cards.

- [ ] **Step 3: Verify TypeScript & Vite build**

Run: `npm run types:check; if ($LASTEXITCODE -eq 0) { npm run build }`
Expected: Exit code 0 with zero TypeScript or Vite errors.

- [ ] **Step 4: Commit**

```powershell
git add resources/js/components/kunjungan/patient-context-bar.tsx resources/js/pages/pelayanan/screening/show.tsx resources/js/pages/pelayanan/screening/print.tsx
git commit -m "feat(gigi): refine dental nurse screening UI and print with consistent pattern"
```

---

### Task 5: Dokter Poli Gigi Backend — Unified Location, Flexible ICD/Manual, Inline Consent, & Relaxed Finalization

**Files:**
- Modify: `app/Http/Controllers/Pelayanan/PemeriksaanController.php`
- Modify: `app/ClinicalCodingService.php`
- Modify: `app/ProcedureCodingReview.php`
- Modify: `app/Http/Controllers/ProcedureConsentController.php`
- Modify: `routes/web.php`
- Test: `tests/Feature/DentalDoctorWorkflowRevampTest.php`

**Interfaces:**
- Consumes: `App\DentalCatalog` (Task 1), `ClinicalWorkflowSettings` toggles (Task 2), `ProcedureConsentService::planHash()` (Task 2).
- Produces:
  - Route `POST /pelayanan/tindakan/{tindakan}/consent-inline` (`pelayanan.tindakan.consent-inline`) → `ProcedureConsentController::storeInline()`
  - `PemeriksaanController::show()` passes `dentalCatalog` (`DentalCatalog::frontendPayload()`), `patientEmployment`, and `dentalScreeningSummary` for Poli Gigi.
  - `PemeriksaanController::storeDiagnosa()` accepts `dental_region`, optional `tooth_fdi` (no odontogram prerequisite for Poli Gigi), preserves `nama_diagnosa` + stores `coding_display`, supports `is_manual = true` (`coding_status = 'manual'`).
  - `PemeriksaanController::storeTindakan()` accepts `dental_region`, `tooth_fdis` (array stored in **1 row**), optional/manual ICD-9-CM (`coding_status = 'manual'`), no odontogram prerequisite for Poli Gigi, flexible `execution_role` (`dokter` default / `perawat` if delegable).
  - `PemeriksaanController::selesai()` saves `dental_follow_up` (`selesai`/`kontrol`/`rujuk_foto`) + `dental_follow_up_notes` synced to `disposisi`/`kontrol_berikutnya`, allows finalization without `odontogram_findings` or 6 caries details (respecting `gigi_caries_details_required`) or ICD codes (respecting `gigi_allow_manual_coding`).

- [ ] **Step 1: Write the failing test**

Create `tests/Feature/DentalDoctorWorkflowRevampTest.php` asserting:
- Saving *Pulpitis Akut* (`K04.0`) and *Pulpitis Kronis* (`K04.0`) preserves both Indonesian RME labels in `diagnosa.nama_diagnosa` while storing WHO canonical `coding_display`, and allows attaching `tooth_fdi = '16'` or `dental_region = 'RA'` without an `odontogram_findings` row.
- Saving a manual diagnosis (no ICD-10) and a manual procedure (no ICD-9-CM) marks `coding_status = 'manual'` and **succeeds on finalization** when `gigi_allow_manual_coding = true`.
- Saving `Pembersihan Karang Gigi RA` with `dental_region = 'RA'` (or multi-tooth `tooth_fdis = ['16', '17']`) creates **exactly 1 `TindakanKunjungan` row** without requiring `odontogram_findings`.
- Calling `POST /pelayanan/tindakan/{tindakan}/consent-inline` succeeds for `oral` and `general_consent` procedures (creating a valid `InformedConsent` matching `plan_hash`) and returns **HTTP 422** for a `written` procedure (e.g. `23.09` Pencabutan Gigi Tetap).
- Doctor can delegate a delegable dental procedure (`Pembersihan Karang Gigi RA`) to `execution_role = 'perawat'`.
- Finalizing a scaling-only visit with `dental_follow_up = 'rujuk_foto'` and `dental_follow_up_notes = 'Foto panoramik'` succeeds without `odontogram_findings` or `dental_scope`, and syncs `disposisi = 'rujukan'`.
- Finalizing a caries odontogram finding without the 6 caries details succeeds when `gigi_caries_details_required = false`.

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test --filter=DentalDoctorWorkflowRevampTest`
Expected: FAIL.

- [ ] **Step 3: Implement backend controller, coding service, and inline consent endpoint**

- Add `POST /pelayanan/tindakan/{tindakan}/consent-inline` in `routes/web.php` and `ProcedureConsentController::storeInline()` enforcing `gigi_inline_consent` and rejecting `written` mode with HTTP 422.
- Update `PemeriksaanController::show()`, `storeDiagnosa()`, `storeTindakan()`, `selesai()`, `ClinicalCodingService::finalize()`, and `ProcedureCodingReview` to fulfill all interface contracts above while keeping Poli Umum rules intact.

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test --filter="DentalDoctorWorkflowRevampTest|ClinicalProcedureFlowTest|ProcedureConsentFlowTest|ClinicalAccessAndTwoPoliTest"`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add app/Http/Controllers/Pelayanan/PemeriksaanController.php app/ClinicalCodingService.php app/ProcedureCodingReview.php app/Http/Controllers/ProcedureConsentController.php routes/web.php tests/Feature/DentalDoctorWorkflowRevampTest.php
git commit -m "feat(gigi): support single-row region treatments, flexible ICD, inline consent, and streamlined finalization"
```

---

### Task 6: Odontogram Interactive Location Picker (`RA / RB / Kuadran / Gigi & Permukaan`)

**Files:**
- Modify: `resources/js/components/odontogram/odontogram-fdi.tsx`
- Create: `resources/js/components/pemeriksaan/dental-location-picker.tsx`

**Interfaces:**
- Produces:
  - `OdontogramFdi` accepts optional `selectedTeeth?: string[]` and `highlightedRegion?: string | null` (visually highlighting RA `18-11,21-28`, RB `48-41,31-38`, or Q1–Q4 teeth while keeping single-tooth `selectedTooth` & read-only RME props 100% backward-compatible).
  - `DentalLocationPicker` props: `{ region: string | null; toothFdis: string[]; surfaces: string[]; onChange: (next: { region: string | null; toothFdis: string[]; surfaces: string[] }) => void; compact?: boolean }`

- [ ] **Step 1: Extend `OdontogramFdi` with arch/quadrant & multi-tooth visual highlight**

- Add optional `selectedTeeth?: string[]` and `highlightedRegion?: string | null` props to `resources/js/components/odontogram/odontogram-fdi.tsx` so selecting `RA`, `RB`, `RA+RB`, or `Q1–Q4` visually highlights all teeth in that region on the SVG chart.

- [ ] **Step 2: Create `DentalLocationPicker` component**

- Build `resources/js/components/pemeriksaan/dental-location-picker.tsx` with quick-select chips (`RA`, `RB`, `RA+RB`, `Q1`, `Q2`, `Q3`, `Q4`, `Umum`), multi-tooth FDI tag input/picker, surface toggles (`W`, `M`, `O`, `D`, `V`, `L`), and clear button.

- [ ] **Step 3: Verify TypeScript & Vite build**

Run: `npm run types:check`
Expected: Exit code 0.

- [ ] **Step 4: Commit**

```powershell
git add resources/js/components/odontogram/odontogram-fdi.tsx resources/js/components/pemeriksaan/dental-location-picker.tsx
git commit -m "feat(gigi): add arch/quadrant highlight to odontogram and DentalLocationPicker"
```

---

### Task 7: Dokter Poli Gigi Single-Screen Workspace UI (`DentalExamWorkspace`)

**Files:**
- Create: `resources/js/components/pemeriksaan/dental-quick-diagnosis.tsx`
- Create: `resources/js/components/pemeriksaan/dental-quick-procedure.tsx`
- Create: `resources/js/components/pemeriksaan/dental-exam-workspace.tsx`
- Modify: `resources/js/pages/pelayanan/pemeriksaan/show.tsx`

**Interfaces:**
- Consumes: `dentalCatalog`, `patientEmployment`, `dentalScreeningSummary`, `pelayanan.tindakan.consent-inline` (Task 5); `OdontogramFdi` & `DentalLocationPicker` (Task 6); existing `SearchSelect`, `MedicineQuantity`, `PatientContextBar`, `DentalClinicalControls`.

- [ ] **Step 1: Create `dental-quick-diagnosis.tsx` & `dental-quick-procedure.tsx`**

- `dental-quick-diagnosis.tsx`: 22 RME dental diagnosis quick-select chips (filterable), editable ICD-10 search input (auto-filled from default, overridable or toggleable to Manual), Primer/Sekunder toggle, `DentalLocationPicker` (synced with active odontogram selection), and saved diagnoses list with delete.
- `dental-quick-procedure.tsx`: 16 RME dental procedure quick-select chips (highlighting matches from registration `LayananPoli`, e.g. `PG-SCALING` highlights Scaling RA/RB), automatic `RA`/`RB`/tooth default location via `DentalLocationPicker`, editable ICD-9-CM search + Manual mode, `Dokter Gigi` / `Delegasi Perawat Gigi (TGM)` selector, and saved procedures list with:
  - Inline **Konfirmasi Consent** button for `general_consent` & `oral` (calls `pelayanan.tindakan.consent-inline`),
  - Link to `procedure-consent.show` for `written` invasive procedures,
  - Inline **Mulai Tindakan** (`startDoctorProcedure`) button & status badges.

- [ ] **Step 2: Create `dental-exam-workspace.tsx` and wire it in `pemeriksaan/show.tsx`**

- Build `dental-exam-workspace.tsx` as a clean, consistent 1-screen vertical layout using the exact same `Card`, `Badge`, `Button`, typography, and sticky-header pattern as Poli Umum:
  1. Sticky top bar (`PatientContextBar` + clinical alert strip for Alergi, Riwayat Penyakit, Hamil, Menyusui, Pengencer Darah + quick-jump anchor pills + Simpan Draf & Finalisasi buttons).
  2. Ringkasan Pengkajian Perawat Gigi / TGM (collapsible read-only card: TD, Suhu, Keluhan, Kebiasaan, Riwayat Penyakit, Keterangan Penunjang, 9 Diagnosa Asuhan, DHE, Serah Terima).
  3. Anamnesis & Pemeriksaan Klinis Gigi (with 1-click **"Normal / DBN"** preset buttons for Ekstraoral & Intraoral + optional collapsible OHI-S).
  4. Odontogram Interaktif (`OdontogramFdi` + `RA`/`RB`/`RA+RB`/`Q1–Q4` quick-select bar + optional expandable 6 caries details + quick buttons to copy active tooth/region into Diagnosis or Procedure).
  5. Diagnosa Kedokteran Gigi (`DentalQuickDiagnosis`).
  6. Tindakan / Layanan Poli Gigi (`DentalQuickProcedure`).
  7. Terapi Obat Minum (inline Resep Klinik using `SearchSelect` + `MedicineQuantity`, plus collapsible Resep Luar & Rujukan Internal).
  8. Tindak Lanjut Perawatan (`Selesai` · `Kontrol / Lanjutan` + date · `Rujuk Foto` + notes) + Edukasi + Finalisasi.
- In `resources/js/pages/pelayanan/pemeriksaan/show.tsx`, delegate directly to `<DentalExamWorkspace ... />` when `kunjungan.poliklinik.jenis === 'gigi'` so Poli Umum remains 100% untouched.

- [ ] **Step 3: Verify TypeScript, frontend tests, and Vite build**

Run: `npm run types:check; if ($LASTEXITCODE -eq 0) { npm run build }; if ($LASTEXITCODE -eq 0) { npm run test:frontend }`
Expected: All pass with exit code 0.

- [ ] **Step 4: Commit**

```powershell
git add resources/js/components/pemeriksaan/dental-quick-diagnosis.tsx resources/js/components/pemeriksaan/dental-quick-procedure.tsx resources/js/components/pemeriksaan/dental-exam-workspace.tsx resources/js/pages/pelayanan/pemeriksaan/show.tsx
git commit -m "feat(gigi): add single-screen DentalExamWorkspace with quick diagnoses, procedures, and inline consent"
```

---

### Task 8: RME, Print Views, & Excel Exports Alignment + Full Regression Verification

**Files:**
- Modify: `app/PatientClinicalDetail.php`
- Modify: `resources/js/components/pasien/clinical-document-content.tsx`
- Modify: `app/Exports/PemeriksaanExport.php`
- Modify: `app/Exports/DoctorActivityExport.php`
- Test: `tests/Feature/DentalRmeAndExportTest.php`

**Interfaces:**
- Consumes: `App\DentalCatalog::formatLocation()`, `diagnosa.dental_region`, `diagnosa.coding_display`, `tindakan_kunjungan.dental_region`, `tindakan_kunjungan.tooth_fdis`, `pemeriksaan.dental_follow_up`, `pemeriksaan.dental_follow_up_notes`.

- [ ] **Step 1: Write the failing test**

Create `tests/Feature/DentalRmeAndExportTest.php` asserting:
- `PatientClinicalDetail` returns formatted `locationLabel` (e.g. `'Rahang Atas (RA)'`, `'Gigi 16 (O, M)'`) for dental diagnoses & procedures, `codingDisplay`, and `dentalFollowUp` (`'Rujuk Foto'`, notes).
- `PemeriksaanExport` includes `Lokasi Gigi / Rahang`, `Tindakan`, and `Tindak Lanjut` columns with formatted RA/RB & procedure data.
- `DoctorActivityExport` (`tindakan` mode) includes `Lokasi Gigi / Rahang` column showing `'Rahang Atas (RA)'` for scaling RA and `'Gigi 16'` for tooth-specific procedures.

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test --filter=DentalRmeAndExportTest`
Expected: FAIL.

- [ ] **Step 3: Update `PatientClinicalDetail`, `clinical-document-content.tsx`, and Excel exports**

- Update `app/PatientClinicalDetail.php` and `resources/js/components/pasien/clinical-document-content.tsx` to render unified `locationLabel`, `codingDisplay`, and `dentalFollowUp`.
- Update `app/Exports/PemeriksaanExport.php` and `app/Exports/DoctorActivityExport.php` to include the dental location, procedure summary, and follow-up columns.

- [ ] **Step 4: Run full verification suite**

Run:
1. `php artisan test`
2. `npm run types:check`
3. `npm run test:frontend`
4. `npm run build`

Expected: All PHPUnit tests, TypeScript checks, frontend tests, and Vite production build PASS cleanly.

- [ ] **Step 5: Commit**

```powershell
git add app/PatientClinicalDetail.php resources/js/components/pasien/clinical-document-content.tsx app/Exports/PemeriksaanExport.php app/Exports/DoctorActivityExport.php tests/Feature/DentalRmeAndExportTest.php
git commit -m "feat(gigi): align RME detail, print views, and Excel exports with dental locations and follow-up"
```
