<?php

namespace Tests\Feature;

use App\ClinicalSafetyService;
use App\GeneralConsentService;
use App\Models\DepoObat;
use App\Models\Farmasi;
use App\Models\FarmasiItem;
use App\Models\FarmasiMandiri;
use App\Models\GeneralConsent;
use App\Models\Kepesertaan;
use App\Models\KlinikSetting;
use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Obat;
use App\Models\ObatBatch;
use App\Models\Pasien;
use App\Models\PatientAllergy;
use App\Models\PatientDocument;
use App\Models\PharmacyStaffCredential;
use App\Models\Poliklinik;
use App\Models\Resep;
use App\Models\User;
use App\PersediaanRecorder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class AuditMasterMergeAndPharmacySyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_aud_crit_02_and_high_13_pharmacy_credentials_admin_boundary_and_null_depo_fail_closed(): void
    {
        $depoUmum = DepoObat::create(['kode' => 'DEPO-UMUM', 'nama' => 'Depo Umum', 'is_active' => true]);
        $depoGigi = DepoObat::create(['kode' => 'DEPO-GIGI', 'nama' => 'Depo Gigi', 'is_active' => true]);
        $poliUmum = Poliklinik::create(['kode' => 'PU', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'depo_obat_id' => $depoUmum->id, 'is_active' => true]);
        $poliGigi = Poliklinik::create(['kode' => 'PG', 'nama' => 'Poli Gigi', 'jenis' => 'gigi', 'depo_obat_id' => $depoGigi->id, 'is_active' => true]);
        $poliNoDepo = Poliklinik::create(['kode' => 'PN', 'nama' => 'Poli Tanpa Depo', 'jenis' => 'umum', 'depo_obat_id' => null, 'is_active' => true]);

        $superAdmin = User::factory()->create(['role' => 'super_admin']);
        $adminUmum = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $poliUmum->id]);

        $revokedFarmasiUser = User::factory()->create(['role' => 'farmasi']);
        $revokedNakes = Nakes::create([
            'user_id' => $revokedFarmasiUser->id,
            'poliklinik_id' => $poliUmum->id,
            'kode' => 'FRM-REV',
            'nama' => 'Apoteker Revoked',
            'kategori' => 'apoteker',
            'jabatan' => 'farmasi',
            'no_str' => 'STRA-REV-001',
            'no_sip' => 'SIPA-REV-001',
            'is_active' => true,
        ]);
        PharmacyStaffCredential::create([
            'nakes_id' => $revokedNakes->id,
            'actor_id' => $superAdmin->id,
            'qualification' => 'revoked',
            'data' => [
                'user_id' => $revokedFarmasiUser->id,
                'str' => 'STRA-REV-001',
                'sip' => 'SIPA-REV-001',
                'valid_until' => today()->addYear()->toDateString(),
            ],
            'recorded_at' => now(),
        ]);

        $ttkUser = User::factory()->create(['role' => 'farmasi']);
        $ttkNakes = Nakes::create([
            'user_id' => $ttkUser->id,
            'poliklinik_id' => $poliUmum->id,
            'kode' => 'FRM-TTK',
            'nama' => 'TTK Poli Umum',
            'kategori' => 'apoteker',
            'jabatan' => 'farmasi',
            'no_str' => 'STRTTK-001',
            'no_sip' => 'SIPTTK-001',
            'is_active' => true,
        ]);
        PharmacyStaffCredential::create([
            'nakes_id' => $ttkNakes->id,
            'actor_id' => $superAdmin->id,
            'qualification' => 'ttk',
            'data' => [
                'user_id' => $ttkUser->id,
                'str' => 'STRTTK-001',
                'sip' => 'SIPTTK-001',
                'valid_until' => today()->addYear()->toDateString(),
            ],
            'recorded_at' => now(),
        ]);

        $apotekerUser = User::factory()->create(['role' => 'farmasi']);
        $apotekerNakes = Nakes::create([
            'user_id' => $apotekerUser->id,
            'poliklinik_id' => $poliUmum->id,
            'kode' => 'FRM-APT',
            'nama' => 'Apoteker Aktif',
            'kategori' => 'apoteker',
            'jabatan' => 'farmasi',
            'no_str' => 'STRA-ACT-001',
            'no_sip' => 'SIPA-ACT-001',
            'is_active' => true,
        ]);
        PharmacyStaffCredential::create([
            'nakes_id' => $apotekerNakes->id,
            'actor_id' => $superAdmin->id,
            'qualification' => 'apoteker',
            'data' => [
                'user_id' => $apotekerUser->id,
                'str' => 'STRA-ACT-001',
                'sip' => 'SIPA-ACT-001',
                'valid_until' => today()->addYear()->toDateString(),
            ],
            'recorded_at' => now(),
        ]);

        $obat = Obat::create([
            'kode' => 'OBT-SYNC-1',
            'nama' => 'Paracetamol 500mg',
            'jenis' => 'obat',
            'satuan' => 'box',
            'satuan_kecil' => 'tablet',
            'stok' => 50,
            'stok_minimum' => 5,
            'is_active' => true,
        ]);

        $quarantineBatch = ObatBatch::create([
            'obat_id' => $obat->id,
            'depo_id' => $depoUmum->id,
            'nomor_batch' => 'B-KAR-01',
            'expired_at' => today()->addMonths(6),
            'stok' => 20,
            'sumber' => 'retur',
            'referensi' => 'REF-KAR-01',
            'status' => 'karantina',
        ]);
        $activeBatch = ObatBatch::create([
            'obat_id' => $obat->id,
            'depo_id' => $depoUmum->id,
            'nomor_batch' => 'B-AKT-01',
            'expired_at' => today()->addMonths(8),
            'stok' => 20,
            'sumber' => 'distribusi',
            'referensi' => 'REF-AKT-01',
            'status' => 'tersedia',
        ]);
        $nullDepoBatch = ObatBatch::create([
            'obat_id' => $obat->id,
            'depo_id' => null,
            'nomor_batch' => 'B-NULL-01',
            'expired_at' => today()->addMonths(8),
            'stok' => 10,
            'sumber' => 'distribusi',
            'referensi' => 'REF-NULL-01',
            'status' => 'tersedia',
        ]);

        // 1. Admin Poli blocked from clinical pharmacy quarantine release & pemusnahan
        $this->actingAs($adminUmum)->post(route('stok.batch.reconcile', $quarantineBatch), [
            'nomor_batch' => 'B-KAR-REL',
            'expired_at' => today()->addMonths(6)->toDateString(),
            'jumlah' => 10,
            'referensi' => 'REF-REL-01',
        ])->assertForbidden();

        $this->actingAs($adminUmum)->post(route('stok.batch.adjust', $activeBatch), [
            'jenis' => 'pemusnahan',
            'jumlah' => 5,
            'alasan' => 'Coba pemusnahan oleh admin poli',
        ])->assertForbidden();

        // 2. Revoked farmasi credential blocked on all stock mutations
        $this->actingAs($revokedFarmasiUser)->post(route('stok.batch.adjust', $activeBatch), [
            'jenis' => 'opname',
            'jumlah' => 2,
            'alasan' => 'Opname oleh kredensial dicabut',
        ])->assertForbidden();

        // 3. TTK blocked on quarantine release and pemusnahan
        $this->actingAs($ttkUser)->post(route('stok.batch.reconcile', $quarantineBatch), [
            'nomor_batch' => 'B-KAR-TTK',
            'expired_at' => today()->addMonths(6)->toDateString(),
            'jumlah' => 10,
            'referensi' => 'REF-TTK-01',
        ])->assertForbidden();

        $this->actingAs($ttkUser)->post(route('stok.batch.adjust', $activeBatch), [
            'jenis' => 'pemusnahan',
            'jumlah' => 2,
            'alasan' => 'TTK mencoba pemusnahan',
        ])->assertForbidden();

        // 4. Farmasi blocked on null-depo batch (closes cross-poli leak)
        $this->actingAs($apotekerUser)->post(route('stok.batch.adjust', $nullDepoBatch), [
            'jenis' => 'opname',
            'jumlah' => 2,
            'alasan' => 'Coba mutasi batch null depo',
        ])->assertStatus(403);

        // 5. Super admin receiving with poliklinik_id assigns that clinic's depo_id
        $this->actingAs($superAdmin)->post(route('stok.persediaan.receive', $obat), [
            'poliklinik_id' => $poliGigi->id,
            'nomor_batch' => 'B-GIGI-01',
            'expired_at' => today()->addYear()->toDateString(),
            'jumlah' => 15,
            'sumber' => 'distribusi',
            'referensi' => 'PO-GIGI-01',
            'alasan' => 'Penerimaan khusus poli gigi',
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('obat_batch', [
            'obat_id' => $obat->id,
            'nomor_batch' => 'B-GIGI-01',
            'depo_id' => $depoGigi->id,
        ]);

        // 6. AUD-HIGH-13: PersediaanRecorder::issue() fails closed when visit's clinic has depo_obat_id = null
        $pasien = Pasien::create(['no_rm' => 'RM-NODP', 'nama' => 'Pasien Tanpa Depo']);
        $visitNoDepo = Kunjungan::create([
            'no_kunjungan' => 'KNJ-NODP-1',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poliNoDepo->id,
            'tanggal' => today(),
            'status' => 'farmasi',
        ]);

        try {
            app(PersediaanRecorder::class)->issue($obat->id, 1, $apotekerUser, $visitNoDepo, 'Farmasi', 999);
            $this->fail('Expected ValidationException when visit clinic has no depo_obat_id');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('items', $e->errors());
        }

        // 7. AUD-MED-04: stok.persediaan.show accepts tersedia, near_expiry, and masuk filters (200) and passes clinics/permissions
        $this->actingAs($superAdmin)
            ->get(route('stok.persediaan.show', [$obat, 'batch_status' => 'tersedia', 'jenis_mutasi' => 'masuk']))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('stok/persediaan/show')
                ->missing('depots')
                ->has('clinics')
                ->where('canReleaseQuarantine', true)
                ->where('canDispose', true)
            );

        $this->actingAs($superAdmin)
            ->get(route('stok.persediaan.show', [$obat, 'batch_status' => 'near_expiry']))
            ->assertOk();
    }

    public function test_aud_high_11_master_obat_blocks_destroy_and_jenis_mutation_when_referenced(): void
    {
        $superAdmin = User::factory()->create(['role' => 'super_admin']);
        $poli = Poliklinik::create(['kode' => 'PU-OBT', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $pasien = Pasien::create(['no_rm' => 'RM-OBT-1', 'nama' => 'Pasien Obat']);
        $visit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-OBT-1',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poli->id,
            'tanggal' => today(),
            'status' => 'selesai',
        ]);

        $obatFarmasi = Obat::create([
            'kode' => 'OBT-REF-1',
            'nama' => 'Amoxicillin 500mg',
            'jenis' => 'obat',
            'satuan' => 'strip',
            'satuan_kecil' => 'kapsul',
            'isi_per_satuan' => 10,
            'stok_total' => 0,
            'stok_minimum' => 5,
            'is_active' => true,
        ]);

        $resep = Resep::create([
            'kunjungan_id' => $visit->id,
            'no_resep' => 'RSP-OBT-1',
            'tanggal' => today(),
            'status' => 'selesai',
        ]);
        $farmasi = Farmasi::create([
            'kunjungan_id' => $visit->id,
            'resep_id' => $resep->id,
            'status' => 'selesai',
        ]);
        FarmasiItem::create([
            'farmasi_id' => $farmasi->id,
            'obat_id' => $obatFarmasi->id,
            'jumlah_diminta' => 10,
            'jumlah_diberikan' => 10,
        ]);

        $this->actingAs($superAdmin)
            ->delete(route('master.obat.destroy', $obatFarmasi))
            ->assertSessionHasErrors('obat');
        $this->assertDatabaseHas('obat', ['id' => $obatFarmasi->id, 'deleted_at' => null]);

        $this->actingAs($superAdmin)
            ->put(route('master.obat.update', $obatFarmasi), [
                'kode' => 'OBT-REF-1',
                'nama' => 'Amoxicillin 500mg',
                'jenis' => 'bhp',
                'satuan_kecil' => 'kapsul',
                'konversi_satuan' => 10,
                'stok_minimum' => 5,
                'is_active' => true,
            ])
            ->assertSessionHasErrors('jenis');

        $obatDirect = Obat::create([
            'kode' => 'OBT-DIR-1',
            'nama' => 'Antasida Doen',
            'jenis' => 'obat',
            'satuan' => 'strip',
            'satuan_kecil' => 'tablet',
            'isi_per_satuan' => 10,
            'stok_total' => 0,
            'stok_minimum' => 5,
            'is_active' => true,
        ]);
        FarmasiMandiri::create([
            'nomor' => 'FM-REF-001',
            'pasien_id' => $pasien->id,
            'poliklinik_id' => $poli->id,
            'obat_id' => $obatDirect->id,
            'jumlah' => 2,
            'aturan_pakai' => '3x1',
            'status' => FarmasiMandiri::STATUS_DISPENSED,
            'initiated_by_role' => FarmasiMandiri::INITIATED_BY_PHARMACY,
            'petugas_id' => $superAdmin->id,
        ]);

        $this->actingAs($superAdmin)
            ->delete(route('master.obat.destroy', $obatDirect))
            ->assertSessionHasErrors('obat');
    }

    public function test_aud_high_12_aud_crit_04_and_exp_03_soft_delete_uniqueness_restore_and_true_patient_merge_lineage(): void
    {
        Storage::fake('local');
        $superAdmin = User::factory()->create(['role' => 'super_admin']);
        $poli = Poliklinik::create(['kode' => 'PU-MRG', 'nama' => 'Poli Umum', 'jenis' => 'umum', 'is_active' => true]);
        $adminPoli = User::factory()->create(['role' => 'admin', 'poliklinik_id' => $poli->id]);

        // 1. AUD-HIGH-12: Soft-deleted patient releases nip & kepesertaan_id for new active patient, and can be restored
        $member = Kepesertaan::create([
            'nama' => 'Peserta Arsip',
            'nik' => '3201010101010099',
            'nip' => '199001012020011099',
            'kategori' => 'asn',
            'status_kepegawaian' => 'aktif',
            'unit_kerja' => 'SETMEN',
            'referensi_bukti' => 'SK-ARSIP-001',
            'hak_layanan' => true,
            'tanggal_lahir' => '1990-01-01',
            'jenis_kelamin' => 'L',
        ]);
        $archived = Pasien::create([
            'no_rm' => 'RM-ARC-1',
            'nama' => 'Peserta Arsip',
            'nik' => $member->nik,
            'nip' => $member->nip,
            'kepesertaan_id' => $member->id,
        ]);
        $archived->delete();

        $replacement = Pasien::create([
            'no_rm' => 'RM-ARC-2',
            'nama' => 'Peserta Baru',
            'nik' => $member->nik,
            'nip' => $member->nip,
            'kepesertaan_id' => $member->id,
        ]);
        $this->assertNotNull($replacement->id);

        // Restoring archived while replacement holds the same active nip/kepesertaan_id is rejected (422)
        $this->actingAs($adminPoli)
            ->post(route('pelayanan.pasien.restore', $archived->id))
            ->assertForbidden();

        $this->actingAs($superAdmin)
            ->post(route('pelayanan.pasien.restore', $archived->id))
            ->assertSessionHasErrors('pasien');

        // Archive a clean patient with no conflict and restore it successfully
        $restorable = Pasien::create(['no_rm' => 'RM-RST-1', 'nama' => 'Pasien Pulih', 'nik' => '3201010101010088']);
        $restorable->delete();
        $this->actingAs($superAdmin)
            ->post(route('pelayanan.pasien.restore', $restorable->id))
            ->assertRedirect(route('pelayanan.pasien.show', $restorable->id))
            ->assertSessionHasNoErrors();
        $this->assertNotSoftDeleted($restorable->fresh());

        // 2. AUD-CRIT-04 + AUD-EXP-03: True Patient Merge with history, allergies, documents, direct meds & immutable GeneralConsent lineage
        $primary = Pasien::create([
            'no_rm' => 'RM-PRI-1',
            'nama' => 'Budi Santoso',
            'nik' => '3201010101010011',
            'tanggal_lahir' => '1988-05-10',
            'jenis_kelamin' => 'L',
        ]);
        $duplicate = Pasien::create([
            'no_rm' => 'RM-DUP-1',
            'nama' => 'Budi Santoso',
            'nik' => null,
            'nip' => '198805102015011001',
            'telepon' => '081299990000',
            'tanggal_lahir' => '1988-05-10',
            'jenis_kelamin' => 'L',
            'riwayat_alergi' => 'Alergi amoksisilin dengan reaksi gatal.',
        ]);

        // Duplicate has visit, direct med, document, overlapping + unique allergy, and GeneralConsent
        $dupVisit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-DUP-100',
            'pasien_id' => $duplicate->id,
            'poliklinik_id' => $poli->id,
            'tanggal' => today()->subDays(3),
            'status' => 'selesai',
        ]);
        $obat = Obat::create([
            'kode' => 'OBT-MRG-1',
            'nama' => 'Vitamin C',
            'jenis' => 'obat',
            'satuan' => 'strip',
            'satuan_kecil' => 'tablet',
            'isi_per_satuan' => 10,
            'stok_total' => 0,
            'stok_minimum' => 1,
            'is_active' => true,
        ]);
        $dupDirect = FarmasiMandiri::create([
            'nomor' => 'FM-DUP-001',
            'pasien_id' => $duplicate->id,
            'poliklinik_id' => $poli->id,
            'obat_id' => $obat->id,
            'jumlah' => 2,
            'aturan_pakai' => '1x1',
            'status' => FarmasiMandiri::STATUS_DISPENSED,
            'initiated_by_role' => FarmasiMandiri::INITIATED_BY_PHARMACY,
            'petugas_id' => $superAdmin->id,
            'diserahkan_pada' => now()->subDays(2),
        ]);
        $dupDoc = PatientDocument::create([
            'pasien_id' => $duplicate->id,
            'kunjungan_id' => $dupVisit->id,
            'poliklinik_id' => $poli->id,
            'title' => 'KTP Duplikat',
            'category' => PatientDocument::CATEGORY_DOKUMEN_IDENTITAS,
            'sensitivity' => PatientDocument::SENSITIVITY_ADMINISTRATIVE,
            'document_date' => today(),
            'file_path' => 'patient-documents/test-ktp.pdf',
            'original_name' => 'ktp.pdf',
            'mime_type' => 'application/pdf',
            'file_size' => 1024,
            'sha256' => hash('sha256', 'test-ktp'),
            'uploaded_by' => $superAdmin->id,
        ]);

        // Overlapping allergy (Amoxicillin) + distinct allergy (Seafood)
        PatientAllergy::create([
            'pasien_id' => $primary->id,
            'category' => 'obat',
            'allergen_display' => 'Amoxicillin',
            'reaction_text' => 'Ruam',
            'criticality' => 'low',
            'clinical_status' => 'inactive',
            'verification_status' => 'refuted',
            'recorded_by_user_id' => $superAdmin->id,
        ]);
        $dupOverlapAllergy = PatientAllergy::create([
            'pasien_id' => $duplicate->id,
            'category' => 'obat',
            'allergen_display' => 'Amoxicillin',
            'reaction_text' => 'Gatal',
            'criticality' => 'low',
            'clinical_status' => 'active',
            'verification_status' => 'confirmed',
            'recorded_by_user_id' => $superAdmin->id,
        ]);
        $dupDistinctAllergy = PatientAllergy::create([
            'pasien_id' => $duplicate->id,
            'category' => 'makanan',
            'allergen_display' => 'Udang',
            'reaction_text' => 'Bengkak',
            'criticality' => 'high',
            'clinical_status' => 'active',
            'recorded_by_user_id' => $superAdmin->id,
        ]);

        // Signed immutable GeneralConsent on duplicate
        $consentRequest = Request::create('/pelayanan/kunjungan/'.$dupVisit->id.'/general-consent', 'POST');
        $consentRequest->setUserResolver(fn () => $superAdmin);
        app(GeneralConsentService::class)->recordFirstAcceptance(
            $consentRequest,
            $dupVisit,
            $duplicate,
            [
                'general_consent_relationship' => 'pasien',
                'satusehat_sharing_decision' => 'agreed',
            ],
        );
        $consent = GeneralConsent::where('pasien_id', $duplicate->id)->latest('id')->firstOrFail();
        $this->assertTrue(hash_equals($consent->signature_hash, app(GeneralConsentService::class)->signature($consent, (string) config('app.key'))));

        // Same-day active visit collision must be rejected (422)
        $primarySameDay = Kunjungan::create([
            'no_kunjungan' => 'KNJ-COL-1',
            'pasien_id' => $primary->id,
            'poliklinik_id' => $poli->id,
            'tanggal' => today(),
            'status' => 'menunggu',
        ]);
        $dupSameDay = Kunjungan::create([
            'no_kunjungan' => 'KNJ-COL-2',
            'pasien_id' => $duplicate->id,
            'poliklinik_id' => $poli->id,
            'tanggal' => today(),
            'status' => 'screening',
        ]);

        $this->actingAs($superAdmin)->post(route('pelayanan.pasien.gabung'), [
            'pasien_utama_id' => $primary->id,
            'pasien_hapus_id' => $duplicate->id,
            'pindahkan_riwayat' => true,
            'alasan' => 'Rekonsiliasi identitas ganda pasien dengan NIK terverifikasi.',
        ])->assertSessionHasErrors('pasien_hapus_id');

        $primary->update(['riwayat_alergi' => 'Tidak ada alergi.']);
        $this->actingAs($superAdmin)->post(route('pelayanan.pasien.gabung'), [
            'pasien_utama_id' => $primary->id,
            'pasien_hapus_id' => $duplicate->id,
            'pindahkan_riwayat' => true,
            'alasan' => 'Rekonsiliasi identitas ganda pasien dengan NIK terverifikasi.',
        ])->assertSessionHasErrors(['pasien_hapus_id' => 'Riwayat alergi kedua pasien berbeda. Minta dokter meninjau dan menyelaraskan riwayat alergi sebelum penggabungan.']);
        $primary->update(['riwayat_alergi' => null]);

        // Cancel the colliding visit so merge can proceed cleanly
        $dupSameDay->update(['status' => 'batal']);

        $this->actingAs($superAdmin)->post(route('pelayanan.pasien.gabung'), [
            'pasien_utama_id' => $primary->id,
            'pasien_hapus_id' => $duplicate->id,
            'pindahkan_riwayat' => true,
            'alasan' => 'Rekonsiliasi identitas ganda pasien dengan NIK terverifikasi.',
        ])->assertRedirect(route('pelayanan.pasien.show', $primary))->assertSessionHasNoErrors();

        $primary->refresh();
        $duplicate = Pasien::withTrashed()->findOrFail($duplicate->id);

        $this->assertSoftDeleted($duplicate);
        $this->assertSame($primary->id, $duplicate->merged_into_pasien_id);
        $this->assertNotNull($duplicate->merged_at);
        $this->assertSame('198805102015011001', $primary->nip);
        $this->assertSame('081299990000', $primary->telepon);
        $this->assertSame('Alergi amoksisilin dengan reaksi gatal.', $primary->riwayat_alergi);

        $this->assertSame($primary->id, $dupVisit->fresh()->pasien_id);
        $this->assertSame($primary->id, $dupDirect->fresh()->pasien_id);
        $this->assertSame($primary->id, $dupDoc->fresh()->pasien_id);
        $this->assertSame($primary->id, $dupOverlapAllergy->fresh()->pasien_id);
        $this->assertSame($primary->id, $dupDistinctAllergy->fresh()->pasien_id);
        // Both historical reactions and statuses stay available to the active patient's safety checks.
        $this->assertSame(2, $primary->allergies()->where('allergen_display', 'Amoxicillin')->count());
        $this->assertSame('Ruam', $primary->allergies()->where('allergen_display', 'Amoxicillin')->where('clinical_status', 'inactive')->value('reaction_text'));
        $this->assertSame('Amoxicillin', app(ClinicalSafetyService::class)->detectDrugAllergyConflict(
            null,
            $primary->allergies()->get(),
            $obat,
            'Amoxicillin'
        ));

        // GeneralConsent row itself was NEVER mutated, HMAC still verifies, and GeneralConsentService resolves via lineage!
        $freshConsent = GeneralConsent::findOrFail($consent->id);
        $this->assertSame($duplicate->id, $freshConsent->pasien_id);
        $this->assertTrue(hash_equals($freshConsent->signature_hash, app(GeneralConsentService::class)->signature($freshConsent, (string) config('app.key'))));
        $resolved = app(GeneralConsentService::class)->latest($primarySameDay->fresh());
        $this->assertNotNull($resolved);
        $this->assertSame($consent->id, $resolved->id);

        // Immutable patient_merge_events row recorded and protected against UPDATE/DELETE
        $this->assertDatabaseHas('patient_merge_events', [
            'primary_pasien_id' => $primary->id,
            'merged_pasien_id' => $duplicate->id,
            'actor_user_id' => $superAdmin->id,
        ]);
        $mergeEventId = DB::table('patient_merge_events')->value('id');
        $this->expectException(QueryException::class);
        DB::table('patient_merge_events')->where('id', $mergeEventId)->update(['reason' => 'Tampered']);
    }

    public function test_aud_med_08_setting_profile_update_audits_fasyankes_and_satusehat_changes(): void
    {
        $superAdmin = User::factory()->create(['role' => 'super_admin']);
        KlinikSetting::create([
            'nama_klinik' => 'Klinik Lama',
            'kode_fasyankes' => '111111',
            'satusehat_org_id' => 'ORG-OLD',
            'pelaksana_ttv' => 'perawat',
        ]);

        $this->actingAs($superAdmin)->put(route('setting.update'), [
            'nama_klinik' => 'Klinik Baru',
            'kode_fasyankes' => '222222',
            'satusehat_org_id' => 'ORG-NEW',
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('clinical_audit_events', [
            'actor_id' => $superAdmin->id,
            'action' => 'clinic_setting.profile_updated',
        ]);
    }
}
