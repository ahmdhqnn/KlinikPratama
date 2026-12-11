<?php

namespace Tests\Feature;

use App\Models\Kunjungan;
use App\Models\Nakes;
use App\Models\Pasien;
use App\Models\Poliklinik;
use App\Models\Screening;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class NurseScreeningDraftAndNotificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_handover_button_saves_only_its_own_fields_and_main_draft_preserves_them(): void
    {
        [$nurse, $visit] = $this->createVisitContext('umum');
        $revision = $visit->screening->revisionToken();

        $this->actingAs($nurse)->post(route('pelayanan.screening.handover', $visit), [
            'screening_revision' => $revision,
            'general_assessment' => ['needs_status' => 'ada', 'needs' => 'Perlu bantuan mobilisasi'],
            'pemeriksaan_fisik' => 'Pasien tampak lemah',
            'keluhan' => 'Tidak boleh ikut tersimpan',
        ])->assertRedirect(route('pelayanan.screening.show', $visit))->assertSessionHasNoErrors();

        $saved = $visit->screening->fresh();
        $this->assertSame('Perlu bantuan mobilisasi', $saved->general_assessment['needs']);
        $this->assertSame('Pasien tampak lemah', $saved->pemeriksaan_fisik);
        $this->assertNull($saved->keluhan);

        $this->actingAs($nurse)->post(route('pelayanan.screening.store', $visit), [
            'tindakan' => 'draf', 'screening_revision' => $saved->revisionToken(), 'handover_enabled' => false,
            'keluhan' => 'Kontrol', 'general_assessment' => ['needs_status' => 'tidak_ada', 'needs' => 'Tidak boleh menimpa'],
        ])->assertSessionHasNoErrors();

        $saved = $visit->screening->fresh();
        $this->assertSame('Kontrol', $saved->keluhan);
        $this->assertSame('Perlu bantuan mobilisasi', $saved->general_assessment['needs']);
    }

    public function test_handover_rejects_stale_revision_and_other_clinic_nurse(): void
    {
        [$nurse, $visit] = $this->createVisitContext('umum');
        $payload = ['screening_revision' => 'new', 'general_assessment' => ['needs_status' => 'tidak_ada']];
        $this->actingAs($nurse)->post(route('pelayanan.screening.handover', $visit), $payload)
            ->assertSessionHasErrors('screening_revision');

        [$otherNurse] = $this->createVisitContext('gigi');
        $this->actingAs($otherNurse)->post(route('pelayanan.screening.handover', $visit), [
            ...$payload, 'screening_revision' => $visit->screening->revisionToken(),
        ])->assertNotFound();
        $this->assertNull($visit->screening->fresh()->general_assessment);
    }

    public function test_dental_handover_saves_note_without_changing_other_screening_fields(): void
    {
        [$nurse, $visit] = $this->createVisitContext('gigi');
        $visit->screening->update(['keluhan' => 'Nyeri gigi']);

        $this->actingAs($nurse)->post(route('pelayanan.screening.handover', $visit), [
            'screening_revision' => $visit->screening->fresh()->revisionToken(),
            'general_assessment' => ['initial_actions_status' => 'ada', 'initial_actions' => 'Kompres dingin'],
            'catatan_medis_gigi' => 'Perlu dikonfirmasi dokter gigi',
            'keluhan' => 'Tidak boleh mengganti keluhan',
        ])->assertSessionHasNoErrors();

        $saved = $visit->screening->fresh();
        $this->assertSame('Nyeri gigi', $saved->keluhan);
        $this->assertSame('Kompres dingin', $saved->general_assessment['initial_actions']);
        $this->assertSame('Perlu dikonfirmasi dokter gigi', $saved->catatan_medis_gigi);
    }

    public function test_closed_handover_does_not_write_new_notes_or_erase_saved_notes(): void
    {
        [$nurse, $visit] = $this->createVisitContext('umum');
        $visit->screening->update(['general_assessment' => ['needs_status' => 'ada', 'needs' => 'Perlu bantuan mobilisasi'], 'pemeriksaan_fisik' => 'Catatan observasi lama']);

        $this->actingAs($nurse)->post(route('pelayanan.screening.store', $visit), [
            'tindakan' => 'draf', 'screening_revision' => $visit->screening->revisionToken(), 'handover_enabled' => false,
            'keluhan' => 'Kontrol', 'lama_keluhan' => '1 hari', 'sumber_informasi' => 'pasien',
            'general_assessment' => ['arrival' => 'mandiri', 'needs_status' => 'tidak_ada', 'needs' => 'Tidak boleh tersimpan'],
            'pemeriksaan_fisik' => 'Catatan baru tidak diaktifkan',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $saved = $visit->screening->fresh();
        $this->assertSame('mandiri', $saved->general_assessment['arrival']);
        $this->assertSame('ada', $saved->general_assessment['needs_status']);
        $this->assertSame('Perlu bantuan mobilisasi', $saved->general_assessment['needs']);
        $this->assertSame('Catatan observasi lama', $saved->pemeriksaan_fisik);
    }

    public function test_previous_history_prefills_both_clinics_without_copying_visit_measurements_or_notes(): void
    {
        foreach (['umum', 'gigi'] as $type) {
            [$nurse, $visit] = $this->createVisitContext($type);
            $previous = Kunjungan::create([
                'no_kunjungan' => 'PREV-'.strtoupper($type), 'pasien_id' => $visit->pasien_id,
                'poliklinik_id' => $visit->poliklinik_id, 'dokter_id' => $visit->dokter_id,
                'tanggal' => today()->subDay(), 'status' => 'selesai',
            ]);
            Screening::create([
                'kunjungan_id' => $previous->id, 'submitted_at' => now()->subDay(),
                'status_alergi' => 'ada', 'riwayat_alergi' => 'Penisilin',
                'status_riwayat_penyakit' => 'ada', 'riwayat_penyakit' => 'Hipertensi',
                'riwayat_kondisi_khusus' => 'Riwayat rawat inap karena demam berdarah',
                'riwayat_penyakit_keluarga' => 'Diabetes pada ibu',
                'tinggi_badan' => 170, 'riwayat_perawatan_gigi' => 'Tambal gigi 26',
                'general_assessment' => ['special_needs_status' => 'ada', 'special_needs' => 'Kursi roda', 'chronic' => 'Hipertensi', 'hospitalization_status' => 'ada', 'surgery_status' => 'tidak_ada'],
                'keluhan' => 'Keluhan kemarin', 'td_sistole' => 160, 'nadi' => 90,
                'berat_badan' => 70, 'lingkar_perut' => 82, 'triase_perawat' => 'kuning', 'catatan_triase' => 'Catatan lama',
            ]);

            $this->actingAs($nurse)->get(route('pelayanan.screening.show', $visit))
                ->assertInertia(fn (Assert $page) => $page
                    ->where('visit.historyPrefill.visitDate', today()->subDay()->format('d/m/Y'))
                    ->where('visit.historyPrefill.applied', true)
                    ->where('visit.historyPrefill.measurements.weight', 70)
                    ->where('visit.historyPrefill.measurements.waist', '82.0')
                    ->where('visit.screening.riwayat_alergi', 'Penisilin')
                    ->where('visit.screening.riwayat_penyakit', 'Hipertensi')
                    ->where('visit.screening.riwayat_kondisi_khusus', 'Riwayat rawat inap karena demam berdarah')
                    ->where('visit.screening.riwayat_penyakit_keluarga', 'Diabetes pada ibu')
                    ->where('visit.screening.tinggi_badan', 170)
                    ->where('visit.screening.general_assessment.special_needs', 'Kursi roda')
                    ->where('visit.screening.keluhan', null)
                    ->where('visit.screening.td_sistole', null)
                    ->where('visit.screening.berat_badan', null)
                    ->where('visit.screening.lingkar_perut', null)
                    ->where('visit.screening.catatan_triase', null));
            if ($type === 'umum') {
                $this->actingAs($nurse)->get(route('pelayanan.screening.show', $visit))
                    ->assertInertia(fn (Assert $page) => $page
                        ->where('visit.screening.general_assessment.hospitalization_status', 'ada')
                        ->where('visit.screening.general_assessment.surgery_status', 'tidak_ada'));
            }
            $this->assertNull($visit->screening->fresh()->riwayat_alergi);
        }
    }

    private function createVisitContext(string $jenis = 'umum'): array
    {
        $clinic = Poliklinik::create([
            'kode' => $jenis === 'gigi' ? 'GIGI-DRF' : 'UMUM-DRF',
            'nama' => $jenis === 'gigi' ? 'Poli Gigi' : 'Poli Umum',
            'jenis' => $jenis,
            'is_active' => true,
        ]);

        $doctor = Nakes::create([
            'kode' => 'DOK-DRF-'.strtoupper($jenis),
            'nama' => 'dr. Pemeriksa Uji',
            'kategori' => 'medis',
            'jabatan' => 'dokter',
            'poliklinik_id' => $clinic->id,
            'is_active' => true,
        ]);

        $nurseUser = User::factory()->create(['role' => 'perawat', 'is_active' => true]);
        Nakes::create([
            'kode' => 'PRW-DRF-'.strtoupper($jenis),
            'user_id' => $nurseUser->id,
            'nama' => 'Ns. Perawat Uji',
            'kategori' => 'medis',
            'jabatan' => 'perawat',
            'poliklinik_id' => $clinic->id,
            'is_active' => true,
        ]);

        $patient = Pasien::create([
            'no_rm' => 'RM-DRF-'.strtoupper($jenis),
            'nama' => 'Pasien Uji Draf',
            'jenis_kelamin' => 'L',
            'tanggal_lahir' => '1995-05-10',
        ]);

        $visit = Kunjungan::create([
            'no_kunjungan' => 'KNJ-DRF-'.strtoupper($jenis),
            'pasien_id' => $patient->id,
            'poliklinik_id' => $clinic->id,
            'dokter_id' => $doctor->id,
            'tanggal' => today()->toDateString(),
            'status' => 'menunggu',
        ]);

        $this->actingAs($nurseUser)
            ->post(route('pelayanan.screening.start', $visit))
            ->assertRedirect(route('pelayanan.screening.show', $visit));

        return [$nurseUser, $visit->fresh()];
    }

    public function test_general_draft_persists_all_checklists_and_partial_conditional_fields(): void
    {
        [$nurse, $visit] = $this->createVisitContext('umum');

        $payload = [
            'tindakan' => 'draf',
            'screening_revision' => $visit->screening->revisionToken(),
            'keluhan' => 'Demam sejak malam',
            'lama_keluhan' => '1 hari',
            'sumber_informasi' => 'pasien',
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'konfirmasi_riwayat' => true,
            'vitals_unmeasurable' => true,
            'alasan_pengukuran_tidak_lengkap' => 'WIP',
            'nyeri_dada' => 'tidak',
            'kejang' => 'tidak',
            'nadi_teraba' => 'teraba',
            'pola_pernapasan' => 'normal',
            'kesadaran' => 'sadar',
            'kondisi_psikiatri' => 'normal',
            'risiko_jatuh_visual' => 'rendah',
            'skrining_gizi' => 'normal',
            'general_assessment' => [
                'general_condition' => 'baik',
                'airway' => 'bebas',
                'circulation' => 'tanpa_kelainan',
                'mobility' => 'mandiri',
                'special_needs_status' => 'ada',
                'special_needs' => '',
                'needs_status' => 'ada',
                'needs' => '',
                'initial_actions_status' => 'ada',
                'initial_actions' => '',
                'handover_follow_up' => 'Pasien sudah berada di ruang pemeriksaan, TTV stabil.',
                'systems' => [
                    'respiratory' => ['status' => 'positive', 'notes' => ''],
                ],
            ],
        ];

        $this->actingAs($nurse)
            ->post(route('pelayanan.screening.store', $visit), $payload)
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success')
            ->assertRedirect(route('pelayanan.screening.show', $visit));

        $this->actingAs($nurse)
            ->get(route('pelayanan.screening.show', $visit))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('pelayanan/screening/show')
                ->where('visit.screening.konfirmasi_riwayat', true)
                ->where('visit.screening.vitals_unmeasurable', true)
                ->where('visit.screening.alasan_pengukuran_tidak_lengkap', 'WIP')
                ->where('visit.screening.general_assessment.special_needs_status', 'ada')
                ->where('visit.screening.general_assessment.needs_status', 'ada')
                ->where('visit.screening.general_assessment.initial_actions_status', 'ada')
                ->where('visit.screening.general_assessment.handover_follow_up', 'Pasien sudah berada di ruang pemeriksaan, TTV stabil.')
                ->where('visit.screening.general_assessment.systems.respiratory.status', 'positive')
            );
    }

    public function test_dental_draft_persists_checklists_and_final_submit_still_enforces_required_details(): void
    {
        [$nurse, $visit] = $this->createVisitContext('gigi');

        $draftPayload = [
            'tindakan' => 'draf',
            'screening_revision' => $visit->screening->revisionToken(),
            'keluhan' => 'Gigi geraham ngilu',
            'status_alergi' => 'tidak_ada',
            'status_riwayat_penyakit' => 'tidak_ada',
            'konfirmasi_riwayat' => true,
            'dental_vitals_unmeasurable' => true,
            'dental_red_flags' => ['none'],
            'pemicu_nyeri_gigi' => ['dingin', 'manis'],
            'kebiasaan_gigi_opsi' => ['teh_kopi'],
            'mukosa_mulut' => [
                'lidah' => 'normal',
                'pipi' => 'normal',
                'bibir' => 'normal',
                'palatum' => 'normal',
                'gusi' => 'abnormal',
            ],
            'general_assessment' => [
                'general_condition' => 'baik',
                'needs_status' => 'ada',
                'needs' => '',
            ],
        ];

        $this->actingAs($nurse)
            ->post(route('pelayanan.screening.store', $visit), $draftPayload)
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('pelayanan.screening.show', $visit));

        $visit->refresh();

        $this->actingAs($nurse)
            ->get(route('pelayanan.screening.show', $visit))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('visit.screening.konfirmasi_riwayat', true)
                ->where('visit.screening.dental_vitals_unmeasurable', true)
                ->where('visit.screening.dental_red_flags', ['none'])
                ->where('visit.screening.pemicu_nyeri_gigi', ['dingin', 'manis'])
                ->where('visit.screening.kebiasaan_gigi_opsi', ['teh_kopi'])
                ->where('visit.screening.mukosa_mulut.gusi', 'abnormal')
                ->where('visit.screening.general_assessment.needs_status', 'ada')
            );

        // Final submission MUST still enforce required_if for needs when needs_status is 'ada'
        $this->actingAs($nurse)
            ->post(route('pelayanan.screening.store', $visit), [
                ...$draftPayload,
                'tindakan' => 'kirim',
                'screening_revision' => $visit->screening->revisionToken(),
                'lama_keluhan' => '2 hari',
                'sumber_informasi' => 'pasien',
                'alasan_pengukuran_tidak_lengkap' => 'Pasien menolak tensi karena cemas, observasi sadar.',
                'kesadaran' => 'sadar',
                'pola_pernapasan' => 'normal',
            ])
            ->assertSessionHasErrors(['general_assessment.needs']);
    }

    public function test_consecutive_draft_saves_produce_distinct_flash_nonces(): void
    {
        [$nurse, $visit] = $this->createVisitContext('umum');

        $saveOnce = function (string $complaint) use ($nurse, $visit): string {
            $visit->refresh();

            $this->actingAs($nurse)
                ->post(route('pelayanan.screening.store', $visit), [
                    'tindakan' => 'draf',
                    'screening_revision' => $visit->screening->revisionToken(),
                    'keluhan' => $complaint,
                ])
                ->assertSessionHasNoErrors()
                ->assertRedirect(route('pelayanan.screening.show', $visit));

            $nonce = null;
            $this->actingAs($nurse)
                ->get(route('pelayanan.screening.show', $visit))
                ->assertOk()
                ->assertInertia(function (Assert $page) use (&$nonce): void {
                    $props = $page->toArray()['props'];
                    $this->assertNotEmpty($props['flash']['success']);
                    $this->assertNotEmpty($props['flash']['nonce']);
                    $nonce = $props['flash']['nonce'];
                });

            return (string) $nonce;
        };

        $firstNonce = $saveOnce('Draf pertama');
        $secondNonce = $saveOnce('Draf kedua');

        $this->assertNotSame($firstNonce, $secondNonce);
    }
}
