import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import { createServer } from 'vite';

let server;

test('Excel column button sits beside apply filter and opens a compact picker', async () => {
    const { FilterSubmit } = await server.ssrLoadModule('/resources/js/components/ui/filter-panel.tsx');
    const { ExportColumnPicker } = await server.ssrLoadModule('/resources/js/components/reports/export-column-picker.tsx');
    const picker = createElement(ExportColumnPicker, { columns: [{ key: 'nama', label: 'Nama obat' }, { key: 'jumlah', label: 'Jumlah' }], selected: ['nama'], onChange: () => {} });
    const html = renderToString(createElement('form', {}, createElement(FilterSubmit, { actions: picker })));
    assert.match(html, /<summary[^>]*>.*Kolom dalam file Excel/);
    assert.match(html, /<div class="col-span-full flex flex-wrap items-center justify-end gap-2"><details[\s\S]*?<\/details><button[^>]*type="submit"[^>]*>/);
    assert.match(html, /Nama obat/);
    assert.match(html, /Jumlah/);
});

test('nurse recap starts with core columns and keeps detailed fields collapsed', async () => {
    const columns = Array.from({ length: 13 }, (_, index) => ({ key: String(index), label: index === 12 ? 'Riwayat alergi' : `Kolom inti ${index + 1}` }));
    const html = await renderPage('pelayanan/screening/history', {
        filters: { search: '', tanggal: '', poliklinikId: '' }, canSelectClinic: false, clinics: [], screenings: pageOf([]),
        isReport: true, isNurse: true, serviceName: 'Poli Umum', exportUrl: '/perawat/laporan-pengkajian/export', exportColumns: columns,
    });
    assert.match(html, /Rekap pengkajian perawat/);
    const pickerSummary = html.slice(html.indexOf('Kolom dalam file Excel'), html.indexOf('</summary>', html.indexOf('Kolom dalam file Excel'))).replace(/<[^>]*>/g, '');
    assert.match(pickerSummary, /Kolom dalam file Excel\s*\(12\)/);
    assert.match(html, /Kolom klinis lainnya/);
    assert.match(html, /Riwayat alergi/);
    assert.doesNotMatch(html, /kolom%5B%5D=12/);
});

test('doctor examination filters follow the active clinic', async () => {
    const base = { isReport: true, exportUrl: null, exportColumns: [], visits: pageOf([]), filters: { dari: '', sampai: '', search: '', status: '', poliklinik_id: '' } };
    const general = await renderPage('dokter/appointments', { ...base, clinicType: 'umum' });
    assert.match(general, /Kategori penyakit · Poli Umum/);
    assert.doesNotMatch(general, /Gigi FDI · Poli Gigi/);
    const dental = await renderPage('dokter/appointments', { ...base, clinicType: 'gigi' });
    assert.match(dental, /Gigi FDI · Poli Gigi/);
    assert.doesNotMatch(dental, /Kategori penyakit · Poli Umum/);
    const adminGeneral = await renderPage('dokter/appointments', {
        ...base, isAdmin: true, filters: { ...base.filters, poliklinik_id: '1' },
        clinics: [{ id: 1, name: 'Poli Umum', type: 'umum' }, { id: 2, name: 'Poli Gigi', type: 'gigi' }],
    });
    assert.match(adminGeneral, /Kategori penyakit · Poli Umum/);
    assert.doesNotMatch(adminGeneral, /Gigi FDI · Poli Gigi/);
});

test('scoped admin aggregate report hides the unrelated clinic selector', async () => {
    const html = await renderPage('laporan/agregat', {
        filters: { from: '', to: '', group: 'status', clinic: '', status: '', unit: '', category: '', employment: '' },
        rows: [], exportUrl: '/laporan/kunjungan/export', exportColumns: [], canChooseGroup: true, clinicType: 'umum', satkerOptions: [],
    });
    assert.doesNotMatch(html, /id="aggregate-clinic"/);
});

test('finalization offers an explicit start only for a current, executable written consent', async () => {
    const { pendingDoctorStarts, ProcedureStartConfirmation } = await server.ssrLoadModule(
        '/resources/js/components/pemeriksaan/procedure-start-confirmation.tsx',
    );
    const consent = { currentId: 17, decision: 'accepted', requiredReview: true, planMatches: true, doctorStartRequired: true };
    const item = { id: 8, name: 'Tindakan uji', locationLabel: 'Gigi 16', consent };
    for (const change of [
        { currentId: null }, { doctorStartedAt: '10:30' }, { doctorStartRequired: false },
        { signaturePending: true }, { planMatches: false }, { canPerform: false }, { decision: 'refused' },
    ]) {
        assert.deepEqual(pendingDoctorStarts([{ ...item, consent: { ...consent, ...change } }]), []);
    }
    const starts = pendingDoctorStarts([item, { ...item, consent: null }]);
    assert.deepEqual(starts, [{ id: 8, name: 'Tindakan uji', locationLabel: 'Gigi 16', consentId: 17 }]);
    const html = renderToString(createElement(ProcedureStartConfirmation, { visitId: 3, procedure: starts[0] }));
    assert.match(html, /Gigi 16/);
    assert.match(html, /aria-checked="false"/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Catat mulai tindakan/);
    assert.doesNotMatch(html, /<form|type="submit"/);
});

test('dental audit: stepper starts on SOAP and shows only one panel after starting the visit', async () => {
    const waiting = await renderPage('pelayanan/pemeriksaan/show', examinationProps('gigi', { examination: null }));
    assert.match(waiting, /Mulai pemeriksaan/);
    assert.doesNotMatch(waiting, /id="dental-steps"/);
    const props = { ...examinationProps('gigi'), initialTab: null };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    const panels = ['section-anamnesis', 'section-odontogram', 'section-treatment-medication', 'section-confirmation'];
    for (const id of panels) {
        assert.ok(html.includes(`aria-controls="${id}"`));
        const tag = html.match(new RegExp(`<section[^>]*id="${id}"[^>]*>`))?.[0];
        assert.ok(tag, id);
        assert.equal(tag.includes('hidden=""'), id !== panels[0]);
    }
    assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /Pemeriksaan dimulai|Gol\. |Ambil kunjungan/);
    assert.match(html, /Catatan Klinis \(SOAP\)/);
    for (const field of ['dental-anamnesis', 'dental-objective', 'dental-assessment', 'dental-notes', 'dental-diagnosis-preset']) assert.ok(ids.includes(field));
    assert.match(html, /Input manual/);
    assert.match(html, /Tambah obat bila perlu/);
    assert.doesNotMatch(html, /id="dental-rx-signa"/);
    props.visit.examination.findingDraft = { tooth_fdi: '46', surfaces: ['O'], finding_code: 'caries', notes: 'Draf belum dikonfirmasi' };
    const restored = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(restored, /aria-current="step" aria-controls="section-odontogram"/);
    assert.match(restored, /id="section-anamnesis" hidden=""/);
    assert.match(restored, /Peta Gigi/);
    const returning = await renderPage('pelayanan/pemeriksaan/show', { ...props, initialTab: 'tindakan' });
    assert.match(returning, /aria-current="step" aria-controls="section-treatment-medication"/);
    assert.match(returning, /id="section-odontogram" hidden=""/);
});

test('dental audit: SOAP has five sections and never copies the nurse objective', async () => {
    const props = examinationProps('gigi');
    props.visit.examination.physicalExam = null;
    props.visit.examination.extraoralExam = null;
    props.visit.examinationFormDefaults.pemeriksaan_ekstraoral = 'Temuan perawat tidak disalin';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const soap = html.slice(html.indexOf('id="section-anamnesis"'), html.indexOf('id="section-odontogram"'));
    for (const label of ['Subjektif (S)', 'Objektif (O)', 'Asesmen (A)', 'Rencana (P)', 'Diagnosis']) assert.ok(soap.includes(label), label);
    assert.doesNotMatch(soap, /Tindakan perawatan selanjutnya|Cakupan kunjungan|Normal setelah diperiksa|Keterangan tambahan|Edukasi kesehatan|Temuan perawat tidak disalin|Skor OHI/);
    assert.match(soap, /id="dental-objective"[^>]*><\/textarea>/);
    assert.doesNotMatch(html, /max-w-6xl/);
    assert.match(html, /Ringkasan pengkajian/);
    assert.doesNotMatch(html, /Lokasi gigi \/ rahang|Gunakan Gigi/);
});

test('dental clinical controls show nurse subjective prefill, explicit primary action and consistent dividers', async () => {
    const props = examinationProps('gigi');
    props.initialTab = 'anamnesis';
    props.visit.examination.anamnesis = null;
    props.visit.examinationFormDefaults.anamnesis = 'Keluhan menurut pengkajian perawat: Kontrol karang gigi. Skala nyeri: 0/10.';
    props.visit.diagnoses.push({ id: 2, code: 'K03.6', name: 'Kalkulus gigi', type: 'tambahan' });
    const clinical = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(clinical, /Kontrol karang gigi\. Skala nyeri: 0\/10/);
    assert.match(clinical, /Draf dari pengkajian perawat\. Konfirmasi dan sesuaikan dengan pasien sebelum disimpan\./);
    assert.match(clinical, /Jadikan utama/);
    assert.doesNotMatch(clinical, /lucide-star/);
    assert.match(clinical, /id="section-diagnosa"[^>]*border-t border-neutral-200/);

    props.initialTab = 'tindakan';
    props.visit.treatments = [{ id: 12, name: 'Pembersihan Karang Gigi', code: '96.54', quantity: 1, toothFdi: null, dentalRegion: 'RA', note: null, executionRole: 'dokter', inlineConsentUrl: '/consent-inline/12', consent: { decision: 'unreviewed', currentId: null, planMatches: false, requiredReview: true, effectiveMode: 'oral', url: '/consent/12' } }];
    const treatment = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(treatment, /Setuju lisan/);
    assert.doesNotMatch(treatment, /dark:border-neutral-700/);
});

test('dental RME groups coverage calculus with expandable tooth detail and keeps individual findings', async () => {
    const { OdontogramRecord } = await server.ssrLoadModule('/resources/js/components/odontogram/odontogram-record.tsx');
    const findings = ['11', '12', '13'].map((toothFdi) => ({ toothFdi, surface: 'W', findingCode: 'calculus', notes: null, details: { coverage_group_id: 'group-test' } }));
    findings.push({ toothFdi: '21', surface: 'O', findingCode: 'caries', notes: 'Kavitas uji', details: {} });
    const html = renderToString(createElement(OdontogramRecord, { grouped: true, findings, findingLabels: { calculus: 'Kalkulus / karang gigi', caries: 'Karies' }, children: null }));
    assert.equal((html.match(/<details\b/g) ?? []).length, 1);
    const summary = html.match(/<summary[^>]*>[\s\S]*?<\/summary>/)?.[0] ?? '';
    for (const value of ['Kalkulus / karang gigi', '11–13']) assert.ok(summary.includes(value), value);
    assert.match(summary, /3[\s\S]*?gigi/);
    assert.match(summary, /justify-between/);
    assert.match(summary, /group-open\/disclosure:hidden[^>]*>Buka<\/span>/);
    assert.match(summary, /group-open\/disclosure:inline[^>]*>Tutup<\/span>/);
    assert.match(summary, /aria-hidden="true"/);
    assert.match(html, /Karies/);
    assert.match(html, /Kavitas uji/);
});

test('dental audit: surface chart uses all 52 FDI teeth and colors each recorded surface', async () => {
    const { DentalSurfaceChart, toothSurfaces } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-surface-chart.tsx');
    const html = renderToString(createElement(DentalSurfaceChart, {
        findings: [{ toothFdi: '46', surface: 'O', findingCode: 'caries', notes: null }],
        findingLabels: { caries: 'Karies', sound: 'Sehat' }, selectedTooth: '46', onSelect() {},
    }));
    assert.equal((html.match(/aria-label="Pilih seluruh gigi /g) ?? []).length, 52);
    assert.equal((html.match(/<polygon /g) ?? []).length, 260);
    assert.match(html, /fill="color-mix\(in srgb, #ef4444 38%, var\(--clinic-surface\)\)"/);
    assert.match(html, /Pilih Oklusal gigi 46 · Karies/);
    assert.equal(toothSurfaces('16')[0].code, 'D');
    assert.equal(toothSurfaces('26')[0].code, 'M');
    assert.equal(toothSurfaces('36')[2].code, 'L');
    assert.equal(toothSurfaces('46')[3].code, 'V');
    assert.equal(toothSurfaces('11')[4].label, 'Insisal');
    assert.equal(toothSurfaces('51')[4].label, 'Insisal');
    assert.equal(toothSurfaces('16')[4].label, 'Oklusal');
    assert.notEqual(toothSurfaces('11')[0].points, toothSurfaces('16')[0].points);
    assert.equal(toothSurfaces('11')[2].label, 'Labial');
    assert.equal(toothSurfaces('16')[2].label, 'Bukal');
    assert.equal(toothSurfaces('31')[2].label, 'Lingual');
    assert.equal(toothSurfaces('11')[3].label, 'Palatal');
    assert.match(html, /Pilih Insisal gigi 11/);
    assert.doesNotMatch(html, /Pilih Oklusal gigi 11/);
});

test('dental audit: nurse assessment keeps core sections open and separates medication from maternal status', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: { id: 11, number: 'UJI-11', status: 'screening', clinicType: 'gigi', clinic: 'Poli Gigi', startedAt: '12/12/2026 09:00',
            patient: { name: 'Pasien Sintetis', gender: 'P', medicalRecordNumber: 'UJI-11', age: 30 },
            screening: { status_riwayat_obat: 'ada', riwayat_obat: 'Obat rutin sintetis', dental_medication_categories: ['antiplatelet'], status_kehamilan: 'belum_diketahui' },
        }, staff: [], canSelectStaff: false, currentStaff: 'TGM Uji',
        workflowSettings: { gigi_nursing_diagnosis: 'perawat', gigi_dental_history: 'perawat', gigi_dhe: 'perawat', gigi_pain_details: 'dokter' },
    });
    assert.doesNotMatch(html, /role="tablist"|Pengkajian sistem tubuh/);
    assert.match(html, /Lokasi keluhan gigi \/ gusi/);
    assert.match(html, /Skala nyeri/);
    assert.match(html, /Obat rutin sintetis/);
    assert.match(html, /Status kehamilan/);
    assert.match(html, /Diagnosis asuhan kesehatan gigi dan mulut/);
    assert.doesNotMatch(html, /Kondisi awal dan triase|Isian tambahan<\/button>/);
    assert.ok(html.indexOf('Pelaksanaan DHE') < html.indexOf('Ringkasan dan serah terima'));
    assert.match(html, /id="dhe_status-ya"/, 'DHE fields are open on initial render');
    assert.ok(html.indexOf('id="dental-nurse-history"') < html.indexOf('id="dental-nurse-vitals"'));
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(ids.length, new Set(ids).size, 'No duplicate input IDs in the nurse form');
});

test('dental audit: odontogram can select multiple procedure targets without presenting them as recorded findings', async () => {
    const { DentalSurfaceChart } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-surface-chart.tsx');
    const html = renderToString(createElement(DentalSurfaceChart, {
        findings: [], findingLabels: { caries: 'Karies', sound: 'Sehat' }, selectedTooth: '',
        selectionMode: true, selectedTeeth: ['11', '46'], onSelect() {}, onToggleTooth() {},
    }));
    assert.match(html, /aria-pressed="true"[^>]*aria-label="Pilih elemen gigi 11"/);
    assert.match(html, /aria-pressed="true"[^>]*aria-label="Pilih elemen gigi 46"/);
    assert.match(html, /aria-pressed="false"[^>]*aria-label="Pilih elemen gigi 21"/);
    assert.match(html, /border-neutral-500 bg-neutral-100 text-neutral-950/);
    assert.match(html, /tanpa mengubah kondisi odontogram/);
    assert.doesNotMatch(html, /fill="#ef4444"/);
});

test('dental audit: procedure targets expose diagram selection without shared surface or text entry controls', async () => {
    const { DentalLocationPicker } = await server.ssrLoadModule('/resources/js/components/pemeriksaan/dental-location-picker.tsx');
    const html = renderToString(createElement(DentalLocationPicker, { mode: 'teeth', value: { region: null, toothFdis: ['12', '51'], surfaces: [] }, onChange() {} }));
    assert.match(html, /Pilih dari diagram/);
    assert.match(html, /Gigi <!-- -->12/);
    assert.match(html, /Gigi <!-- -->51/);
    assert.doesNotMatch(html, /<input|O \/ I|Terpilih:|Permukaan/);
    const page = await renderPage('pelayanan/pemeriksaan/show', examinationProps('gigi'));
    assert.doesNotMatch(page, /dental-treatment-heading|Catat tindakan berdasarkan pemeriksaan dan odontogram/);
});

test('password fields expose one accessible visibility control, including login', async () => {
    const { Input } = await server.ssrLoadModule('/resources/js/components/ui/input.tsx');
    const html = renderToString(createElement(Input, { id: 'password-test', type: 'password', value: 'synthetic', onChange() {} }));
    assert.match(html, /type="password"/);
    assert.match(html, /type="button"/);
    assert.match(html, /aria-controls="password-test"/);
    assert.match(html, /aria-pressed="false"/);
    const login = await renderPage('auth/login', {});
    assert.equal((login.match(/aria-label="Tampilkan kata sandi atau PIN"/g) ?? []).length, 1);
    assert.match(login, /aria-label="Tampilkan kata sandi atau PIN"[^>]*aria-pressed="false"/);
    assert.doesNotMatch(login, /data-password-toggle/);
});

test('work units preserve legacy display and do not invent a meaning for PT', async () => {
    const { WorkUnitSelect, workUnitCodes } = await server.ssrLoadModule('/resources/js/components/pasien/work-unit-select.tsx');
    assert.deepEqual(workUnitCodes, ['SETMEN', 'D1', 'D2', 'D3', 'D4', 'D5', 'PT', 'Magang']);
    const html = renderToString(createElement(WorkUnitSelect, { id: 'unit-test', value: 'Biro lama', onChange() {} }));
    assert.match(html, /Unit kerja lama/);
    assert.match(html, /Biro lama/);
    assert.match(html, /role="combobox"/);
    assert.doesNotMatch(html, /Perguruan Tinggi|Pegawai Tidak Tetap/);
});

test('service context uses stable codes and falls back to the common examination flow', async () => {
    const { visitServiceContext } = await server.ssrLoadModule('/resources/js/lib/visit-service-context.ts');
    assert.equal(visitServiceContext('PG-CABUT').tab, 'tindakan');
    assert.equal(visitServiceContext('PU-SURAT').expects, 'letter');
    assert.equal(visitServiceContext('PU-SURAT').tab, 'rencana');
    assert.equal(visitServiceContext('PU-KONTROL').tab, 'rencana');
    assert.equal(visitServiceContext('PU-OBAT').expects, 'direct_medicine');
    assert.equal(visitServiceContext('PG-OBAT').tab, 'rencana');
    assert.equal(visitServiceContext('CUSTOM').tab, 'anamnesis');
    assert.equal(visitServiceContext().expects, null);
});

test('urgent registration guidance is reserved for the screening path', async () => {
    const { UrgentRegistrationFields } = await server.ssrLoadModule('/resources/js/components/kunjungan/urgent-registration-fields.tsx');
    const props = { value: '0', reason: '', errors: {}, onChange() {} };
    const ordinary = renderToString(createElement(UrgentRegistrationFields, props));
    assert.match(ordinary, /Prioritas klinis tetap dinilai saat .*screening/);
});

test('registration omits urgent category and nurse assignment for direct medicine', async () => {
    const { VisitFields } = await server.ssrLoadModule('/resources/js/components/pendaftaran/visit-fields.tsx');
    const { VisitFields: AdministrativeVisitFields } = await server.ssrLoadModule('/resources/js/components/kunjungan/visit-fields.tsx');
    const props = {
        clinics: [{ id: 1, name: 'Poli Umum', type: 'umum' }],
        clinicServices: [{ id: 2, clinicId: 1, name: 'Layanan Obat Langsung', code: 'PU-OBAT' }, { id: 3, clinicId: 1, name: 'Pemeriksaan Umum', code: 'PU-UMUM' }],
        today: '2026-12-17', doctorsUrl: '/dokter', errors: {}, onChange() {},
        values: { tanggal: '2026-12-17', estimated_arrival_time: '', poliklinik_id: '1', layanan_poli_id: '2', dokter_id: '', perawat_1_id: '', perawat_2_id: '', catatan: '', urgent_registration: '0', urgent_reason: '' },
    };
    const direct = renderToString(createElement(VisitFields, props));
    assert.doesNotMatch(direct, /Kategori operasional pendaftaran|Perawat 1|Perawat 2/);
    const ordinary = renderToString(createElement(VisitFields, { ...props, values: { ...props.values, layanan_poli_id: '3' } }));
    assert.match(ordinary, /Kategori operasional pendaftaran|Perawat 1/);
    const administrative = renderToString(createElement(AdministrativeVisitFields, { ...props, data: { ...props.values, pasien_id: '1', jenis_pasien: 'lama' }, canMarkUrgent: true, onChange() {} }));
    assert.doesNotMatch(administrative, /Kategori operasional pendaftaran|Perawat 1|Perawat 2/);
});

test('signed direct medicine visit offers the doctor the existing recommendation flow', async () => {
    const props = examinationProps('umum');
    props.visit.serviceCode = 'PU-OBAT';
    props.visit.serviceName = 'Layanan Obat Langsung';
    props.visit.examination.signedAt = '17/12/2026 10:00';
    const signed = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(signed, /Rencana obat langsung/);
    assert.match(signed, /href="\/dokter\/obat-langsung\/baru\?pasien_id=1"/);
    props.visit.examination.signedAt = null;
    const draft = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.doesNotMatch(draft, /Buat rekomendasi obat langsung/);
});

test('doctor view shows nurse assignment only before ordinary and dental examination', async () => {
    const ordinary = examinationProps('umum');
    const savedExamination = ordinary.visit.examination;
    ordinary.visit.examination = null;
    const before = await renderPage('pelayanan/pemeriksaan/show', ordinary);
    assert.match(before, /Perawat pendamping kunjungan/);
    assert.match(before, />Tutup</);
    assert.match(before, /<button[^>]*disabled=""[^>]*>Simpan penugasan<\/button>/);
    ordinary.visit.examination = savedExamination;
    const started = await renderPage('pelayanan/pemeriksaan/show', ordinary);
    assert.doesNotMatch(started, /Perawat pendamping kunjungan/);

    const dental = examinationProps('gigi');
    const savedDentalExamination = dental.visit.examination;
    dental.visit.examination = null;
    const dentalBefore = await renderPage('pelayanan/pemeriksaan/show', dental);
    assert.match(dentalBefore, /Perawat pendamping kunjungan/);
    dental.visit.examination = savedDentalExamination;
    const dentalStarted = await renderPage('pelayanan/pemeriksaan/show', dental);
    assert.doesNotMatch(dentalStarted, /Perawat pendamping kunjungan/);
});

test('dental confirmation is borderless with spaced follow-up label', async () => {
    const props = examinationProps('gigi');
    props.initialTab = 'konfirmasi';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /id="section-confirmation"[^>]*rounded-2xl bg-surface/);
    assert.doesNotMatch(html, /id="section-confirmation"[^>]*border border-neutral-200/);
    assert.match(html, /id="dental-followup-label" class="block text-sm font-medium/);
});

test('registered direct medicine has a dedicated doctor queue and assessment form', async () => {
    const page = { currentPage: 1, lastPage: 1, from: 1, to: 1, total: 1, previousUrl: null, nextUrl: null,
        data: [{ id: 7, number: 'KNJ-7', date: '17/12/2026', patient: 'Pasien Uji', medicalRecordNumber: 'RM-7', service: 'Layanan Obat Langsung', url: '/dokter/obat-langsung/baru?kunjungan_id=7' }] };
    const index = await renderPage('dokter/obat-langsung/index', { stats: { waiting: 0, ready: 0, dispensedToday: 0, myRecommendations: 0 }, pendingRequests: { ...page, total: 0, data: [] }, records: { ...page, total: 0, data: [] }, directVisits: page });
    assert.match(index, /Kunjungan menunggu asesmen obat langsung/);
    assert.match(index, /href="\/dokter\/obat-langsung\/baru\?kunjungan_id=7"/);
    const form = await renderPage('dokter/obat-langsung/form', { visit: { id: 7, number: 'KNJ-7', date: '17/12/2026', service: 'Layanan Obat Langsung', allergies: 'Penisilin' }, selectedPatientId: 1,
        initialPatient: { id: 1, name: 'Pasien Uji', medicalRecordNumber: 'RM-7', allergies: 'Penisilin' }, medicines: [] });
    assert.match(form, /Asesmen obat langsung|Tutup tanpa obat|Catatan klinis dokter/);
    assert.doesNotMatch(form, /Pilih pasien yang menerima rekomendasi/);
    const noDepo = await renderPage('dokter/obat-langsung/form', { visit: { id: 7, number: 'KNJ-7', date: '17/12/2026', service: 'Layanan Obat Langsung', allergies: null }, selectedPatientId: 1,
        initialPatient: { id: 1, name: 'Pasien Uji', medicalRecordNumber: 'RM-7' }, medicines: [], depoReady: false });
    assert.match(noDepo, /Depo obat belum ditetapkan|Tutup tanpa obat/);
    assert.doesNotMatch(noDepo, /Obat dari depo poli/);
});

test('general local complaint is recorded in the examination while historical text remains readable', async () => {
    const props = examinationProps('umum');
    props.visit.examinationFormDefaults.localComplaint = 'Siku kanan nyeri';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const anamnesis = examinationPanel(html, 'anamnesis');
    assert.doesNotMatch(anamnesis, /id="keluhan-lokal"/);
    const physical = examinationPanel(html, 'pemeriksaan');
    assert.doesNotMatch(physical, /id="body-local-symptom"/);
    assert.match(physical, /Keluhan lokal terdahulu/);
    assert.match(physical, /Siku kanan nyeri/);
});

test('notification history remembers previously shown items across changing top-five queues', async () => {
    const { rememberNotificationKeys } = await server.ssrLoadModule('/resources/js/lib/notification-history.ts');
    const values = new Map();
    const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    const key = 'klinik:doctor-direct-meds:7';
    assert.deepEqual(rememberNotificationKeys(storage, key, ['verify:1']), ['verify:1']);
    assert.deepEqual(rememberNotificationKeys(storage, key, ['verify:2', 'verify:3', 'verify:4', 'verify:5', 'verify:6']), ['verify:2', 'verify:3', 'verify:4', 'verify:5', 'verify:6']);
    assert.deepEqual(rememberNotificationKeys(storage, key, ['verify:1']), []);
    for (let id = 7; id <= 105; id++) rememberNotificationKeys(storage, key, [`verify:${id}`]);
    assert.equal(JSON.parse(values.get(key)).length, 100);
    assert.deepEqual(rememberNotificationKeys(storage, key, ['verify:105']), []);
});

test('queue notices appear one at a time, retain pending items, and wait for a visible tab', async (t) => {
    const { StaggeredNotificationQueue } = await server.ssrLoadModule('/resources/js/lib/staggered-notification-queue.ts');
    t.mock.timers.enable({ apis: ['setTimeout'], now: 10_000 });
    const values = new Map();
    const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    const shown = [];
    let currentPath = '/dasbor';
    let visible = true;
    let now = 10_000;
    const item = (key) => ({ id: `notice-${key}`, key, storageKey: 'notices:7', url: `/kunjungan/${key}`, title: key, description: key, actionLabel: 'Buka', level: 'info' });
    const queue = new StaggeredNotificationQueue(storage, (notice) => shown.push(notice.key), (notice) => currentPath !== notice.url, 2500, () => now, () => visible);
    queue.replace('dokter:7', [item('1'), item('2'), item('3')]);
    assert.equal(values.has('notices:7'), false, 'pending notices must not be marked as shown');
    t.mock.timers.tick(0);
    assert.deepEqual(shown, ['1']);
    assert.deepEqual(JSON.parse(values.get('notices:7')), ['1']);
    queue.replace('dokter:7', [item('1'), item('2'), item('3'), item('4')]);
    visible = false;
    now += 2500;
    t.mock.timers.tick(2500);
    assert.deepEqual(shown, ['1'], 'hidden tabs must not consume notices');
    visible = true;
    now += 2500;
    t.mock.timers.tick(2500);
    assert.deepEqual(shown, ['1', '2']);
    now += 2500;
    t.mock.timers.tick(2500);
    assert.deepEqual(shown, ['1', '2', '3']);
    currentPath = '/kunjungan/4';
    now += 2500;
    t.mock.timers.tick(2500);
    assert.deepEqual(shown, ['1', '2', '3']);
    currentPath = '/dasbor';
    queue.replace('dokter:7', [item('4')]);
    t.mock.timers.tick(0);
    assert.deepEqual(shown, ['1', '2', '3', '4']);
    queue.dispose();
});

test('queue notices from a previous account are discarded before delivery', async (t) => {
    const { StaggeredNotificationQueue } = await server.ssrLoadModule('/resources/js/lib/staggered-notification-queue.ts');
    t.mock.timers.enable({ apis: ['setTimeout'], now: 10_000 });
    const shown = [];
    const dismissed = [];
    const values = new Map();
    const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    const notice = (id, storageKey) => ({ id, key: id, storageKey, url: '/antrean', title: id, description: id, actionLabel: 'Buka', level: 'info' });
    const queue = new StaggeredNotificationQueue(storage, (item) => shown.push(item.id), () => true, 2500, () => 10_000, () => true, (id) => dismissed.push(id));
    queue.replace('perawat:1', [notice('old-account', 'nurse:1'), notice('pending-old-account', 'nurse:1')]);
    t.mock.timers.tick(0);
    queue.replace('dokter:2', [notice('new-account', 'doctor:2')]);
    queue.defer(2500);
    t.mock.timers.tick(0);
    assert.deepEqual(shown, ['old-account'], 'flash feedback should be allowed to appear before queue notices');
    t.mock.timers.tick(2500);
    assert.deepEqual(shown, ['old-account', 'new-account']);
    assert.deepEqual(dismissed, ['old-account']);
    assert.deepEqual(JSON.parse(values.get('nurse:1')), ['old-account']);
    queue.dispose();
    assert.deepEqual(dismissed, ['old-account', 'new-account']);
});

test('notification targets with a patient filter stay visible when another filter is open', async () => {
    const { notificationTargetIsOpen } = await server.ssrLoadModule('/resources/js/lib/staggered-notification-queue.ts');
    const origin = 'http://localhost:8000';
    assert.equal(notificationTargetIsOpen('/pelayanan/screening?search=KNJ-1', '/pelayanan/screening?search=KNJ-2', origin), false);
    assert.equal(notificationTargetIsOpen('/pelayanan/screening?search=KNJ-2', '/pelayanan/screening?search=KNJ-2', origin), true);
    assert.equal(notificationTargetIsOpen('/pelayanan/pemeriksaan/7?tab=tindakan', '/pelayanan/pemeriksaan/7', origin), true);
});

test('pharmacy browser drafts are isolated by account and reject stale server state and expired copies', async () => {
    const { draftStorageKey, handoverDraftIsCurrent } = await server.ssrLoadModule('/resources/js/pages/pelayanan/farmasi/show.tsx');
    assert.notEqual(draftStorageKey(7, 1), draftStorageKey(7, 2));
    assert.notEqual(draftStorageKey(7, 1), draftStorageKey(8, 1));
    const now = 2_000_000;
    const draft = { savedAt: now - 1000, serverState: 'revision-1' };
    assert.equal(handoverDraftIsCurrent(draft, 1, 'revision-1', now), true);
    assert.equal(handoverDraftIsCurrent(draft, undefined, 'revision-1', now), false);
    assert.equal(handoverDraftIsCurrent(draft, 1, 'revision-2', now), false);
    assert.equal(handoverDraftIsCurrent({ ...draft, savedAt: now - 900_001 }, 1, 'revision-1', now), false);
    assert.equal(handoverDraftIsCurrent({ ...draft, savedAt: now + 1 }, 1, 'revision-1', now), false);
    assert.equal(handoverDraftIsCurrent({}, 1, 'revision-1', now), false);
});
before(async () => {
    server = await createServer({
        configFile: false,
        root: fileURLToPath(new URL('../', import.meta.url)),
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { middlewareMode: true, hmr: false, watch: null },
        resolve: { alias: { '@': fileURLToPath(new URL('../resources/js', import.meta.url)) } },
    });
});
after(async () => { await server?.close(); });

test('dental dentition toggle filters the chart without losing hidden findings', async () => {
    const { DentalDentitionToggle, DentalSurfaceChart } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-surface-chart.tsx');
    const { dentalDentitionOptions, isToothInDentition, teethForArchDentition } = await server.ssrLoadModule('/resources/js/lib/dental-dentition.ts');
    const availableTeeth = ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28', '55', '54', '53', '52', '51', '61', '62', '63', '64', '65', '85', '84', '83', '82', '81', '71', '72', '73', '74', '75'];
    assert.deepEqual(dentalDentitionOptions.map(({ value, label }) => [value, label]), [
        ['all', 'Semua gigi'], ['permanent', 'Gigi tetap'], ['primary', 'Gigi sulung'],
    ]);
    assert.deepEqual(teethForArchDentition(availableTeeth, 'ra', 'primary'), ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65']);
    assert.equal(isToothInDentition('55', 'permanent'), false);

    const finding = { toothFdi: '55', surface: 'W', findingCode: 'caries', notes: null };
    const renderChart = (dentition, showDentitionToggle = true) => renderToString(createElement(DentalSurfaceChart, {
        findings: [finding], findingLabels: { caries: 'Karies' }, selectedTooth: '', onSelect: () => {},
        dentition, showLegend: false, showDentitionToggle,
    }));
    const all = renderChart('all');
    assert.match(all, /Gigi sulung · rahang atas/);
    assert.match(all, />55<\/button>/);
    const permanent = renderChart('permanent');
    assert.doesNotMatch(permanent, />55<\/button>/);
    assert.match(permanent, /1(?:<!-- -->)? temuan pada dentisi lain tetap tersimpan/);
    assert.match(permanent, /aria-label="Gigi tetap"[^>]*aria-pressed="true"/);
    assert.match(permanent, />GT<\/button>/);
    assert.deepEqual(teethForArchDentition(availableTeeth, 'rb', 'primary'), ['85', '84', '83', '82', '81', '71', '72', '73', '74', '75']);
    assert.equal(teethForArchDentition(availableTeeth, 'ra_rb', 'primary').length, 20);

    const compactToggle = renderToString(createElement(DentalDentitionToggle, { dentition: 'all', onDentitionChange: () => {} }));
    assert.match(compactToggle, /aria-label="Semua gigi"[^>]*aria-pressed="true"/);
    for (const label of ['SG', 'GT', 'GS']) assert.ok(compactToggle.includes(`>${label}</button>`), label);

    const withoutInlineToggle = renderChart('primary', false);
    assert.doesNotMatch(withoutInlineToggle, /aria-label="Tampilan jenis gigi odontogram"/);
    assert.match(withoutInlineToggle, /max-w-\[76rem\]/);
});

async function renderPage(path, props, url = '/pendaftaran') {
    const pageDefaults = {
        'pelayanan/screening/index': { serviceName: 'Poli Umum', stats: { total: 0, waiting: 0, submitted: 0, allPending: 0 }, todayVisits: pageOf([]), visits: pageOf([]) },
        'perawat/dashboard': { schedules: [], clinicName: 'Poli Umum' },
        'pelayanan/pemeriksaan/index': { filters: { search: '', tanggal: '' }, stats: { total: 0, waiting: 0, inProgress: 0, completed: 0 } },
        'dokter/appointments': { stats: { total: 0, today: 0, waiting: 0, completed: 0 } },
        'pendaftaran/dashboard': { schedules: [], visits: pageOf([]) },
    };
    props = { ...pageDefaults[path], ...props };
    if (path === 'pelayanan/screening/show' && props.visit) {
        props.visit = { examinationStarted: false, editable: true, submitted: false, ...props.visit };
    }
    const { default: Component } = await server.ssrLoadModule(`/resources/js/pages/${path}.tsx`);
    const result = await createInertiaApp({
        page: { component: path, props: { errors: {}, ...props }, url, version: null, clearHistory: false, encryptHistory: false },
        resolve: () => Component,
        render: renderToString,
        setup: ({ App, props: appProps }) => createElement(App, appProps),
    });
    return result.body;
}

const singlePage = { currentPage: 1, lastPage: 1, from: 1, to: 9, total: 9, previousUrl: null, nextUrl: null };
const pageOf = (data) => ({ currentPage: 1, lastPage: 1, from: data.length ? 1 : null, to: data.length || null, total: data.length, previousUrl: null, nextUrl: null, data });

test('service report links respect admin and clinical role destinations', async () => {
    const { ServiceReportLinks } = await server.ssrLoadModule('/resources/js/components/reports/service-report-links.tsx');
    for (const [role, kind, expected] of [
        ['admin', 'screening', null],
        ['admin', 'procedures', null],
        ['admin', 'examinations', null],
        ['perawat', 'procedures', '/perawat/laporan-tindakan'],
        ['dokter', 'examinations', '/dokter/laporan-pemeriksaan'],
        ['dokter', 'direct', '/dokter/laporan/obat-langsung'],
        ['admin', 'stock', '/laporan/stok'],
        ['super_admin', 'stock', '/laporan/stok'],
        ['admin', 'external', null],
        ['farmasi', 'handover', '/farmasi/laporan/penyerahan-obat'],
        ['farmasi', 'direct', '/farmasi/laporan/pemberian-langsung'],
        ['farmasi', 'stock', null],
        ['pendaftaran', 'screening', null],
    ]) {
        const Component = () => createElement(ServiceReportLinks, { kind });
        const result = await createInertiaApp({
            page: { component: 'report-links', props: { errors: {}, auth: { user: { role } } }, url: '/', version: null, clearHistory: false, encryptHistory: false },
            resolve: () => Component, render: renderToString,
            setup: ({ App, props }) => createElement(App, props),
        });
        if (expected) assert.ok(result.body.includes(`href="${expected}"`), `${role}: ${kind}`);
        else assert.doesNotMatch(result.body, /<a\b/);
    }
});

test('admin poli sees a read-only medicine catalog without the legacy direct-dispensing switch', async () => {
    const html = await renderPage('master/obat/index', {
        filters: { search: '', type: '', lowStock: false }, medicines: pageOf([]), canManageMedicines: false,
    });
    assert.doesNotMatch(html, /Tambah item|Impor Excel|Template Excel|Simpan item|Dapat diberikan langsung tanpa pemeriksaan/);
    assert.match(html, /Katalog farmasi/);
});

test('scoped inventory distinguishes batch balance from unavailable historical total', async () => {
    const html = await renderPage('stok/persediaan/index', {
        medicines: pageOf([{ id: 1, name: 'Obat uji', code: 'O-1', type: 'obat', stock: null, usable: 3, minimum: 2, unit: 'tablet', url: '/stok/persediaan/1' }]),
        filters: {}, stats: { medicines: 1, supplies: 0, lowStock: 0 }, balanceScope: 'batch',
    });
    assert.match(html, /Saldo batch/);
    assert.match(html, /Belum tersedia/);
    assert.doesNotMatch(html, /NaN/);
});

test('scoped stock card labels batch balances and leaves old movement totals unavailable', async () => {
    const html = await renderPage('stok/persediaan/show', {
        medicine: { id: 1, code: 'O-1', name: 'Obat uji', stock: 3, unit: 'tablet' }, batches: [], batchBalance: 3, balanceScope: 'batch',
        movements: pageOf([{ id: 1, date: '09/12/2026', type: 'keluar', batch: null, quantity: 1, before: null, after: null, actor: null, reason: null, canReturn: false }]), today: '2026-12-09',
    });
    assert.match(html, /Saldo batch depo/);
    assert.match(html, /Saldo batch sebelum/);
    assert.match(html, /Belum tersedia.*Belum tersedia/);
    assert.doesNotMatch(html, /Selisih saldo master|NaN/);
});

test('terminology directory filters catalog systems and releases and keeps import in a dialog', async () => {
    const html = await renderPage('master/terminologi/index', {
        systems: [
            { system: 'icd10_cm', label: 'ICD-10-CM', release: '2026', releaseValue: '2026', count: 4, importedAt: '' },
            { system: 'icd9cm_procedure', label: 'ICD-9-CM tindakan', release: '2010', releaseValue: '2010', count: 3, importedAt: '' },
        ], codeSystems: [],
    }, '/master/terminologi-klinis?search=2010&system=icd9cm_procedure');
    const table = html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? '';
    assert.match(table, /ICD-9-CM tindakan/);
    assert.doesNotMatch(table, /ICD-10-CM/);
    assert.match(html, /Impor terminologi/);
    assert.match(html, /id="terminology-search"/);
    assert.match(html, /Reset filter/);
    assert.doesNotMatch(html, /id="terminology-file"/);
});

test('terminology filter reset preserves catalog identity and release', async () => {
    const html = await renderPage('master/terminologi/show', {
        catalog: { system: 'icd10_cm', label: 'ICD-10-CM', release: '2026', releaseValue: '2026', count: 1, importedAt: '' },
        codes: pageOf([]), search: '0',
    }, '/master/terminologi-klinis/detail?system=icd10_cm&release=2026&search=0');
    assert.match(html, /href="\/master\/terminologi-klinis\/detail\?system=icd10_cm&amp;release=2026"/);
    assert.match(html, /Reset filter/);
    assert.match(html, /aria-label="Filter aktif"/);
    assert.doesNotMatch(html, /Â/);
});

test('general nursing assessment guides complaint follow-up and keeps unassessed systems explicit', async () => {
    const { GeneralNursingAssessment } = await server.ssrLoadModule('/resources/js/components/kunjungan/general-assessment.tsx');
    const html = renderToString(createElement(GeneralNursingAssessment, {
        complaint: 'Batuk dan sesak', value: { systems: { respiratory: { status: 'positive', notes: '<script>unsafe</script>' } } }, onChange() {},
    }));
    assert.match(html, /Pertanyaan lanjutan sesuai keluhan/);
    assert.match(html, /Respirasi: tanyakan awitan sesak/);
    assert.match(htmlElementById(html, 'general_assessment.systems-genitourinary-not_assessed'), /aria-checked="true"/);
    assert.match(htmlElementById(html, 'general_assessment.systems-respiratory-positive'), /aria-checked="true"/);
    assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>unsafe/);
    assert.match(html, /Ringkasan sistem tubuh/);
    const complaintOrder = ['location', 'triggers', 'relief', 'character', 'pattern'];
    assert.deepEqual([...html.matchAll(/id="general-(location|triggers|relief|character|pattern)"/g)].map(([, key]) => key), complaintOrder);
    assert.match(html, /<textarea[^>]*id="general-pattern"/);
    assert.doesNotMatch(html, /Odontogram|Gusi|Mukosa/);
});

test('general nursing narratives use assessed answers and preserve manual notes', async () => {
    const { complaintNarrative, systemsNarrative, additionalNarrative, composeNarrative, manualNarrative } = await server.ssrLoadModule('/resources/js/lib/general-screening-narrative.ts');
    const systems = { cardiovascular: { status: 'positive', notes: 'Tekanan darah 158/96 mmHg' } };
    const partial = systemsNarrative(systems);
    assert.match(partial, /Sistem Kardiovaskular abnormal \(Tekanan darah 158\/96 mmHg\)/);
    assert.doesNotMatch(partial, /lainnya negatif|Respirasi negatif/);
    const { nursingSystems } = await server.ssrLoadModule('/resources/js/components/kunjungan/general-assessment.tsx');
    const complete = Object.fromEntries(Object.keys(nursingSystems).map(key => [key, key === 'cardiovascular' ? systems[key] : { status: 'negative', notes: '' }]));
    assert.match(systemsNarrative(complete), /Sistem lainnya negatif setelah dikaji/);
    const negativeWithNote = { ...complete, neurological: { status: 'negative', notes: 'Pasien melaporkan kesemutan, pemeriksaan neurologis tanpa kelainan' } };
    assert.match(systemsNarrative(negativeWithNote), /Sistem Neurologis negatif setelah dikaji; catatan: Pasien melaporkan kesemutan/);
    assert.match(systemsNarrative(negativeWithNote), /Sistem lainnya negatif setelah dikaji/);
    const complaint = complaintNarrative({ keluhan: 'Pusing', lama_keluhan: '2 hari', keluhan_tambahan: '', skala_nyeri: '', general_assessment: { location: 'Kepala' } });
    assert.match(complaint, /Keluhan utama: Pusing/);
    assert.doesNotMatch(complaint, /Skala nyeri|Gejala penyerta/);
    const extra = additionalNarrative({ status_alergi: 'ada', riwayat_alergi: 'Amoxicillin', alergi_reaksi: 'ruam', status_riwayat_obat: 'ada', riwayat_obat: 'Amlodipine 5 mg, putus obat selama 2 minggu', general_assessment: { systems: complete } });
    assert.match(extra, /Amoxicillin/);
    assert.match(extra, /Amlodipine 5 mg, putus obat selama 2 minggu/);
    assert.match(extra, /Ringkasan sistem tubuh: Sistem Kardiovaskular abnormal/);
    assert.match(extra, /Sistem lainnya negatif setelah dikaji/);
    assert.equal(manualNarrative(composeNarrative(extra, 'Catatan perawat tambahan')), 'Catatan perawat tambahan');
});

test('normal system shortcut preserves abnormal findings and resets only safe answers', async () => {
    const { normalSystemsPatch, allSystemsNegative, hasProtectedSystemAnswer } = await server.ssrLoadModule('/resources/js/components/kunjungan/general-assessment.tsx');
    const normal = normalSystemsPatch({}, true);
    assert.equal(Object.keys(normal).length, 13);
    assert.equal(allSystemsNegative(normal), true);
    assert.ok(Object.values(normalSystemsPatch(normal, false)).every(answer => answer.status === 'not_assessed'));
    for (const answer of [{ status: 'positive', notes: 'Batuk' }, { status: 'negative', notes: 'Perlu observasi' }, { status: 'not_relevant', notes: '' }]) {
        const value = { respiratory: answer };
        assert.equal(hasProtectedSystemAnswer(value), true);
        assert.deepEqual(normalSystemsPatch(value, true), value);
    }
});

test('associated symptom options preserve legacy narratives and serialize one doctor-readable answer', async () => {
    const { parseSymptoms, formatSymptoms } = await server.ssrLoadModule('/resources/js/components/kunjungan/associated-symptoms.tsx');
    assert.deepEqual(parseSymptoms('Mual; Demam; Sulit makan sejak pagi'), { selected: ['mual', 'demam', 'lainnya'], other: 'Sulit makan sejak pagi' });
    assert.equal(formatSymptoms(['mual', 'lainnya'], 'Nyeri menelan'), 'Mual; Nyeri menelan');
    assert.equal(parseSymptoms('Keluhan lama yang tetap disimpan').other, 'Keluhan lama yang tetap disimpan');
    assert.equal(formatSymptoms(['tidak_ada'], ''), 'Tidak ada gejala penyerta');
});

test('dental progression exposes contextual detail without repeating dental pain fields', async () => {
    const { GeneralNursingAssessment } = await server.ssrLoadModule('/resources/js/components/kunjungan/general-assessment.tsx');
    const html = renderToString(createElement(GeneralNursingAssessment, { dental: true, section: 'complaint', complaint: '', value: { progression: 'memburuk' }, onChange() {} }));
    assert.match(html, /id="general-progression_notes"/);
    assert.match(html, /placeholder="Catat rincian perkembangan keluhan"/);
    assert.doesNotMatch(html, /id="general-location"|id="general-triggers"|Masukkan data/);
});

test('doctor continues nurse system assessment with corrections instead of a second blank survey', async () => {
    const { NursingSystemReview } = await server.ssrLoadModule('/resources/js/components/kunjungan/nursing-system-review.tsx');
    const source = { respiratory: { status: 'positive', notes: 'Batuk berdahak' }, digestive: { status: 'negative', notes: '' } };
    const html = renderToString(createElement(NursingSystemReview, { source, value: { ...source, respiratory: { status: 'positive', notes: 'Batuk tanpa sesak' } }, onChange() {} }));
    assert.match(html, /Verifikasi pengkajian sistem perawat/);
    assert.match(html, /Batuk berdahak/);
    assert.match(html, /Batuk tanpa sesak/);
    assert.match(html, /diperbarui dokter/);
    assert.match(html, /Belum dikaji/);
    assert.doesNotMatch(html, /Review of Systems|quick-normal/);
});

test('general doctor uses nurse continuity and one anatomy workspace through treatment', async () => {
    const props = examinationProps('umum');
    props.initialTab = 'pemeriksaan';
    props.visit.examinationFormDefaults.reviewOfSystems = { respiratory: { status: 'positive', notes: 'Batuk berdahak' } };
    props.visit.screening = { ...props.visit.screening, systemAssessment: props.visit.examinationFormDefaults.reviewOfSystems, summary: { 'Pengkajian sistem - Respirasi': 'Positif / abnormal — Batuk berdahak', 'Masalah / kebutuhan teridentifikasi': 'Perlu pemantauan' } };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const anamnesis = html.slice(html.indexOf('id="tab-anamnesis"'), html.indexOf('id="tab-diagnosa"'));
    const physical = examinationPanel(html, 'pemeriksaan');
    const treatment = examinationPanel(html, 'tindakan');
    assert.doesNotMatch(anamnesis, /Verifikasi pengkajian sistem perawat/);
    assert.doesNotMatch(html, /name="review_of_systems-respiratory"/);
    assert.match(physical, /Tampilkan acuan perawat/);
    assert.doesNotMatch(physical, /aria-label="Acuan pemeriksaan dari perawat"/, 'nurse physical reference starts hidden by default');
    assert.match(html, /Diagram anatomi dan lokasi keluhan/);
    assert.doesNotMatch(treatment, /Konteks klinis untuk tindakan|id="general-treatment-examination-summary"|id="general-diagnosis-summary"/);
    assert.doesNotMatch(html, /id="supporting-laboratory"|id="supporting-radiology"|Pemeriksaan penunjang/);
    assert.match(html, /Perlu pemantauan/);
    assert.doesNotMatch(html, /id="social-history"|Review of Systems \(ROS\)|id="physical-system-/);
});

test('focused examination keeps stable fine locations, including reproductive anatomy', async () => {
    const { detailedExamLocations, emptyBodyFinding, matchesExamLocation, organLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, findingLocation } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    assert.equal(matchesExamLocation(organLocations.find(item => item.id === 'bladder'), 'BAK'), true);
    assert.equal(matchesExamLocation(organLocations.find(item => item.id === 'lungs'), 'batuk'), true);
    assert.equal(matchesExamLocation(detailedExamLocations.find(item => item.id === 'detail:general'), 'demam'), true);
    assert.equal(matchesExamLocation(organLocations.find(item => item.id === 'reproductive'), 'reproduksi'), true);
    for (const id of ['detail:ear', 'detail:mouth', 'detail:genital', 'detail:uterus', 'detail:cervix', 'detail:ovary', 'detail:vagina', 'detail:prostate', 'detail:testis', 'detail:penis', 'detail:urethra', 'detail:finger', 'detail:general', 'detail:psychological']) {
        const location = detailedExamLocations.find(item => item.id === id);
        assert.ok(location, id);
        const result = createRecordedFinding({ ...emptyBodyFinding, locationId: id, locationLabel: location.label, category: location.category, finding: 'Temuan sesuai pemeriksaan terarah' }, 'body', 'front', 'female', id);
        assert.equal(result.finding.locationId, id);
        assert.equal(findingLocation(result.finding).label, location.label);
    }
});

test('clinical finding signs compose narrative without duplicating results or inventing normal findings', async () => {
    const { setFindingSign } = await server.ssrLoadModule('/resources/js/components/anatomy/clinical-finding-signs.tsx');
    let value = setFindingSign('', 'Nyeri tekan', '+');
    value = setFindingSign(value, 'Defensif muskular', '-');
    value = setFindingSign(value, 'Organomegali', '-');
    assert.equal(value, 'Nyeri tekan (+), Defensif muskular (-), Organomegali (-)');
    assert.equal(setFindingSign(value, 'Nyeri tekan', '-'), 'Nyeri tekan (-), Defensif muskular (-), Organomegali (-)');
    assert.equal(setFindingSign('Tidak teraba massa abnormal', 'Mual', '+'), 'Tidak teraba massa abnormal, Mual (+)');
    assert.equal(setFindingSign(value, '', '+'), value);
});

test('general examination suggests findings for the selected anatomy without pre-filling a result', async () => {
    const { generalFindingOptions } = await server.ssrLoadModule('/resources/js/lib/general-finding-options.ts');
    assert.ok(generalFindingOptions('detail:uterus', 'Reproduksi').includes('Nyeri tekan uterus'));
    assert.ok(generalFindingOptions('detail:prostate', 'Reproduksi').includes('Pembesaran prostat'));
    assert.ok(generalFindingOptions('lungs', 'Thorax').includes('Wheezing'));
    assert.equal(generalFindingOptions('lungs', 'Thorax').includes('Nyeri tekan uterus'), false);
});

test('fine anatomical findings render as specific records without a false marker on the body diagram', async () => {
    const { BodyExaminationRecord } = await server.ssrLoadModule('/resources/js/components/anatomy/body-examination-record.tsx');
    const { detailedExamLocations, emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, emptyBodyMap } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const location = detailedExamLocations.find((item) => item.id === 'detail:uterus');
    const { finding } = createRecordedFinding({ ...emptyBodyFinding, locationId: location.id, locationLabel: location.label, category: location.category, finding: 'Nyeri tekan uterus (+)' }, 'body', 'front', 'female', 'uterus-finding');
    const html = renderToString(createElement(BodyExaminationRecord, { data: { ...emptyBodyMap(), findings: [finding] } }));
    assert.match(html, /Rahim \/ uterus/);
    assert.match(html, /Nyeri tekan uterus/);
    assert.doesNotMatch(html, /Nomor pada tubuh sesuai nomor temuan|Tampilkan lokasi pada peta/);
});

test('fine location selection stays in the interactive form while preserving the clinical draft', async () => {
    const { default: ts } = await import('typescript');
    const { detailedExamLocations, bodyLocations, organLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const source = readFileSync(new URL('../resources/js/components/anatomy/physical-examination-workspace.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('workspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const functions = [];
    function collect(node) { if (ts.isFunctionDeclaration(node) && ['chooseLocation', 'locationChanged'].includes(node.name?.text)) functions.push(node.getText(ast)); ts.forEachChild(node, collect); }
    collect(ast);
    const changes = {};
    const scope = { disabled: false, mode: 'organs', view: 'front', pending: true, draft: { locationId: 'stomach', finding: 'Nyeri tekan (+)', symptom: 'Mual (+)' }, detailedExamLocations, bodyLocations, organLocations,
        setMode(value) { changes.mode = value; }, setView() {}, setError() {}, setTab(value) { changes.tab = value; }, setCompact(value) { changes.compact = value; }, onDraftChange(value) { changes.draft = value; }, confirmAction(message, action) { changes.confirmed = true; action(); } };
    const code = ts.transpileModule(functions.join('\n'), { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    runInNewContext(code + '; locationChanged("detail:epigastrium");', scope);
    assert.equal(changes.tab, undefined);
    assert.equal(changes.compact, undefined);
    assert.equal(changes.draft.locationId, 'detail:epigastrium');
    assert.equal(changes.draft.locationLabel, 'Ulu hati / epigastrium');
    assert.equal(changes.draft.finding, 'Nyeri tekan (+)');
    assert.equal(changes.draft.symptom, 'Mual (+)');
    assert.equal(changes.confirmed, true);
});

test('annotation narrative uses recorded data and custom sign inputs start behind Lainnya', async () => {
    const { annotationNarrative, emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    assert.equal(annotationNarrative({ ...emptyBodyFinding, locationLabel: 'Ulu hati / epigastrium', symptom: 'Mual (+)', finding: 'Nyeri tekan (+), massa (-)' }), 'Lokasi pemeriksaan: Ulu hati / epigastrium.\nKeluhan lokal pasien: Mual (+)\nTemuan pemeriksaan: Nyeri tekan (+), massa (-)');
    assert.equal(annotationNarrative(emptyBodyFinding), '');
    const { ClinicalFindingSigns } = await server.ssrLoadModule('/resources/js/components/anatomy/clinical-finding-signs.tsx');
    const html = renderToString(createElement(ClinicalFindingSigns, { value: '', onChange() {}, suggestions: ['Mual'], label: 'Opsi gejala lokal' }));
    assert.match(html, /Lainnya/);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /<input/);
});

test('draft findings do not write annotation notes automatically', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/components/anatomy/physical-examination-workspace.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('workspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function check(node) {
        if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect') {
            assert.doesNotMatch(node.getText(ast), /onBodyMapChange/);
        }
        ts.forEachChild(node, check);
    }
    check(ast);
});

test('clinical drafts save sequentially and retain edits after validation or network failure', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('examination.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'saveClinicalDraft') fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    const calls = []; const statuses = [];
    const form = section => ({ data: { section, note: 'Isian dokter' }, isDirty: true, defaults: 0, setDefaults() { this.defaults++; this.isDirty = false; } });
    const first = form('anamnesis'); const second = form('pemeriksaan');
    const scope = {
        canEdit: true, saving: false, draftSaveBusy: { current: false }, lastDraftAttempt: { current: {} }, visit: { id: 17 },
        draftTasks: [{ key: 'anamnesis', form: first, eligible: true }, { key: 'pemeriksaan', form: second, eligible: true }],
        setDraftSaveStatus(value) { statuses.push(value); }, document: { cookie: 'XSRF-TOKEN=synthetic%20token' },
        fetch(url, options) { return new Promise((resolve, reject) => calls.push({ url, options, resolve, reject })); },
    };
    const code = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const save = runInNewContext(code + '; saveClinicalDraft;', scope);
    const settle = () => new Promise(resolve => setImmediate(resolve));
    save(true); assert.equal(calls.length, 1); save(true); assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/pelayanan/pemeriksaan/17');
    assert.equal(calls[0].options.headers['X-XSRF-TOKEN'], 'synthetic token');
    assert.equal(JSON.parse(calls[0].options.body).section, 'anamnesis');
    calls[0].resolve({ ok: true, json: async () => ({ saved: true }) }); await settle();
    assert.equal(first.defaults, 1); assert.equal(calls.length, 2);
    calls[1].resolve({ ok: false, json: async () => ({ errors: { note: ['Periksa isian'] } }) }); await settle();
    assert.equal(second.isDirty, true); assert.equal(scope.draftSaveBusy.current, false);
    assert.equal(statuses.at(-1), 'Periksa isian');
    save(true); assert.equal(calls.length, 2, 'unchanged invalid payload must not retry endlessly');
    second.data.note = 'Perbaikan baru'; save(true); assert.equal(calls.length, 3);
    calls[2].reject(new Error('Network unavailable')); await settle();
    assert.equal(scope.draftSaveBusy.current, false); assert.equal(second.isDirty, true);
    save(false); assert.equal(calls.length, 4, 'manual retry remains available after a connection failure');
    second.data.note = 'Edit selama penyimpanan';
    calls[3].resolve({ ok: true, json: async () => ({ saved: true }) }); await settle();
    assert.equal(second.defaults, 0, 'a response must not mark newer unsaved edits as saved');
    assert.equal(second.isDirty, true);
});

test('public document verification renders status without patient or clinical fields', async () => {
    const html = await renderPage('persuratan/verifikasi', { status: 'void', issuedAt: '19/11/2026 10:00' });
    assert.match(html, /Dokumen telah dibatalkan/);
    assert.match(html, /bukan tanda tangan elektronik tersertifikasi/);
    assert.doesNotMatch(html, /Nomor rekam medis|Diagnosis|Anamnesis|Dokter pemeriksa/);
});

test('medical letter QR and void watermark remain visible in the printable archive', async () => {
    const { LetterSheet } = await server.ssrLoadModule('/resources/js/pages/persuratan/cetak.tsx');
    const html = renderToString(createElement(LetterSheet, { document: {
        kind: 'surat', type: 'ringkasan', number: 'RSM-SYNTHETIC', date: '19 November 2026',
        clinic: { name: 'Klinik Sintetis' }, patient: { name: 'Pasien Sintetis', medicalRecordNumber: 'RM-SYNTHETIC' },
        doctor: { name: 'Dokter Sintetis', signatureDataUrl: null }, clinical: { diagnoses: [] },
        verification: { status: 'void', qrDataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', url: '/verification-document/synthetic', voidUrl: '/void' },
    } }));
    assert.match(html, /DOKUMEN DIBATALKAN/);
    assert.match(html, /alt="QR verifikasi arsip dokumen"/);
    assert.match(html, /break-inside-avoid/);
    assert.match(html, /Bukan tanda tangan elektronik tersertifikasi/);
});

test('diagnosis correction exposes explicit review and signing without direct prescription edits', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/diagnosis-correction', {
        visit: { id: 7, patient: '<Pasien Uji>', number: 'K-007' },
        diagnoses: [{ key: 0, code: null, name: 'Diagnosis naratif', type: 'utama', tooth: null, status: 'unresolved' }],
        history: [], baseHash: 'a'.repeat(64), requestId: 'request-sintetis', storeUrl: '/koreksi', searchUrl: '/search', backUrl: '/pemeriksaan',
    });
    assert.match(html, /Koreksi coding diagnosis/);
    assert.match(html, /&lt;Pasien Uji&gt;/);
    assert.match(html, /id="correction-reason"/);
    assert.match(html, /id="correction-password"[^>]*type="password"|type="password"[^>]*id="correction-password"/);
    assert.match(html, /Saya telah memeriksa kesesuaian diagnosis/);
    assert.match(html, /Simpan addendum coding/);
    assert.doesNotMatch(html, /Tambah obat|Penyerahan obat/);
    const generalHtml = await renderPage('pelayanan/pemeriksaan/diagnosis-correction', {
        visit: { id: 7, patient: 'Pasien Uji', number: 'K-007', clinicType: 'umum' },
        diagnoses: [{ key: 0, code: 'N80.0', name: 'Diagnosis dokter', type: 'utama', tooth: null, status: 'verified', diseaseCategory: 'reproduksi' }],
        generalDiseaseCategories: { reproduksi: 'Reproduksi' },
        history: [{ request_id: 'riwayat-uji', at: '2026-12-18T12:00:00Z', reason: 'Koreksi kategori setelah tinjauan klinis', old: { name: 'Diagnosis dokter', disease_category: null }, new: { code: 'N80.0', name: 'Diagnosis dokter', disease_category: 'reproduksi' } }],
        baseHash: 'a'.repeat(64), requestId: 'request-sintetis', storeUrl: '/koreksi', searchUrl: '/search', backUrl: '/pemeriksaan',
    });
    assert.match(generalHtml, /Kategori penyakit:[\s\S]{0,40}Belum dicatat[\s\S]{0,40}Reproduksi/);
});

test('diagnosis selector uses WHO and draft save remains separate from signature', async () => {
    const props = examinationProps('umum');
    props.initialTab = 'diagnosa';
    props.diagnosisCodeSystems = [{ value: 'icd10_who', label: 'ICD-10 WHO' }, { value: 'icd9cm_diagnosis', label: 'ICD-9-CM diagnosis' }, { value: 'icd10_cm', label: 'ICD-10-CM' }];
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Simpan draf/);
    assert.match(html, /Simpan perubahan pemeriksaan sebagai draf/);
    assert.match(html.slice(html.indexOf('<div data-server-rendered')), /ICD-10 WHO/);
    assert.doesNotMatch(html, />ICD-10-CM<|>ICD-9-CM diagnosis</);
});

for (const service of ['umum', 'gigi']) {
    test(`${service} follow-up shares narrative controls and physical handover messaging`, async () => {
        const props = examinationProps(service);
        props.initialTab = service === 'gigi' ? 'odontogram' : 'pemeriksaan';
        props.visit.screening = { dentalPainTriggers: [], dentalMedicalRisks: [], dentalInfectionHistory: [], ...props.visit.screening, summary: { 'Masalah / kebutuhan teridentifikasi': 'Perlu evaluasi nyeri', 'Tindakan awal sesuai kewenangan': 'Posisi pasien dibuat nyaman' } };
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        if (service === 'gigi') {
            assert.match(html, /Ringkasan pengkajian/);
            assert.match(html, /Perlu evaluasi nyeri/);
            assert.match(html, /<textarea[^>]*id="dental-notes"/);
            assert.equal((html.match(/id="dental-notes"/g) ?? []).length, 1);
            assert.match(html, /Konfirmasi &amp; Simpan/);
            assert.match(html, /role="tablist"[^>]*aria-label="Jenis temuan pemeriksaan gigi"/);
            assert.match(html, /data-value="soft-tissue"/);
            assert.doesNotMatch(html, /data-value="diagnosa"|data-value="tindakan"/);
            return;
        }
        assert.match(html, /Tampilkan acuan perawat/);
        assert.match(html, /Perlu evaluasi nyeri/);
        assert.match(html, /<textarea[^>]*id="catatan"/);
        assert.ok(html.indexOf('id="kontrol_berikutnya"') < html.indexOf('id="catatan"'));
        assert.equal((html.match(/id="catatan"/g) ?? []).length, 1);
        assert.doesNotMatch(html, /id="final-condition"/);
        assert.doesNotMatch(html, /id="kontrol_berikutnya"/);
        assert.doesNotMatch(html, /id="dental-treatment-examination-summary"|id="general-treatment-examination-summary"/);
    });
}

test('doctor ROS exposes all general systems with separate status and description', async () => {
    const { SystemAssessment } = await server.ssrLoadModule('/resources/js/components/kunjungan/general-assessment.tsx');
    const html = renderToString(createElement(SystemAssessment, { doctor: true, prefix: 'review_of_systems', value: {}, onChange() {} }));
    assert.equal((html.match(/role="checkbox"/g) ?? []).length, 60);
    assert.equal((html.match(/aria-checked="true"/g) ?? []).length, 15);
    assert.match(html, /Konstitusional/);
    assert.match(html, /Kepala dan leher/);
    assert.match(html, /Genitourinaria/);
});

test('general nursing form stays hidden before start and presents each clinical input once', async () => {
    const props = {
        visit: { id: 1, number: 'K-START', status: 'menunggu', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji', patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-START', gender: 'P', age: 35, bloodType: null, allergyHistory: null }, screening: {}, triage: null, priority: null, printUrl: null, startedAt: null },
        staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    };
    const locked = await renderPage('pelayanan/screening/show', props);
    assert.match(locked, /Klik Mulai pengkajian untuk membuka formulir pengkajian awal pasien/);
    assert.doesNotMatch(locked, /<form class="space-y-6"|id="keluhan"|id="section-handover"/);
    assert.match(locked, /aria-label="Profil pasien"/);
    assert.match(locked, /aria-label="Perawat pendamping kunjungan"[^>]*open=""/);
    assert.doesNotMatch(locked, /type="datetime-local"/);
    assert.doesNotMatch(locked, /Informasi kunjungan dan kondisi kedatangan/);
    assert.doesNotMatch(locked, /id="general-(?:visit_purpose|onset|severity|chronic|summary|doctor_notes)"/);
    const active = await renderPage('pelayanan/screening/show', { ...props, visit: { ...props.visit, status: 'screening', startedAt: '06/11/2026 09:00', screening: { konfirmasi_riwayat: true } } });
    assert.doesNotMatch(active, /<fieldset disabled="" class="min-w-0 space-y-4">/);
    assert.match(active, /aria-label="Konteks klinis pasien"[^>]*lg:top-\[5\.75rem\]/);
    assert.match(active, /aria-label="Konteks klinis pasien"[^>]*bg-surface\b/);
    assert.match(active, /aria-checked="true"[^>]*id="konfirmasi_riwayat"/);
    assert.match(active, /<button(?=[^>]*disabled="")[^>]*>[\s\S]*?Salin dari Kunjungan Terakhir/);
    const reused = await renderPage('pelayanan/screening/show', { ...props, visit: { ...props.visit, status: 'screening', startedAt: '06/11/2026 09:00', screening: { status_alergi: 'ada', riwayat_alergi: 'Penisilin', tinggi_badan: 170 }, historyPrefill: { visitDate: '05/11/2026', values: { status_alergi: 'ada', riwayat_alergi: 'Penisilin', tinggi_badan: 170 }, applied: true } } });
    assert.match(reused, /Terisi dari kunjungan 05\/11\/2026 — Konfirmasi bila berubah/);
    assert.equal((reused.match(/id="konfirmasi_riwayat"/g) ?? []).length, 1);
    assert.match(reused, /Antropometri terakhir: BB/);
    assert.match(reused, /TB (?:<!-- -->)?170 cm/);
    assert.ok(active.indexOf('id="skala_nyeri"') < active.indexOf('id="general-complaint_notes"'));
    const narrated = await renderPage('pelayanan/screening/show', { ...props, visit: { ...props.visit, status: 'screening', startedAt: '06/11/2026 09:00', screening: { status_alergi: 'ada', riwayat_alergi: 'Amoxicillin', general_assessment: { systems: { neurological: { status: 'negative', notes: 'Kesemutan dilaporkan pasien' } } } } } });
    assert.match(narrated, /Kesemutan dilaporkan pasien/);
    for (const id of ['no-family-history', 'general-complaint_notes', 'general-systems_notes']) assert.match(active, new RegExp(`id="${id}"`));
    assert.doesNotMatch(active, /id="no-special-history"/);
    assert.match(active, /<details[^>]*id="section-handover"/);
    for (const id of ['keluhan', 'lama_keluhan', 'sumber_informasi', 'keluhan_tambahan', 'riwayat_obat', 'catatan_triase', 'alasan_pengukuran_tidak_lengkap']) {
        const count = (active.match(new RegExp(`id="${id}"`, 'g')) ?? []).length;
        assert.ok(count <= 1, `${id} must not be rendered twice`);
    }
    const ids = [...active.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, 'all rendered element IDs must be unique');
    assert.equal((active.match(/id="general-nurse-complaint"/g) ?? []).length, 1);
    assert.match(active, /id="general-nurse-vitals"/);
    assert.doesNotMatch(active, /aria-label="Profil pasien"|aria-label="Perawat pendamping kunjungan"/);
    assert.doesNotMatch(active, /id="general-companion"/);
    const accompanied = await renderPage('pelayanan/screening/show', { ...props, visit: { ...props.visit, screening: { sumber_informasi: 'keluarga', keluhan_tambahan: 'Mual', catatan_triase: 'Pantau keluhan' }, startedAt: '06/11/2026 09:00' } });
    assert.match(accompanied, /id="general-companion"/);
    const accompaniedIds = [...accompanied.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(accompaniedIds).size, accompaniedIds.length, 'populated optional fields must also have unique IDs');
    assert.match(active, /id="general-arrival-mandiri"/);
    assert.match(active, /id="general-surgery_status-tidak_ada"/);
});

test('nurse optional sections follow each clinic setting and preserve saved observations', async () => {
    const base = {
        id: 34, number: 'KNJ-34', status: 'screening', editable: true, submitted: false,
        clinic: 'Poli Umum', clinicType: 'umum', doctor: 'dr. Uji',
        patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-34', gender: 'L', age: 30, bloodType: null, allergyHistory: null },
        screening: {}, startedAt: '11/12/2026 08:00', triage: null, priority: null, printUrl: null,
    };
    const render = (clinicType, screening, workflowSettings) => renderPage('pelayanan/screening/show', {
        visit: { ...base, clinicType, clinic: clinicType === 'gigi' ? 'Poli Gigi' : 'Poli Umum', screening },
        staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji', workflowSettings,
    });
    const generalOff = await render('umum', {}, { umum_associated_symptoms: 'nonaktif', umum_arrival_condition: 'nonaktif' });
    assert.doesNotMatch(generalOff, /id="keluhan_tambahan"|id="general-arrival-mandiri"/);
    const generalOn = await render('umum', {}, { umum_associated_symptoms: 'perawat', umum_arrival_condition: 'perawat' });
    assert.match(generalOn, /Gejala penyerta/);
    assert.match(generalOn, /id="general-arrival-mandiri"/);
    const dentalOff = await render('gigi', {}, { gigi_associated_symptoms: 'nonaktif', gigi_arrival_condition: 'nonaktif' });
    assert.doesNotMatch(dentalOff, /id="keluhan_tambahan"|id="general-arrival-mandiri"/);
    const dentalOn = await render('gigi', {}, { gigi_associated_symptoms: 'perawat', gigi_arrival_condition: 'perawat' });
    assert.match(dentalOn, /Gejala penyerta/);
    assert.match(dentalOn, /id="general-arrival-mandiri"/);
    const existing = await render('umum', { keluhan_tambahan: 'Mual', general_assessment: { arrival: 'dibantu', hospitalization_status: 'ada' } }, { umum_associated_symptoms: 'nonaktif', umum_arrival_condition: 'nonaktif' });
    assert.match(existing, /Mual/);
    assert.match(existing, /id="general-arrival-dibantu"/);
    assert.match(existing, /id="riwayat_kondisi_khusus"/);
});
function htmlElementById(html, id) {
    const idIndex = html.indexOf(`id="${id}"`);
    assert.notEqual(idIndex, -1, `expected element #${id}`);
    const openingTag = html.slice(0, idIndex).match(/<([a-z][a-z0-9-]*)\b[^<>]*$/i);
    assert.ok(openingTag, `expected an opening tag for #${id}`);
    const tag = openingTag[1];
    const start = idIndex - openingTag[0].length;
    const elements = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'g');
    elements.lastIndex = start;
    let depth = 0;
    let match;
    while ((match = elements.exec(html))) {
        if (match[0].startsWith(`</${tag}`)) depth -= 1;
        else depth += 1;
        if (depth === 0) return html.slice(start, elements.lastIndex);
    }
    assert.fail(`expected a closing ${tag} element for #${id}`);
}

test('general screening keeps inherited family history clear and separates optional handover', async () => {
    const noFamilyHistory = 'Tidak ada riwayat penyakit keluarga yang relevan setelah dikonfirmasi.';
    const noSpecialHistory = 'Tidak ada kondisi khusus, operasi, rawat inap yang relevan setelah dikonfirmasi.';
    const html = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 1, number: 'K-UMUM', status: 'screening', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji',
            patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-UMUM', gender: 'P', age: 35, bloodType: null },
            screening: { status_riwayat_penyakit: 'ada', penyakit_nama: 'Hipertensi', riwayat_penyakit: 'Hipertensi sejak 2020', riwayat_penyakit_keluarga: noFamilyHistory, riwayat_kondisi_khusus: noSpecialHistory, status_kehamilan: 'tidak_hamil', general_assessment: { medical_history_options: ['hipertensi'], hospitalization_status: 'tidak_ada', surgery_status: 'tidak_ada' } },
            historyPrefill: { visitDate: '05/11/2026', values: { riwayat_penyakit_keluarga: noFamilyHistory }, applied: true }, startedAt: '06/11/2026 09:00',
        }, staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });
    const markup = html.slice(html.indexOf('</script>'));
    assert.ok(markup.indexOf('id="penyakit_nama"') < markup.indexOf('id="riwayat_penyakit"'));
    assert.ok(markup.indexOf('id="riwayat_penyakit"') < markup.indexOf('id="penyakit_keterangan"'));
    assert.match(htmlElementById(markup, 'general_medical_history_options-hipertensi'), /aria-checked="true"/);
    assert.match(markup, /id="general_medical_history_options-stroke"/);
    assert.match(markup, /grid min-w-0 gap-4 md:grid-cols-2[^>]*><div class="min-w-0 md:col-span-2">[\s\S]*?id="penyakit_nama"/);
    assert.match(markup, /id="general-hospitalization_status-tidak_ada"/);
    assert.match(markup, /id="general-surgery_status-tidak_ada"/);
    const family = htmlElementById(markup, 'no-family-history');
    assert.match(family, /aria-checked="true"/);
    assert.match(family, /disabled=""/);
    assert.doesNotMatch(markup, /id="no-special-history"|id="riwayat_kondisi_khusus"/);
    assert.match(markup, /Riwayat tersimpan/);
    assert.match(markup, /Rawat inap: /);
    assert.match(markup, /Pernah menjalani operasi: /);
    assert.match(markup, /Kondisi khusus: /);
    assert.match(markup, /Riwayat penyakit keluarga: /);
    assert.match(html, /id="status_riwayat_obat-ada"/);
    assert.match(html, /id="status_riwayat_obat-tidak_ada"/);
    assert.match(html, /id="status_riwayat_obat-belum_diketahui"/);
    assert.match(html, /<details[^>]*id="section-handover"/);
    assert.match(html, /rounded-xl border border-neutral-200 bg-neutral-50\/60 p-4 sm:p-5/);
});

test('dental stored history follows current dental fields and hides obsolete infection history', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 12, number: 'K-GIGI', status: 'screening', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Uji',
            patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-GIGI', gender: 'L', age: 35, bloodType: 'O' },
            screening: { status_riwayat_penyakit: 'ada', risiko_medis_gigi: ['diabetes'], riwayat_penyakit: 'Diabetes', riwayat_infeksi_gigi: ['tidak_ada'], status_riwayat_obat: 'tidak_ada', riwayat_perawatan_gigi: 'Pencabutan gigi', kebiasaan_gigi_opsi: ['merokok'] },
            historyPrefill: { visitDate: '05/11/2026', values: { riwayat_perawatan_gigi: 'Pencabutan gigi' }, applied: true },
            startedAt: '06/11/2026 09:00',
        }, staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });
    const history = html.slice(html.indexOf('Riwayat tersimpan'), html.indexOf('Tingkat detail pengkajian'));
    assert.match(history, /Riwayat penyakit:.*Diabetes/);
    assert.doesNotMatch(history, /Riwayat infeksi:/);
    assert.match(history, /Penggunaan obat:/);
    assert.match(history.replace(/<!--.*?-->/g, ''), /Riwayat perawatan gigi di luar klinik\. Pencabutan gigi/);
    assert.match(history, /border-t border-neutral-200/);
    assert.doesNotMatch(history, /\[&gt;p\]:border-b/);
    assert.match(history, /Keterangan penunjang/);
    assert.match(history, /Kebiasaan:.*Merokok/);
    assert.doesNotMatch(history, /Rawat inap:|Pernah menjalani operasi:|Kondisi khusus:/);
    assert.doesNotMatch(html, /Ringkasan observasi mukosa mulut/);
});

test('membership directory reserves delete for super administrator', async () => {
    const props = {
        members: pageOf([{ id: 1, nama: 'Pegawai Internal', nik: '3273015205900001', nip: null, kategori: 'lainnya', jenis_lainnya: 'staf', status_kepegawaian: 'aktif', unit_kerja: 'Unit Pelayanan', reason: null, detail_url: '/kepesertaan/1' }]),
        search: '', categories: { asn: 'ASN', lainnya: 'Lainnya' }, otherTypes: { staf: 'Staff', magang: 'Magang', lainnya: 'Lainnya' },
        urls: { index: '/kepesertaan', import: '/kepesertaan/import', template: '/kepesertaan/template' },
    };
    const admin = await renderPage('kepesertaan/index', { ...props, canManage: true, auth: { user: { isSuperAdmin: true } } });
    assert.match(admin, /Tambah peserta/);
    assert.match(admin, /Impor kepesertaan/);
    assert.doesNotMatch(admin, /id="membership-file"/);
    assert.match(admin, /aria-label="Edit Pegawai Internal"/);
    assert.match(admin, /aria-label="Hapus Pegawai Internal"/);
    assert.match(admin, /Daftar peserta internal/);
    assert.ok(admin.indexOf('aria-label="Filter data"') < admin.indexOf('Daftar peserta internal'));
    assert.doesNotMatch(admin, /Hubungan keluarga|Pensiunan/);

    const registration = await renderPage('kepesertaan/index', { ...props, canManage: false });
    assert.match(registration, /aria-label="Detail"/);
    assert.doesNotMatch(registration, /Tambah peserta|Impor kepesertaan/);
    assert.match(registration.match(/<button[^>]*aria-label="Edit Pegawai Internal"[^>]*>/)?.[0] ?? '', /disabled=""/);
    assert.doesNotMatch(registration, /aria-label="Hapus Pegawai Internal"/);
    const poliAdmin = await renderPage('kepesertaan/index', { ...props, canManage: true, auth: { user: { isSuperAdmin: false } } });
    assert.match(poliAdmin, /aria-label="Edit Pegawai Internal"/);
    assert.doesNotMatch(poliAdmin, /aria-label="Hapus Pegawai Internal"/);
});

for (const clinicType of ['umum', 'gigi']) {
    test(`${clinicType} screening separates measurements, preserves unknown answers, and offers draft and handoff actions`, async () => {
        const html = await renderPage('pelayanan/screening/show', {
            visit: { id: 1, number: 'K-001', status: 'screening', clinic: `Poli ${clinicType}`, clinicType, doctor: 'Dokter Uji', patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-001', gender: 'P', age: 35, bloodType: null, allergyHistory: 'Penisilin' }, screening: { riwayat_alergi: 'Penisilin', status_riwayat_penyakit: 'ada', riwayat_penyakit: 'Hipertensi' }, triage: null, priority: null, printUrl: null, startedAt: '06/11/2026 09:00' },
            staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
        });
        if (clinicType === 'gigi') {
            for (const id of ['dental-nurse-complaint', 'dental-nurse-vitals', 'dental-nurse-history', 'dental-nurse-diagnosis', 'section-handover', 'section-dhe', 'section-attachments']) assert.match(html, new RegExp(`id="${id}"`));
            assert.ok(html.indexOf('id="dental-nurse-history"') < html.indexOf('id="dental-nurse-vitals"'));
            assert.match(html, /Penisilin/);
            assert.match(html, /id="risiko_medis_gigi-hipertensi"/);
            assert.match(html, /id="status_kehamilan-hamil"/);
            assert.match(html, /id="status_menyusui-ya"/);
            assert.match(html, /Simpan &amp; kirim ke dokter/);
            assert.match(html, />Simpan draf</);
            assert.doesNotMatch(html, /Tampilkan isian tambahan/);
            assert.doesNotMatch(html, /role="tablist"|Pengkajian sistem tubuh|value="120"|value="80"|value="36.5"/);
            const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
            assert.equal(new Set(ids).size, ids.length);
            return;
        }
        assert.match(html, /id="general-nurse-complaint"/);
        const assessment = html.slice(html.indexOf('id="general-nurse-complaint"'));
        assert.ok(assessment.indexOf('Keluhan dan informasi pasien') < assessment.indexOf('Riwayat kesehatan umum'));
        assert.ok(assessment.indexOf('Riwayat kesehatan umum') < assessment.indexOf('Tanda vital'));
        assert.ok(assessment.indexOf('Tanda vital') < assessment.indexOf('Berat, tinggi, dan lingkar perut'));
        assert.match(html, /id="berat_badan"/);
        assert.match(html, /id="tinggi_badan"/);
        assert.match(html, /id="lama_keluhan"/);
        assert.match(html, /id="konfirmasi_riwayat"/);
        assert.match(html, /Ringkasan dan serah terima/);
        assert.match(html, /<details[^>]*id="section-handover"/);
        const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
        assert.equal(new Set(ids).size, ids.length, 'nursing form IDs must be unique');
        assert.match(html, /role="checkbox"/);
        assert.match(html, /aria-checked="true"[^>]*id="status_alergi-ada"/);
        assert.match(html, /id="riwayat_alergi"[^>]*>Penisilin/);
        assert.match(html, /<div class="min-w-0 col-span-full"><div[^>]*>[\s\S]*?for="alergi_jenis"/);
        assert.match(html, /id="alergi_jenis"/);
        assert.match(html, /id="status_kehamilan-hamil"/);
        assert.match(html, /id="status_menyusui-ya"/);
        assert.match(html, /min-w-0 col-span-full/, 'allergy details should span the full width in the compact tab');
        assert.match(html, /id="general-nurse-vitals"[\s\S]*?Tanda vital[\s\S]*?Sebagian atau seluruh tanda vital belum dapat diukur/);
        if (clinicType === 'umum') {
            assert.match(html, /id="general-nurse-nutrition"/);
            assert.match(html, /id="general-systems_notes"/);
            assert.ok(html.indexOf('id="skrining_gizi-normal"') < html.indexOf('id="general-mobility-mandiri"'));
            assert.ok(html.indexOf('id="general-general_condition-baik"') < html.indexOf('id="general-airway-bebas"'));
        } else {
            assert.match(html, /<h4[^>]*>Rincian nyeri gigi dan gusi<\/h4><p[^>]*>Catat lokasi/);
        }
        assert.match(html, />Simpan draf</);
        assert.match(html, /Simpan &amp; kirim ke dokter/);
        assert.match(html, /<button[^>]*disabled=""[^>]*>[\s\S]*?Cetak/);
        if (clinicType === 'umum') {
            assert.match(html, /aria-label="Pengkajian perawat umum"/);
            assert.doesNotMatch(html, /Tingkat detail pengkajian|role="tab"[^>]*>Lengkap</);
        }
        assert.match(html, /id="general-nurse-complaint"/);
        if (clinicType === 'gigi') assert.doesNotMatch(html, /id="section-complaint"|id="section-history"/);
        assert.doesNotMatch(html, />Buka semua<|>Tutup semua</);
        assert.doesNotMatch(html, /Prioritas menurut penilaian petugas/);
        assert.match(html, /id="suhu"/);
        assert.match(html, /id="triase_perawat"[^>]*>/, 'the nurse must choose triage explicitly');
        assert.match(html, /Belum dipilih/);
        if (clinicType === 'umum') {
            assert.match(html, /id="catatan_triase"[^>]*>/, 'the optional triage note should be available in compact mode');
            assert.match(html, /id="triage-quick-normal-compact"[^>]*aria-checked="false"|aria-checked="false"[^>]*id="triage-quick-normal-compact"/, 'quick normal screening starts unchecked');
            assert.match(html, /Semua jawaban kondisi awal normal setelah diperiksa/);
            assert.match(html, /Catatan kondisi awal \/ triase/);
        } else {
            assert.match(html, /id="catatan_triase"|id="triage-quick-normal-compact"/, 'dental triage is available in compact mode');
            assert.match(html, /id="section-dhe"/);
            assert.match(html, /Diagnosis asuhan kesehatan gigi dan mulut/);
            assert.match(html, /Pembengkakan wajah \/ rahang/);
            assert.doesNotMatch(html, /Tanda bahaya gigi \/ mulut|Kondisi khusus, operasi, atau rawat inap yang relevan/);
            assert.ok(html.indexOf('aria-labelledby="compact-assessment_note-title"') > html.indexOf('aria-labelledby="compact-diagnosis-title"'));
            assert.ok(html.indexOf('id="section-dhe"') < html.indexOf('id="section-attachments"'));
        }
        assert.match(html, /id="td_sistole"/);
        assert.match(html, /Tekanan darah \(mmHg\)/);
        assert.match(html, /aria-label="Tekanan sistole"/);
        assert.match(html, /aria-label="Tekanan diastole"/);
        assert.doesNotMatch(html, /id="alasan_pengukuran_tidak_lengkap"/, 'the optional note starts hidden when its setting is off');
        assert.ok((html.match(/min-w-0 md:col-span-2/g) ?? []).length >= 1, 'the primary complaint should span the full form width');
        assert.match(html, /grid min-w-0 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3/, 'six vital controls use two balanced rows');
        assert.doesNotMatch(html, /rounded-lg border border-neutral-200 bg-neutral-50\/50 p-3 sm:col-start-2 xl:col-start-2/, 'the last triage card should stay at the start of its row');
        assert.match(html, /id="section-attachments"/);
        assert.match(html, /Berkas pendukung/);
        if (clinicType === 'umum') assert.match(html, /Jawaban kosong berarti belum dinilai/);
        assert.doesNotMatch(html, /Buka semua|Tutup semua|Alasan TTV \/ antropometri belum lengkap/);
        assert.match(html, /id="status_alergi-ada"/);
        assert.match(html, /id="status_riwayat_penyakit-ada"/);
        assert.match(html, /id="td_diastole"/);
        assert.match(html, /id="respirasi"/);
        assert.match(html, /id="sumber_informasi"/);
        assert.doesNotMatch(html, />Mulai pengkajian<\/button>/);
        assert.doesNotMatch(html, /Panggil pasien|Pasien hadir/);
        if (clinicType === 'gigi') assert.doesNotMatch(html, /id="section-additional"/);
        assert.doesNotMatch(html, /aria-label="Profil pasien"/);
        assert.match(html, /Penisilin/);
        assert.doesNotMatch(html, /value="120"|value="80"|value="36.5"/);
        if (clinicType === 'gigi') {
            assert.match(html, /id="status_riwayat_penyakit-belum_diketahui"/);
        } else {
            assert.doesNotMatch(html, /id="risiko_medis_gigi-hipertensi"|id="lokasi_nyeri_gigi"|id="pemicu_nyeri_gigi-mengunyah"|Pengkajian khusus gigi/);
        }
    });
}

test('nurse assessment note appears when vital signs cannot be measured despite the default off setting', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: { id: 92, number: 'KNJ-NOTE-92', status: 'screening', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'dr. Umum', patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-NOTE-92', gender: 'L', age: 30, bloodType: null, allergyHistory: null }, screening: { vitals_unmeasurable: true }, triage: null, priority: null, printUrl: null, startedAt: '18/12/2026 09:00', editable: true, submitted: false },
        staff: [], canSelectStaff: false, currentStaff: 'Ns. Uji', workflowSettings: { perawat_catatan_pengkajian: false },
    });
    assert.match(html, /id="general-nurse-assessment_note"/);
    assert.match(html, /id="alasan_pengukuran_tidak_lengkap"/);
});

test('quick normal triage fills only assessed normal answers and clearing restores unknown state', async () => {
    const { allTriageAnswersNormal, hasAbnormalTriageAnswer, quickNormalTriagePatch } = await server.ssrLoadModule('/resources/js/lib/triage-quick-normal.ts');
    const normal = quickNormalTriagePatch(true);
    assert.deepEqual(normal, {
        nyeri_dada: 'tidak', kejang: 'tidak', nadi_teraba: 'teraba', pola_pernapasan: 'normal',
        kesadaran: 'sadar', kondisi_psikiatri: 'normal', risiko_jatuh_visual: 'rendah',
    });
    assert.equal(allTriageAnswersNormal(normal), true);
    assert.equal(hasAbnormalTriageAnswer(normal), false);
    assert.equal(hasAbnormalTriageAnswer({ ...normal, nyeri_dada: 'ya' }), true);
    const unknown = quickNormalTriagePatch(false);
    assert.ok(Object.values(unknown).every((answer) => answer === ''));
    assert.equal(allTriageAnswersNormal(unknown), false);
    assert.equal(hasAbnormalTriageAnswer(unknown), false);
});

test('compact screening retains saved answers and requires clarification of unknown dental risks', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 1, number: 'K-001', status: 'screening', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Uji',
            patient: { name: 'Pasien <Uji>', medicalRecordNumber: 'RM-001', gender: 'P', age: 0, bloodType: 'O', allergyHistory: null },
            screening: { status_riwayat_penyakit: 'belum_diketahui', riwayat_penyakit: 'Catatan sebelumnya', penyakit_nama: 'Riwayat lama', keluhan_tambahan: 'Nyeri saat mengunyah', skala_nyeri: 0, spo2: 98, risiko_medis_gigi: ['belum_diketahui'], lokasi_nyeri_gigi: 'Geraham kiri bawah', durasi_keluhan_gigi: 'Saat mengunyah', pemicu_nyeri_gigi: ['dingin'], riwayat_infeksi_gigi: ['tidak_ada'], catatan_medis_gigi: 'Konfirmasi obat rutin' },
            triage: null, priority: null, printUrl: '/pelayanan/screening/1/cetak', startedAt: '21/10/2026 09:00',
        },
        staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });

    assert.doesNotMatch(html, /id="riwayat_penyakit"|id="penyakit_nama"|id="penyakit_keterangan"/);
    assert.match(html, /Pasien &lt;Uji&gt;/);
    assert.match(html, /P · 0 th/);
    assert.match(html, /id="keluhan_tambahan"[^>]*>Nyeri saat mengunyah</);
    assert.match(html, /id="spo2"[^>]*value="98"/);
    assert.match(html, /id="dental-nurse-history"/);
    assert.match(html, /id="risiko_medis_gigi-belum_diketahui"/);
    assert.doesNotMatch(html, /id="triase_perawat"/);
    assert.match(html, /Riwayat penyakit/);
    assert.match(html, /id="catatan_medis_gigi"[^>]*required=""/);
    assert.match(html, /id="lokasi_nyeri_gigi"[^>]*value="Geraham kiri bawah"/);
    assert.match(html, /<textarea[^>]*id="durasi_keluhan_gigi"[^>]*>Saat mengunyah<\/textarea>/);
    assert.match(html, /aria-checked="true"[^>]*id="pemicu_nyeri_gigi-dingin"/);
    assert.equal((html.match(/id="skala_nyeri"/g) ?? []).length, 1);
    assert.equal((html.match(/id="catatan_medis_gigi"/g) ?? []).length, 1);
    assert.equal((html.match(/id="konfirmasi_riwayat"/g) ?? []).length, 1);
    assert.doesNotMatch(html, />Mulai pengkajian<\/button>/);
});

test('known negative allergy history selects no allergy and leaves its details hidden', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 1, number: 'K-002', status: 'screening', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji',
            patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-002', gender: 'P', age: 30, bloodType: null, allergyHistory: 'Tidak ada riwayat alergi menurut pasien' },
            screening: {}, triage: null, priority: null, printUrl: null, startedAt: '06/11/2026 09:00',
        },
        staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });

    assert.match(html, /aria-checked="true"[^>]*id="status_alergi-tidak_ada"/);
    assert.doesNotMatch(html, /id="riwayat_alergi"/);
});

test('nurse queue labels saved draft as in progress rather than completed screening', async () => {
    const visit = { id: 1, number: 'K-001', date: '29/10/2026', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', hasScreening: true, status: 'screening', screeningState: 'Dalam proses', screeningUrl: '/pelayanan/screening/1', actionUrl: '/pelayanan/screening/1', actionLabel: 'Lanjutkan pengkajian', printUrl: null };
    const html = await renderPage('pelayanan/screening/index', {
        filters: { search: '', tanggal: '2026-10-29', poliklinikId: 1 }, clinics: [], canSelectClinic: false,
        todayVisits: pageOf([visit]), visits: pageOf([visit]),
    });
    assert.match(html, /Pengkajian awal berlangsung/);
    assert.match(html, /Lanjutkan pengkajian/);
    assert.doesNotMatch(html, />Selesai<\/span>/);
    assert.match(html, /Menunggu pengkajian hari ini/);
    assert.match(html, /Daftar kunjungan pasien/);
    assert.doesNotMatch(html, /Pengkajian saya/);
    assert.match(html, /id="screening-queue-search"/);
    assert.match(html, /id="screening-queue-date"/);
    assert.equal((html.match(/aria-label="Lanjutkan pengkajian"/g) ?? []).length, 2);
});

test('screening queue reflects a started doctor examination', async () => {
    const visit = { id: 1, number: 'K-EXAM', date: '29/10/2026', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', hasScreening: true, status: 'pemeriksaan', examinationStarted: true, screeningState: 'Terkirim', screeningUrl: '/pelayanan/screening/1', actionUrl: '/pelayanan/pasien/1/rekam-medis', actionLabel: 'Lihat RME', printUrl: null };
    const html = await renderPage('pelayanan/screening/index', {
        filters: { search: '', tanggal: '', poliklinikId: 1 }, clinics: [], canSelectClinic: false,
        todayVisits: pageOf([]), visits: pageOf([visit]),
    });
    assert.equal((html.match(/Sedang diperiksa/g) ?? []).length, 1);
});

test('clinic visit tables show the appropriate nurse action and consistent controls', async () => {
    const visit = { id: 1, number: 'K-001', date: '22/10/2026', estimatedArrivalTime: '09:00', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', doctor: 'Dokter Uji', status: 'screening', actionUrl: '/pelayanan/screening/1', actionLabel: 'Lanjutkan pengkajian', ticketUrl: null, editUrl: null, cancelUrl: null };
    const html = await renderPage('pendaftaran/kunjungan-per-poli', {
        filters: { poliklinikId: 1, tanggal: '', status: '' }, clinics: [{ id: 1, name: 'Poli Umum' }],
        stats: { total: 1, waiting: 0, screening: 1, examination: 0 },
        access: { manageVisits: false, monitorClinicalFlow: true, selectClinic: false },
        visits: pageOf([visit]), recentVisits: pageOf([visit]),
    });
    assert.match(html, /Kunjungan poli/);
    assert.match(html, /Daftar kunjungan pasien/);
    assert.equal((html.match(/aria-label="Lanjutkan pengkajian"/g) ?? []).length, 2);
    assert.doesNotMatch(html, />Lanjutkan pengkajian<\/a>/);
    assert.equal((html.match(/href="\/pelayanan\/screening\/1"/g) ?? []).length, 2);
    assert.equal((html.match(/<th[^>]*>No\. kunjungan<\/th><th[^>]*>Tanggal<\/th>/g) ?? []).length, 2);
    assert.doesNotMatch(html, /Perkiraan kedatangan/);
    assert.doesNotMatch(html, />Edit<\/a>|>Batalkan<\/button>|>Cetak<\/a>/);
    const reservationHtml = await renderPage('pendaftaran/kunjungan-per-poli', {
        filters: { poliklinikId: 1, tanggal: '', status: '' }, clinics: [{ id: 1, name: 'Poli Umum' }],
        stats: { total: 1, waiting: 0, screening: 1, examination: 0 },
        access: { manageVisits: false, monitorClinicalFlow: true, selectClinic: false },
        visits: pageOf([visit]), recentVisits: pageOf([visit]),
        reservations: pageOf([{ ...visit, id: 2, date: '23/10/2026', status: 'menunggu', isReservation: true }]),
    });
    assert.equal((reservationHtml.match(/Perkiraan kedatangan/g) ?? []).length, 1);
    assert.match(reservationHtml, /09:00/);
});

test('nursing procedures show today and all visits with pending and completed actions', async () => {
    const pending = { id: 1, number: 'K-001', patient: 'Pasien Hari Ini', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', doctor: 'Dokter Uji', date: '28/10/2026', status: 'tindakan', treatmentStarted: false, pendingCount: 1, completedCount: 0, url: '/pelayanan/tindakan-perawat/1' };
    const completed = { ...pending, id: 2, number: 'K-002', patient: 'Pasien Sebelumnya', date: '27/10/2026', status: 'selesai', treatmentStarted: true, pendingCount: 0, completedCount: 1, url: '/pelayanan/tindakan-perawat/2' };
    const html = await renderPage('pelayanan/tindakan/index', {
        auth: { user: { role: 'perawat' } },
        stats: { todayTotal: 1, todayPending: 1, todayCompleted: 0, allPending: 1 },
        filters: { search: '', tanggal: '', status: '' }, todayVisits: pageOf([pending]), visits: pageOf([pending, completed]),
    });
    assert.match(html, /Kunjungan poli hari ini/);
    assert.match(html, /Menunggu tindakan hari ini/);
    assert.match(html, /href="\/perawat\/laporan-tindakan"[^>]*>[\s\S]*?Laporan tindakan/);
    assert.match(html, /Tindakan tertunda/);
    assert.match(html, /Daftar kunjungan pasien/);
    assert.match(html, /Pasien Sebelumnya/);
    assert.match(html, /aria-label="Lihat pelaksanaan"/);
    assert.equal((html.match(/aria-label="Mulai tindakan"/g) ?? []).length, 2);
    assert.equal((html.match(/Menunggu tindakan<\/span>/g) ?? []).length, 2);
    assert.match(html, /href="\/pelayanan\/tindakan-perawat\/1#pelaksanaan-tindakan"/);
    assert.match(html, /id="nursing-action-status"/);
    assert.match(html, />Tertunda<\/span>/);
    assert.equal((html.match(/>0(?:<!-- -->)? selesai<\/p>/g) ?? []).length, 2);
    assert.match(html, />1(?:<!-- -->)? selesai<\/p>/);
    assert.doesNotMatch(html, /Total (?:<!-- -->)?1|Belum dimulai<\/p>/);
    assert.match(html, />Selesai<\/span>/);
});

test('nursing procedure report has filter actions and prints the complete filtered result', async () => {
    const common = {
        title: 'Laporan tindakan perawat', clinicName: 'Poli Umum',
        filters: { dari: '2026-10-01', sampai: '2026-10-29', search: 'Pasien Uji', status: 'completed' },
        stats: { total: 1, visits: 1, pending: 0, completed: 1 },
        procedures: pageOf([{ id: 1, date: '29/10/2026', visitNumber: 'K-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', doctor: 'Dokter Uji', name: 'Perawatan luka', code: '93.57', quantity: 1, tooth: null, instructions: 'Ikuti instruksi dokter', status: 'completed', result: 'Pasien nyaman setelah tindakan', performedBy: 'Perawat Uji', performedAt: '29/10/2026 09:00', visitUrl: '/pelayanan/tindakan-perawat/1' }]),
        exportUrl: '/perawat/laporan-tindakan/export?status=completed', printUrl: '/perawat/laporan-tindakan/cetak?status=completed', printMode: false,
    };
    const report = await renderPage('pelayanan/tindakan/report', common);
    assert.match(report, /Laporan tindakan perawat/);
    assert.match(report, /Periode tanggal kunjungan/);
    assert.doesNotMatch(report, /Cetak laporan/);
    assert.match(report, /Ekspor Excel/);
    assert.match(report, /Pasien nyaman setelah tindakan/);

    const print = await renderPage('pelayanan/tindakan/report', { ...common, printMode: true, printUrl: null, exportUrl: null, procedures: { data: common.procedures.data, total: 1 } });
    assert.match(print, /Kembali ke laporan tindakan/);
    assert.match(print, /Cetak laporan/);
    assert.match(print, /Pasien nyaman setelah tindakan/);
    assert.doesNotMatch(print, /Terapkan filter|Ekspor Excel/);
});

test('started examination appears in nurse treatment queue without an actionable link', async () => {
    const examining = { id: 3, number: 'K-EXAM', patient: 'Pasien Diperiksa', medicalRecordNumber: 'RM-003', clinic: 'Poli Gigi', doctor: 'Dokter Uji', date: '29/10/2026', status: 'pemeriksaan', examinationStarted: true, treatmentStarted: false, pendingCount: 0, completedCount: 0, url: null };
    const html = await renderPage('pelayanan/tindakan/index', {
        stats: { todayTotal: 1, todayPending: 0, todayCompleted: 0, allPending: 0 },
        filters: { search: '', tanggal: '', status: '' }, todayVisits: pageOf([]), visits: pageOf([examining]),
    });
    assert.match(html, /Menunggu instruksi dokter/);
    assert.match(html, /Sedang diperiksa/);
    for (const label of ['Lihat pelaksanaan', 'Mulai tindakan']) {
        assert.match(html.match(new RegExp('<button[^>]*aria-label="' + label + '"[^>]*>'))?.[0] ?? '', /disabled=""/);
    }
    assert.doesNotMatch(html, /href="\/pelayanan\/tindakan-perawat\/3"/);
});

test('nurse sees an ongoing treatment while other roles see the pending handoff', async () => {
    const visit = { id: 1, number: 'K-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', doctor: 'Dokter Uji', date: '29/10/2026', status: 'tindakan', examinationStarted: false, treatmentStarted: true, pendingCount: 1, completedCount: 0, url: '/pelayanan/tindakan-perawat/1' };
    const nurse = await renderPage('pelayanan/tindakan/index', { stats: { todayTotal: 1, todayPending: 1, todayCompleted: 0, allPending: 1 }, filters: { search: '', tanggal: '', status: '' }, todayVisits: pageOf([visit]), visits: pageOf([visit]) });
    assert.equal((nurse.match(/Tindakan berlangsung<\/span>/g) ?? []).length, 2);
    assert.doesNotMatch(nurse, /Ke perawat \(tindakan\)/);
    const registration = await renderPage('pendaftaran/kunjungan-per-poli', { filters: { poliklinikId: 1, tanggal: '', status: '' }, clinics: [{ id: 1, name: 'Poli Umum' }], stats: { total: 1, waiting: 0, screening: 0, examination: 0 }, access: { manageVisits: false, monitorClinicalFlow: true, selectClinic: false }, visits: pageOf([visit]), recentVisits: pageOf([visit]) });
    assert.equal((registration.match(/Menunggu tindakan perawat<\/span>/g) ?? []).length, 2);
});

test('screening report keeps the assessment summary out of the compact table', async () => {
    const html = await renderPage('pelayanan/screening/history', {
        filters: { search: '', tanggal: '', poliklinikId: '' }, canSelectClinic: false, clinics: [], screenings: pageOf([{ id: 1, date: '29/10/2026', visitNumber: 'K-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', staff: 'Perawat Uji', triage: 'hijau', priority: 'normal', visitUrl: '/pelayanan/kunjungan/1', printUrl: '/pelayanan/screening/1/cetak', editUrl: '/pelayanan/screening/1', isDraft: false }]),
        isReport: true, serviceName: 'Poli Umum', exportUrl: null,
    });
    assert.match(html, /Laporan pengkajian/);
    assert.doesNotMatch(html, /Ringkasan pengkajian/);
    assert.match(html, /Pasien Uji/);
    assert.match(html, /Cetak pengkajian/);
    assert.match(html, /aria-label="Perbarui pengkajian"/);
});

test('dashboard queues clarify each workflow and center headers, cells, and status badges', async () => {
    const visit = { id: 1, number: 'K-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', actionUrl: '/pelayanan/kunjungan/1', actionLabel: 'Buka', triage: 'hijau', priority: 'normal' };
    const followUp = { upcoming: 0, overdue: 0, href: '/pelayanan/kunjungan' };
    for (const [page, props, expected, destination] of [
        ['perawat/dashboard', { stats: { total_kunjungan: 1, total_kunjungan_hari_ini: 1, menunggu_ttv: 1, menunggu_ttv_hari_ini: 1, siap_dokter: 0, siap_dokter_hari_ini: 0, triase_darurat: 0 }, visits: pageOf([{ ...visit, status: 'menunggu', actionType: 'screening' }]) }, 'Menunggu pengkajian awal', '/pelayanan/screening'],
        ['dokter/dashboard', { stats: { visitsToday: 1, totalVisits: 2, waitingExaminations: 1, completedToday: 0 }, schedule: [], recentVisits: pageOf([{ ...visit, status: 'pemeriksaan', actionType: 'examination' }]) }, 'Menunggu pemeriksaan', '/pelayanan/pemeriksaan'],
        ['farmasi/dashboard', { stats: { waitingVisits: 0, processingVisits: 1, completedToday: 0, lowStockMedicines: 0, totalPharmacyVisits: 2, externalToday: 0 }, recentVisits: pageOf([{ ...visit, status: 'diproses', actionType: 'pharmacy' }]) }, 'Penyiapan obat berlangsung', '/pelayanan/farmasi'],
    ]) {
        const html = await renderPage(page, { ...props, followUp });
        assert.ok(html.includes(`href="${destination}"`), `${page} summary card should link to its related menu`);
        if (page === 'perawat/dashboard') {
            assert.doesNotMatch(html, /hari ini: 0/);
        }
        const table = html.match(/<table\b[\s\S]*?<\/table>/)?.[0];
        assert.ok(table, page);
        assert.ok(table.includes(expected), page);
        assert.match(table, /flex flex-col items-center/);
        assertIconActions(table, page === 'perawat/dashboard' ? 4 : 1);
        if (page === 'perawat/dashboard') {
            assert.match(table, /aria-label="Tindakan perawat"[^>]*disabled/);
        }
        for (const cell of table.match(/<(?:th|td)\b[^>]*>/g) ?? []) {
            assert.match(cell, /text-center/);
            assert.doesNotMatch(cell, /text-left|text-right/);
        }
        assert.doesNotMatch(table, />diproses<|>Menunggu</);
    }
});

test('doctor activity reports explain the selected report and expose only the matching visit actions', async () => {
    for (const [type, title, row] of [
        ['tindakan', 'Laporan tindakan', { name: 'Perawatan luka', quantity: 1, executionRole: 'dokter' }],
        ['obat', 'Laporan obat', { name: 'Paracetamol', quantity: 6, instruction: '3 kali sehari', external: false }],
    ]) {
        const html = await renderPage('dokter/reports', {
            type, filters: { dari: '', sampai: '', search: '' }, stats: { total: 1, secondary: 0, tertiary: 1, related: 1 },
            exportUrl: `/dokter/laporan/${type}/export`,
            rows: pageOf([{ date: '30/10/2026', number: 'KNJ-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', detailUrl: '/pelayanan/pemeriksaan/1', letterUrl: '/persuratan/terbitkan/1', ...row }]),
        });
        assert.match(html, new RegExp(title, 'i'));
        assert.match(html, /Ekspor Excel/);
        assert.match(html, /Lihat pemeriksaan KNJ-001/);
        assert.match(html, /Terbitkan surat untuk Pasien Uji/);
        assert.match(html, /Pasien Uji/);
    }
});

test('doctor treatment monitoring shows operational filters, compact statuses and examination actions', async () => {
    const html = await renderPage('dokter/treatments', {
        filters: { dari: '', sampai: '', search: '', status: 'all' },
        stats: { total: 1, visits: 1, pending: 0, completed: 1 },
        actions: pageOf([{ id: 1, date: '30/10/2026', number: 'KNJ-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', name: 'Perawatan luka', code: '86.22', quantity: 1, executionRole: 'dokter', status: 'completed', statusLabel: 'Selesai', performedBy: 'Dokter Uji', performedAt: '30/10/2026 10:00', detailUrl: '/pelayanan/pemeriksaan/1' }]),
    });
    assert.match(html, /Pantau tindakan dari pemeriksaan Anda/);
    assert.match(html, /Status tindakan/);
    assert.match(html, /Selesai/);
    assert.match(html, /Buka pemeriksaan KNJ-001/);
});

test('dashboard summaries and day bars navigate to their related menus', async () => {
    const globalDashboard = await renderPage('dashboard/index', {
        stats: { visitsToday: 3, visitsThisMonth: 18, waitingToday: 2, completedToday: 0, controlsConfirmed: 1, controlsPending: 2, asnVisits: 10, referralsThisMonth: 1, stockAlerts: 2 },
        isAdmin: true,
        visitStatuses: { menunggu: 1, screening: 1, pemeriksaan: 1, farmasi: 0, selesai: 0, batal: 0 },
        visitsByDay: [{ tanggal: '2026-10-21', jumlah: 2, poli: { umum: 2 } }, { tanggal: '2026-10-22', jumlah: 3, poli: { umum: 1, gigi: 2 } }],
        canRegister: true,
        followUp: { upcoming: 0, overdue: 0, href: '/laporan/kunjungan' },
    });
    assert.match(globalDashboard, /aria-label="Indikator admin" class="[^"]*lg:grid-cols-3/);
    assert.match(globalDashboard, /kelompok=kepesertaan/);
    assert.match(globalDashboard, /1 dikonfirmasi · 2 belum konfirmasi/);
    assert.match(globalDashboard, /Poli Umum 1, Poli Gigi 2/);
    assert.match(globalDashboard, /href="\/laporan\/stok\?perhatian=1"/);
    assert.ok(globalDashboard.includes('href="/pelayanan/antrian?tanggal=2026-10-22"'));
    assert.ok(globalDashboard.includes('href="/laporan/kunjungan?dari=2026-10-21&amp;sampai=2026-10-21"'));

    assert.match(globalDashboard, /Akses cepat/);
    assert.match(globalDashboard, /href="\/users"/);
    assert.match(globalDashboard, /href="\/admin\/log-aktivitas"/);
    const quickAccess = globalDashboard.slice(globalDashboard.indexOf('Akses cepat'));
    assert.equal((quickAccess.match(/<a /g) ?? []).length, 8);
    assert.doesNotMatch(globalDashboard, /Buat kunjungan|href="\/pendaftaran\/pendaftaran-baru"/);
    assert.doesNotMatch(globalDashboard, /aria-label="[^"]+: 0\. Lihat daftar terkait"/);

    const registrationDashboard = await renderPage('pendaftaran/dashboard', {
        today: '2026-10-22',
        stats: { visitsToday: 3, totalVisits: 18, waitingScreening: 1, inProgress: 1 },
        followUp: { upcoming: 0, overdue: 0, href: '/pendaftaran/laporan-kunjungan' },
    });
    assert.ok(registrationDashboard.includes('href="/pendaftaran/kunjungan-per-poli?tanggal=2026-10-22"'));
    assert.ok(registrationDashboard.includes('href="/pendaftaran/kunjungan-per-poli"'));
    assert.ok(registrationDashboard.includes('href="/pendaftaran/database-pasien"'));
    assert.match(registrationDashboard, />Pasien<\/span>/);
    assert.match(registrationDashboard, /Total kunjungan/);
    assert.doesNotMatch(registrationDashboard, /(?:semua|seluruh) poli/i);
    const registrationStats = registrationDashboard.split('aria-label="Statistik pendaftaran"')[1];
    assert.ok(registrationStats.indexOf('Total kunjungan') < registrationStats.indexOf('Kunjungan hari ini'));
    const quickAccessPosition = registrationDashboard.indexOf('Akses cepat');
    assert.ok(quickAccessPosition > registrationDashboard.indexOf('aria-label="Statistik pendaftaran"'));
    assert.ok(quickAccessPosition > registrationDashboard.indexOf('Tindak lanjut'));
    assert.ok(quickAccessPosition < registrationDashboard.indexOf('Jadwal praktik hari ini'));
    assert.ok(quickAccessPosition < registrationDashboard.indexOf('Kunjungan hari ini', quickAccessPosition));

    const nurseDashboard = await renderPage('perawat/dashboard', {
        clinicName: 'Poli Gigi',
        signatureWitnessQueue: [
            { id: 'signed', patient: 'Pasien Uji', visitNumber: 'KNJ-01', procedure: 'Tindakan A', signed: true, url: '/sesi/signed' },
            { id: 'waiting', patient: 'Pasien Uji', visitNumber: 'KNJ-02', procedure: 'Tindakan B', signed: false, url: '/sesi/waiting' },
        ],
        stats: { total_kunjungan: 18, total_kunjungan_hari_ini: 3, menunggu_ttv: 1, menunggu_ttv_hari_ini: 1, siap_dokter: 1, siap_dokter_hari_ini: 1, triase_darurat: 0, menunggu_tindakan: 0 },
        schedules: [{ id: 2, doctorId: 7, clinic: 'Poli Gigi', doctor: 'Dokter Gigi Uji', start: '08:00', end: '12:00' }],
        visits: pageOf([]),
        followUp: { upcoming: 0, overdue: 0, href: '/pelayanan/screening' },
    });
    const nurseStats = nurseDashboard.split('aria-label="Statistik keperawatan"')[1];
    assert.match(nurseDashboard, /id="saksi-persetujuan"[\s\S]*?Menunggu saksi[\s\S]*?href="\/sesi\/signed"[^>]*>Konfirmasi saksi[\s\S]*?Menunggu pasien[\s\S]*?href="\/sesi\/waiting"[^>]*>Lihat sesi/);
    assert.ok(nurseStats.indexOf('Total kunjungan') < nurseStats.indexOf('Pengkajian awal'));
    assert.ok(nurseDashboard.indexOf('Jadwal praktik hari ini') < nurseDashboard.indexOf('Tindakan perawat'));
    assert.match(nurseDashboard, /Dokter Gigi Uji/);
    assert.match(nurseDashboard, /08:00[\s\S]*?–[\s\S]*?12:00/);
    assert.match(nurseDashboard, /aria-label="Jadwal praktik hari ini di Poli Gigi\. Lihat jadwal"/);
    assert.match(nurseDashboard, /flex min-h-32 items-center justify-between gap-4 p-5 sm:p-6/);
    for (const [href, label] of [
        ['/pelayanan/screening', 'Pengkajian awal'],
        ['/pelayanan/tindakan-perawat', 'Tindakan perawat'],
        ['/pendaftaran/kunjungan-per-poli', 'Kunjungan poli'],
        ['/pelayanan/pasien', 'Data pasien'],
    ]) {
        assert.match(nurseDashboard, new RegExp(`href="${href}"[\\s\\S]*?${label}`));
    }
    assert.equal((nurseDashboard.match(/lucide-arrow-right/g) ?? []).length, 4);
    assert.doesNotMatch(nurseDashboard, /Laporan tindakan/);
    assert.doesNotMatch(nurseDashboard, /Lihat antrean pengkajian/);
    assert.match(nurseDashboard, /<th[^>]*>Aksi<\/th>/);

    const activeTreatment = await renderPage('perawat/dashboard', {
        clinicName: 'Poli Gigi', schedules: [], followUp: { upcoming: 0, overdue: 0, href: '/pelayanan/screening' },
        stats: { total_kunjungan: 1, total_kunjungan_hari_ini: 1, menunggu_ttv: 0, menunggu_ttv_hari_ini: 0, siap_dokter: 0, siap_dokter_hari_ini: 0, triase_darurat: 0, menunggu_tindakan: 1 },
        visits: pageOf([{ id: 1, number: 'K-001', patient: 'Pasien Tindakan', medicalRecordNumber: 'RM-001', clinic: 'Poli Gigi', status: 'tindakan', treatmentStarted: true, actionType: 'procedure', actionLabel: 'Lanjutkan tindakan', actionUrl: '/pelayanan/tindakan-perawat/1#pelaksanaan-tindakan' }]),
    });
    const activeTreatmentTable = activeTreatment.match(/<table\b[\s\S]*?<\/table>/)?.[0];
    assert.match(activeTreatmentTable, /Tindakan berlangsung/);
    assert.match(activeTreatmentTable, /Belum ditentukan/);
    assert.match(activeTreatmentTable, /aria-label="Lanjutkan tindakan"[^>]*href="\/pelayanan\/tindakan-perawat\/1#pelaksanaan-tindakan"/);
    assertIconActions(activeTreatmentTable, 4);
    assert.match(activeTreatmentTable, /aria-label="Pengkajian awal"[^>]*disabled/);
});

test('registration visit editor returns to its visit detail with the shared back button style', async () => {
    const html = await renderPage('pendaftaran/edit-kunjungan', {
        visit: { id: 42, patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-42', gender: 'P', age: 30 }, clinicId: '1', doctorId: '2', date: '2026-10-22', notes: null },
        clinics: [{ id: 1, name: 'Poli Umum', type: 'umum' }], today: '2026-10-22', doctorsUrl: '/pendaftaran/dokter/terjadwal',
        updateUrl: '/pendaftaran/kunjungan/42', backUrl: '/pendaftaran/kunjungan/42',
    });

    assert.equal((html.match(/href="\/pendaftaran\/kunjungan\/42"/g) ?? []).length, 2);
    assert.match(html, /Kembali<\/a>/);
    assert.match(html, /Batalkan<\/a>/);
    assert.doesNotMatch(html, /Kembali ke laporan kunjungan/);
});

test('shared waiting and completed codes retain their visit and pharmacy meanings', async () => {
    const { StatusBadge } = await server.ssrLoadModule('/resources/js/components/dashboard/status-badge.tsx');
    for (const [context, status, label] of [
        ['visit', 'menunggu', 'Menunggu pengkajian awal'],
        ['visit', 'screening', 'Pengkajian awal berlangsung'],
        ['visit', 'farmasi', 'Pelayanan farmasi'],
        ['visit', 'selesai', 'Kunjungan selesai'],
        ['pharmacy', 'menunggu', 'Menunggu penyiapan obat'],
        ['pharmacy', 'farmasi', 'Menunggu penyiapan obat'],
        ['pharmacy', 'selesai', 'Penyerahan obat selesai'],
    ]) {
        const html = renderToString(createElement(StatusBadge, { context, status }));
        assert.ok(html.includes(`>${label}</span>`), `${context}: ${status}`);
        assert.match(html, /border-neutral-300 bg-transparent[^\"]*text-neutral-700/, `${context}: ${status} uses a neutral outline status style`);
        assert.doesNotMatch(html, /bg-(?:blue|violet|orange|emerald)-50/, `${context}: ${status} avoids decorative colors`);
    }
    const cancelled = renderToString(createElement(StatusBadge, { status: 'batal' }));
    assert.match(cancelled, /border-red-200 text-red-700/, 'cancellation remains a clear warning');
    const reservation = renderToString(createElement(StatusBadge, { status: 'menunggu', reservation: true }));
    assert.match(reservation, />Reservasi</);
    assert.doesNotMatch(reservation, /Menunggu pengkajian awal/);
});

test('pharmacy detail shows saved processing status instead of treating it as waiting', async () => {
    const html = await renderPage('pelayanan/farmasi/show', {
        appName: 'Klinik Uji', today: '2026-10-20',
        visit: {
            id: 1, number: 'K-001', status: 'farmasi', prescriptionNumber: 'R-001', doctor: 'Dokter Uji',
            patient: { id: 1, name: 'Pasien Uji', defaultRecipient: { name: 'Pasien Uji', relationship: 'Pasien sendiri' }, medicalRecordNumber: 'RM-001', allergies: null, screeningAllergies: null, examinationAllergies: null },
            pharmacy: { status: 'diproses', notes: null, items: [] }, prescriptionItems: [], allocations: [],
        },
    });
    assert.match(html, />Penyiapan obat berlangsung</);
    assert.match(html, /id="pharmacy-recipient"[^>]*value="Pasien Uji"/);
    assert.match(html, /id="pharmacy-recipient-relationship"[^>]*value="Pasien sendiri"/);
    assert.match(html, /Simpan rencana &amp; telaah resep/);
    assert.doesNotMatch(html, />Menunggu penyiapan obat<|>Penyerahan obat selesai</);
});

test('pharmacy item actions enable external prescription only when usable stock is zero', async () => {
    const item = { id: 1, medicineId: 4, name: 'Obat Uji', type: 'jadi', requestedQuantity: 2, dispensedQuantity: 0, unit: 'tablet', instructions: '1 x 1', external: false, externalByPharmacy: false, externalActionUrl: '/pelayanan/farmasi/1/resep-luar/1', externalPrintUrl: '/farmasi/resep-luar/1/cetak', reserved: false, stock: 0, stockUnit: 'tablet' };
    const visit = { id: 1, number: 'KNJ-1', status: 'farmasi', examinationSigned: true, prescriptionNumber: 'RSP-1', doctor: 'Dokter Uji', patient: { id: 1, name: 'Pasien Uji', defaultRecipient: { name: 'Pasien Uji', relationship: 'Pasien sendiri' }, medicalRecordNumber: 'RM-1', allergies: null, screeningAllergies: null, examinationAllergies: null }, pharmacy: null, prescriptionItems: [item], allocations: [] };
    const empty = await renderPage('pelayanan/farmasi/show', { visit, today: '2026-10-31', appName: 'Klinik Uji' });
    assert.match(empty, /<th[^>]*>Aksi<\/th>/);
    assert.match(empty.match(/<button[^>]*aria-label="Catat resep luar"[^>]*>/)?.[0] ?? '', /aria-label="Catat resep luar"/);
    assert.doesNotMatch(empty.match(/<button[^>]*aria-label="Catat resep luar"[^>]*>/)?.[0] ?? '', /\sdisabled(?:=|\s|>)/);
    const stocked = await renderPage('pelayanan/farmasi/show', { visit: { ...visit, prescriptionItems: [{ ...item, stock: 4 }] }, today: '2026-10-31', appName: 'Klinik Uji' });
    assert.match(stocked.match(/<button[^>]*aria-label="Catat resep luar"[^>]*>/)?.[0] ?? '', /\sdisabled(?:=|\s|>)/);
});

test('completed dispensing displays the historical quantity independently of current stock', async () => {
    const html = await renderPage('pelayanan/farmasi/show', {
        appName: 'Klinik Uji', today: '2026-10-31',
        visit: {
            id: 1, number: 'KNJ-1', status: 'selesai', prescriptionNumber: 'RSP-1', doctor: 'Dokter Uji',
            patient: { id: 1, name: 'Pasien Uji', defaultRecipient: { name: 'Pasien Uji', relationship: 'Pasien sendiri' }, medicalRecordNumber: 'RM-1', allergies: null, screeningAllergies: null, examinationAllergies: null },
            pharmacy: { status: 'selesai', notes: 'Sisa resep dikonfirmasi', items: [] },
            prescriptionItems: [{ id: 1, medicineId: 4, name: 'Obat Uji', type: 'jadi', requestedQuantity: 3, dispensedQuantity: 2, unit: 'tablet', instructions: 'Aturan pakai tercatat', external: false, stock: 0, stockUnit: 'tablet' }],
            allocations: [],
        },
    });
    assert.match(html, /Rincian penyerahan resep/);
    assert.match(html, />2\s*(?:<!-- -->\s*)*tablet</);
    assert.match(html, /Aturan pakai tercatat/);
    assert.match(html, /Sisa resep dikonfirmasi/);
    assert.doesNotMatch(html, /<input\b|Stok layak pakai|Jumlah melebihi resep|Simpan draf|Catat resep luar/);
    const labelAction = html.match(/<button[^>]*aria-label="Cetak etiket"[^>]*>/)?.[0];
    assert.ok(labelAction);
    assert.doesNotMatch(labelAction, /\sdisabled(?:=|\s|>)/);
});

test('pharmacy direct request captures medicine and safe-use instructions for doctor verification', async () => {
    const html = await renderPage('farmasi/pemberian-obat/form', {
        initialPatient: { id: 1, name: 'Pasien Uji', medicalRecordNumber: 'RM-001', allergies: 'Alergi penisilin' },
        medicines: [{ id: 1, name: 'Parasetamol', unit: 'tablet', stock: 10 }],
        doctors: [{ id: 2, name: 'dr. Uji' }],
    });
    assert.match(html, /Permintaan obat langsung/);
    assert.match(html, /Kembali ke obat langsung/);
    assert.match(html, /Dokter tujuan/);
    assert.match(html, /Catatan atau keluhan untuk dokter/);
    assert.match(html, /Kirim permintaan verifikasi/);
    assert.doesNotMatch(html, /Catatan konseling dan pemahaman penerima|Catat dan serahkan obat/);
    assert.match(html, /Pasien Terdaftar/);
    assert.match(html, /Dari Kepesertaan/);
    assert.match(html, /role="tablist"/);
    assert.match(html, /Obat dan aturan pakai/);
});

test('pharmacy operational pages show today before the full history', async () => {
    const direct = await renderPage('farmasi/pemberian-obat/index', {
        stats: { ready: 1, waiting: 1, todayDispensed: 1, allDispensed: 2 },
        filters: { search: '', status: '', dari: '', sampai: '' }, canManageDirectMedicine: true,
        readyRecords: pageOf([{ id: 1, number: 'FMD-1', date: '31/10/2026 10:00', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', medicine: 'Parasetamol', quantity: 2, unit: 'tablet', instruction: '3 x 1 tablet', pharmacist: 'Petugas', status: 'siap_diserahkan', source: 'Rekomendasi dokter', doctor: 'dr. Uji', adjustedFrom: null, rejectionReason: null, printUrl: null, handoverUrl: '/farmasi/pemberian-obat/1/serahkan', cancelUrl: null }]),
        waitingRecords: pageOf([]), historyRecords: pageOf([]),
    });
    assert.ok(direct.indexOf('Siap diserahkan') < direct.indexOf('Menunggu verifikasi dokter'));
    assert.ok(direct.indexOf('Menunggu verifikasi dokter') < direct.indexOf('Riwayat obat langsung'));
    assert.match(direct, /href="\/farmasi\/pemberian-obat\/baru"/);
    assert.match(direct, /href="\/farmasi\/pemberian-obat\/1\/serahkan"/);

    const doctorIndex = await renderPage('dokter/obat-langsung/index', {
        stats: { waiting: 1, ready: 1, dispensedToday: 0, myRecommendations: 1 },
        filters: { search: '', status: '', dari: '', sampai: '' },
        pendingRequests: pageOf([{ id: 1, number: 'FMD-2', status: 'menunggu_verifikasi', date: '31/10/2026 10:00', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', allergies: null, medicine: 'Parasetamol', quantity: 2, unit: 'tablet', instruction: '3 x 1', stock: 10, pharmacistNotes: 'Demam', doctor: null, source: 'Permintaan apoteker', adjustedFrom: null, rejectionReason: null, verifyUrl: '/dokter/obat-langsung/1/verifikasi', cancelUrl: null, printUrl: null }]),
        records: pageOf([]),
    });
    assert.match(doctorIndex, /Perlu verifikasi/);
    assert.match(doctorIndex, /Riwayat obat langsung/);
    assert.match(doctorIndex, /Filter/);
    assert.match(doctorIndex, /href="\/dokter\/obat-langsung\/baru"/);

    const doctorForm = await renderPage('dokter/obat-langsung/form', {
        selectedPatientId: 1,
        initialPatient: { id: 1, name: 'Pasien Uji', medicalRecordNumber: 'RM-001', allergies: null },
        medicines: [{ id: 1, name: 'Parasetamol', unit: 'tablet', stock: 10 }],
    });
    assert.match(doctorForm, /Rekomendasi obat langsung/);
    assert.match(doctorForm, /Kembali ke obat langsung/);
    assert.match(doctorForm, /Pasien Terdaftar/);
    assert.match(doctorForm, /Dari Kepesertaan/);

    const doctorReport = await renderPage('dokter/obat-langsung/laporan', {
        filters: { dari: '', sampai: '', search: '', status: '' },
        stats: { total: 1, dispensed: 1, patients: 1, items: 1 },
        rows: pageOf([{ id: 1, date: '31/10/2026 10:30', number: 'FMD-20261031-DOC1', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', medicine: 'Parasetamol', quantity: 2, unit: 'tablet', instruction: '3 x 1', source: 'Rekomendasi dokter', status: 'diserahkan', pharmacist: 'apt. Uji', printUrl: '/dokter/obat-langsung/1/cetak?asal=laporan' }]),
        exportUrl: '/dokter/laporan/obat-langsung/export',
    });
    assert.match(doctorReport, /Laporan obat langsung/);
    assert.match(doctorReport, /Ekspor Excel/);
    assert.match(doctorReport, /Filter/);
    assert.match(doctorReport, /Rekomendasi dokter/);
    assert.match(doctorReport, /Diserahkan/);

    const handoverForm = await renderPage('farmasi/pemberian-obat/serahkan', {
        record: { id: 1, number: 'FMD-3', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', allergies: null, medicine: 'Parasetamol', quantity: 2, unit: 'tablet', instruction: '3 x 1', source: 'Rekomendasi dokter', doctor: 'dr. Uji', verifiedAt: '31/10/2026 10:15', doctorClinicalChecked: true, doctorCounselingGiven: true, doctorNotes: null, adjustedFrom: null },
    });
    assert.match(handoverForm, /Siapkan &amp; serahkan obat langsung/);
    assert.match(handoverForm, /Kembali ke obat langsung/);
    assert.match(handoverForm, /Konfirmasi penyerahan &amp; potong stok/);
    assert.equal((handoverForm.match(/type="checkbox"/g) ?? []).length, 1);
    assert.match(handoverForm, /Catatan tambahan/);

    const aggregateReport = await renderPage('laporan/obat-langsung-agregat', {
        filters: { from: '2026-10-01', to: '2026-10-31', clinic: '' },
        canChooseClinic: true,
        statuses: [{ clinicId: 1, clinic: 'Poli Umum', clinicType: 'umum', source: 'farmasi', status: 'diserahkan', total: 3 }],
        medicines: [{ clinicId: 1, clinic: 'Poli Umum', clinicType: 'umum', medicineId: 1, medicineCode: 'OB-01', medicine: 'Parasetamol', unit: 'tablet', quantity: 6, total: 3 }],
        exportUrl: '/admin/laporan/obat-langsung/export',
    });
    assert.match(aggregateReport, /Laporan obat langsung/);
    assert.match(aggregateReport, /Permintaan apoteker/);
    assert.match(aggregateReport, /Diserahkan/);

    const handover = await renderPage('pelayanan/farmasi/index', {
        stats: { today: 1, waiting: 1, processing: 0, completed: 0 }, date: '', search: '',
        todayVisits: pageOf([{ id: 1, date: '31/10/2026', prescriptionNumber: 'R-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', doctor: 'Dokter Uji', itemCount: 1, pharmacyStatus: 'menunggu' }]),
        visits: pageOf([]),
    });
    assert.ok(handover.indexOf('Menunggu penyerahan hari ini') < handover.indexOf('Semua penyerahan obat'));
    assert.match(handover, /href="\/pelayanan\/farmasi\/1"/);
});

test('pharmacy report shows an exportable, centered direct-dispensing ledger', async () => {
    const html = await renderPage('farmasi/laporan', {
        filters: { dari: '', sampai: '', search: '' }, stats: { total: 1, patients: 1, items: 2 },
        rows: pageOf([{ date: '31/10/2026 10:00', number: 'FMD-20261031-ABC123', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', medicine: 'Parasetamol', quantity: 2, unit: 'tablet', instruction: '1 tablet bila perlu', pharmacist: 'Petugas Farmasi', source: 'Permintaan apoteker', doctor: 'dr. Uji', printUrl: '/farmasi/pemberian-obat/1/cetak' }]),
        exportUrl: '/farmasi/laporan/pemberian-langsung/export',
    });
    assert.match(html, /Laporan obat langsung/);
    assert.match(html, /Ekspor Excel/);
    assert.match(html, /Permintaan apoteker/);
    assert.match(html, /dr\. Uji/);
});

test('pharmacy handover report remains separate from direct medicine dispensing', async () => {
    const html = await renderPage('farmasi/laporan-penyerahan', {
        filters: { dari: '2026-10-01', sampai: '2026-10-31', search: '' }, stats: { total: 1, patients: 1, items: 3 },
        rows: pageOf([{ date: '31/10/2026 10:00', number: 'K-001', patient: 'Pasien Uji', medicalRecordNumber: 'RM-001', clinic: 'Poli Umum', medicine: 'Parasetamol', quantity: 3, pharmacist: 'Petugas Farmasi', detailUrl: '/pelayanan/farmasi/1' }]),
        exportUrl: '/farmasi/laporan/penyerahan-obat/export',
    });
    assert.match(html, /berdasarkan resep dokter/);
    assert.match(html, /Laporan penyerahan obat/);
    assert.match(html, /Ekspor Excel/);
});

for (const [role, url, expected] of [
    ['pendaftaran', '/pendaftaran', '/pendaftaran'],
    ['pendaftaran', '/pendaftaran/pendaftaran-baru?tab=registered', '/pendaftaran/pendaftaran-baru'],
    ['pendaftaran', '/pendaftaran/kunjungan-per-poli', '/pendaftaran/kunjungan-per-poli'],
    ['pendaftaran', '/pendaftaran/kunjungan/42/edit', '/pendaftaran/kunjungan-per-poli'],
    ['pendaftaran', '/kepesertaan/5', '/kepesertaan'],
    ['dokter', '/dokter/kunjungan', '/dokter/kunjungan'],
    ['dokter', '/pelayanan/pemeriksaan/42', '/pelayanan/pemeriksaan'],
    ['perawat', '/pelayanan/screening/riwayat?page=2', '/pelayanan/screening'],
    ['perawat', '/pelayanan/screening/42', '/pelayanan/screening'],
    ['admin', '/master/obat/12/stok', '/master/obat'],
    ['farmasi', '/pelayanan/farmasi/42', '/pelayanan/farmasi'],
    ['farmasi', '/farmasi/pasien', '/farmasi/pasien'],
    ['farmasi', '/farmasi/laporan/penyerahan-obat', '/farmasi/laporan/penyerahan-obat'],
    ['farmasi', '/farmasi/laporan/pemberian-langsung', '/farmasi/laporan/pemberian-langsung'],
]) {
    test(`sidebar ${role} activates only the matching menu for ${url}`, async () => {
        const { default: Layout } = await server.ssrLoadModule('/resources/js/layouts/app-layout.tsx');
        const result = await createInertiaApp({
            page: { component: 'dashboard/index', props: { errors: {}, flash: {}, auth: { user: { id: 1, name: 'Staf Uji', email: 'staff@example.test', role, roleLabel: role, photoUrl: null } } }, url, version: null, clearHistory: false, encryptHistory: false },
            resolve: () => () => createElement(Layout, null, createElement('p', null, 'Halaman uji')),
            render: renderToString,
            setup: ({ App, props }) => createElement(App, props),
        });
        const activeLinks = result.body.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
        assert.equal(activeLinks.length, 1);
        assert.ok(activeLinks[0].includes(`href="${expected}"`));
        assert.doesNotMatch(result.body, /Kepesertaan &amp; [Hh]ak/);
        if (role === 'perawat') assert.doesNotMatch(result.body, /Pengkajian saya/);
    });
}

test('navigation does not match unrelated prefixes or select a dashboard for unknown pages', async () => {
    const { activeNavigationHref } = await server.ssrLoadModule('/resources/js/lib/navigation.ts');
    const targets = [{ href: '/dokter', exact: true }, { href: '/dokter/pasien' }];
    assert.equal(activeNavigationHref('/dokter/pasien-lain', targets), null);
    assert.equal(activeNavigationHref('/dokter/tidak-ada', targets), null);
    assert.equal(activeNavigationHref('/dokter/pasien/?page=2', targets), '/dokter/pasien');
});

test('nurse sidebar shows actionable queue badges and hides empty counts', async () => {
    const { default: Layout } = await server.ssrLoadModule('/resources/js/layouts/app-layout.tsx');
    async function renderFor(role, nurseQueues, adminQueues = null) {
        const result = await createInertiaApp({
            page: { component: 'dashboard/index', props: { errors: {}, flash: {}, modules: {}, nurseQueues, adminQueues, auth: { user: { id: 1, name: 'Petugas Uji', email: 'staff@example.test', role, roleLabel: role, photoUrl: null } } }, url: '/perawat/dashboard', version: null, clearHistory: false, encryptHistory: false },
            resolve: () => () => createElement(Layout, null, createElement('p', null, 'Halaman uji')),
            render: renderToString,
            setup: ({ App, props }) => createElement(App, props),
        });
        return result.body;
    }
    const nurse = await renderFor('perawat', { assessment: 3, treatments: 105 });
    assert.match(nurse, /aria-label="Pengkajian awal, 3 memerlukan layanan"/);
    assert.match(nurse, /aria-label="Tindakan, 105 memerlukan layanan"/);
    assert.match(nurse, /<span class="flex min-w-0 items-center gap-1\.5"><span class="truncate">Pengkajian awal<\/span><span/, 'expanded sidebar badge stays beside its menu text');
    assert.match(nurse, />99\+<\/span>/);
    const empty = await renderFor('perawat', { assessment: 0, treatments: 0 });
    assert.doesNotMatch(empty, /memerlukan layanan|>99\+<\/span>/);
    const otherRole = await renderFor('admin', { assessment: 3, treatments: 105 });
    assert.doesNotMatch(otherRole, /memerlukan layanan|>99\+<\/span>/);
    const admin = await renderFor('admin', null, { assessment: 7, treatments: 105, examinations: 4, handovers: 2 });
    assert.doesNotMatch(admin, /href="\/pelayanan\/(screening|pemeriksaan|tindakan-perawat|farmasi)"/);
    const emptyAdmin = await renderFor('admin', null, { assessment: 0, treatments: 0, examinations: 0, handovers: 0 });
    assert.doesNotMatch(emptyAdmin, /memerlukan layanan/);
});

test('registered patient preview presents full saved identity and honest missing values', async () => {
    const { RegisteredPatientIdentity } = await server.ssrLoadModule('/resources/js/components/pendaftaran/registered-patient-form.tsx');
    const html = renderToString(createElement(RegisteredPatientIdentity, { patient: {
        nik: '3273015205900001', nip: '1990052020101001', tanggal_lahir: '1990-05-20', tanggal_lahir_tampil: '20 Mei 1990', umur: 36, tempat_lahir: 'Bandung', jenis_kelamin: 'P',
        alamat: 'Alamat uji', telepon: '081234567890', membership: 'ASN', unit_kerja: 'Biro Umum',
        rt: '001', rw: '002', kelurahan: 'Kelurahan Uji', kecamatan: 'Kecamatan Uji',
    } }));
    for (const value of ['3273015205900001', '1990052020101001', 'Bandung, 20 Mei 1990 (36 tahun)', 'Perempuan', 'Alamat uji', 'Biro Umum', 'Belum diisi']) {
        assert.ok(html.includes(value));
    }
    assert.doesNotMatch(html, /Kelurahan Uji|Kecamatan Uji|RT \/ RW|Nama ibu kandung/);
    assert.doesNotMatch(html, /undefined|null/);
});

test('patient entry keeps birth place and date as separate inputs with a single address field', async () => {
    const { ManualPatientFields } = await server.ssrLoadModule('/resources/js/components/pasien/manual-patient-fields.tsx');
    const html = renderToString(createElement(ManualPatientFields, {
        value: { nama: '', nik: '', nip: '', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '', golongan_darah: '', agama: '', unit_kerja: '', telepon: '', alamat: '', rt: '', rw: '', kelurahan: '', kecamatan: '', riwayat_alergi: '' },
        errors: {}, onChange: () => {}, suggestExisting: false,
    }));
    assert.match(html, /for="manual-tempat-lahir"[^>]*>Tempat lahir/);
    assert.match(html, /for="manual-tanggal-lahir"[^>]*>Tanggal lahir/);
    assert.match(html, /for="manual-alamat"[^>]*>Alamat/);
    assert.match(html, /for="manual-unit-kerja"[^>]*>Unit kerja/);
    assert.match(html, /id="manual-unit-kerja"[^>]*placeholder="Cari unit kerja"/);
    assert.doesNotMatch(html, /Pekerjaan|Nama ibu kandung/);
    assert.doesNotMatch(html, /for="manual-(?:rt|rw|kelurahan|kecamatan)"/);
});

test('both visit forms allow Poli Gigi on the current service date', async () => {
    const [{ VisitFields: RegistrationFields }, { VisitFields: ServiceFields }] = await Promise.all([
        server.ssrLoadModule('/resources/js/components/pendaftaran/visit-fields.tsx'),
        server.ssrLoadModule('/resources/js/components/kunjungan/visit-fields.tsx'),
    ]);
    const clinics = [{ id: 2, name: 'Poli Gigi', type: 'gigi' }];
    const registration = renderToString(createElement(RegistrationFields, {
        clinics, today: '2026-10-20', doctorsUrl: '/pendaftaran/dokter',
        values: { poliklinik_id: '2', dokter_id: '', tanggal: '2026-10-20', catatan: '' }, errors: {}, onChange: () => {},
    }));
    const service = renderToString(createElement(ServiceFields, {
        clinics, today: '2026-10-20', doctorsUrl: '/pelayanan/dokter',
        data: { pasien_id: '', poliklinik_id: '2', dokter_id: '', tanggal: '2026-10-20', jenis_pasien: 'lama', catatan: '' }, errors: {}, onChange: () => {},
    }));
    for (const html of [registration, service]) {
        assert.match(html, /min="2026-10-20"/);
        assert.match(html, /Tanggal kunjungan Poli Gigi/);
        assert.doesNotMatch(html, /Tanggal janji|tanggal setelah hari ini|reservasi terlebih dahulu/);
    }
});

for (const [label, dates] of [
    ['without dates', { tanggalMulai: '', tanggalSelesai: '' }],
    ['with only a start date', { tanggalMulai: '2026-10-01', tanggalSelesai: '' }],
    ['with only an end date', { tanggalMulai: '', tanggalSelesai: '2026-10-20' }],
]) {
    test(`top diagnosis renders ${label}`, async () => {
        const html = await renderPage('pendaftaran/laporan-top-diagnosa', {
            filters: dates,
            exportUrl: '/pendaftaran/laporan-top-diagnosa/export',
            summary: { diagnosisCount: 1, caseCount: 3 },
            diagnoses: { ...singlePage, total: 1, to: 1, data: [{ rank: 1, code: 'J00', name: 'Diagnosis uji', count: 3, percentage: 100 }] },
        });
        assert.match(html, /Diagnosis terbanyak/);
        assert.match(html, /Diagnosis uji/);
        assert.doesNotMatch(html, /Invalid Date|NaN/);
        const total = html.indexOf('Total catatan diagnosis');
        const filter = html.indexOf('aria-label="Filter data"');
        const table = html.indexOf('<table');
        assert.ok(total >= 0 && total < filter && filter < table);
        assert.match(html.slice(filter, table), /Ekspor Excel/);
    });
}

test('correspondence uses shared filters and the admin template disclosure', async () => {
    const props = { filters: { search: '', type: '', clinic: '' }, templates: pageOf([]), letters: pageOf([]), referrals: pageOf([]), eligibleVisits: null };
    const admin = await renderPage('persuratan/index', { ...props, isAdmin: true });
    assert.match(admin, /Template &amp; penomoran/);
    assert.match(admin, /aria-expanded="false"[^>]*>Buka/);
    assert.match(admin, /id="letter-type"/);
    assert.doesNotMatch(admin, /Arsip dokumen dapat ditinjau/);
    assert.match(admin, /aria-label="Ringkasan persuratan" class="balanced-stats"/);
    assert.match(admin, /id="letter-status"/);
    assert.ok(admin.indexOf('Template &amp; penomoran') < admin.indexOf('id="letter-search"'));
    assert.ok(admin.indexOf('id="letter-search"') < admin.indexOf('Template tersedia'));
    const doctor = await renderPage('persuratan/index', { ...props, isAdmin: false });
    assert.match(doctor, /id="letter-search"/);
    assert.match(doctor, /id="letter-clinic"/);
    assert.match(doctor, /Terapkan filter/);
    assert.doesNotMatch(doctor, /Template &amp; penomoran/);
});

test('master room and consent SOP filters show matching records', async () => {
    const rooms = await renderPage('master/poliklinik/show', {
        clinic: { id: 1, code: 'PU', name: 'Poli Umum', rooms: [
            { id: 1, name: 'Ruang Mawar', active: true },
            { id: 2, name: 'Ruang Melati', active: false },
        ] },
    }, '/master/poliklinik/1?search=mawar&status=aktif');
    const roomTable = rooms.match(/<table[\s\S]*?<\/table>/)?.[0];
    assert.match(roomTable, /Ruang Mawar/);
    assert.doesNotMatch(roomTable, /Ruang Melati/);
    assert.match(rooms, /Reset filter/);

    const sop = await renderPage('master/terminologi/consent-templates', {
        releases: ['2026'], templates: [
            { id: 1, code: 'UJI-UMUM', release: '2026', clinic_type: 'umum', version: '1', mode: 'oral', active: true, published_at: '2026-11-25', deleted_at: null },
            { id: 2, code: 'UJI-GIGI', release: '2026', clinic_type: 'gigi', version: '1', mode: 'oral', active: false, published_at: null, deleted_at: null },
        ],
    }, '/master/template-persetujuan?tab=template&poli=gigi&rilis=2026');
    const sopTable = sop.match(/<table[\s\S]*?<\/table>/)?.[0];
    assert.match(sopTable, /UJI-GIGI/);
    assert.doesNotMatch(sopTable, /UJI-UMUM/);
    assert.match(sop, /Reset filter/);
    assert.match(sop, /Impor Excel/);
    assert.match(sop, /href="\/master\/template-persetujuan\/template"/);
    assert.match(sop, /href="\/master\/template-persetujuan\/export\?[^"]*poli=gigi/);
    assert.match(sop, /Daftar template SOP/);
    assert.match(rooms, /href="\/master\/export\/ruang-poli\?poliklinik_id=1"/);
});

test('internal referral archive exposes registration only for an actionable referral', async () => {
    const referral = { id: 1, number: 'RI-001', date: '26/10/2026', patient: 'Pasien Rujukan', visitNumber: 'KNJ-ASAL',
        fromClinic: 'Poli Umum', toClinic: 'Poli Gigi', doctor: 'Dokter Uji', printUrl: '/persuratan/rujukan/1' };
    const html = await renderPage('persuratan/index', {
        filters: { search: '' }, isAdmin: true, templates: pageOf([]), letters: pageOf([]), eligibleVisits: null,
        referrals: pageOf([
            { ...referral, status: 'menunggu', canRegister: true, registrationUrl: '/pendaftaran/pendaftaran-baru?rujukan_internal_id=1' },
            { ...referral, id: 2, status: 'terdaftar', destinationVisit: 'KNJ-TUJUAN', destinationUrl: '/pelayanan/kunjungan/2' },
        ]),
    });
    assert.match(html, /aria-label="Daftar rujukan internal"/);
    assert.match(html, /Menunggu pendaftaran/);
    assert.match(html, /Terdaftar di poli tujuan/);
    assert.match(html, /aria-label="Daftarkan ke poli tujuan"[^>]*href="[^"]+rujukan_internal_id=1"/);
    assert.equal((html.match(/aria-label="Daftarkan ke poli tujuan"/g) ?? []).length, 1);
    assert.match(html, /aria-label="Detail kunjungan tujuan"[^>]*href="\/pelayanan\/kunjungan\/2"/);
    const registration = await renderPage('pendaftaran/rujukan-internal', {
        search: '',
        referrals: pageOf([{ ...referral, status: 'terdaftar', printUrl: null, destinationUrl: '/pendaftaran/kunjungan/2' }]),
    });
    assert.match(registration, /aria-label="Detail kunjungan tujuan"[^>]*href="\/pendaftaran\/kunjungan\/2"/);
    assert.doesNotMatch(registration, /Cetak rujukan internal/);
    assert.ok([...registration.matchAll(/<t[dh] [^>]*class="([^"]+)"/g)].every(([, classes]) => classes.includes('text-center')));
});

test('internal referral registration locks the patient and destination while leaving the date and doctor fields available', async () => {
    const html = await renderPage('pendaftaran/pendaftaran-baru', {
        initialTab: 'registered', internalReferral: { id: 1, number: 'RI-001', clinicId: 2 }, referralBackUrl: '/pendaftaran/rujukan-internal',
        initialPatient: { id: 1, no_rm: 'RM-001', nama: 'Pasien Rujukan', jenis_kelamin: 'P', generalConsentSignedAt: '20-10-2026' },
        clinics: [{ id: 1, name: 'Poli Umum', type: 'umum' }, { id: 2, name: 'Poli Gigi', type: 'gigi' }],
        today: '2026-10-26', doctorsUrl: '/pendaftaran/dokter/terjadwal',
    });
    assert.match(html, /Pendaftaran rujukan internal/);
    assert.match(html, /Pasien Rujukan/);
    assert.match(html, /Persetujuan Umum aktif · Ditandatangani 20-10-2026/);
    const clinicControl = html.match(/<button(?=[^>]*id="poliklinik_id")[^>]*>/)?.[0];
    assert.match(clinicControl ?? '', /\sdisabled=""/);
    assert.match(html, /id="dokter_id"/);
    assert.match(html, /id="reservation-date"/);
    assert.doesNotMatch(html, /id="patient-search"|Ganti pasien/);
});

for (const initialTab of ['manual', 'directory', 'registered']) {
    test(`registration tab ${initialTab} renders only its own form`, async () => {
        const html = await renderPage('pendaftaran/pendaftaran-baru', {
            initialTab,
            generalConsent: { text: 'Ketentuan persetujuan umum untuk pengujian', version: 'GC-TEST' },
            today: '2026-10-20',
            doctorsUrl: '/pendaftaran/dokter/by-poli',
            clinics: [{ id: 1, name: 'Poli Umum', type: 'umum' }, { id: 2, name: 'Poli Gigi', type: 'gigi' }],
        });
        assert.equal((html.match(/<form(?:\s|>)/g) ?? []).length, 1);
        if (initialTab === 'manual') {
            assert.match(html, /id="manual-nip"/);
            assert.match(html, /Daftarkan dan buat kunjungan/);
            assert.match(html, /Persetujuan umum pasien baru/);
            assert.match(html, /<button[^>]*disabled=""[^>]*type="submit"|<button[^>]*type="submit"[^>]*disabled=""/);
        } else {
            assert.doesNotMatch(html, /id="manual-nama"/);
        }
        assert.match(html, /Pasien Terdaftar/);
        assert.doesNotMatch(html, /Kembali ke dashboard|href="\/pendaftaran">Batal/);
        assert.doesNotMatch(html, /Nama ibu kandung|id="nama_ibu"|id="manual-nama-ibu"/);
        assert.doesNotMatch(html, /Pendaftaran manual/);
    });
}

test('pagination omits navigation when all records fit on one page', async () => {
    const { Pagination } = await server.ssrLoadModule('/resources/js/components/dashboard/pagination.tsx');
    const html = renderToString(createElement(Pagination, { pagination: singlePage }));
    assert.match(html, /dari 9 data/);
    assert.doesNotMatch(html, /<nav/);
});

test('pagination renders separate disabled and linked controls', async () => {
    const { Pagination } = await server.ssrLoadModule('/resources/js/components/dashboard/pagination.tsx');
    const html = renderToString(createElement(Pagination, { pagination: { ...singlePage, lastPage: 2, total: 11, nextUrl: '/patients?page=2' } }));
    assert.match(html, /aria-label="Halaman sebelumnya" disabled=""/);
    assert.match(html, /href="\/patients\?page=2"/);
    assert.match(html, /aria-current="page"/);
});

const visitDetail = {
    id: 42, number: 'KNJ-TEST-42', date: '20 Oktober 2026', status: 'menunggu',
    clinic: 'Poli Umum', doctor: null, eligibility: { status: 'pending_verification' },
    verifiedAt: null, patientType: 'baru', notes: null,
    patient: { id: 7, name: 'Pasien Uji', medicalRecordNumber: 'RM-000007', gender: 'P', age: 30, bloodType: null, allergies: null },
    progress: [{ label: 'Skrining tanda vital', done: false }],
};

test('registration visit detail uses the accessible URLs supplied by the backend', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: visitDetail,
        backUrl: '/pendaftaran/kunjungan-per-poli',
        permissions: { editVisit: true, viewRme: false, processScreening: false },
        links: { edit: '/pendaftaran/kunjungan/42/edit', patient: '/pendaftaran/database-pasien?search=RM-000007', screening: null, medicalRecord: null },
    });
    assert.match(html, /href="\/pendaftaran\/kunjungan\/42\/edit"/);
    assert.match(html, /href="\/pendaftaran\/database-pasien\?search=RM-000007"/);
    assert.match(html, /href="\/pendaftaran\/kunjungan-per-poli"/);
    assert.match(html, /Menunggu verifikasi kepesertaan/);
    assert.doesNotMatch(html, /href="\/pelayanan\/|Lihat rekam medis|Proses skrining/);
    assert.match(html, /grid min-w-0 items-stretch gap-4 lg:grid-cols-2/);
    assert.match(html, /min-w-0 overflow-hidden lg:col-span-2/);
    assert.ok(html.indexOf('Informasi kunjungan') < html.indexOf('Identitas pasien'));
    assert.ok(html.indexOf('Identitas pasien') < html.indexOf('Progres pelayanan'));
});

test('visit consent notice can be closed and the review action stays separate', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: visitDetail, backUrl: '/pendaftaran/kunjungan-per-poli',
        permissions: { editVisit: false, viewRme: false, processScreening: false },
        links: { edit: null, patient: null, screening: null, medicalRecord: null },
        generalConsent: { status: 'accepted', currentId: 1, recordedAt: '25/11/2026 09:40', required: true, versionCurrent: true, url: '/consent-review' },
    });
    assert.match(html.replaceAll("<!-- -->", ""), /role="status"[\s\S]*?Persetujuan umum: Disetujui[\s\S]*?Tutup pesan persetujuan umum/);
    assert.match(html, /href="\/consent-review"[^>]*>Tinjau persetujuan umum/);
});

test('visit queue keeps all four stages in a balanced responsive grid', async () => {
    const visits = pageOf(['menunggu', 'pemeriksaan', 'tindakan', 'farmasi'].map((status, index) => ({
        id: index + 1, number: `KNJ-${index + 1}`, patient: `Pasien ${index + 1}`,
        clinic: 'Poli Umum', doctor: 'Dokter Uji', status,
    })));
    const html = await renderPage('pelayanan/kunjungan/antrian', { visits: pageOf([]), todayVisits: pageOf([]), today: '29 Oktober 2026', queueUrl: '/pelayanan/antrian', clinics: [], filters: { search: '', date: '', status: '', clinicId: '' }, serviceQueues: Object.fromEntries(['assessment', 'examination', 'procedures', 'pharmacy'].map((stage, index) => [stage, pageOf([{ ...visits.data[index], actions: [{ action: 'detail', label: 'Detail', href: '/pelayanan/kunjungan/' + (index + 1), disabled: false }], date: '29/10/2026', medicalRecordNumber: 'RM-1' }])])) });
    assert.match(html, /aria-label="Antrean aktif hari ini menurut tahap pelayanan"[^>]*md:grid-cols-2 2xl:grid-cols-4/);
    assert.equal((html.match(/max-h-96 min-h-56 flex-1/g) ?? []).length, 4);
    for (const label of ['Antrean pengkajian awal perawat', 'Asesmen dokter', 'Tindakan perawat', 'Penyerahan obat']) {
        assert.match(html, new RegExp(label));
    }
    for (let id = 1; id <= 4; id++) {
        assert.match(html, new RegExp(`href="/pelayanan/kunjungan/${id}"`));
    }
});

test('visit detail omits unavailable patient and workflow links', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: { ...visitDetail, status: 'batal', patient: { ...visitDetail.patient, id: null } },
        backUrl: '/pendaftaran/kunjungan-per-poli',
        permissions: { editVisit: false, viewRme: false, processScreening: false },
        links: { edit: null, patient: null, screening: null, medicalRecord: null },
    });
    assert.match(html, /Pasien Uji/);
    assert.doesNotMatch(html, /href="[^"]*(?:null|undefined|\/edit|screening|rekam-medis)/);
});

test('nurse visit detail preserves authorized screening and medical record links', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: visitDetail,
        backUrl: '/perawat',
        permissions: { editVisit: false, viewRme: true, processScreening: true },
        links: { edit: null, patient: '/pelayanan/pasien/7', screening: '/pelayanan/screening/42', medicalRecord: '/pelayanan/pasien/7/rekam-medis' },
    });
    assert.match(html, /href="\/pelayanan\/screening\/42"/);
    assert.match(html, /href="\/pelayanan\/pasien\/7\/rekam-medis"/);
    assert.doesNotMatch(html, /href="[^"]*\/edit"/);
});

test('shared field preserves labels and announces validation errors with a select control', async () => {
    const { Field } = await server.ssrLoadModule('/resources/js/components/ui/field.tsx');
    const { Select } = await server.ssrLoadModule('/resources/js/components/ui/select.tsx');
    const html = renderToString(createElement('form', null,
        createElement(Field, { label: 'Dokter', htmlFor: 'doctor', required: true, error: 'Pilih dokter.' },
            createElement(Select, { id: 'doctor', value: '', required: true, 'aria-describedby': 'doctor-error' },
                createElement('option', { value: '' }, 'Pilih dokter'),
                createElement('option', { value: '1' }, 'Dokter Uji')))));
    assert.match(html, /for="doctor"/);
    assert.match(html, /id="doctor"/);
    assert.match(html, /aria-describedby="doctor-error"/);
    assert.match(html, /id="doctor-error" role="alert">Pilih dokter\./);
});

for (const canManage of [true, false]) {
    test(`practice schedule renders with management access ${canManage}`, async () => {
        const emptyPage = { ...singlePage, from: 0, to: 0, total: 0, data: [] };
        const schedule = { id: 1, doctorId: 1, clinicId: 1, doctor: 'Dokter Uji', clinic: canManage ? 'Poli Umum' : 'Poli Gigi', day: 'senin', start: '08:00', end: '16:00', active: true, validFrom: '2026-10-20', validUntil: null, updateUrl: '/pendaftaran/jadwal-praktik/1', deleteUrl: '/pendaftaran/jadwal-praktik/1' };
        const html = await renderPage('pendaftaran/jadwal-praktik', {
            canManage, canManageHolidays: canManage, canSelectClinic: canManage,
            filters: { dokterId: '', poliklinikId: '', hari: '' },
            doctors: [{ id: 1, name: 'Dokter Uji' }], clinics: [{ id: 1, name: schedule.clinic }],
            days: ['senin', 'selasa', 'rabu', 'kamis', 'jumat'], today: '2026-10-20',
            schedules: { ...emptyPage, data: [schedule], total: 1 },
            holidays: { ...emptyPage, data: [{ id: 1, tanggal: '2026-10-21', nama: 'Libur uji', jenis: 'instansi', sumber: null }], total: 1 },
            exceptions: canManage ? { ...emptyPage, data: [{ id: 1, tanggal: '2026-10-21', dokter_id: 1, poliklinik_id: 1, is_active: false, alasan: 'Penyesuaian jam' }], total: 1 } : null,
        });
        assert.match(html, /Detail jadwal Dokter Uji senin/);
        assertIconActions(html.match(/<table\b[\s\S]*?<\/table>/)?.[0], canManage ? 3 : 1);
        const disclosures = [...html.matchAll(/<button[^>]*aria-expanded="(true|false)"[^>]*>(Tutup|Buka)<svg/g)]
            .map((match) => [match[1], match[2]]);
        assert.deepEqual(disclosures, canManage ? [['false', 'Buka'], ['false', 'Buka'], ['false', 'Buka']] : []);
        assert.match(html, /Kalender libur praktik/);
        if (canManage) {
            assert.match(html, /Pengecualian per tanggal/);
            assert.match(html, /aria-expanded="false"[^>]*>Buka/);
            assert.match(html, /hidden=""[^>]*id="[^\"]+"[^>]*><form/);
            assert.match(html, /id="asn-doctor"/);
            assert.match(html, /id="asn-clinic"/);
            assert.match(html, /<button[^>]*disabled=""[^>]*>Terapkan Senin/);
            assert.match(html, /Perbarui jadwal Dokter Uji senin/);
            assert.match(html, /Hapus jadwal Dokter Uji senin/);
            assert.match(html, /Hapus libur 2026-10-21/);
            assert.match(html, /Hapus pengecualian 2026-10-21/);
        } else {
            assert.doesNotMatch(html, /id="asn-doctor"|Terapkan jadwal ASN|Simpan pengecualian|Pengecualian per tanggal|Penyesuaian jam/);
            assert.doesNotMatch(html, /Perbarui jadwal Dokter Uji senin|Hapus jadwal Dokter Uji senin|Hapus libur 2026-10-21|Hapus pengecualian 2026-10-21/);
        }
    });
}


test('assessment attachments expose upload controls without nesting forms and escape patient document names', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 1, number: 'K-001', status: 'screening', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji',
            patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-001', gender: 'P', age: 35, bloodType: null, allergyHistory: null },
            screening: {}, triage: null, priority: null, printUrl: null, startedAt: '06/11/2026 09:00',
            attachmentUploadUrl: '/pelayanan/kunjungan/1/lampiran',
            attachments: [{ id: 'file-1', name: '<script>Dokumen</script>.pdf', note: 'Hasil lab dari pasien', size: 1024, mime: 'application/pdf', downloadUrl: '/pelayanan/kunjungan/1/lampiran/file-1', deleteUrl: '/pelayanan/kunjungan/1/lampiran/file-1' }],
        }, staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });
    const formStarts = [...html.matchAll(/<form\b/g)].map((match) => match.index);
    assert.equal(formStarts.length, 1, 'Form pengkajian aktif berdiri sendiri tanpa penugasan perawat di dalamnya.');
    assert.match(html, /id="patient-attachment"/);
    assert.match(html, /accept=".pdf,.jpg,.jpeg,.png,.webp"/);
    assert.match(html, /id="attachment-note"/);
    assert.match(html, /Unggah lampiran/);
    assert.match(html, /Hasil lab dari pasien/);
    assert.match(html, /&lt;script&gt;Dokumen&lt;\/script&gt;.pdf/);
    assert.doesNotMatch(html, /<script>Dokumen/);
    assert.match(html, /href="\/pelayanan\/kunjungan\/1\/lampiran\/file-1"/);
    assert.doesNotMatch(html, /clinical-attachments/);
});

function assertIconActions(html, count) {
    const actions = [...html.matchAll(/<(button|a)\b([^>]*\baria-label="[^"]+"[^>]*)>([\s\S]*?)<\/\1>/g)]
        .filter(([, , attributes]) => /\btitle="/.test(attributes));
    assert.equal(actions.length, count);
    for (const [, , attributes, content] of actions) {
        assert.match(attributes, /size-9/);
        assert.match(content, /<svg\b[^>]*aria-hidden="true"/);
        assert.equal(content.replace(/<svg\b[\s\S]*?<\/svg>/g, '').trim(), '', 'row actions should display only their icon');
        assert.doesNotMatch(content, /<(?:a|button)\b/, 'an action must not nest interactive elements');
    }
}

test('icon actions preserve accessible labels, disabled states and native form behavior', async () => {
    const { ActionButton } = await server.ssrLoadModule('/resources/js/components/ui/action-button.tsx');
    const button = renderToString(createElement(ActionButton, { action: 'delete', label: 'Hapus lampiran <uji>', disabled: true }));
    assertIconActions(button, 1);
    assert.match(button, /type="button"/);
    assert.match(button, /disabled=""/);
    assert.match(button, /aria-label="Hapus lampiran &lt;uji&gt;"/);
    assert.match(button, /aria-description="Aksi belum tersedia/);
    assert.match(button, /text-red-600/);
    assert.doesNotMatch(button, /<script/);

    const download = renderToString(createElement(ActionButton, { action: 'download', label: 'Unduh lampiran', asChild: true }, createElement('a', { href: '/lampiran/7', download: 'hasil.pdf' })));
    assertIconActions(download, 1);
    assert.match(download, /href="\/lampiran\/7"/);
    assert.match(download, /download="hasil.pdf"/);
    assert.doesNotMatch(download, /<button\b|type="button"/);

    const disabledLink = renderToString(createElement(ActionButton, { action: 'download', label: 'Unduh lampiran', asChild: true, disabled: true }, createElement('a', { href: '/lampiran/7' })));
    assertIconActions(disabledLink, 1);
    assert.match(disabledLink, /<button\b[^>]*disabled=""/);
    assert.doesNotMatch(disabledLink, /href=|<a\b/);
});

test('patient row exposes verification, detail and RME as separate icon actions', async () => {
    const html = await renderPage('pelayanan/pasien/index', {
        filters: { search: '', kategori: '' }, permissions: { viewRme: true, managePatients: true },
        categories: {}, otherTypes: {}, sponsors: [], today: '2026-10-24',
        patients: pageOf([{ id: 7, medicalRecordNumber: 'RM-007', name: 'Pasien Uji', membership: 'ASN', canVerify: true, verificationUrl: '/pelayanan/pasien/7/verifikasi-kepesertaan', verificationData: null }]),
    });
    const table = html.match(/<table\b[\s\S]*?<\/table>/)?.[0];
    assertIconActions(table, 3);
    assert.match(table, /aria-label="Verifikasi"/);
    assert.match(table, /href="\/pelayanan\/pasien\/7"/);
    assert.match(table, /href="\/pelayanan\/pasien\/7\/rekam-medis"/);
    assert.match(table, /lucide-heart-pulse/);
});

for (const [page, props, expectedCount] of [
    ['master/obat/index', { filters: { search: '', type: '', lowStock: false }, medicines: pageOf([{ id: 1, code: 'O-1', name: 'Obat', stock: 1, minimumStock: 0, unitConversion: 1, type: 'obat', active: true }]) }, 3],
    ['dokter/patients', { search: '', patients: pageOf([{ id: 7, medicalRecordNumber: 'RM-007', name: 'Pasien Uji', visitCount: 1, profileUrl: '/pelayanan/pasien/7', recordUrl: '/pelayanan/pasien/7/rekam-medis', letterUrl: null }]) }, 3],
    ['stok/persediaan/show', { medicine: { id: 1, code: 'O-1', name: 'Obat', stock: 10, unit: 'tablet' }, batches: [{ id: 1, number: 'B-1', stock: 10, status: 'karantina', source: 'distribusi', expired: false, nearExpiry: false }], movements: pageOf([{ id: 1, date: '24/10/2026', type: 'keluar', quantity: 1, before: 11, after: 10, canReturn: true }]) }, 3],
]) {
    test(`${page} uses uniform icon actions in populated tables`, async () => {
        const html = await renderPage(page, props);
        const tables = html.match(/<table\b[\s\S]*?<\/table>/g) ?? [];
        assert.ok(tables.length > 0);
        assertIconActions(tables.join(''), expectedCount);
    });
}

test('user action icons reflect active status and disable protected self-account actions', async () => {
    const html = await renderPage('users/index', {
        users: pageOf([
            { id: 1, name: 'Saya', email: 'saya@example.test', role: 'admin', roleLabel: 'Admin', active: true, nakes: null, isCurrentUser: true },
            { id: 2, name: 'Aktif', email: 'aktif@example.test', role: 'perawat', roleLabel: 'Perawat', active: true, nakes: null, isCurrentUser: false },
            { id: 3, name: 'Nonaktif', email: 'nonaktif@example.test', role: 'dokter', roleLabel: 'Dokter', active: false, nakes: null, isCurrentUser: false },
        ]), filters: { search: '', role: '' }, roles: [], doctors: [], clinics: [],
    });
    const table = html.match(/<table\b[\s\S]*?<\/table>/)?.[0];
    assertIconActions(table, 12);
    assert.doesNotMatch(table, /aria-label="Hapus"/);
    assert.equal((table.match(/aria-label="Nonaktifkan pengguna"/g) ?? []).length, 2);
    assert.match(table.match(/<button[^>]*aria-label="Nonaktifkan pengguna"[^>]*>/)?.[0] ?? '', /disabled=""/);
    assert.equal((table.match(/aria-label="Aktifkan pengguna"/g) ?? []).length, 1);
});

test('user directory distinguishes super administrator and poli account badges', async () => {
    const html = await renderPage('users/index', {
        users: pageOf([
            { id: 1, name: 'Utama', email: 'utama@example.test', role: 'super_admin', roleLabel: 'Super Administrator', active: true, nakes: null, isCurrentUser: false },
            { id: 2, name: 'Admin Umum', email: 'admin@example.test', role: 'admin', roleLabel: 'Administrator', clinicId: 1, active: true, nakes: null, isCurrentUser: false },
            { id: 3, name: 'Daftar Gigi', email: 'daftar@example.test', role: 'pendaftaran', roleLabel: 'Pendaftaran', clinicId: 2, active: true, nakes: null, isCurrentUser: false },
        ]), filters: { search: '', role: '' }, roles: [], doctors: [], clinics: [{ id: 1, name: 'Poli Umum' }, { id: 2, name: 'Poli Gigi' }],
    });
    assert.match(html, /Super Administrator/);
    assert.match(html.replaceAll('<!-- -->', ''), /Admin Poli · Poli Umum/);
    assert.match(html.replaceAll('<!-- -->', ''), /Pendaftaran Poli · Poli Gigi/);
});

test('dashboard RME links use the same medical record icon as patient tables', async () => {
    const { VisitTable } = await server.ssrLoadModule('/resources/js/components/dashboard/visit-table.tsx');
    const html = renderToString(createElement(VisitTable, { visits: [{ id: 1, number: 'K-1', patient: 'Pasien', medicalRecordNumber: 'RM-007', clinic: 'Poli Gigi', status: 'selesai', actionType: 'detail', actionLabel: 'Lihat RME', actionUrl: '/pelayanan/pasien/7/rekam-medis' }] }));
    assertIconActions(html, 1);
    assert.match(html, /aria-label="Lihat RME"/);
    assert.match(html, /lucide-heart-pulse/);
    assert.match(html, /href="\/pelayanan\/pasien\/7\/rekam-medis"/);
});

test('dental nurse sees assigned clinic and shared holidays with read-only access', async () => {
    const emptyPage = pageOf([]);
    const html = await renderPage('pendaftaran/jadwal-praktik', {
        canManage: false, canManageHolidays: false, canSelectClinic: false,
        filters: { dokterId: '', poliklinikId: 2, hari: '' }, doctors: [{ id: 1, name: 'Dokter Gigi' }],
        clinics: [{ id: 2, name: 'Poli Gigi' }], days: ['senin'], today: '2026-10-24',
        schedules: emptyPage, holidays: pageOf([{ id: 1, tanggal: '2026-10-28', nama: 'Libur bersama', jenis: 'instansi', sumber: null }]), exceptions: emptyPage,
    });
    assert.match(html, /Jadwal praktik dokter/);
    assert.match(html, /Poli Gigi/);
    assert.match(html, /Libur bersama/);
    assert.doesNotMatch(html, /Tambah jadwal praktik|Simpan pengecualian|Simpan hari libur|Hapus libur|id="schedule-clinic-filter"/);
});

for (const [history, expectedState] of [
    ['Tidak ada riwayat alergi menurut pasien', 'none'], ['Tidak ada alergi.', 'none'],
    ['Belum diketahui', 'unknown'], [null, 'unknown'], ['Penisilin', 'reported'],
    ['Tidak ada alergi makanan; alergi penisilin', 'reported'],
]) {
    test(`allergy history uses a neutral card for ${history ?? 'missing history'}`, async () => {
        const { AllergyHistory } = await server.ssrLoadModule('/resources/js/components/kunjungan/allergy-history.tsx');
        const html = renderToString(createElement(AllergyHistory, { value: history }));
        assert.equal(html.includes('bg-red-50'), expectedState === 'reported');
        assert.equal(html.includes('border-neutral-200'), expectedState !== 'reported');
        const { getAllergyStatus } = await server.ssrLoadModule('/resources/js/lib/allergy-status.ts');
        assert.equal(getAllergyStatus([history]).state, expectedState);
    });
}

test('a reported allergy remains visible when another source records no allergy', async () => {
    const { getAllergyStatus } = await server.ssrLoadModule('/resources/js/lib/allergy-status.ts');
    assert.deepEqual(getAllergyStatus(['Tidak ada riwayat alergi menurut pasien', 'Penisilin', 'Penisilin']), { state: 'reported', label: 'Penisilin' });
});

test('service detail resumes an unfinished assessment and shows a neutral negative allergy history', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: { ...visitDetail, status: 'screening', patient: { ...visitDetail.patient, allergies: 'Tidak ada riwayat alergi menurut pasien' }, progress: [{ label: 'Pengkajian awal perawat', done: false, active: true, note: 'Draf pengkajian belum dikirim ke dokter.' }] },
        permissions: { editVisit: false, viewRme: true, processScreening: true }, backUrl: '/perawat/dashboard',
        links: { edit: null, patient: '/pelayanan/pasien/7', screening: '/pelayanan/screening/42', medicalRecord: '/pelayanan/pasien/7/rekam-medis' },
    });
    assert.match(html, /Lanjutkan pengkajian awal/);
    assert.match(html, /Draf pengkajian belum dikirim ke dokter/);
    assert.doesNotMatch(html, /bg-red-50|>Mulai pengkajian awal</);
});

test('service detail offers submitted assessment updates before the doctor starts', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: { ...visitDetail, status: 'pemeriksaan', screeningSubmitted: true },
        permissions: { editVisit: false, viewRme: true, processScreening: true }, backUrl: '/perawat/dashboard',
        links: { edit: null, patient: '/pelayanan/pasien/7', screening: '/pelayanan/screening/42', medicalRecord: '/pelayanan/pasien/7/rekam-medis' },
    });
    assert.match(html, /Perbarui pengkajian awal/);
});

for (const [name, controlProps] of [
    ['Input', {}], ['Textarea', {}], ['Select', { value: '' }], ['DatePicker', { value: '' }], ['DateRangePicker', { from: '', to: '', onChange: () => {} }],
]) {
    test(`${name} shares field error styling and accessible descriptions`, async () => {
        const { Field } = await server.ssrLoadModule('/resources/js/components/ui/field.tsx');
        const file = { Input: 'input', Textarea: 'textarea', Select: 'select', DatePicker: 'date-picker', DateRangePicker: 'date-range-picker' }[name];
        const module = await server.ssrLoadModule(`/resources/js/components/ui/${file}.tsx`);
        const control = createElement(module[name], { ...controlProps, id: 'control', 'aria-describedby': 'help' }, name === 'Select' ? createElement('option', { value: '' }, 'Pilih') : undefined);
        const html = renderToString(createElement(Field, { htmlFor: 'control', label: 'Isian', error: 'Periksa isian.', required: true }, control));
        assert.match(html, /aria-invalid="true"/);
        assert.match(html, /aria-describedby="help control-error"/);
        assert.match(html, /aria-required="true"/);
        assert.match(html, /aria-invalid:border-red-500/);
        assert.match(html, /id="control-error" role="alert"/);
    });
}

test('required select validates an empty option through its visible trigger', async () => {
    const { Select } = await server.ssrLoadModule('/resources/js/components/ui/select.tsx');
    const render = (value, disabled = false) => renderToString(createElement(Select, { id: 'clinic-select', value, required: true, disabled }, [
        createElement('option', { key: 'empty', value: '' }, 'Pilih poli'),
        createElement('option', { key: 'umum', value: 'umum' }, 'Poli Umum'),
    ]));
    assert.match(render(''), /<input[^>]*data-validation-target="clinic-select"[^>]*required/);
    assert.match(render(''), /<button[^>]*id="clinic-select"/);
    assert.doesNotMatch(render('umum'), /data-validation-target/);
    assert.doesNotMatch(render('', true), /data-validation-target/);
});

test('calendar dates reject impossible values and retain leap-day and month navigation rules', async () => {
    const { fromDateKey, toDateKey, clampDate, calendarNavigationDate, isDateWithinBounds, isMonthWithinBounds } = await server.ssrLoadModule('/resources/js/lib/calendar.ts');
    for (const value of ['2026-02-29', '2026-02-31', '2026-13-01', '2026-00-10', '2026-01-00', 'not-a-date']) {
        assert.equal(fromDateKey(value), null, value);
    }
    assert.equal(toDateKey(fromDateKey('2024-02-29')), '2024-02-29');
    assert.equal(toDateKey(calendarNavigationDate(fromDateKey('2026-01-31'), 'PageDown')), '2026-02-28');
    assert.equal(toDateKey(calendarNavigationDate(fromDateKey('2024-03-31'), 'PageUp')), '2024-02-29');
    assert.equal(toDateKey(calendarNavigationDate(fromDateKey('2026-10-24'), 'Home')), '2026-10-19');
    assert.equal(toDateKey(clampDate(fromDateKey('2026-10-24'), '2026-10-25', undefined)), '2026-10-25');
    assert.equal(isDateWithinBounds(fromDateKey('2026-10-24'), '2026-10-25'), false);
    assert.equal(isMonthWithinBounds(fromDateKey('2026-09-01'), '2026-10-25'), false);
});

test('date controls preserve partial periods and exclude disabled fields from native validation', async () => {
    const { DatePicker } = await server.ssrLoadModule('/resources/js/components/ui/date-picker.tsx');
    const { DateRangePicker } = await server.ssrLoadModule('/resources/js/components/ui/date-range-picker.tsx');
    const invalid = renderToString(createElement(DatePicker, { value: '2026-02-31' }));
    assert.match(invalid, /Pilih tanggal/);
    assert.doesNotMatch(invalid, /3 Maret/);
    for (const Component of [DatePicker, DateRangePicker]) {
        const html = renderToString(createElement(Component, { value: '', from: '', to: '', required: true, disabled: true, onChange: () => {} }));
        const nativeDates = html.match(/<input\b[^>]*type="date"[^>]*>/g) ?? [];
        assert.ok(nativeDates.length > 0);
        nativeDates.forEach((date) => assert.match(date, /disabled=""/));
    }
    const until = renderToString(createElement(DateRangePicker, { from: '', to: '2026-10-24', onChange: () => {} }));
    assert.match(until, /Sampai 24 Okt 2026/);
});

test('dental medical record prints repeat vitals, subjective pain, supplies and prescription safety notes', async () => {
    const examination = {
        signedAt: '06/12/2026 10:00', integrityValid: true, versions: [], diagnoses: [{ code: 'K02.1', codeSystem: 'icd10_who', name: 'Karies sintetis', type: 'utama' }], physicalSystems: {},
        anamnesis: 'Keluhan sintetis', generalClinicalSummary: {
            'Nyeri gigi (dokter) - Lokasi': 'Area gigi 36 sintetis',
            'TD sistole ulang dokter': '123 mmHg',
            'Observasi mukosa (dokter) - Lidah': 'Temuan mukosa sintetis',
        },
    };
    const html = await renderPage('pelayanan/pasien/rekam-medis', {
        patient: { id: 7, name: 'Pasien Sintetis', medicalRecordNumber: 'RM-007', nik: null, gender: 'P', age: 30, bloodType: null, allergies: null },
        visits: [{
            id: 1, number: 'K-SINTETIS', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Sintetis', doctorSip: 'SIP-SINTETIS',
            date: '06/12/2026', status: 'selesai', screening: null, examination, odontogram: [], attachments: [],
            prescriptions: [{ id: 1, name: 'Obat Sintetis', quantity: 2, unit: 'tablet', instructions: 'Aturan sintetis', external: true, note: 'Catatan resep sintetis', allergyOverrideReason: 'Pertimbangan alergi sintetis' }],
            treatments: [{ id: 1, name: 'Tindakan sintetis', code: '23.2', codeSystem: 'icd9cm_procedure', codeRelease: '2026-dental-rme', quantity: 1, toothFdi: '36', surfaces: 'MOD', note: null }],
            supplyUsage: [{ name: 'Kasa sintetis', quantity: 2, unit: 'lembar' }], procedureExecutions: [],
            documents: [], issuedDocuments: [{ name: 'RUJ-SINTETIS', type: 'Rujukan internal' }],
            linkedDocuments: [{ name: 'Lampiran RME sintetis', type: 'rme_lama' }],
        }],
        focusedVisitId: 1, backUrl: '/pelayanan/pasien/7', canSelectClinic: false,
        filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [],
        pagination: { currentPage: 1, lastPage: 1, perPage: 10, total: 1, from: 1, to: 1, previousUrl: null, nextUrl: null },
    });
    const print = html.match(/<article[^>]*class="print-only rme-print-document"[\s\S]*?<\/article>/)?.[0] ?? '';
    const subjective = print.split('S · Subjektif')[1]?.split('O · Objektif')[0] ?? '';
    const objective = print.split('O · Objektif')[1]?.split('A · Asesmen')[0] ?? '';
    assert.match(subjective, /Area gigi 36 sintetis/);
    assert.doesNotMatch(subjective, /123 mmHg|Temuan mukosa sintetis/);
    assert.match(objective, /123 mmHg/);
    assert.match(objective, /Temuan mukosa sintetis/);
    for (const value of ['Catatan resep sintetis', 'Pertimbangan alergi sintetis', 'Resep luar', 'Permukaan: MOD', 'Kasa sintetis', 'RUJ-SINTETIS', 'Lampiran RME sintetis', 'SIP-SINTETIS']) assert.ok(print.includes(value), `Cetak harus memuat ${value}`);
    assert.match(print, /ICD-10 WHO K02\.1/);
    assert.match(print, /ICD-9-CM 23\.2/);
    assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /icd10_who|icd9cm_procedure|2026-dental-rme/);
    assert.match(html.slice(html.indexOf('</article>')), /Area gigi 36 sintetis/);
});

test('medical record shows all visits and prints only verified collapsed visit content', async () => {
    const screening = { systolic: 120, diastolic: 80, pulse: 80, temperature: 36.5, oxygenSaturation: 98, weight: 60, height: 160, bmi: 23.44, respiration: 18, complaint: 'Nyeri gigi', medicalHistory: null, familyHistory: null, allergyHistory: 'Tidak ada alergi', fallRisk: null, painScale: 0, dentalPainLocation: 'Geraham', dentalPainTriggers: [], dentalPainDuration: null, dentalMedicalRisks: ['belum_diketahui'], dentalInfectionHistory: [], dentalNotes: null };
    const visit = { id: 1, number: 'K-001', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Gigi', date: '24/10/2026', status: 'screening', screening, examination: null, prescriptions: [], treatments: [], odontogram: [{ toothFdi: '46', surface: 'O', findingCode: 'caries', notes: null }, { toothFdi: '55', surface: 'O', findingCode: 'restored', notes: null }], attachments: [] };
    const html = await renderPage('pelayanan/pasien/rekam-medis', {
        patient: { id: 7, name: 'Pasien Uji', medicalRecordNumber: 'RM-007', nik: null, gender: 'P', age: 30, bloodType: null, allergies: 'Tidak ada alergi' },
        visits: [visit, { ...visit, id: 2, number: 'K-002', status: 'batal', examination: { signedAt: '25/10/2026', integrityValid: false, versions: [], diagnoses: [] } },
            { ...visit, id: 3, number: 'K-003', status: 'menunggu', isReservation: true },
            { ...visit, id: 4, number: 'K-004', status: 'selesai', examination: { signedAt: '25/10/2026', integrityValid: true, versions: [], diagnoses: [] } }],
        backUrl: '/pelayanan/pasien/7', canSelectClinic: false,
        filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [], pagination: { ...singlePage, total: 2 },
    });
    for (const expected of ['xl:grid-cols-4', 'Tempat, tanggal lahir', 'Alamat', 'Unit kerja', 'Berat / tinggi', '60 kg', '160 cm', 'Pengkajian awal berlangsung', 'Kunjungan dibatalkan', 'Reservasi', 'Belum dapat diketahui', 'aria-controls="medical-record-visit-1"', 'id="medical-record-visit-2"', 'Cetak rekam medis kunjungan K-001', 'Cetak kunjungan ini']) {
        assert.ok(html.includes(expected), expected);
    }
    const print = html.match(/<article[^>]*aria-label="Dokumen cetak rekam medis"[\s\S]*?<\/article>/)?.[0];
    assert.ok(print);
    assert.match(print, /rme-print-identity-heading/);
    assert.match(print, /Gigi tetap · rahang atas/);
    assert.match(print, /Gigi sulung · rahang bawah/);
    assert.doesNotMatch(print, /Model peta gigi/);
    for (const button of print.matchAll(/<button\b[^>]*>/g)) assert.match(button[0], /disabled=""/);
    assert.equal((html.match(/class="rme-print-episode"/g) ?? []).length, 1);
    assert.match(print, /K-004/);
    assert.match(print, /class="document-signatures"/);
    assert.match(print, /Dokumen ini memuat data rekam medis rawat jalan/);
    assert.doesNotMatch(print, /K-001|K-002|K-003/);
    assert.match(html.match(/<button[^>]*aria-label="Cetak rekam medis kunjungan K-001"[^>]*>/)?.[0] ?? '', /disabled=""/);
    const pagePrintButton = html.match(/<button[^>]*>(?:(?!<\/button>)[\s\S])*?Cetak kunjungan final pada halaman ini<\/button>/)?.[0];
    assert.ok(pagePrintButton, 'Tombol cetak kunjungan final harus tersedia');
    assert.doesNotMatch(pagePrintButton, /disabled=""/);
    assert.doesNotMatch(html, /bg-emerald-50|xl:col-span-4|lg:grid-cols-2/);
});

for (const page of ['index', 'history']) {
    test(`screening ${page} date filter uses the shared date picker`, async () => {
        const html = await renderPage(`pelayanan/screening/${page}`, {
            filters: { search: '', tanggal: '', poliklinikId: 1 }, clinics: [], canSelectClinic: false,
            visits: pageOf([]), screenings: pageOf([]),
        });
        const id = page === 'index' ? 'screening-queue-date' : 'screening-history-date';
        const trigger = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0];
        assert.ok(trigger, id);
        assert.match(trigger, /aria-haspopup="dialog"/);
        assert.doesNotMatch(html, new RegExp(`<input[^>]*id="${id}"`));
    });
}

test('error pages offer safe recovery and only show retry when available', async () => {
    const missing = await renderPage('error', { status: 404, canRetry: false });
    assert.match(missing, /Halaman tidak ditemukan/);
    assert.match(missing, /href="\/"[^>]*><svg[^>]*lucide-house[^>]*>.*?<\/svg>Kembali ke beranda/);
    assert.match(missing, /href="\/bantuan-akses"[^>]*>.*?<\/svg>Bantuan<\/a>/);
    assert.doesNotMatch(missing, /Muat ulang halaman/);

    const throttled = await renderPage('error', { status: 429, returnToLogin: true, retryAfter: 20 });
    assert.match(throttled, /Coba lagi setelah 20 detik/);
    assert.match(throttled, /href="\/login"[^>]*>.*?<\/svg>Kembali ke halaman masuk/);
    assert.match(throttled, /href="\/bantuan-akses"[^>]*>.*?<\/svg>Bantuan<\/a>/);
});

test('pharmacy follow-up includes today’s external prescriptions alongside overdue visits', async () => {
    const html = await renderPage('farmasi/dashboard', {
        stats: { waitingVisits: 0, processingVisits: 0, completedToday: 0, lowStockMedicines: 0, totalPharmacyVisits: 3, externalToday: 2 },
        followUp: { upcoming: 0, overdue: 1, href: '/pelayanan/farmasi' },
        externalTodayUrl: '/farmasi/resep-luar?tanggal=2026-11-10',
        recentVisits: pageOf([]),
    });
    assert.match(html, /Kunjungan tertunda/);
    assert.match(html, /Resep luar hari ini/);
    assert.match(html, /href="\/farmasi\/resep-luar\?tanggal=2026-11-10"/);
});

test('screening print returns to the nurse assessment queue and follows the shared correspondence document layout', async () => {
    const html = await renderPage('pelayanan/screening/print', { document: {
        clinic: { name: 'Klinik Uji', address: 'Jl. Contoh', phone: '021123', email: 'klinik@example.test', logoUrl: null },
        patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-007', gender: 'P', age: 30, address: null },
        visitNumber: 'K-007', clinicName: 'Poli Umum', clinicType: 'umum', doctorName: 'Dokter Uji', nurseName: 'Perawat Uji',
        visitStatus: 'pemeriksaan', isDraft: false, startedAt: '24/10/2026 09:00', submittedAt: '24/10/2026 09:10',
        printDate: '24 Oktober 2026', printedAt: '24/10/2026 09:15', signatureDataUrl: null, backUrl: '/pelayanan/screening',
        sections: { history: { 'Keluhan utama': 'Demam sejak kemarin', 'Riwayat keluarga': null, 'Catatan': '' }, vitals: { 'Suhu tubuh': '38 °C' }, measurements: {}, measurementNote: null, triage: {}, dental: {}, additional: {} },
    } });
    assert.match(html, /href="\/pelayanan\/screening"[^>]*>[\s\S]*?Kembali ke pengkajian awal/);
    assert.match(html, /Cetak dokumen/);
    assert.doesNotMatch(html, /Aktifkan tema/);
    assert.match(html, /Klinik Uji/);
    assert.match(html, /Pengkajian awal perawat &amp; tanda vital/);
    assert.match(html, /screening-print-identity/);
    assert.match(html, /screening-print-table/);
    assert.match(html, /<thead><tr><th[^>]*colSpan="2"[^>]*>Keluhan &amp; riwayat kesehatan<\/th><\/tr><\/thead>/);
    assert.match(html, /<th[^>]*scope="row"[^>]*>Keluhan utama<\/th><td[^>]*>Demam sejak kemarin<\/td>/);
    assert.match(html, /Demam sejak kemarin/);
    assert.doesNotMatch(html, /Riwayat kunjungan sebelumnya|Belum ada riwayat kunjungan sebelumnya/);
    assert.doesNotMatch(html, /Belum dikaji \/ belum dicatat|>Riwayat keluarga<|>Kondisi yang perlu perhatian</);
    assert.doesNotMatch(html, /<td[^>]*>\s*<\/td>/);
    assert.match(html, /Alamat/);
    assert.doesNotMatch(html, /Pengkajian saya/);
    assert.doesNotMatch(html, /Pengkajian khusus gigi dan mulut/);
});

test('screening print keeps version history in a toolbar control outside the printed document', async () => {
    const html = await renderPage('pelayanan/screening/print', { document: {
        clinic: { name: 'Klinik Uji', address: 'Jl. Contoh', phone: null, email: null, logoUrl: null },
        patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-008', gender: 'P', age: 30, address: null },
        visitNumber: 'K-008', clinicName: 'Poli Umum', clinicType: 'umum', doctorName: 'Dokter Uji', nurseName: 'Perawat Uji',
        versions: [{ version: 1, reason: null, recordedAt: '24/10/2026 09:10', actor: 'Perawat Uji', summary: { 'Keluhan utama': 'Demam' } }],
        visitStatus: 'pemeriksaan', isDraft: false, startedAt: null, submittedAt: '24/10/2026 09:10',
        printDate: '24 Oktober 2026', printedAt: '24/10/2026 09:15', signatureDataUrl: null, backUrl: '/pelayanan/screening',
        sections: { history: { 'Keluhan utama': 'Demam' }, vitals: {}, measurements: {}, measurementNote: null, triage: {}, dental: {}, additional: {} },
    } });
    assert.match(html, /<button[^>]*aria-haspopup="dialog"[^>]*>.*?Riwayat versi pengkajian \([\s\S]*?1[\s\S]*?\)<\/button>[\s\S]*?<button[^>]*>.*?Cetak dokumen<\/button>/);
    assert.doesNotMatch(html.slice(html.indexOf('screening-print-document')), /Riwayat versi pengkajian perawat/);
});

function examinationProps(clinicType = 'gigi', overrides = {}) {
    return {
        initialTab: 'odontogram', doctors: [{ id: 1, name: 'Dokter Uji' }], treatments: [], medicines: [], clinics: [],
        diagnosisCodeSystems: [{ value: 'icd10_who', label: 'ICD-10 WHO' }], generalDiseaseCategories: { respiratologi: 'Respiratologi', reproduksi: 'Reproduksi', lainnya: 'Lainnya' }, procedureCatalogAvailable: false, procedureSearchUrl: '/pelayanan/icd9cm/search',
        dentalOptions: { teeth: ['11', '46', '51', '85'], surfaces: { W: 'Seluruh gigi', O: 'Oklusal', D: 'Distal' }, findings: { caries: 'Karies', sound: 'Sehat', missing: 'Hilang' } },
        today: '2026-10-24', correspondenceTemplates: [],
        visit: {
            id: 1, number: 'K-001', status: 'pemeriksaan', canClaim: false, screeningSubmitted: true, doctorId: 1, clinicId: 1, clinicType, clinic: 'Poli ' + clinicType,
            nurseAssignments: [], nurseAssignmentRevision: 'revision-uji', nurseCandidates: [],
            patient: { id: 1, name: 'Pasien Uji', medicalRecordNumber: 'RM-001', gender: 'P', age: 35, bloodType: null, allergies: 'Tidak ada alergi' },
            examinationFormDefaults: { anamnesis: 'Nyeri sejak kemarin', currentHistory: null, pastHistory: null, familyHistory: null, allergyHistory: 'Tidak ada alergi' },
            screening: null,
            examination: { doctorId: 1, status: 'draft', anamnesis: 'Nyeri sejak kemarin', allergyHistory: 'Tidak ada alergi', physicalExam: 'Kavitas gigi 46', physicalSystems: {}, integrityValid: null, signedAt: null, versions: [] },
            diagnoses: [{ id: 1, code: 'K02.9', name: 'Karies', type: 'utama' }], treatments: [],
            odontogram: clinicType === 'gigi' ? [{ toothFdi: '46', surface: 'O', findingCode: 'caries', notes: 'Kavitas kecil' }] : [],
            prescription: { status: null, items: [], printUrl: null }, letters: [], referrals: [], ...overrides,
        },
    };
}

test('general SOAP directly shares the examination narrative and recorded diagnosis', async () => {
    const props = examinationProps('umum');
    props.initialTab = 'soap';
    const soap = examinationPanel(await renderPage('pelayanan/pemeriksaan/show', props), 'soap');
    assert.match(soap, /Subjektif/);
    assert.match(soap, /Objektif/);
    assert.match(soap, /Asesmen/);
    assert.match(soap, /Rencana/);
    assert.match(soap, /K02\.9 · Karies/);
    assert.match(soap, /id="soap-rps"[^>]*><\/textarea>/);
    assert.doesNotMatch(soap, /id="soap-extraoral"|id="body-location"|id="dental-tooth"/);
});

test('general diagnosis keeps the disease category alongside ICD search and the recorded diagnosis', async () => {
    const props = examinationProps('umum', { diagnoses: [{ id: 1, code: 'N80.0', name: 'Diagnosis dokter', type: 'utama', diseaseCategory: 'Reproduksi' }] });
    props.initialTab = 'diagnosa';
    const panel = examinationPanel(await renderPage('pelayanan/pemeriksaan/show', props), 'diagnosa');
    assert.match(panel, /id="disease-category"/);
    assert.match(panel, /for="disease-category"[^>]*>Kategori penyakit/);
    assert.match(panel, /Cari kode atau uraian/);
    assert.match(panel, /Kategori penyakit:[\s\S]{0,40}Reproduksi/);
});

test('general doctor offers start only after the written decision is ready', async () => {
    for (const clinicType of ['umum']) {
        const consent = { decision: 'accepted', currentId: 1, planMatches: true, requiredReview: true,
            doctorStartRequired: true, url: '/persetujuan-tindakan/1/1' };
        const props = examinationProps(clinicType, {
            treatments: [
                { id: 1, name: 'Tindakan siap', quantity: 1, executionRole: 'dokter', consent },
                { id: 2, name: 'Tindakan menunggu', quantity: 1, executionRole: 'dokter', consent: { ...consent, signaturePending: true } },
                { id: 3, name: 'Tindakan rutin', quantity: 1, executionRole: 'dokter', consent: { ...consent, decision: 'oral', doctorStartRequired: false } },
            ],
        });
        props.initialTab = 'tindakan';
        const panel = examinationPanel(await renderPage('pelayanan/pemeriksaan/show', props), 'tindakan');
        assert.equal((panel.match(/>Mulai tindakan<\/button>/g) ?? []).length, 1);
        assert.match(panel, /Menunggu tanda tangan atau saksi/);
        assert.match(panel, /Lihat sesi tanda tangan/);
        assert.match(panel, /Persetujuan lisan tercatat/);
    }
});

test('dental nurse observation exposes explicit unknown answers and an immediate warning for airway symptoms', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: { id: 1, number: 'K-DENTAL', status: 'screening', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Uji', patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-DENTAL', gender: 'P', age: 35, bloodType: null, allergyHistory: null }, screening: { extraoral_swelling: 'present', dental_red_flags: ['breathing'] }, triage: null, priority: null, printUrl: null, startedAt: '06/11/2026 09:00' },
        staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });
    assert.match(html, /Observasi wajah dan mukosa mulut/);
    assert.doesNotMatch(html, /Kondisi awal dan triase|id="kesadaran-sadar"|id="triase_perawat"/);
    assert.doesNotMatch(html, /id="lingkar_perut"/);
    assert.match(html, /Lokasi keluhan gigi/);
    assert.match(html, /Skala nyeri/);
    assert.match(html, /Sumber informasi/);
    assert.match(html, /Simetri wajah/);
    assert.match(html, /Belum dapat dinilai/);
    assert.match(html, /role="alert"[^>]*>Perlu respons segera/);
    assert.match(html, /Dahulukan pertolongan awal sesuai SOP klinik/);
});

test('dental lesion details remain visible with the saved findings and in the clinical summary', async () => {
    const props = examinationProps('gigi', { odontogram: [{ toothFdi: '46', surface: 'O', findingCode: 'caries', notes: 'Kavitas', details: { icdas: '5', activity: 'active' }, detailSummary: 'ICDAS 5 - Aktif - Dentin' }] });
    props.visit.examination.findingDraft = { tooth_fdi: '46', surfaces: ['O'], finding_code: 'caries', notes: 'Kavitas', details: { icdas: '5', activity: 'active' } };
    props.dentalOptions.detailOptions = { icdas: { 5: '5 - Kavitas dengan dentin terlihat' }, pulpal: { normal: 'Pulpa normal' } };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const { DentalConditionChoices } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-condition-choices.tsx');
    const choices = renderToString(createElement(DentalConditionChoices, { findings: props.dentalOptions.findings, findingCode: 'caries', disabled: false, onSelect() {} }));
    assert.match(choices, /aria-label="Kondisi permukaan gigi"/);
    assert.match(choices, /aria-pressed="true"/);
    assert.match(choices, /Karies/);
    assert.doesNotMatch(html, /id="odo-detail-pulpal"|id="odo-detail-icdas"/);
    assert.match(html, /ICDAS 5 - Aktif - Dentin/);
    assert.match(html, /Peta Gigi/);
});

test('dental examination uses the FDI map, condition dialog and recorded findings table', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps());
    assert.match(html, /id="section-odontogram"/);
    assert.match(html, /Peta Gigi/);
    assert.match(html, /Temuan odontogram tercatat/);
    assert.match(html, /aria-label="Edit temuan gigi 46"/);
    assert.match(html, /Kavitas kecil/);
    assert.doesNotMatch(html, /id="dental-tooth"|Nomor gigi FDI|Pilih temuan/);
    assert.match(html, /id="section-anamnesis"/);
    assert.doesNotMatch(html, /Diagram anatomi dan lokasi keluhan|Tinjauan sebelum selesai|Isian belum disimpan/);
});

test('general examination keeps the body map with physical examination and omits the dental workflow', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum'));
    assert.match(html, /aria-selected="true"[^>]*data-value="anamnesis"/);
    assert.match(html, /Diagram anatomi dan lokasi keluhan/);
    assert.match(examinationPanel(html, 'pemeriksaan'), /Diagram anatomi dan lokasi keluhan/);
    assert.doesNotMatch(examinationPanel(html, 'anamnesis'), /Diagram anatomi|id="pemeriksaan_fisik"/);
    assert.doesNotMatch(html, /data-value="odontogram"|id="dental-tooth"|id="extraoral"/);
});

test('general examination flags a required reassessment when nurse vital signs were not measurable', async () => {
    const props = examinationProps('umum');
    props.visit.screening = { vitalsUnmeasurable: true, priority: 'segera' };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const plan = examinationPanel(html, 'rencana');
    assert.match(plan, /Prioritas darurat atau tanda vital belum terukur/);
    assert.match(plan, /<textarea[^>]*id="catatan"[^>]*required/);
});

test('current dental workflow keeps recorded notes in the SOAP and treatment lists without retired tabs', async () => {
    const props = examinationProps('gigi');
    props.visit.diagnoses = [{ id: 1, code: null, name: 'Diagnosis naratif dokter', type: 'utama', note: 'Pertimbangan diagnosis tersimpan' }];
    props.visit.treatments = [{ id: 1, name: 'Tindakan uji', quantity: 1, executionRole: 'dokter', note: 'Catatan tindakan tersimpan', locationLabel: 'Gigi 46(O)' }];
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const clinical = htmlElementById(html, 'section-anamnesis');
    const treatment = htmlElementById(html, 'section-treatment-medication');
    assert.match(clinical, /Diagnosis naratif dokter/);
    assert.match(clinical, /Pertimbangan diagnosis tersimpan/);
    assert.match(htmlElementById(html, 'dental-objective'), /Kavitas gigi 46/);
    assert.match(treatment, /Tindakan uji/);
    assert.match(treatment, /Catatan tindakan tersimpan/);
    assert.match(treatment, /Gigi 46\(O\)/);
    assert.match(treatment, /Resep tidak wajib/);
    assert.match(treatment, /Tambah obat bila perlu/);
    assert.doesNotMatch(treatment, /id="dental-rx-med"|id="dental-rx-signa"/);
    assert.match(html, /role="tablist"[^>]*aria-label="Jenis temuan pemeriksaan gigi"/);
    assert.match(html, /data-value="soft-tissue"/);
    assert.doesNotMatch(html, /data-value="diagnosa"|data-value="tindakan"|id="pemeriksaan_fisik"/);
});

test('current dental draft keeps diagnosis entry collapsed and empty treatment or prescription actions disabled', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('gigi'));
    assert.match(htmlElementById(html, 'section-diagnosa'), /Cari ICD-10/);
    assert.match(htmlElementById(html, 'section-diagnosa'), /Input manual/);
    assert.doesNotMatch(htmlElementById(html, 'section-diagnosa'), /id="dental-diag-name"|>Tambah diagnosis<\/button>/);
    assert.match(submitButtonMarkup(html, 'Tambah tindakan'), /disabled=""/);
    assert.match(html, /Tambah obat bila perlu/);
    assert.doesNotMatch(html, /Tambah ke resep|id="dental-rx-med"/);
    const draftActions = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].filter(([button]) => button.includes('Simpan draf'));
    assert.equal(draftActions.length, 1);
    assert.doesNotMatch(html, /Simpan anamnesis|Simpan pemeriksaan fisik|Simpan diagnosis banding|Simpan resep luar/);
});

test('mass calculus findings use one expandable row while individual findings stay separate', async () => {
    const groupId = '11111111-1111-4111-8111-111111111111';
    const props = examinationProps('gigi');
    props.initialTab = 'odontogram';
    props.visit.odontogram = [
        { toothFdi: '11', surface: 'W', findingCode: 'calculus', details: { coverage_group_id: groupId }, notes: null },
        { toothFdi: '12', surface: 'W', findingCode: 'calculus', details: { coverage_group_id: groupId }, notes: null },
        { toothFdi: '46', surface: 'O', findingCode: 'caries', notes: 'Temuan satuan' },
    ];
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const table = html.match(/<table[^>]*aria-label="Tabel temuan odontogram"[\s\S]*?<\/table>/)?.[0] ?? '';
    assert.match(html, /<button[^>]*>Cakupan kalkulus<\/button>/);
    assert.match(table, /11–12/);
    assert.match(table, /2[\s\S]{0,30}gigi/);
    assert.match(table, /aria-label="Lihat rincian kalkulus"/);
    assert.match(table, /aria-label="Ubah cakupan kalkulus"/);
    assert.match(table, /aria-label="Hapus kelompok kalkulus"/);
    assert.doesNotMatch(table, />Lihat rincian<|>Ubah cakupan<|>Hapus kelompok</);
    assert.match(table, /Temuan satuan/);
    assert.doesNotMatch(table, /Hapus temuan gigi 11|Hapus temuan gigi 12/);
    assert.match(html, /Kalkulus \/ karang gigi · 11–12 \(2 gigi\)/);
    assert.doesNotMatch(html, /Gigi 11 \(W\) · Kalkulus/);
    const { formatDentalToothRanges } = await server.ssrLoadModule('/resources/js/lib/dental-calculus-group.ts');
    assert.equal(formatDentalToothRanges(['55', '12', '11', '54', '21']), '11–12, 21, 54–55');
});

test('dental waiting screen restores the established header and assessment card order', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('gigi', { examination: null }));
    assert.match(html, /Pemeriksaan poli gigi dan mulut/);
    assert.match(html, /id="nurse-assessment-summary" class="[^"]*rounded-lg bg-neutral-50/);
    assert.match(html, /group-open\/disclosure:hidden">Buka/);
    assert.ok(html.indexOf('Pengkajian awal sudah selesai') < html.indexOf('id="nurse-assessment-summary"'));
});

test('finalized dental history never restores the retired editor or offers a second finalization', async () => {
    const props = examinationProps('gigi');
    props.initialTab = 'rujukan';
    props.visit.treatments = [{ id: 1, name: 'Restorasi UAT', quantity: 1, executionRole: 'dokter', locationLabel: 'Gigi 16(MD), 64', toothFdi: null }];
    props.visit.status = 'selesai';
    props.visit.examination = { ...props.visit.examination, status: 'selesai', signedAt: '25 Oktober 2026', integrityValid: true };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Ringkasan pelayanan gigi/);
    assert.match(html, /Gigi 16\(MD\), 64/);
    assert.match(html, /Riwayat pemeriksaan &amp; koreksi/);
    assert.match(html, /Simpan addendum/);
    assert.doesNotMatch(html, /Cakupan pemeriksaan|Periksa bagian tubuh|Skor OHI-S/);
    assert.match(html, /id="addendum-fisik"/);
    props.visit.examination.clinicalAssessment = { encounter_scope: { mode: 'counseling', reason: 'Konsultasi perawatan', observation: 'Observasi sintetis' } };
    const counseling = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.doesNotMatch(counseling, /Cakupan pemeriksaan|id="addendum-fisik"/);
    assert.match(counseling, /id="addendum-dental-reason"[^>]*>Konsultasi perawatan/);
    assert.match(counseling, /id="addendum-dental-observation"[^>]*>Observasi sintetis/);
    assert.doesNotMatch(html, /role="tablist"|id="dental-steps"|Selesai periksa|Konfirmasi &amp; tanda tangani|id="dental-anamnesis"/);
});

test('completed dental records without a signature stay readable without old tabs or addendum access', async () => {
    const props = examinationProps('gigi', { status: 'selesai' });
    props.visit.examination.status = 'selesai';
    props.initialTab = null;
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /belum memiliki tanda tangan final/);
    assert.match(html, /Ringkasan pelayanan gigi/);
    assert.match(html, /Kavitas gigi 46/);
    assert.match(html, /Lihat odontogram/);
    assert.doesNotMatch(html, /role="tablist"|id="dental-steps"|Simpan addendum|Edit temuan odontogram|id="addendum-reason"/);
    props.initialTab = 'odontogram';
    const chart = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(chart, /dental-surface-chart/);
    assert.doesNotMatch(chart, /role="tablist"|Simpan addendum|Edit temuan odontogram/);
});

test('doctor handover shows only entered nursing answers and measured values', async () => {
    const props = examinationProps('umum', {
        canClaim: true,
        examination: null,
        patient: { id: 1, name: 'Pasien Uji', medicalRecordNumber: 'RM-001', gender: 'P', age: 35, bloodType: null, allergies: 'Alergi profil pasien' },
    });
    props.visit.screening = {
        summary: { 'Keluhan tambahan': null, 'Status alergi saat ini': null, 'Kebutuhan respons awal': null, 'Risiko jatuh': null, 'Skala nyeri': null, 'Catatan Pengkajian': 'Pasien tampak nyaman' },
        systolic: 120, diastolic: 80, pulse: null, temperature: null, oxygenSaturation: null, weight: null, height: null,
        bmi: null, waistCircumference: 82, respiration: null, complaint: 'Batuk sejak dua hari', medicalHistory: null,
        familyHistory: null, allergyHistory: null, painScale: null, fallRisk: null, triage: null, priority: null,
        dentalPainLocation: null, dentalPainTriggers: [], dentalPainDuration: null, dentalMedicalRisks: [], dentalInfectionHistory: [], dentalNotes: null,
    };

    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const handover = htmlElementById(html, 'nurse-assessment-summary');

    assert.match(handover, /Keluhan awal[\s\S]*Batuk sejak dua hari/);
    assert.match(handover, /Tekanan darah[\s\S]*120 \/ 80 mmHg/);
    assert.match(handover, /Lingkar perut[\s\S]*82 cm/);
    assert.doesNotMatch(handover.slice(handover.indexOf('</summary>')), /Alergi profil pasien|Belum diukur|Belum dinilai|Belum dihitung|Belum dicatat/);
    assert.match(handover, /Buka/);
    assert.match(handover, /Tutup/);
    assert.doesNotMatch(handover, /max-h-|overflow-y-auto/);
    assert.match(handover.match(/<details[^>]*>/)?.[0] ?? '', / open(?:=|>)/);
    assert.match(handover, /grid min-w-0 grid-cols-1 gap-4/);
    assert.match(handover, /Pengkajian tambahan/);
    assert.doesNotMatch(html, /aria-label="Tutup informasi pemeriksaan"/);
});

test('dental claim and integrity failures do not expose editable correction actions', async () => {
    const props = examinationProps('gigi', { canClaim: true, examination: null });
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Menunggu pemeriksaan/);
    assert.doesNotMatch(html, /Pemeriksaan terkunci|id="dental-tooth"/);
    assert.doesNotMatch(html, /aria-label="(?:Edit|Hapus) temuan gigi|id="dental-steps"/);

    const signed = examinationProps('gigi');
    signed.visit.status = 'selesai';
    signed.visit.examination = { ...signed.visit.examination, status: 'selesai', signedAt: '24 Oktober 2026', integrityValid: false };
    const invalid = await renderPage('pelayanan/pemeriksaan/show', signed);
    assert.match(invalid, /Catatan perlu diverifikasi/);
    assert.doesNotMatch(invalid, /id="dental-tooth"|id="addendum-reason"/);
});

test('a valid signed dental examination offers reasoned odontogram corrections', async () => {
    const props = examinationProps('gigi');
    props.visit.status = 'selesai';
    props.visit.examination = { ...props.visit.examination, status: 'selesai', signedAt: '24 Oktober 2026', integrityValid: true };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Edit temuan odontogram/);
    assert.doesNotMatch(html, /id="dental-reason"|Simpan addendum odontogram/);
    assert.doesNotMatch(html, /<button[^>]*aria-label="Ubah temuan gigi 46 permukaan O"[^>]*disabled/);
});

test('signed dental odontogram opens as one titled section without a duplicate tab', async () => {
    const props = examinationProps('gigi');
    props.visit.status = 'selesai';
    props.visit.examination = { ...props.visit.examination, status: 'selesai', signedAt: '24 Oktober 2026', integrityValid: true };
    props.initialTab = 'odontogram';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Temuan odontogram/);
    assert.match(html, /Tinjau temuan gigi pada kunjungan ini/);
    assert.match(html, /gunakan tombol ubah untuk mengoreksi temuan/);
    assert.doesNotMatch(html, /Pemeriksaan intraoral di atas|lanjutkan ke diagnosis sebelum mencatat tindakan|id="ringkasan-odontogram"/);
    assert.match(html, /aria-label="Peta gigi FDI"/);
    assert.doesNotMatch(html, /role="tablist"/);
    assert.doesNotMatch(html, /Odontogram kunjungan \(peta gigi FDI\)/);
});

for (const [clinicType, groupLabel, examLabel] of [['gigi', 'Operasional', 'Pemeriksaan Gigi &amp; Mulut'], ['umum', 'Operasional', 'Pemeriksaan Umum']]) {
    test(clinicType + ' doctor navigation uses clinic-specific labels without changing route access', async () => {
        const { default: Layout } = await server.ssrLoadModule('/resources/js/layouts/app-layout.tsx');
        const result = await createInertiaApp({
            page: { component: 'pelayanan/pemeriksaan/show', props: { errors: {}, flash: {}, auth: { user: { id: 1, name: 'Dokter', role: 'dokter', roleLabel: 'Dokter', clinicType } } }, url: '/pelayanan/pemeriksaan/1', version: null, clearHistory: false, encryptHistory: false },
            resolve: () => () => createElement(Layout, null, createElement('p', null, 'Pemeriksaan')),
            render: renderToString, setup: ({ App, props }) => createElement(App, props),
        });
        assert.ok(result.body.includes(groupLabel));
        assert.match(result.body, />Ringkasan<|>Ringkasan<\/h2>/);
        assert.match(result.body, />Penunjang<|>Penunjang<\/h2>/);
        assert.match(result.body, />Laporan<|>Laporan<\/h2>/);
        assert.ok(result.body.includes(examLabel));
        assert.match(result.body, /href="\/pendaftaran\/jadwal-praktik"/);
        assert.match(result.body, /max-w-none/);
    });
}


test('selecting a tooth prefers the matching odontogram history and falls back from whole tooth to a recorded surface', async () => {
    const { preferredOdontogramFinding } = await server.ssrLoadModule('/resources/js/lib/odontogram-selection.ts');
    const findings = [
        { toothFdi: '16', surface: 'O', findingCode: 'caries' },
        { toothFdi: '16', surface: 'V', findingCode: 'restored' },
        { toothFdi: '26', surface: 'W', findingCode: 'crown' },
    ];
    assert.equal(preferredOdontogramFinding(findings, '16', 'O')?.findingCode, 'caries');
    assert.equal(preferredOdontogramFinding(findings, '16', 'W')?.surface, 'O');
    assert.equal(preferredOdontogramFinding(findings, '16', 'M'), undefined);
    assert.equal(preferredOdontogramFinding(findings, '26', 'O')?.surface, 'W');
});

test('removing one selected dental surface keeps the tooth selected for treatment until its last selected finding is removed', async () => {
    const { selectedOdontogramTeeth } = await server.ssrLoadModule('/resources/js/lib/odontogram-selection.ts');
    const findings = [{ toothFdi: '46', surface: 'O' }, { toothFdi: '46', surface: 'D' }, { toothFdi: '85', surface: 'W' }];
    assert.deepEqual(selectedOdontogramTeeth(findings, ['46-O', '46-D', '85-W']), ['46', '85']);
    assert.deepEqual(selectedOdontogramTeeth(findings, ['46-D', '85-W']), ['46', '85']);
    assert.deepEqual(selectedOdontogramTeeth(findings, ['85-W', '48-O']), ['85']);
    assert.deepEqual(selectedOdontogramTeeth(findings, []), []);
});

function examinationPanel(html, value) {
    const opening = html.match(new RegExp('<section\\b[^>]*id="[^"]*-panel-' + value + '"[^>]*>'));
    assert.ok(opening, 'missing examination panel ' + value);
    const tags = /<\/?section\b[^>]*>/g;
    tags.lastIndex = opening.index + opening[0].length;
    let depth = 1;
    for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
        depth += tag[0].startsWith('</') ? -1 : 1;
        if (depth === 0) return html.slice(opening.index, tags.lastIndex);
    }
    assert.fail('unclosed examination panel ' + value);
}

test('general clinical workflow separates history, physical examination, differential diagnosis and follow-up', async () => {
        const props = examinationProps('umum');
        props.initialTab = 'anamnesis';
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        const history = examinationPanel(html, 'anamnesis');
        const physical = examinationPanel(html, 'pemeriksaan');
        const diagnosis = examinationPanel(html, 'diagnosa');
        assert.match(history, /id="anamnesis"/);
        assert.match(history, /id="riwayat-alergi-dokter"/);
        assert.match(history, /Simpan anamnesis/);
        assert.doesNotMatch(history, /id="pemeriksaan_fisik"|id="extraoral"|id="diagnosis-banding"|id="kontrol_berikutnya"|id="edukasi"/);
        assert.match(physical, /id="pemeriksaan_fisik"/);
        assert.match(physical, /Simpan pemeriksaan/);
        assert.doesNotMatch(physical, /id="anamnesis"|id="diagnosis-banding"|id="kontrol_berikutnya"/);
        assert.match(diagnosis, /id="diagnosis-banding"/);
        assert.match(diagnosis, /id="kode_icd10"/);
        assert.match(diagnosis, /Simpan diagnosis banding/);
        assert.ok(diagnosis.indexOf('Diagnosis tercatat') < diagnosis.indexOf('id="diagnosis-banding"'), 'differential diagnosis follows recorded diagnoses');
        assert.doesNotMatch(diagnosis, /id="kontrol_berikutnya"|id="anamnesis"/);
        const followUp = examinationPanel(html, 'rencana');
        assert.match(followUp, /id="rencana-tindak-lanjut"/);
        assert.match(followUp, /Pilihan tindak lanjut/);
        for (const choice of ['Selesai', 'Kontrol / Lanjutan', 'Rujukan', 'Observasi']) assert.match(followUp, new RegExp(choice));
        assert.match(followUp, /id="non-farmakologis"/);
        assert.doesNotMatch(followUp, /id="kontrol_berikutnya"|id="education-details"|id="disposition"/);
        assert.match(followUp, /id="edukasi"/);
        assert.match(followUp, /id="catatan"/);
        assert.match(followUp, /Simpan perawatan &amp; tindak lanjut/);
        assert.ok(html.indexOf('-panel-resep"') < html.indexOf('-panel-rencana"'));
        assert.ok(html.indexOf('-panel-rencana"') < html.indexOf('-panel-rujukan"'));
        assert.doesNotMatch(html, /id="ohis"|Indeks kebersihan mulut|Saran diagnosis dari keluhan|Hasil katalog terminologi/);
        assert.match(physical, /Diagram anatomi/);
        assert.match(physical, /aria-label="Diagram anatomi tubuh"/);
        assert.doesNotMatch(physical, /Tabel temuan pemeriksaan fisik \(0\)|aria-label="Temuan lokasi tercatat"/);
        assert.doesNotMatch(diagnosis, /Diagnosis berdasarkan penilaian dokter|Pertimbangan tindakan sesuai diagnosis/);
        assert.doesNotMatch(physical, /id="extraoral"|id="dental-tooth"/);
});

test('signed dental history uses SOAP groups and opens the odontogram editor only on request', async () => {
    const props = examinationProps('gigi');
    props.initialTab = null;
    props.visit.status = 'selesai';
    props.visit.examination = { ...props.visit.examination, signedAt: '24 Oktober 2026', status: 'selesai', integrityValid: true, followUpDate: '2026-10-30', differentialDiagnosis: 'Periodontitis' };
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /id="addendum-history-title"/);
    assert.match(html, /id="addendum-exam-title"/);
    assert.match(html, /id="addendum-assessment-title"/);
    assert.match(html, /id="addendum-plan-title"/);
    assert.doesNotMatch(html, /id="addendum-ohis"|Skor OHI-S|Indeks kebersihan mulut/);
    assert.match(html, /Edit temuan odontogram/);
    assert.doesNotMatch(html, /aria-label="Peta gigi FDI"/);
    assert.doesNotMatch(html, /id="dental-tooth"|Nomor gigi FDI|Pilih temuan/);
    assert.doesNotMatch(html, /id="pemeriksaan-sections"|id="tab-anamnesis"|SOAP langsung|Koreksi pengkajian sistem dan evaluasi akhir|Status akhir pelayanan/);
    assert.ok(html.indexOf('id="addendum-plan-title"') < html.indexOf('id="addendum-kontrol"'));
});

async function renderRoleNavigation(role, url, clinicType = null, permissions = {}) {
    const { default: Layout } = await server.ssrLoadModule('/resources/js/layouts/app-layout.tsx');
    const result = await createInertiaApp({
        page: { component: 'dashboard/index', props: { errors: {}, flash: {}, auth: { user: { id: 1, name: 'Staf Uji', role, roleLabel: role, clinicType, ...permissions } } }, url, version: null, clearHistory: false, encryptHistory: false },
        resolve: () => () => createElement(Layout, null, createElement('p', null, 'Halaman uji')),
        render: renderToString, setup: ({ App, props }) => createElement(App, props),
    });
    return result.body;
}

test('super administrator and admin poli have distinct scoped navigation', async () => {
    const global = await renderRoleNavigation('super_admin', '/', null, { isSuperAdmin: true });
    assert.match(global, /Pengaturan klinik|Terminologi klinis|Poliklinik &amp; ruang/);
    const scoped = await renderRoleNavigation('admin', '/', 'gigi', { clinicId: 2, clinicName: 'Poli Gigi' });
    assert.match(scoped, /Poliklinik saya/);
    assert.match(scoped, /href="\/master\/poliklinik\/2"/);
    assert.match(scoped, /Admin Poli|admin.*Poli Gigi/);
    assert.doesNotMatch(scoped, /Pengaturan klinik|Terminologi klinis/);
    const registration = await renderRoleNavigation('pendaftaran', '/pendaftaran', 'umum', { clinicId: 1, clinicName: 'Poli Umum' });
    assert.match(registration, /Pendaftaran Poli · Poli Umum/);
});

for (const [role, clinicType, dashboard, primary, categories, linkCount] of [
    ['super_admin', null, '/', '/pelayanan/antrian', ['Ringkasan', 'Operasional', 'Pengelolaan', 'Akun'], 22],
    ['admin', null, '/', '/pelayanan/antrian', ['Ringkasan', 'Operasional', 'Pengelolaan', 'Akun'], 18],
    ['pendaftaran', null, '/pendaftaran', '/pendaftaran/pendaftaran-baru', ['Ringkasan', 'Operasional', 'Pengelolaan', 'Laporan', 'Akun'], 9],
    ['perawat', 'umum', '/perawat/dashboard', '/pelayanan/screening', ['Ringkasan', 'Operasional', 'Koordinasi layanan', 'Laporan', 'Akun'], 10],
    ['perawat', 'gigi', '/perawat/dashboard', '/pelayanan/screening', ['Ringkasan', 'Operasional', 'Koordinasi layanan', 'Laporan', 'Akun'], 10],
    ['dokter', 'umum', '/dokter', '/pelayanan/pemeriksaan', ['Ringkasan', 'Operasional', 'Penunjang', 'Laporan', 'Akun'], 16],
    ['dokter', 'gigi', '/dokter', '/pelayanan/pemeriksaan', ['Ringkasan', 'Operasional', 'Penunjang', 'Laporan', 'Akun'], 16],
    ['farmasi', null, '/farmasi/dashboard', '/pelayanan/farmasi', ['Ringkasan', 'Operasional', 'Pengelolaan obat', 'Laporan', 'Akun'], 12],
]) {
    test(role + ' ' + (clinicType ?? '') + ' groups its menus and places primary work immediately after dashboard', async () => {
        const html = await renderRoleNavigation(role, primary, clinicType);
        const navigation = html.match(/<nav\b[^>]*aria-label="Navigasi utama"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
        assert.ok(navigation);
        const links = [...navigation.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((match) => match[1]);
        assert.deepEqual(links.slice(0, 2), [dashboard, primary]);
        assert.equal(links.length, linkCount, 'menu count matches the role scope');
        assert.equal(new Set(links).size, links.length, 'each destination appears once');
        assert.equal(links.includes('/pendaftaran/rujukan-internal'), role === 'pendaftaran');
        assert.equal(links.includes('/master/template-persetujuan'), role === 'super_admin');
        if (role === 'super_admin' || role === 'admin') assert.ok(links.includes('/laporan/daftar-kunjungan'));
        if (role === 'dokter') {
            assert.ok(links.includes('/dokter/rekap-pasien'));
            assert.ok(links.includes('/dokter/tindakan'));
            assert.ok(links.includes('/dokter/kunjungan'));
            assert.ok(!links.includes('/dokter/laporan/kunjungan'));
            assert.ok(navigation.indexOf('/dokter/tindakan') < navigation.indexOf('Penunjang'));
            assert.ok(navigation.indexOf('/dokter/kunjungan') > navigation.indexOf('Penunjang'));
        }
        if (role === 'farmasi') assert.ok(links.includes('/farmasi/laporan/rekap-obat') && links.includes('/stok/laporan-riwayat'));
        assert.ok(links.includes('/profile'));
        const labels = [...navigation.matchAll(/<h2\b[^>]*>([^<]+)<\/h2>/g)].map((match) => match[1]);
        assert.deepEqual(labels, categories);
        const activeLinks = navigation.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
        assert.equal(activeLinks.length, 1);
        assert.ok(activeLinks[0].includes('href="' + primary + '"'));
        for (const href of links) {
            const selectedPage = await renderRoleNavigation(role, `${href}${href === '/' ? '' : '/'}?menu=1#top`, clinicType);
            const selectedNavigation = selectedPage.match(/<nav\b[^>]*aria-label="Navigasi utama"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
            const selected = selectedNavigation.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
            assert.equal(selected.length, 1, `${role}: exactly one active menu for ${href}`);
            assert.ok(selected[0].includes(`href="${href}"`), `${role}: correct active menu for ${href}`);
        }
    });
}

for (const canManageMedicines of [undefined, false, true]) {
    test(`pharmacy navigation keeps dashboard first and scopes its catalog (access: ${canManageMedicines})`, async () => {
        for (const [path, selected] of [
            ['/farmasi/dashboard', '/farmasi/dashboard'],
            ['/pelayanan/farmasi/7', '/pelayanan/farmasi'],
            ['/stok/persediaan/7?tab=mutasi', '/stok/persediaan'],
            ...(canManageMedicines ? [['/master/obat/7/edit', '/master/obat']] : []),
        ]) {
            const html = await renderRoleNavigation('farmasi', path, null, { canManageMedicines });
            const navigation = html.match(/<nav\b[^>]*aria-label="Navigasi utama"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
            assert.ok(navigation);
            const links = [...navigation.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((match) => match[1]);
            assert.deepEqual(links.slice(0, 2), ['/farmasi/dashboard', '/pelayanan/farmasi']);
            assert.equal(new Set(links).size, links.length);
            assert.equal(links.includes('/master/obat'), Boolean(canManageMedicines));
            assert.doesNotMatch(navigation, /Katalog klinik/);
            if (canManageMedicines) {
                assert.ok(navigation.indexOf('Pengelolaan obat') < navigation.indexOf('href="/master/obat"'));
                assert.ok(navigation.indexOf('href="/master/obat"') < navigation.indexOf('href="/stok/persediaan"'));
                assert.match(navigation, /aria-label="Master obat &amp; BHP"/);
            }
            const active = navigation.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
            assert.equal(active.length, 1);
            assert.ok(active[0].includes(`href="${selected}"`));
        }
    });
}

test('admin shared reports select their own submenu and retain the report hub breadcrumb', async () => {
    const html = await renderRoleNavigation('admin', '/laporan/kunjungan');
    const navigation = html.match(/<nav\b[^>]*aria-label="Navigasi utama"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    const breadcrumb = html.match(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.match(navigation, /<a[^>]*aria-current="page"[^>]*href="\/laporan\/kunjungan"/);
    assert.match(breadcrumb, /href="\/admin\/laporan"/);
});

test('doctor breadcrumbs omit links from other role menus while admin retains its own parent links', async () => {
    const doctor = await renderRoleNavigation('dokter', '/pelayanan/pasien/7/rekam-medis', 'gigi');
    const doctorBreadcrumb = doctor.match(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(doctorBreadcrumb);
    assert.doesNotMatch(doctorBreadcrumb, /href="\/pelayanan\/pasien"/);
    const admin = await renderRoleNavigation('admin', '/master/obat/7/stok');
    const adminBreadcrumb = admin.match(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.match(adminBreadcrumb, /href="\/master\/obat"/);
});


test('clinical answer normalization keeps unknown answers separate from confirmed absence and real history', async () => {
    const { normalizeClinicalAnswer } = await server.ssrLoadModule('/resources/js/lib/clinical-answer.ts');
    const { isReportedAllergy } = await server.ssrLoadModule('/resources/js/lib/allergy-status.ts');
    for (const value of [null, '', 'Belum dicatat', ' Belum di catat. ', 'BELUM   DIISI!', 'Belum dikaji', 'belum_diketahui', '—']) {
        assert.equal(normalizeClinicalAnswer(value), null);
        assert.equal(isReportedAllergy(value), false);
    }
    assert.equal(normalizeClinicalAnswer('Tidak ada riwayat penyakit keluarga menurut pasien'), 'Tidak ada riwayat penyakit keluarga menurut pasien');
    assert.equal(normalizeClinicalAnswer('  Hipertensi pada ayah  '), 'Hipertensi pada ayah');
    assert.equal(normalizeClinicalAnswer('Belum dicatat; pasien menyebut alergi penisilin'), 'Belum dicatat; pasien menyebut alergi penisilin');
    assert.equal(isReportedAllergy('Belum dicatat; pasien menyebut alergi penisilin'), true);
});

for (const clinicType of ['umum']) {
    test(clinicType + ' doctor history leaves placeholders empty and offers explicit absence confirmation', async () => {
        const props = examinationProps(clinicType);
        props.initialTab = 'anamnesis';
        props.visit.patient.allergies = 'Belum diisi';
        props.visit.examinationFormDefaults = { ...props.visit.examinationFormDefaults, currentHistory: 'Belum diketahui', pastHistory: 'Belum di catat', familyHistory: 'Belum dicatat', allergyHistory: 'BELUM DIISI.' };
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        const history = examinationPanel(html, 'anamnesis');
        for (const id of ['rps', 'rpd', 'riwayat-keluarga', 'riwayat-alergi-dokter']) {
            const textarea = history.match(new RegExp('<textarea\\b[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)<\\/textarea>'));
            assert.ok(textarea, id + ' should be available');
            assert.equal(textarea[1], '', id + ' should not copy a placeholder into a clinical answer');
        }
        for (const id of ['rpd', 'riwayat-keluarga', 'riwayat-alergi-dokter']) {
            const checkbox = history.match(new RegExp('<button\\b[^>]*id="' + id + '-none"[^>]*>'))?.[0];
            assert.ok(checkbox);
            assert.match(checkbox, /aria-checked="false"/);
        }
        assert.match(history, /hanya setelah dikonfirmasi/);
        assert.doesNotMatch(html, /Peringatan alergi/);
        assert.doesNotMatch(history, /border-red-300/);
    });
}

test('confirmed absence is displayed explicitly while real inherited histories remain intact', async () => {
    const props = examinationProps('umum');
    props.visit.examinationFormDefaults.pastHistory = 'Tidak ada riwayat penyakit dahulu menurut pasien';
    props.visit.examinationFormDefaults.familyHistory = 'Hipertensi pada ayah';
    props.visit.examinationFormDefaults.allergyHistory = 'Penisilin';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const history = examinationPanel(html, 'anamnesis');
    assert.match(history, /id="rpd"[^>]*>Tidak ada riwayat penyakit dahulu menurut pasien<\/textarea>/);
    assert.match(history.match(/<button\b[^>]*id="rpd-none"[^>]*>/)?.[0], /aria-checked="true"/);
    assert.match(history, /id="riwayat-keluarga"[^>]*>Hipertensi pada ayah<\/textarea>/);
    assert.match(history.match(/<button\b[^>]*id="riwayat-keluarga-none"[^>]*>/)?.[0], /aria-checked="false"/);
    assert.doesNotMatch(history.match(/<button\b[^>]*id="riwayat-keluarga-none"[^>]*>/)?.[0], /\sdisabled(?:=|\s|>)/);
    assert.match(history, /id="riwayat-alergi-dokter"[^>]*>Penisilin<\/textarea>/);
    assert.match(html, /Konteks klinis pasien/);
    assert.match(html, /Penisilin/);
});


test('intraoral narrative keeps saved findings attached to the recorded surfaces without inferring clinical results', async () => {
    const { dentalIntraoralNarrative } = await server.ssrLoadModule('/resources/js/lib/dental-intraoral-narrative.ts');
    const options = { findings: { caries: 'Karies', sound: 'Sehat' } };
    const caries = { toothFdi: '21', findingCode: 'caries', detailSummary: 'Dentin', notes: 'Tepi email putih kecokelatan' };
    assert.equal(dentalIntraoralNarrative([
        { ...caries, surface: 'M' },
        { ...caries, surface: 'L' },
        { ...caries, surface: 'D', detailSummary: null, notes: 'Belum diketahui' },
        { toothFdi: '11', surface: 'M', findingCode: 'sound' },
    ], 'Mukosa labial dalam batas normal.', options), [
        'Gigi 11: Sehat pada permukaan Mesial (M).',
        'Gigi 21: Karies pada permukaan Mesial (M), Palatal (L). Dentin. Catatan: Tepi email putih kecokelatan. Karies pada permukaan Distal (D).',
        'Ringkasan odontogram: Mukosa labial dalam batas normal.',
    ].join('\n\n'));
    assert.equal(dentalIntraoralNarrative([], 'Belum dicatat', options), '');
});

test('intraoral draft updates generated values and preserves an existing clinical note', async () => {
    const { syncIntraoralNarrative } = await server.ssrLoadModule('/resources/js/lib/dental-intraoral-narrative.ts');
    const original = 'Gigi 46: Karies pada permukaan Oklusal (O).';
    const updated = 'Gigi 46: Restorasi pada permukaan Oklusal (O).';
    const written = 'Gingiva regio anterior tampak merah.';
    assert.equal(syncIntraoralNarrative('', '', original), original);
    assert.equal(syncIntraoralNarrative(original, original, updated), updated);
    assert.equal(syncIntraoralNarrative(original, original, ''), '');
    assert.equal(syncIntraoralNarrative(written, original, updated), written);
    assert.equal(syncIntraoralNarrative(original, original, 'a'.repeat(10001)), '');

});

test('dental historical summary counts distinct teeth and retains recorded surfaces', async () => {
    const { DentalExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const props = examinationProps('gigi');
    props.initialTab = 'diagnosa';
    props.visit.examination.extraoralExam = 'Tidak tampak pembengkakan';
    props.visit.odontogram.push(
        { toothFdi: '46', surface: 'D', findingCode: 'caries', notes: 'Kavitas distal' },
        { toothFdi: '85', surface: 'W', findingCode: 'legacy', notes: null },
    );

    const summary = renderToString(createElement(DentalExaminationSummary, {
        anamnesis: props.visit.examination.anamnesis,
        intraoralExam: props.visit.examination.physicalExam,
        extraoralExam: props.visit.examination.extraoralExam,
        findings: props.visit.odontogram,
        options: props.dentalOptions,
        hasUnsavedChanges: false,
        onReview() {},
    })).replace(/<!--.*?-->/g, '');
    assert.match(summary, /Ringkasan pemeriksaan &amp; odontogram/);
    assert.match(summary, /aria-controls="dental-examination-summary-content"[^>]*aria-expanded="true"/);
    assert.match(summary, />2 gigi</);
    assert.match(summary, />3 temuan</);
    assert.match(summary, /Nyeri sejak kemarin/);
    assert.match(summary, /Kavitas gigi 46/);
    assert.match(summary, /Tidak tampak pembengkakan/);
    assert.match(summary, /aria-label="Ringkasan temuan odontogram"/);
    assert.match(summary, /Oklusal[\s\S]*Kavitas kecil[\s\S]*Distal[\s\S]*Kavitas distal/);
    assert.match(summary, />legacy</, 'unrecognized historical finding codes must remain visible');
    assert.match(summary, /aria-label="Tinjau pemeriksaan dan odontogram"/);
    assert.doesNotMatch(summary, /Ada perubahan belum disimpan/);
});

test('diagnosis summary orders primary diagnoses without mutating historical records', async () => {
    const { DiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const props = examinationProps('gigi');
    props.initialTab = 'tindakan';
    props.visit.diagnoses = [
        { id: 2, code: 'K05.1', codeSystem: 'legacy_system', name: 'Gingivitis kronis', type: 'tambahan' },
        { id: 1, code: 'K02.9', codeSystem: 'icd10_who', name: 'Karies dentin', type: 'utama' },
    ];
    props.visit.examination.differentialDiagnosis = 'Pulpitis reversibel';

    const summary = renderToString(createElement(DiagnosisSummary, {
        diagnoses: props.visit.diagnoses,
        differentialDiagnosis: props.visit.examination.differentialDiagnosis,
        codeSystems: props.diagnosisCodeSystems,
        hasUnsavedChanges: false,
        onReview() {},
    }));
    assert.match(summary, /Ringkasan diagnosis/);
    assert.match(summary, /aria-label="Ringkasan diagnosis tercatat"/);
    const table = summary.match(/<table[^>]*aria-label="Ringkasan diagnosis tercatat"[\s\S]*?<\/table>/)?.[0];
    assert.ok(table);
    assert.match(table, />Catatan<\/th>/);
    const cells = [...table.matchAll(/<(?:th|td)\b[^>]*class="([^"]*)"/g)];
    cells.forEach(([, className], index) => {
        assert.match(className, index % 2 === 1 ? /text-left/ : /text-center/);
    });
    assert.ok(summary.indexOf('Karies dentin') < summary.indexOf('Gingivitis kronis'));
    assert.match(summary, /ICD-10 WHO/);
    assert.match(summary, /legacy_system/);
    assert.match(summary, /Diagnosis banding[\s\S]*Pulpitis reversibel/);
    assert.match(summary, /aria-label="Tinjau diagnosis"/);
    assert.doesNotMatch(summary, /Pastikan tepat satu diagnosis utama/);
    assert.equal(props.visit.diagnoses[0].code, 'K05.1', 'summarizing must not reorder the original recorded diagnoses');
});

test('dental workflow summaries preserve unknown assessments and explain missing diagnoses without inventing normal results', async () => {
    const { DentalExaminationSummary, DiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const examSummary = renderToString(createElement(DentalExaminationSummary, {
        anamnesis: null, intraoralExam: null, extraoralExam: null, findings: [],
        options: { surfaces: {}, findings: {} }, hasUnsavedChanges: false, onReview() {},
    }));
    const diagSummary = renderToString(createElement(DiagnosisSummary, {
        diagnoses: [], differentialDiagnosis: null, codeSystems: [], hasUnsavedChanges: false, onReview() {},
    }));

    assert.match(examSummary, /Belum ada temuan odontogram tersimpan/);
    assert.doesNotMatch(examSummary, /Pemeriksaan intraoral<\/dt>|Pemeriksaan ekstraoral<\/dt>/);
    assert.doesNotMatch(examSummary, /Nyeri sejak kemarin|Normal|Tidak ada kelainan/);
    assert.match(diagSummary, /Belum ada diagnosis tersimpan/);
    assert.match(diagSummary, /Catat diagnosis pada tab Diagnosis sebelum melanjutkan/);
    assert.match(diagSummary, /Diagnosis banding<\/dt><dd[^>]*>Belum dicatat/);

    const general = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum'));
    assert.doesNotMatch(general, /id="dental-examination-summary"|id="dental-diagnosis-summary"/);
});

test('dental summaries identify pending edits and require exactly one main diagnosis', async () => {
    const { DentalExaminationSummary, DiagnosisSummary: DentalDiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const diagnosis = (hasUnsavedChanges, diagnoses) => renderToString(createElement(DentalDiagnosisSummary, {
        diagnoses, differentialDiagnosis: 'Diagnosis banding tersimpan', codeSystems: [], hasUnsavedChanges, onReview() {},
    }));
    const additional = [{ id: 1, code: 'K02.9', name: 'Karies tersimpan', type: 'tambahan' }];

    const examination = renderToString(createElement(DentalExaminationSummary, {
        anamnesis: 'Keluhan tersimpan', intraoralExam: 'Kavitas tersimpan', extraoralExam: 'Belum dicatat',
        findings: [], options: { findings: {}, surfaces: {} }, hasUnsavedChanges: true, onReview() {},
    }));
    assert.match(examination, /Ada perubahan belum disimpan/);
    assert.match(examination, /Simpan di tab Anamnesis atau Pemeriksaan &amp; odontogram/);
    assert.match(examination, /Kavitas tersimpan/);
    assert.doesNotMatch(examination, /Pemeriksaan ekstraoral<\/dt>/);
    const pending = diagnosis(true, additional);
    assert.match(pending, /Ada perubahan belum disimpan/);
    assert.match(pending, /Simpan di tab Diagnosis/);
    assert.match(pending, /Diagnosis banding tersimpan/);
    assert.match(pending, /Pastikan tepat satu diagnosis utama/);
    const saved = diagnosis(false, additional.map((item) => ({ ...item, type: 'utama' })));
    assert.doesNotMatch(saved, /Ada perubahan belum disimpan|Pastikan tepat satu diagnosis utama/);
    assert.match(diagnosis(false, [{ ...additional[0], type: 'utama' }, { ...additional[0], id: 2, type: 'utama' }]), /Pastikan tepat satu diagnosis utama/);
});

test('dental workflow summaries escape clinical text in findings and diagnoses', async () => {
    const unsafe = '<img src=x onerror=alert(1)>';
    const props = examinationProps('gigi');
    props.visit.examination.physicalExam = unsafe;
    props.visit.examination.differentialDiagnosis = unsafe;
    props.visit.odontogram[0].notes = unsafe;
    props.visit.diagnoses[0].name = unsafe;

    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    for (const id of ['section-odontogram', 'section-diagnosa']) {
        const panel = htmlElementById(html, id);
        assert.match(panel, /&lt;img src=x onerror=alert\(1\)&gt;/);
        assert.doesNotMatch(panel, /<img src=x onerror=alert\(1\)>/);
    }
});


test('general diagnosis exposes physical summary button on suggestions card and GeneralExaminationSummary omits unanswered systems', async () => {
    const { GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const props = examinationProps('umum');
    props.initialTab = 'diagnosa';
    props.visit.examination.anamnesis = 'Batuk sejak tiga hari';
    props.visit.examination.physicalExam = 'Ronki basal kanan';
    props.visit.examination.physicalSystems = { Thorax: 'Ronki kanan', Neurologis: 'Belum dicatat', Abdomen: '', Kulit: 'Ruam lengan' };

    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const diagnosis = examinationPanel(html, 'diagnosa');
    assert.match(html, /aria-selected="true"[^>]*data-value="diagnosa"/);
    assert.doesNotMatch(diagnosis, /id="general-examination-summary"/);
    assert.doesNotMatch(diagnosis, /Usulan kode berdasarkan temuan/);
    assert.match(diagnosis, /Ringkasan pemeriksaan/);
    assert.match(diagnosis, /aria-controls="general-diagnosis-findings"/);
    assert.match(diagnosis, /Temuan(?:<!-- -->)? tersimpan \((?:<!-- -->)?\d+/);
    assert.match(diagnosis, /aria-label="Temuan asal usulan diagnosis"/);

    const summary = renderToString(createElement(GeneralExaminationSummary, {
        anamnesis: props.visit.examination.anamnesis,
        physicalExam: props.visit.examination.physicalExam,
        physicalSystems: props.visit.examination.physicalSystems,
        bodyMap: props.visit.examination.bodyMap,
        hasUnsavedChanges: false,
        onReview() {},
    })).replace(/<!--.*?-->/g, '');
    assert.match(summary, /id="general-examination-summary"/);
    assert.match(summary, /Batuk sejak tiga hari/);
    assert.match(summary, /Ronki basal kanan/);
    assert.match(summary, /Thorax[\s\S]*Ronki kanan/);
    assert.match(summary, /Kulit[\s\S]*Ruam lengan/);
    assert.match(summary, />2 temuan dicatat</);
    assert.doesNotMatch(summary, /Neurologis|Abdomen|odontogram|Pemeriksaan intraoral|Pemeriksaan ekstraoral/);
    assert.match(summary, /aria-label="Tinjau pemeriksaan fisik"/);
});

test('general treatment tab omits inline summaries while DiagnosisSummary displays ICD-10 WHO and differential diagnosis', async () => {
    const { DiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const props = examinationProps('umum');
    props.initialTab = 'tindakan';
    props.treatments = [{ id: 3, name: 'Tindakan master uji', icd9Code: '93.94' }];
    props.visit.diagnoses = [
        { id: 2, code: 'R05', codeSystem: 'icd10_who', name: 'Batuk', type: 'tambahan' },
        { id: 1, code: 'J06.9', codeSystem: 'icd10_who', name: 'Infeksi saluran napas atas', type: 'utama' },
    ];
    props.visit.examination.differentialDiagnosis = 'Bronkitis akut';

    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const treatment = examinationPanel(html, 'tindakan');
    assert.match(html, /aria-selected="true"[^>]*data-value="tindakan"/);
    assert.doesNotMatch(treatment, /id="general-diagnosis-summary"|id="general-treatment-examination-summary"|Konteks klinis untuk tindakan/);

    const summary = renderToString(createElement(DiagnosisSummary, {
        id: 'general-diagnosis-summary',
        diagnoses: props.visit.diagnoses,
        differentialDiagnosis: props.visit.examination.differentialDiagnosis,
        codeSystems: props.diagnosisCodeSystems,
        hasUnsavedChanges: false,
        onReview() {},
    }));
    assert.match(summary, /id="general-diagnosis-summary"/);
    assert.match(summary, /ICD-10 WHO/);
    assert.ok(summary.indexOf('Infeksi saluran napas atas') < summary.indexOf('Batuk'));
    assert.match(summary, /Bronkitis akut/);
    assert.match(summary, /aria-label="Tinjau diagnosis"/);
    assert.doesNotMatch(summary, /odontogram|Gigi FDI/);
});

test('general summaries keep unknown results neutral, flag unsaved changes and escape recorded clinical text', async () => {
    const { GeneralExaminationSummary, DiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const emptyExam = renderToString(createElement(GeneralExaminationSummary, {
        anamnesis: null, physicalExam: null, physicalSystems: {}, bodyMap: null, hasUnsavedChanges: false, onReview() {},
    }));
    const emptyDiag = renderToString(createElement(DiagnosisSummary, {
        diagnoses: [], differentialDiagnosis: null, codeSystems: [], hasUnsavedChanges: false, onReview() {},
    }));
    assert.match(emptyExam, /Belum ada temuan fisik tersimpan/);
    assert.doesNotMatch(emptyExam, /Ringkasan pemeriksaan fisik<\/dt>/);
    assert.doesNotMatch(emptyExam, /Nyeri sejak kemarin|Normal|Tidak ada kelainan/);
    assert.match(emptyDiag, /Belum ada diagnosis tersimpan/);

    const unsafe = '<script>alert(1)</script>';
    const pending = renderToString(createElement(GeneralExaminationSummary, {
        anamnesis: 'Keluhan tersimpan', physicalExam: unsafe, physicalSystems: { Thorax: unsafe, Kulit: 'Belum diketahui' },
        hasUnsavedChanges: true, onReview() {},
    }));
    assert.match(pending, /Ada perubahan belum disimpan/);
    assert.match(pending, /Simpan di tab Anamnesis atau Pemeriksaan/);
    assert.match(pending, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(pending, /<script>|>Kulit<|>Belum diketahui</);
});

function attachDerivedState(ts, ast, scope, names) {
    function collect(node) {
        if (ts.isVariableDeclaration(node) && names.includes(node.name.getText(ast)) && node.initializer) {
            const code = ts.transpileModule('const value = ' + node.initializer.getText(ast) + ';', { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
            Object.defineProperty(scope, node.name.getText(ast), { configurable: true, enumerable: true, get: () => runInNewContext('(() => { ' + code + '\nreturn value; })()', scope) });
        }
        ts.forEachChild(node, collect);
    }
    collect(ast);
}

async function clinicalSaveHarness(pendingBodyFinding = false) {
    const { default: ts } = await import('typescript');
    const path = new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url);
    const source = readFileSync(path, 'utf8');
    const ast = ts.createSourceFile(path.pathname, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const functions = [];
    function collect(node) {
        if (ts.isFunctionDeclaration(node) && ['advanceSection', 'confirmSave', 'submitClinicalSection', 'submitForm', 'canSubmitEntry', 'submitAddendum', 'submitDentalFinding', 'focusDentalErrors', 'focusExaminationErrors'].includes(node.name?.text)) functions.push(node.getText(ast));
        ts.forEachChild(node, collect);
    }
    collect(ast);
    assert.equal(functions.length, 9);
    const requests = [];
    const posts = [];
    const formNames = ['examinationForm', 'physicalForm', 'differentialForm', 'followUpForm', 'diagnosisForm', 'treatmentForm', 'prescriptionForm', 'externalPrescriptionForm', 'letterForm', 'referralForm', 'addendumForm', 'dentalForm'];
    const forms = Object.fromEntries(formNames.map((name) => [name, {
        data: { note: 'Isian dokter ' + name }, isDirty: true, processing: false, resets: 0, defaults: null,
        transform(callback) { this.transformData = callback; return this; },
        post(url, options) { this.processing = true; posts.push({ name, url, options }); },
        setDefaults(data) { this.defaults = data; this.isDirty = false; },
        setData(data, value) { this.data = typeof data === 'string' ? { ...this.data, [data]: value } : typeof data === 'function' ? data(this.data) : data; },
        reset() { this.resets++; this.isDirty = false; },
    }]));
    Object.assign(forms.examinationForm.data, { review_of_systems: {} });
    Object.assign(forms.diagnosisForm.data, { is_manual: true, nama_diagnosa: 'Diagnosis dokter', kode_icd10: '', code_system: 'manual', disease_category: 'respiratologi', disease_category_other: '' });
    Object.assign(forms.treatmentForm.data, { terminology_id: '1', jumlah: '1' });
    Object.assign(forms.prescriptionForm.data, { obat_id: '1', jumlah: '1', aturan_pakai: '1 x 1 tablet', allergy_override_reason: '' });
    Object.assign(forms.externalPrescriptionForm.data, { nama_obat: 'Obat luar', jumlah: '1', aturan_pakai: '1 x 1 tablet', allergy_override_reason: '' });
    Object.assign(forms.letterForm.data, { tanggal: '2026-10-26', nomor_surat: '', surat_template_id: '', konten: 'Isi surat' });
    Object.assign(forms.referralForm.data, { ke_poli_id: '2' });
    Object.assign(forms.addendumForm.data, { reason: 'Koreksi hasil pemeriksaan pasien', pemeriksaan_fisik: 'Temuan terbaru' });
    Object.assign(forms.dentalForm.data, { tooth_fdi: '46', surface: 'O', surfaces: [], finding_code: 'caries', notes: 'Kavitas baru', reason: '', details: {} });
    const code = ts.transpileModule(functions.join('\n'), { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText;
    const scope = {
        ...forms, isDental: false, visit: { id: 17, clinicId: 1, examination: null, odontogram: [] }, diagnosisCodeSystem: 'icd10_who', bodyFindingPending: pendingBodyFinding, addendumBodyPending: false, toast: { error() {} },
        canEdit: true, canCorrect: false, prescriptionEditable: true, matchedClinicAllergy: null, matchedExternalAllergy: null, treatmentMode: 'icd9cm', addendumDefaults: { reason: '', pemeriksaan_fisik: 'Temuan awal' }, dentalAssessmentSummary: '', assessmentManual: '', dentalFindingDetails: (_, details) => details,
        normalizeClinicalAnswer: (value) => value?.trim() || null,
        confirmAction(description, action, actionLabel, title) { requests.push({ description, action, actionLabel, title }); },
        setActiveTab() { assert.fail('saving must not change the active tab'); },
        navigateSection() { assert.fail('saving must not scroll or navigate to another section'); },
        setSelectedProcedure() {}, setProcedureQuery() {}, setProcedureResults() {}, setSelectedDentalFindingKeys() {}, setDentalFindingDialogOpen() {},
        dentalDiagnosisQueue: [],
    };
    Object.defineProperty(scope, 'saving', { get: () => Object.values(forms).some((form) => form.processing) });
    attachDerivedState(ts, ast, scope, ['savedAnamnesis', 'anamnesisChanged', 'physicalChanged', 'sectionSaveAllowed', 'isAfter48Hours', 'addendumChanged', 'canSaveAddendum', 'dentalFindingUsesNaturalTooth', 'selectedDentalRecord', 'dentalFindingChanged', 'canSaveDentalFinding']);
    const handlers = runInNewContext(code + '\n({ advanceSection, submitClinicalSection, submitForm, canSubmitEntry, submitAddendum, submitDentalFinding })', scope);
    return { handlers, forms, requests, posts, scope, event: { preventDefault() {} } };
}

test('Lanjut ke tindakan waits for the diagnosis save and stays put on validation failure', async () => {
    const { handlers, forms, posts, requests, scope } = await clinicalSaveHarness();
    const navigations = [];
    const messages = [];
    Object.assign(scope, {
        physicalTab: 'pemeriksaan',
        hasDiagnosisDraft: true,
        document: { querySelector: () => null },
        saveClinicalDraft(_automatic, _keys, complete) { complete(); },
        navigateSection(tab) { navigations.push(tab); },
        toast: { error(message) { messages.push(message); } },
    });

    handlers.advanceSection('diagnosa', 'tindakan');
    assert.equal(posts.length, 1);
    assert.equal(posts[0].url, '/pelayanan/pemeriksaan/17/diagnosa');
    assert.equal(requests.length, 0);
    assert.deepEqual(navigations, []);

    posts[0].options.onError({ kode_icd10: 'Periksa kode diagnosis.' });
    assert.deepEqual(messages, ['Periksa kode diagnosis.']);
    assert.deepEqual(navigations, []);

    forms.diagnosisForm.processing = false;
    handlers.advanceSection('diagnosa', 'tindakan');
    posts[1].options.onSuccess();
    assert.deepEqual(navigations, ['tindakan']);
});

test('Lanjut dari resep menyimpan entri lengkap dan menahan isian atau respons yang gagal', async () => {
    const { handlers, forms, posts, scope } = await clinicalSaveHarness();
    const navigations = [];
    const messages = [];
    Object.assign(scope, {
        physicalTab: 'pemeriksaan', hasDiagnosisDraft: false, unsavedSections: [],
        document: { querySelector: () => null },
        saveClinicalDraft(_automatic, _keys, complete) { complete(); },
        navigateSection(tab) { navigations.push(tab); },
        toast: { error(message) { messages.push(message); } },
    });
    forms.prescriptionForm.data.aturan_pakai = '';
    handlers.advanceSection('resep', 'rencana');
    assert.equal(posts.length, 0);
    assert.deepEqual(navigations, []);
    assert.match(messages[0], /aturan pakai/);

    forms.prescriptionForm.data.aturan_pakai = '2 x 1 tablet sesudah makan';
    handlers.advanceSection('resep', 'rencana');
    assert.equal(posts[0].url, '/pelayanan/pemeriksaan/17/resep');
    assert.deepEqual(navigations, []);
    posts[0].options.onError({ aturan_pakai: 'Periksa aturan pakai.' });
    assert.deepEqual(navigations, []);
    forms.prescriptionForm.processing = false;
    handlers.advanceSection('resep', 'rencana');
    posts[1].options.onSuccess();
    assert.deepEqual(navigations, ['rencana']);
});

test('pola aturan pakai tersedia tanpa mengunci instruksi klinis bebas', async () => {
    const { MedicineInstruction } = await server.ssrLoadModule('/resources/js/components/obat-langsung/medicine-instruction.tsx');
    const html = renderToString(createElement(MedicineInstruction, { id: 'instruction-test', value: 'sesuai penilaian dokter', unit: 'tablet', onChange() {} }));
    assert.match(html, /id="instruction-test"/);
    assert.match(html, /value="sesuai penilaian dokter"/);
    for (const pattern of ['1 x 1', '2 x 1', '3 x 1', '1 x 2', '2 x 2']) assert.match(html, new RegExp(`>${pattern}<`));
    assert.equal((html.match(/aria-pressed="false"/g) ?? []).length, 5);
});

test('saving clinical sections executes immediately in one click, preserves position and retains entered data until a successful response', async () => {
    for (const [section, name] of [
        ['anamnesis', 'examinationForm'],
        ['pemeriksaan', 'physicalForm'],
        ['diagnosis', 'differentialForm'],
        ['rencana', 'followUpForm'],
    ]) {
        const { handlers, forms, requests, posts, event } = await clinicalSaveHarness();
        const data = forms[name].data;

        handlers.submitClinicalSection(event, section);

        assert.equal(requests.length, 0, 'routine draft section saves execute in 1 click without modal');
        assert.equal(posts.length, 1);
        assert.equal(forms[name].data, data);
        assert.equal(posts[0].url, '/pelayanan/pemeriksaan/17');
        assert.equal(posts[0].options.preserveScroll, true);
        assert.equal(posts[0].options.preserveState, true);
        assert.equal(forms[name].defaults, null, 'failed requests must leave the draft unsaved');
        posts[0].options.onSuccess();
        assert.equal(forms[name].defaults, data);
        assert.equal(forms[name].resets, 0);
    }
});

test('adding diagnoses, treatments and prescriptions saves in one click while official letters and referrals confirm first', async () => {
    for (const name of ['diagnosisForm', 'treatmentForm', 'prescriptionForm', 'externalPrescriptionForm', 'letterForm', 'referralForm']) {
        const { handlers, forms, requests, posts, event } = await clinicalSaveHarness();
        const url = '/pelayanan/pemeriksaan/17/' + name;
        const requiresConfirmation = name === 'letterForm' || name === 'referralForm';

        handlers.submitForm(event, forms[name], url);

        if (requiresConfirmation) {
            assert.equal(posts.length, 0);
            assert.equal(requests.length, 1);
            assert.match(requests[0].title, /Simpan/);
            requests[0].action();
        } else {
            assert.equal(requests.length, 0);
            assert.equal(posts.length, 1);
        }
        assert.equal(posts[0].url, url);
        assert.equal(posts[0].options.preserveScroll, true);
        assert.equal(posts[0].options.preserveState, true);
        assert.equal(forms[name].resets, 0, 'validation failures must not clear entered data');
        posts[0].options.onSuccess();
        assert.equal(forms[name].resets, name === 'diagnosisForm' ? 0 : 1);
    }
});

test('busy clinical forms do not open another save confirmation or send another request', async () => {
    const { handlers, forms, requests, posts, event } = await clinicalSaveHarness();
    forms.examinationForm.processing = true;
    forms.treatmentForm.processing = true;

    handlers.submitClinicalSection(event, 'anamnesis');
    handlers.submitForm(event, forms.treatmentForm, '/pelayanan/pemeriksaan/17/tindakan');

    assert.equal(requests.length, 0);
    assert.equal(posts.length, 0);
});


for (const clinicType of ['umum']) {
    test(clinicType + ' main workflow flows through follow-up & education and each optional tab can finish independently', async () => {
        const props = examinationProps(clinicType);
        props.initialTab = 'resep';

        const html = (await renderPage('pelayanan/pemeriksaan/show', props)).replace(/<!--.*?-->/g, '');

        assert.match(html, /aria-selected="true"[^>]*data-value="resep"/);
        assert.doesNotMatch(html, /Pilihan tambahan/);
        for (const tab of ['rencana', 'resep-luar', 'rujukan']) {
            assert.ok(html.includes('data-value="' + tab + '"'), 'follow-up and optional services remain available as ordinary tabs');
        }
        for (const tab of ['anamnesis', clinicType === 'gigi' ? 'odontogram' : 'pemeriksaan', 'diagnosa']) {
            assert.doesNotMatch(examinationPanel(html, tab), />Selesai periksa<|Selesai periksa<\/button>/);
        }
        const treatments = examinationPanel(html, 'tindakan');
        assert.match(treatments, /Selesai periksa<\/button>/);
        assert.match(treatments, /Lanjut ke resep klinik/);
        const prescription = examinationPanel(html, 'resep');
        assert.match(prescription, /Kembali ke Tindakan/);
        assert.match(prescription, /Selesai periksa<\/button>/);
        assert.match(prescription, /Lanjut ke tindak lanjut &amp; edukasi/);
        const followUp = examinationPanel(html, 'rencana');
        assert.match(followUp, /Kembali ke Resep klinik/);
        assert.match(followUp, /Selesai periksa<\/button>/);
        assert.doesNotMatch(followUp, /Lanjut ke/);
        for (const tab of ['resep-luar', 'rujukan']) {
            const panel = examinationPanel(html, tab);
            assert.match(panel, /Kembali ke Tindak lanjut &amp; edukasi/);
            assert.match(panel, /Selesai periksa<\/button>/);
            assert.doesNotMatch(panel, /Lanjut ke/, 'an optional service must not force the next optional service');
        }
    });

    test(clinicType + ' optional service deep links stay available and finalized visits cannot finish again from tab footers', async () => {
        const props = examinationProps(clinicType);
        props.initialTab = 'rujukan';
        props.visit.status = 'selesai';
        props.visit.examination = { ...props.visit.examination, status: 'selesai', signedAt: '25 Oktober 2026', integrityValid: true };

        const html = (await renderPage('pelayanan/pemeriksaan/show', props)).replace(/<!--.*?-->/g, '');

        assert.match(html, /aria-selected="true"[^>]*data-value="rujukan"/);
        for (const tab of ['tindakan', 'resep', 'rencana', 'resep-luar', 'rujukan']) {
            const panel = examinationPanel(html, tab);
            const buttons = [...panel.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(([button]) => button);
            const finish = buttons.filter((button) => button.includes('Selesai periksa'));
            assert.equal(finish.length, 1, tab + ' should have one consistent finish action');
            assert.match(finish[0], / disabled=""/);
        }
    });
}


test('general physical examination offers interactive and annotation tabs with explicit clinical inputs and no forced defaults', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum'));
    const physical = examinationPanel(html, 'pemeriksaan');
    assert.match(physical, /aria-label="Cara pemeriksaan fisik"/);
    assert.match(physical, /data-value="interactive"/);
    assert.match(physical, /data-value="manual"/);
    assert.match(physical, /Peta interaktif|Gambar &amp; anotasi/);
    for (const id of ['body-location', 'body-objective-finding']) assert.ok(physical.includes('id="' + id + '"'), 'missing ' + id);
    assert.match(physical, /Cari lokasi spesifik|Pilihan temuan cepat/);
    assert.doesNotMatch(physical, /id="body-side"|id="body-location-detail"|id="body-pain"/);
    const objective = physical.match(/<textarea[^>]*id="body-objective-finding"[^>]*>[\s\S]*?<\/textarea>/)?.[0];
    assert.ok(objective);
    assert.doesNotMatch(objective, / required=|dalam batas normal|tidak ada kelainan/);
    assert.match(physical, /Tambahkan temuan/);
    assert.doesNotMatch(physical, /data-value="quick"|Pemeriksaan manual/);
    assert.match(physical, /id="body-compact"/);
    assert.doesNotMatch(physical, /body-system-finding|Pemeriksaan fisik per sistem terarah|Temuan klinis -/);
    assert.doesNotMatch(physical, /aria-pressed="true"[^>]*role="button"/);
    assert.doesNotMatch(physical, /ICD-10 Mapped|Temuan normal otomatis/);
});

test('manual examination has a complete finding form beside annotations and preserves old notes without duplicate inputs', async () => {
    const { PhysicalExaminationWorkspace } = await server.ssrLoadModule('/resources/js/components/anatomy/physical-examination-workspace.tsx');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const html = renderToString(createElement(PhysicalExaminationWorkspace, {
        initialMode: 'manual', systems: { Thorax: 'Ronki basal kanan', Kulit: 'Ruam lengan' }, draft: { ...emptyBodyFinding }, onChange() {}, onDraftChange() {},
    }));
    assert.match(html, /aria-selected="true"[^>]*data-value="manual"/);
    assert.match(html, /src="\/body-model-reference.jpg"/);
    assert.match(html, /Ronki basal kanan/);
    assert.doesNotMatch(html, /body-system-finding|Temuan klinis -/);
    for (const id of ['body-location-detail', 'body-pain', 'body-objective-finding']) assert.equal((html.match(new RegExp('id="' + id + '"', 'g')) ?? []).length, 1);
    assert.match(html, /Temuan pemeriksaan/);
});

test('a newly selected examination location stays neutral until an incomplete finding is submitted', async () => {
    const { PhysicalExaminationWorkspace } = await server.ssrLoadModule('/resources/js/components/anatomy/physical-examination-workspace.tsx');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const draft = { ...emptyBodyFinding, locationId: 'lungs', locationLabel: 'Paru', category: 'Thorax', detail: 'Basal kanan' };
    const html = renderToString(createElement(PhysicalExaminationWorkspace, { systems: {}, draft, onChange() {}, onDraftChange() {} }));
    assert.doesNotMatch(html, /Isi temuan pemeriksaan yang benar-benar dinilai/);
    assert.doesNotMatch(html, /Temuan belum ditambahkan|Lepas pilihan/);
    assert.match(html, /<button[^>]*>[^<]*<svg[\s\S]*?Tambahkan temuan<\/button>/);
});

test('body locations preserve patient laterality when changing anterior and posterior views', async () => {
    const { bodyLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const front = bodyLocations('front');
    const back = bodyLocations('back');
    assert.equal(front.find((region) => region.id === 'front-upper-arm-kanan').x, 105);
    assert.equal(back.find((region) => region.id === 'back-upper-arm-kanan').x, 257);
    assert.equal(front.find((region) => region.id === 'front-upper-arm-kiri').x, 257);
    assert.equal(back.find((region) => region.id === 'back-upper-arm-kiri').x, 105);
    assert.equal(new Set(front.map((region) => region.id)).size, front.length);
    assert.equal(back.find((region) => region.id === 'back-spine').category, 'Neurologis');
});

test('body findings append with location, method and explicit zero pain without overwriting other clinical notes', async () => {
    const { appendBodyFinding, emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const original = { Thorax: 'Suara napas vesikuler', Ekstremitas: 'Edema tungkai kiri' };
    const result = appendBodyFinding(original, { ...emptyBodyFinding, locationLabel: 'Siku kanan', category: 'Ekstremitas', view: 'depan', side: 'kanan', method: 'Palpasi', symptom: 'Nyeri gerak', finding: 'Tidak ada nyeri tekan', pain: '0' });
    assert.equal(result.error, undefined);
    assert.equal(original.Ekstremitas, 'Edema tungkai kiri');
    assert.equal(result.systems.Thorax, original.Thorax);
    assert.equal(result.systems.Ekstremitas, 'Edema tungkai kiri\n- [Siku kanan; depan] Metode: Palpasi. Keluhan lokal: Nyeri gerak. Skala nyeri: 0/10. Temuan: Tidak ada nyeri tekan');
});

test('body finding validation rejects unknown results, invalid pain and overflow without losing recorded findings', async () => {
    const { appendBodyFinding, emptyBodyFinding, hasBodyFindingDraft } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const systems = { Thorax: 'Temuan lama' };
    const draft = { ...emptyBodyFinding, locationLabel: 'Paru-paru', finding: 'Ronki kanan' };
    for (const change of [{ finding: 'Belum dicatat' }, { finding: '' }, { pain: '-1' }, { pain: '11' }, { pain: '1.5' }, { category: 'Tidak valid' }]) {
        const result = appendBodyFinding(systems, { ...draft, ...change });
        assert.ok(result.error);
        assert.equal(result.systems, systems);
    }
    const long = { Thorax: 'a'.repeat(2990) };
    assert.equal(appendBodyFinding(long, draft).systems, long);
    assert.ok(appendBodyFinding(long, draft).error);
    assert.equal(hasBodyFindingDraft({ ...emptyBodyFinding, locationLabel: 'Paru-paru', category: 'Thorax' }), false);
    assert.equal(hasBodyFindingDraft({ ...emptyBodyFinding, pain: '0' }), true);
    assert.equal(hasBodyFindingDraft({ ...emptyBodyFinding, symptom: 'Nyeri' }), true);
});

test('interactive body regions are keyboard accessible and locked exams cannot edit clinical inputs', async () => {
    const { HumanBodyModel } = await server.ssrLoadModule('/resources/js/components/anatomy/human-body-model.tsx');
    for (const view of ['front', 'back']) {
        const html = renderToString(createElement(HumanBodyModel, { mode: 'body', model: 'female', view, selectedId: '', onSelect() {} }));
        assert.match(html, /aria-label="Lengan atas kanan/);
        assert.match(html, /role="button" tabindex="0"/);
        const locked = renderToString(createElement(HumanBodyModel, { mode: 'body', model: 'male', view, selectedId: '', disabled: true, onSelect() {} }));
        assert.doesNotMatch(locked, /tabindex="0"/);
        assert.match(locked, /aria-disabled="true"/);
    }
    const props = examinationProps('umum');
    props.visit.status = 'selesai';
    props.visit.examination.status = 'selesai';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const physical = examinationPanel(html, 'pemeriksaan');
    assert.match(physical.match(/<textarea[^>]*id="body-objective-finding"[^>]*>/)?.[0], /disabled=""/);
    assert.match(physical.match(/<textarea[^>]*id="pemeriksaan_fisik"[^>]*>/)?.[0], /disabled=""/);
});

test('saving a physical examination blocks a pending location entry until it is added or cleared', async () => {
    const { handlers, requests, posts, event } = await clinicalSaveHarness(true);
    handlers.submitClinicalSection(event, 'pemeriksaan');
    assert.equal(requests.length, 0);
    assert.equal(posts.length, 0);
    handlers.submitClinicalSection(event, 'anamnesis');
    assert.equal(requests.length, 0);
    assert.equal(posts.length, 1);
});

test('finalizing an examination returns to a pending body finding before opening the signature dialog', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let declaration;
    let finish;
    function collect(node) {
        if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'unsavedSections') declaration = 'const ' + node.getText(ast) + ';';
        if (ts.isFunctionDeclaration(node) && node.name?.text === 'finishExamination') finish = node.getText(ast);
        ts.forEachChild(node, collect);
    }
    collect(ast);
    assert.ok(declaration && finish);
    const { emptyBodyFinding, hasBodyFindingDraft } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    for (const pending of [true, false]) {
        const navigation = [];
        const signatures = [];
        const errors = [];
        const names = ['examinationForm', 'physicalForm', 'followUpForm', 'dentalForm', 'diagnosisForm', 'differentialForm', 'prescriptionForm', 'externalPrescriptionForm', 'letterForm', 'referralForm'];
        const scope = {
            ...Object.fromEntries(names.map((name) => [name, { isDirty: false }])),
            treatmentForm: { data: { terminology_id: '', tindakan_id: '', nama_tindakan_manual: '', catatan: '' } },
            hasDiagnosisDraft: false, anamnesisChanged: false, physicalChanged: false, bodyFindingPending: pending, isDental: false, physicalTab: 'pemeriksaan', saving: false, readiness: [{ complete: true }],
            bodyFindingDraft: { ...emptyBodyFinding, finding: pending ? 'Nyeri tekan siku kanan' : '' }, hasBodyFindingDraft,
            navigateSection: (tab) => navigation.push(tab), setSignatureDialogOpen: (open) => signatures.push(open), toast: { error: (message) => errors.push(message) },
        };
        const code = ts.transpileModule(declaration + '\n' + finish + '\nfinishExamination();', { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
        runInNewContext(code, scope);
        assert.deepEqual(navigation, pending ? ['pemeriksaan'] : []);
        assert.deepEqual(signatures, pending ? [] : [true]);
        assert.equal(errors.length, pending ? 1 : 0);
    }
});
function recordedBodyMap() {
    return { version: 1, findings: [{ id: 'head-1', locationId: 'front-head', mode: 'body', view: 'front', model: 'female', category: 'Kepala dan leher', side: 'kanan', detail: 'Dahi kanan', method: 'Palpasi', symptom: 'Benjolan', finding: 'Benjolan 1 cm <script>alert(1)</script>', pain: 0 }], annotation: { strokes: [{ id: 'draw-1', tool: 'pen', color: '#dc2626', width: 2, points: [{ x: 30, y: 40 }, { x: 50, y: 60 }] }], note: 'Tanda merah: benjolan dahi kanan' } };
}

test('body record shows selected anatomy, laterality, zero pain and stored annotation without exposing edit actions', async () => {
    const { BodyExaminationRecord } = await server.ssrLoadModule('/resources/js/components/anatomy/body-examination-record.tsx');
    const html = renderToString(createElement(BodyExaminationRecord, { data: recordedBodyMap() }));
    assert.match(html, /Kepala dan wajah/);
    assert.match(html, /Model perempuan/);
    assert.match(html, /aria-label="Kepala dan wajah \(depan\)" aria-pressed="true"/);
    assert.match(html, /Dahi kanan/);
    assert.match(html, /Penanda temuan 1/);
    assert.match(html.replace(/<!--.*?-->/g, ''), /Temuan 1/);
    assert.match(html.replace(/<!--.*?-->/g, ''), /Nyeri: 0\/10/);
    assert.match(html, /data-annotation-id="draw-1"/);
    assert.match(html, /points="30,40 50,60"/);
    assert.match(html, /Tanda merah: benjolan dahi kanan/);
    assert.doesNotMatch(html, /<script>|Hapus semua goresan|<textarea/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /print:grid/);
});

test('manual image markings do not add an unselected interactive body to the diagnosis summary', async () => {
    const { GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const bodyMap = recordedBodyMap();
    bodyMap.findings[0].entryMode = 'manual';
    const html = renderToString(createElement(GeneralExaminationSummary, {
        anamnesis: 'Keluhan pasien', physicalExam: null, physicalSystems: {}, bodyMap,
        hasUnsavedChanges: false, onReview() {},
    }));
    assert.equal((html.match(/src="\/body-model-reference\.jpg"/g) ?? []).length, 1);
    assert.match(html, /Gambar &amp; anotasi|Tanda merah: benjolan dahi kanan/);
    assert.doesNotMatch(html, /aria-label="Peta seluruh tubuh interaktif|aria-label="Peta organ tubuh interaktif|Tampilkan lokasi pada peta/);
});

test('manual body annotation editor provides drawing controls and a locked record removes editing tools', async () => {
    const { BodyAnnotationEditor } = await server.ssrLoadModule('/resources/js/components/anatomy/body-annotation.tsx');
    const value = recordedBodyMap().annotation;
    const html = renderToString(createElement(BodyAnnotationEditor, { value, onChange() {} }));
    for (const label of ['Pena', 'Garis', 'Panah', 'Lingkaran', 'Hapus goresan', 'Urungkan goresan', 'Ulangi goresan', 'Hapus semua goresan']) assert.ok(html.includes('aria-label="' + label + '"'), label);
    assert.match(html, /touch-none/);
    assert.match(html, /viewBox="0 0 592 558"/);
    const locked = renderToString(createElement(BodyAnnotationEditor, { value, disabled: true, onChange() {} }));
    assert.doesNotMatch(locked, /aria-label="Pena"|Kanvas anotasi/);
    assert.match(locked, /data-annotation-id="draw-1"/);
    assert.match(locked, /<textarea[^>]*disabled=""/);
});

test('recorded body findings retain exact location and model and legacy recovery only accepts explicit location labels', async () => {
    const { createRecordedFinding, legacyBodyFindings, annotationPoint } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const draft = { ...emptyBodyFinding, locationId: 'back-hand-kanan', locationLabel: 'Punggung tangan kanan', category: 'Ekstremitas', finding: 'Bengkak', pain: '0', side: 'kiri' };
    const result = createRecordedFinding(draft, 'body', 'back', 'female', 'finding-1');
    assert.equal(result.finding.locationId, 'back-hand-kanan');
    assert.equal(result.finding.side, 'kanan', 'a lateral region fixes laterality to the selected patient side');
    assert.equal(result.finding.model, 'female');
    assert.equal(result.finding.pain, 0);
    assert.ok(createRecordedFinding({ ...draft, pain: '1.5' }, 'body', 'back', 'female', 'finding-1').error);
    assert.ok(createRecordedFinding({ ...draft, finding: 'Belum dicatat' }, 'body', 'back', 'female', 'finding-1').error);
    const recovered = legacyBodyFindings({ 'Kepala dan leher': '- [Kepala dan wajah; depan] Temuan: Bengkak', Thorax: 'Nyeri kepala dan dada', Kulit: '- [Lokasi tidak dikenal] Temuan: Ruam' }, 'male');
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].locationId, 'front-head');
    assert.deepEqual(JSON.parse(JSON.stringify(annotationPoint(150, 200, { left: 50, top: 50, width: 296, height: 279 }))), { x: 200, y: 300 });
    assert.deepEqual(JSON.parse(JSON.stringify(annotationPoint(-20, 1000, { left: 0, top: 0, width: 592, height: 558 }))), { x: 0, y: 558 });
});

test('medical record renders current and historical body selections with matching annotation versions', async () => {
    const current = recordedBodyMap();
    const previous = structuredClone(current);
    previous.annotation.note = 'Anotasi versi final';
    previous.findings[0].finding = 'Benjolan versi final';
    const examination = { anamnesis: 'Benjolan', physicalExamination: 'Keadaan umum baik', physicalSystems: {}, generalClinicalSummary: { Konstitusional: 'Belum dikaji', 'Riwayat sosial': null, 'Kondisi akhir': 'Pasien stabil' }, bodyMap: current, diagnoses: [], versions: [{ version: 1, kind: 'finalized', actor: 'Dokter Uji', recordedAt: '25/10/2026', physicalSystems: {}, bodyMap: previous, odontogram: [] }], signedAt: '25/10/2026', signedBy: 'Dokter Uji', integrityValid: true };
    const html = await renderPage('pelayanan/pasien/rekam-medis', {
        patient: { id: 7, name: 'Pasien Uji', medicalRecordNumber: 'RM-007', gender: 'P', age: 30 },
        visits: [{ id: 1, number: 'K-001', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji', date: '25/10/2026', status: 'selesai', screening: { summary: { 'Pengkajian sistem - Respirasi': 'Positif / abnormal: batuk berdahak' }, dentalPainTriggers: [], dentalMedicalRisks: [], dentalInfectionHistory: [] }, examination, prescriptions: [], treatments: [], odontogram: [] }],
        backUrl: '/pelayanan/pasien/7', canSelectClinic: false, filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [], pagination: singlePage,
    });
    assert.match(html, /Tanda merah: benjolan dahi kanan/);
    assert.match(html, /Anotasi versi final/);
    assert.match(html, /Benjolan versi final/);
    const print = html.match(/<article[^>]*aria-label="Dokumen cetak rekam medis"[\s\S]*?<\/article>/)?.[0];
    assert.ok(print);
    assert.match(print, /rme-print-table/);
    assert.match(print, /Peta tubuh pemeriksaan/);
    assert.match(print, /aria-label="Penanda temuan 1"/);
    assert.match(print, /1\. Kepala dan wajah/);
    assert.match(print, /Pengkajian awal perawat/);
    assert.match(print, /Positif \/ abnormal: batuk berdahak/);
    assert.match(print, /Kondisi akhir[\s\S]*?Pasien stabil/);
    assert.doesNotMatch(html.replace(/<script[^>]*>[\s\S]*?<\/script>/g, ''), /Konstitusional|Riwayat sosial/);
    assert.doesNotMatch(print, /<button|Lihat detail|Riwayat versi pemeriksaan/);
    assert.equal((html.replace(print, '').match(/data-annotation-id="draw-1"/g) ?? []).length, 2);
    assert.ok(html.indexOf('Ringkasan pemeriksaan fisik') < html.indexOf('Finalisasi &amp; riwayat koreksi'));
    assert.match(html, /Lihat riwayat versi pemeriksaan/);
    assert.doesNotMatch(html, /<script>|Hapus goresan|<textarea/);
});

test('physical summary shows only recorded map findings or annotations when narrative is empty', async () => {
    const { GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const mapOnly = recordedBodyMap();
    mapOnly.annotation = { strokes: [], note: '' };
    const props = { anamnesis: null, physicalExam: null, physicalSystems: {}, hasUnsavedChanges: false, onReview() {} };
    const mapHtml = renderToString(createElement(GeneralExaminationSummary, { ...props, bodyMap: mapOnly }));
    assert.match(mapHtml, /temuan dicatat/);
    assert.doesNotMatch(mapHtml, /<dt[^>]*>Ringkasan pemeriksaan fisik<\/dt>|Anotasi pemeriksaan tubuh|Temuan per sistem/);

    const annotationOnly = { ...mapOnly, findings: [], annotation: { strokes: [], note: 'Lokasi nyeri ditandai pada gambar' } };
    const annotationHtml = renderToString(createElement(GeneralExaminationSummary, { ...props, bodyMap: annotationOnly }));
    assert.match(annotationHtml, /Lokasi nyeri ditandai pada gambar/);
    assert.doesNotMatch(annotationHtml, /Peta tubuh|body-model-reference/);
    assert.doesNotMatch(annotationHtml, /temuan dicatat|Temuan per sistem|<dt[^>]*>Ringkasan pemeriksaan fisik<\/dt>/);
});

test('general diagnosis handoff includes recorded clinical detail and keeps search terms reviewable', async () => {
    const { describeGeneralFinding, generalFindingSearch, generalFindingSearches } = await server.ssrLoadModule('/resources/js/lib/general-diagnosis.ts');
    const finding = recordedBodyMap().findings[0];
    const context = describeGeneralFinding({ ...finding, annotationNote: 'Catatan khusus gambar' });
    for (const detail of ['Sisi: kanan', 'Lokasi rinci: Dahi kanan', 'Metode: Palpasi', 'Keluhan lokal: Benjolan', 'Nyeri: 0/10', 'Catatan khusus gambar']) assert.ok(context.includes(detail));
    assert.deepEqual(generalFindingSearches('Batuk disertai mengi'), ['Wheezing', 'Cough']);
    assert.equal(generalFindingSearch('Tidak ada batuk'), 'Tidak ada batuk');
});

test('general diagnosis lookup offers saved map, narrative and system findings as catalog search sources', async () => {
    const { GeneralDiagnosisSuggestions, generalDiagnosisSources } = await server.ssrLoadModule('/resources/js/components/kunjungan/general-diagnosis-suggestions.tsx');
    const sources = generalDiagnosisSources({
        bodyMap: recordedBodyMap(),
        physicalExam: 'Temuan naratif tersimpan',
        physicalSystems: { Thorax: 'Temuan sistem tersimpan', Kulit: '' },
    });
    assert.deepEqual(sources.map(source => source.id), ['map-head-1', 'system-Thorax', 'summary']);
    const html = renderToString(createElement(GeneralDiagnosisSuggestions, {
        bodyMap: recordedBodyMap(), physicalExam: 'Temuan naratif tersimpan',
        physicalSystems: { Thorax: 'Temuan sistem tersimpan', Kulit: '' },
        findingsOpen: true, disabled: false, onSearch() {},
    }));
    assert.doesNotMatch(html, /Usulan kode berdasarkan temuan/);
    assert.match(html, /Ringkasan pemeriksaan fisik/);
    assert.match(html, /aria-label="Temuan asal usulan diagnosis"/);
    assert.match(html, /Pilih semua temuan/);
    assert.doesNotMatch(html, /Pilih semua temuan dan isi keterangan/);
    assert.doesNotMatch(html, /<select[^>]*id="general-diagnosis-source"/);
    const manyFindings = { ...recordedBodyMap(), findings: Array.from({ length: 7 }, (_, index) => ({ ...recordedBodyMap().findings[0], id: `finding-${index}`, finding: `Temuan tersimpan nomor ${index}` })) };
    const pagedHtml = renderToString(createElement(GeneralDiagnosisSuggestions, { bodyMap: manyFindings, findingsOpen: true, disabled: false, onSearch() {} }));
    assert.match(pagedHtml, /1–5 dari 7 data/);
    assert.match(pagedHtml, /Temuan tersimpan nomor 4/);
    assert.doesNotMatch(pagedHtml, /Temuan tersimpan nomor 5/);
    const counselingSources = generalDiagnosisSources({
        counseling: true,
        anamnesis: 'Konsultasi pengelolaan stres',
        counselingReason: 'Meminta edukasi',
        counselingObservation: 'Komunikasi terarah',
        bodyMap: recordedBodyMap(),
        physicalExam: 'Temuan fisik lama',
    });
    assert.deepEqual(counselingSources.map(source => source.id), ['counseling-note']);
    assert.equal(counselingSources[0].searchValue, 'Konsultasi pengelolaan stres');
    assert.equal(counselingSources[0].value, 'Anamnesis: Konsultasi pengelolaan stres\nTujuan konsultasi dan pertimbangan klinis: Meminta edukasi\nKondisi yang teramati saat konsultasi: Komunikasi terarah');
    assert.equal(generalDiagnosisSources({ counseling: true, counselingReason: 'Meminta edukasi' })[0].searchValue, '');
    const counselingHtml = renderToString(createElement(GeneralDiagnosisSuggestions, {
        counseling: true, anamnesis: 'Konsultasi pengelolaan stres', counselingReason: 'Meminta edukasi', counselingObservation: 'Komunikasi terarah',
        bodyMap: recordedBodyMap(), physicalExam: 'Temuan fisik lama', adult: true, codeSystem: 'icd10_cm', findingsOpen: true, disabled: false, onSearch() {},
    }));
    assert.match(counselingHtml, /Catatan asal usulan diagnosis/);
    assert.doesNotMatch(counselingHtml, /Usulan kode berdasarkan catatan/);
    assert.match(counselingHtml, /<th[^>]*text-left[^>]*>Catatan<\/th>/);
    assert.match(counselingHtml, /<td[^>]*text-left[^>]*>Anamnesis:/);
    assert.match(counselingHtml, /Konsultasi pengelolaan stres/);
    assert.equal((counselingHtml.match(/>Pilih catatan<\/button>/g) ?? []).length, 1);
    assert.doesNotMatch(counselingHtml, /Pilih semua catatan|Pilih semua temuan/);
    assert.doesNotMatch(counselingHtml, /Temuan fisik lama|Lokasi \/ sistem|Z00\.00/);
});

test('diagnosis summary switches between manual and interactive findings without nested vertical scrolling', async () => {
    const { GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const { examinationAnnotationNote } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const bodyMap = recordedBodyMap();
    const manual = { ...bodyMap.findings[0], id: 'manual-1', entryMode: 'manual', locationId: 'other', locationLabel: 'Dahi', finding: 'Temuan manual pada dahi' };
    manual.annotationNote = examinationAnnotationNote(manual.locationLabel, manual.finding);
    const props = { anamnesis: null, physicalExam: null, physicalSystems: {}, hasUnsavedChanges: false, onReview() {} };
    const html = renderToString(createElement(GeneralExaminationSummary, { ...props, bodyMap: { ...bodyMap, findings: [...bodyMap.findings, manual] } }));
    assert.match(html, /data-value="interactive"[^>]*role="tab"/);
    assert.match(html, /data-value="manual"[^>]*role="tab"/);
    assert.doesNotMatch(html, /h-\[32rem\]|h-\[39rem\]|overflow-auto/);
    assert.equal((html.match(/Temuan manual pada dahi/g) ?? []).length, 1);
    assert.doesNotMatch(html, /Keterangan anotasi/i);

    const manualOnly = renderToString(createElement(GeneralExaminationSummary, { ...props, bodyMap: { ...bodyMap, findings: [manual] } }));
    assert.match(manualOnly, /data-annotation-id="draw-1"/);
    assert.match(manualOnly, /Temuan manual pada dahi/);
    assert.doesNotMatch(manualOnly, /role="tablist"|Peta seluruh tubuh interaktif/);
});

test('a selected finding appears once when a previous version copied it into the annotation note', async () => {
    const { GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const { annotationNarrative, emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, emptyBodyMap, findingLocation } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const draft = { ...emptyBodyFinding, locationId: 'lungs', category: 'Thorax', finding: 'Ronki halus pada pemeriksaan' };
    const { finding } = createRecordedFinding(draft, 'organs', 'front', 'male', 'selected-quick', 'quick');
    const note = annotationNarrative({ ...draft, locationLabel: findingLocation(finding).label });
    const bodyMap = { ...emptyBodyMap(), findings: [finding], annotation: { strokes: [], note } };
    const html = renderToString(createElement(GeneralExaminationSummary, { anamnesis: null, physicalExam: null, physicalSystems: {}, bodyMap, hasUnsavedChanges: false, onReview() {} }));
    assert.equal((html.match(/Ronki halus pada pemeriksaan/g) ?? []).length, 1);
    assert.match(html, /Tampilkan lokasi pada peta/);
    assert.doesNotMatch(html, /Keterangan anotasi/i);
    assert.doesNotMatch(html, /Anotasi tersimpan|Catatan untuk seluruh peta|body-model-reference/);
});

test('the annotation panel below the map follows the selected pin or finding', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/components/anatomy/body-examination-record.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('record.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const component = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'BodyExaminationRecord');
    const code = ts.transpileModule(component.getText(ast).replace(/^export /, ''), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext } }).outputText;
    const { annotationNarrative, emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const lib = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const lungs = lib.createRecordedFinding({ ...emptyBodyFinding, locationId: 'lungs', category: 'Thorax', finding: 'Ronki', annotationNote: 'Tanda paru' }, 'organs', 'front', 'male', 'lungs-1').finding;
    const throat = lib.createRecordedFinding({ ...emptyBodyFinding, locationId: 'ent_throat', detail: 'Tenggorokan / tonsil', finding: 'Faring hiperemis', annotationNote: 'Tanda tenggorokan' }, 'organs', 'front', 'male', 'throat-1').finding;
    const note = annotationNarrative({ ...emptyBodyFinding, locationLabel: lib.findingLocation(lungs).label, finding: lungs.finding }) + '\n\nLokasi pemeriksaan: Tenggorokan / tonsil.';
    const data = { ...lib.emptyBodyMap(), findings: [lungs, throat], annotation: { strokes: [], note } };
    assert.equal(lib.recordedAnnotationNote(data), '');
    assert.equal(lib.recordedAnnotationNote({ ...data, annotation: { ...data.annotation, note: note + '\n\nCatatan umum dokter' } }), 'Catatan umum dokter');

    const state = ['', ''];
    let hook = 0;
    const render = runInNewContext(code + '\nBodyExaminationRecord;', {
        React: { createElement }, ...lib,
        useState: () => { const index = hook++; return [state[index], value => { state[index] = value; }]; },
        MapPin: 'i', Button: 'button', Badge: 'span', HumanBodyModel: 'body-map', BodyFindingCard: 'finding-card',
    });
    function nodes(node) {
        if (Array.isArray(node)) return node.flatMap(nodes);
        if (!node?.props) return [];
        return [node, ...nodes(node.props.children)];
    }
    function renderNodes() {
        hook = 0;
        return nodes(render({ data }));
    }
    function selectedNote(tree) {
        return tree.find(node => node.props['aria-live'] === 'polite').props.children[1].props.children;
    }
    let tree = renderNodes();
    assert.equal(selectedNote(tree), 'Tanda paru');
    tree.find(node => node.type === 'body-map').props.onSelect({ id: 'ent_throat' });
    tree = renderNodes();
    assert.equal(selectedNote(tree), 'Tanda tenggorokan');
    tree.find(node => node.type === 'finding-card' && node.props.finding.id === lungs.id).props.action.props.onClick();
    assert.equal(selectedNote(renderNodes()), 'Tanda paru');
});

test('medical record displays annotation without an empty physical narrative card', async () => {
    const bodyMap = { version: 1, findings: [], annotation: { strokes: [], note: 'Lokasi keluhan ditandai' } };
    const examination = { anamnesis: 'Keluhan pasien', physicalExamination: null, physicalSystems: {}, bodyMap, diagnoses: [], versions: [], signedAt: null, signedBy: null, integrityValid: null };
    const html = await renderPage('pelayanan/pasien/rekam-medis', {
        patient: { id: 7, name: 'Pasien Uji', medicalRecordNumber: 'RM-007', gender: 'P', age: 30 },
        visits: [{ id: 1, number: 'K-001', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji', date: '29/10/2026', status: 'pemeriksaan', screening: null, examination, prescriptions: [], treatments: [], odontogram: [] }],
        backUrl: '/pelayanan/pasien/7', canSelectClinic: false, filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [], pagination: singlePage,
    });
    assert.match(html, /Lokasi keluhan ditandai/);
    assert.doesNotMatch(html, /Ringkasan pemeriksaan fisik/);
});

test('body annotation pointer strokes persist immediately and preserve coordinates across resized canvases', async () => {
    const { default: ts } = await import('typescript');
    const { annotationPoint, annotationLimits } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const source = readFileSync(new URL('../resources/js/components/anatomy/body-annotation.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('annotation.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const declarations = [];
    function collect(node) { if (ts.isFunctionDeclaration(node) && ['commit', 'begin', 'move', 'finish'].includes(node.name?.text)) declarations.push(node.getText(ast)); ts.forEachChild(node, collect); }
    collect(ast);
    const current = { current: { strokes: [], note: 'Keterangan tetap ada' } };
    const changes = [];
    const captured = new Set();
    const code = ts.transpileModule(declarations.join('\n'), { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const handlers = runInNewContext(code + '\n({ begin, move, finish })', { current, ownStrokes: { current: [] }, drawing: { current: null }, disabled: false, tool: 'pen', color: '#dc2626', width: 2, annotationLimits, annotationPoint, crypto: { randomUUID: () => 'stroke-test' }, setRedo() {}, setMessage() {}, onChange: (value) => changes.push(value) });
    const target = { setPointerCapture: (id) => captured.add(id), hasPointerCapture: (id) => captured.has(id), releasePointerCapture: (id) => captured.delete(id), getBoundingClientRect: () => ({ left: 10, top: 20, width: 296, height: 279 }) };
    const event = (clientX, clientY) => ({ isPrimary: true, button: 0, pointerId: 1, clientX, clientY, currentTarget: target, preventDefault() {} });
    handlers.begin(event(30, 40));
    assert.equal(changes.length, 1, 'an unfinished stroke is already part of the dirty clinical form');
    handlers.move(event(40, 60));
    handlers.finish(event(50, 70));
    const stroke = JSON.parse(JSON.stringify(current.current.strokes[0]));
    assert.deepEqual(stroke.points, [{ x: 40, y: 40 }, { x: 60, y: 80 }, { x: 80, y: 100 }]);
    assert.equal(current.current.note, 'Keterangan tetap ada');
    assert.equal(captured.size, 0);
});

test('legacy quick body findings keep custom locations without fabricating a map selection', async () => {
    const { PhysicalExaminationWorkspace } = await server.ssrLoadModule('/resources/js/components/anatomy/physical-examination-workspace.tsx');
    const { BodyExaminationRecord } = await server.ssrLoadModule('/resources/js/components/anatomy/body-examination-record.tsx');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, emptyBodyMap } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const draft = { ...emptyBodyFinding, locationId: 'other', locationLabel: 'Area sekitar luka operasi', category: 'Lainnya', finding: 'Luka kering', detail: 'Hidden detail', method: 'Palpasi', symptom: 'Hidden symptom', pain: '4' };
    const { finding } = createRecordedFinding(draft, 'body', 'front', 'male', 'quick-1', 'quick');
    assert.equal(finding.entryMode, 'quick');
    assert.equal(finding.locationLabel, draft.locationLabel);
    assert.equal(finding.detail, '');
    assert.equal(finding.method, '');
    assert.equal(finding.symptom, draft.symptom);
    assert.equal(finding.pain, null);
    const record = renderToString(createElement(BodyExaminationRecord, { data: { ...emptyBodyMap(), findings: [finding] } }));
    assert.match(record, /Area sekitar luka operasi/);
    assert.match(record, /Luka kering/);
    assert.match(record, /Hidden symptom/);
    assert.doesNotMatch(record, /aria-pressed="true"|Skala nyeri/);
});

test('manual findings preserve detailed examination fields and require a description for other examination methods', async () => {
    const { createRecordedFinding } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const draft = { ...emptyBodyFinding, locationId: 'front-head', locationLabel: 'Kepala dan wajah', category: 'Kepala dan leher', detail: 'Dahi kanan', method: 'Lainnya', methodDetail: 'Dermatoskopi', symptom: 'Gatal', finding: 'Lesi berukuran 1 cm', pain: '0' };
    const result = createRecordedFinding(draft, 'body', 'front', 'female', 'manual-1', 'manual');
    assert.equal(result.finding.entryMode, 'manual');
    for (const key of ['detail', 'method', 'methodDetail', 'symptom', 'finding']) assert.equal(result.finding[key], draft[key]);
    assert.equal(result.finding.pain, 0);
    assert.ok(createRecordedFinding({ ...draft, methodDetail: '' }, 'body', 'front', 'female', 'manual-1', 'manual').error);
    assert.ok(createRecordedFinding({ ...draft, locationId: '', locationLabel: '' }, 'body', 'front', 'female', 'manual-1', 'manual').error);
});

test('interactive body selection toggles off without clearing clinical text and switching location requires confirmation', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/components/anatomy/physical-examination-workspace.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('workspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'chooseLocation') fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    const changes = [];
    const confirmations = [];
    const draft = { locationId: 'front-head', locationLabel: 'Kepala dan wajah', category: 'Kepala dan leher', finding: 'Benjolan dahi', side: 'kanan' };
    const code = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const choose = runInNewContext(code + '\nchooseLocation', { disabled: false, draft, pending: true, mode: 'body', view: 'front', setMode() {}, setView() {}, setError() {}, onDraftChange: (data) => changes.push(data), confirmAction: (...args) => confirmations.push(args) });
    choose({ id: 'front-head', label: 'Kepala dan wajah', category: 'Kepala dan leher' }, 'body', 'front', true);
    assert.equal(changes[0].locationId, '');
    assert.equal(changes[0].finding, draft.finding);
    assert.equal(confirmations.length, 0);
    choose({ id: 'front-neck', label: 'Leher depan', category: 'Kepala dan leher' });
    assert.equal(confirmations.length, 1);
    assert.equal(changes.length, 1);
    confirmations[0][1]();
    assert.equal(changes[1].locationId, 'front-neck');
    assert.equal(changes[1].finding, draft.finding);
});

for (const clinicType of ['umum']) {
    test(clinicType + ' examination shares manual diagnosis and treatment switches and keeps clinical tabs streamlined', async () => {
        const props = examinationProps(clinicType);
        props.visit.diagnoses = [{ id: 1, code: null, codeSystem: 'manual', name: 'Diagnosis naratif dokter', type: 'utama' }];
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        const diagnosisPanel = examinationPanel(html, 'diagnosa');
        const treatmentPanel = examinationPanel(html, 'tindakan');
        assert.match(diagnosisPanel, /id="diagnosis-manual"/);
        assert.match(treatmentPanel, /id="treatment-manual"/);
        assert.match(diagnosisPanel, />Manual</);
        assert.match(diagnosisPanel, /Diagnosis naratif dokter/);
        assert.match(diagnosisPanel, /Ringkasan pemeriksaan/);
        assert.doesNotMatch(diagnosisPanel, /aria-label="Temuan pemeriksaan per sistem"|id="dental-examination-summary"|id="general-examination-summary"/);
        assert.doesNotMatch(treatmentPanel, /Ringkasan pemeriksaan|Ringkasan diagnosis|Temuan &amp; tindak lanjut awal dari perawat/);
        assert.doesNotMatch(treatmentPanel, /<option value="manual">/);
        if (clinicType === 'gigi') assert.doesNotMatch(html, /data-value="quick"|body-location/);
    });
}

test('manual diagnosis form renders a text diagnosis and type without a hidden mandatory coding field', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let form;
    function collect(node) {
        if (ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === 'form' && node.openingElement.getText(ast).includes('submitForm(event, diagnosisForm,')) form = node.getText(ast);
        ts.forEachChild(node, collect);
    }
    collect(ast);
    const components = {};
    for (const [file, names] of [['field', ['Field']], ['input', ['Input']], ['select', ['Select']], ['checkbox', ['Checkbox']], ['button', ['Button']], ['textarea', ['Textarea']]]) Object.assign(components, await server.ssrLoadModule('/resources/js/components/ui/' + file + '.tsx'));
    const { Plus, ClipboardPlus } = await import('lucide-react');
    const { normalizeClinicalAnswer } = await server.ssrLoadModule('/resources/js/lib/clinical-answer.ts');
    const code = ts.transpileModule('const element = (' + form + ');', { compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.React } }).outputText;
    const element = runInNewContext(code + '\nelement', { React: { createElement }, ...components, Plus, isDental: false, generalDiseaseCategories: { respiratologi: 'Respiratologi' }, normalizeClinicalAnswer, canSubmitEntry: () => true, visit: { id: 1 }, diagnosisForm: { data: { is_manual: true, kode_icd10: '', nama_diagnosa: 'Diagnosis bebas', keterangan: 'Rincian diagnosis dokter', jenis: 'utama', disease_category: 'respiratologi' }, errors: {}, processing: false } });
    const html = renderToString(element);
    assert.match(html, /Jenis diagnosis/);
    assert.match(html, /Keterangan diagnosis/);
    assert.match(html, /Rincian diagnosis dokter/);
    assert.match(html, /border-t[^>]*><label[^>]*for="diagnosis-manual"/);
    assert.match(html, /value="Diagnosis bebas"/);
    assert.doesNotMatch(html, /id="kode_icd10"|id="icd-search"|id="diagnosis-code-system"/);
    const submit = [...html.matchAll(/<button[^>]*type="submit"[^>]*>/g)].at(-1)?.[0];
    assert.ok(submit);
    assert.doesNotMatch(submit, /disabled=""/);
});


test('body location dropdown searches all areas and keeps shared Select options flat', async () => {
    const { default: ts } = await import('typescript');
    const { Children } = await import('react');
    const { bodyLocations, organLocations, detailedExamLocations, matchesExamLocation } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const source = readFileSync(new URL('../resources/js/components/anatomy/physical-examination-workspace.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('workspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'renderLocationPicker') fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    const code = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.React } }).outputText;
    for (const query of ['', 'BAK', 'lokasi tidak tersedia']) {
        const render = runInNewContext(code + '\nrenderLocationPicker', { React: { createElement }, Field: 'field', Select: 'select', Input: 'input', inputId: id => id, draft: { locationId: 'lungs' }, disabled: false, locationChanged() {}, locationSearch: query, setLocationSearch() {}, detailedExamLocations, matchesExamLocation, organLocations, bodyLocations });
        function findSelect(node) { if (node?.type === 'select') return node; return Children.toArray(node?.props?.children).map(findSelect).find(Boolean); }
        const select = findSelect(render());
        const options = Children.toArray(select.props.children);
        assert.ok(options.every(option => option.type === 'option'));
        const values = options.map(option => option.props.value);
        assert.equal(values[0], '');
        assert.equal(values.at(-1), 'other');
        assert.equal(new Set(values).size, values.length);
        assert.ok(values.includes('lungs'), 'selected location remains visible while searching');
        if (!query) {
            for (const region of [...bodyLocations('front'), ...bodyLocations('back'), ...detailedExamLocations]) assert.ok(values.includes(region.id), region.id);
        }
        if (query === 'BAK') { assert.ok(values.includes('bladder')); assert.ok(!values.includes('heart')); }
        if (query === 'lokasi tidak tersedia') assert.deepEqual(values, ['', 'lungs', 'other']);
    }
});


for (const tab of ['interactive', 'manual']) {
    test('compact physical examination in ' + tab + ' keeps both body and finding columns with the same layout as full examination', async () => {
        const { PhysicalExaminationWorkspace } = await server.ssrLoadModule('/resources/js/components/anatomy/physical-examination-workspace.tsx');
        const { BodyExaminationRecord } = await server.ssrLoadModule('/resources/js/components/anatomy/body-examination-record.tsx');
        const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
        const { createRecordedFinding, emptyBodyMap } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
        const draft = { ...emptyBodyFinding, finding: 'Temuan pemeriksaan naratif dokter' };
        const html = renderToString(createElement(PhysicalExaminationWorkspace, { initialMode: tab, initialCompact: true, systems: {}, draft, onChange() {}, onDraftChange() {} }));
        assert.equal((html.match(/role="tab"/g) ?? []).length, 2);
        assert.match(html, /grid min-w-0 items-stretch gap-4 xl:grid-cols-2/);
        assert.match(html, /<section class="min-w-0 h-full space-y-3 rounded-xl border border-neutral-200 p-4" aria-label="Input pemeriksaan ringkas"/);
        if (tab === 'interactive') {
            assert.match(html, /id="body-map-mode"/);
            assert.doesNotMatch(html, /aria-label="Tampilan anatomi"|Lepas pilihan/);
        }
        assert.doesNotMatch(html, /min-h-\[48rem\]|Tabel temuan pemeriksaan fisik \(0\)/);
        const visualLabel = tab === 'interactive' ? 'Diagram anatomi tubuh' : 'Gambar dan alat anotasi';
        assert.ok(html.indexOf('aria-label="' + visualLabel + '"') < html.indexOf('aria-label="Input pemeriksaan ringkas"'));
        if (tab === 'interactive') {
            assert.match(html, /aria-label="Peta organ tubuh interaktif tampak depan"/);
            assert.match(html, /id="body-model"/);
        } else {
            assert.match(html, /src="\/body-model-reference.jpg"/);
            assert.match(html, /aria-label="Alat anotasi"/);
            assert.match(html, /aria-label="Kanvas anotasi tubuh/);
        }

        assert.match(html, /id="body-objective-finding"/);
        assert.doesNotMatch(html, /id="body-local-symptom"/);
        assert.doesNotMatch(html, /id="body-annotation-note"/);
        assert.match(html, /Cari lokasi spesifik/);
        assert.match(html, /Pilihan temuan cepat/);
        assert.match(html, /aria-checked="true"[^>]*id="body-compact"/);
        assert.match(html, /Isian ringkas<\/label>/);
        assert.match(html, /Tambahkan temuan/);
        assert.doesNotMatch(html, /id="body-side"|id="body-pain"|id="body-location-detail"|id="body-finding-method"|id="body-local-complaint"|data-value="quick"/);
        assert.equal((html.match(/<textarea/g) ?? []).length, 1);
        const { finding, error } = createRecordedFinding(draft, 'organs', 'front', 'male', 'compact-1', 'quick');
        assert.equal(error, undefined);
        assert.equal(finding.locationId, 'general');
        assert.equal(finding.locationLabel, undefined);
        const record = renderToString(createElement(BodyExaminationRecord, { data: { ...emptyBodyMap(), findings: [finding] } }));
        assert.match(record, /Pemeriksaan fisik/);
        assert.match(record, /Temuan pemeriksaan naratif dokter/);
        assert.doesNotMatch(record, /aria-pressed="true"|Tampilkan lokasi pada peta|Peta tubuh|body-model-reference/);
    });
}

test('annotation examination keeps drawing tools and uses the finding field without a duplicate annotation note', async () => {
    const { PhysicalExaminationWorkspace } = await server.ssrLoadModule('/resources/js/components/anatomy/physical-examination-workspace.tsx');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const html = renderToString(createElement(PhysicalExaminationWorkspace, { initialMode: 'manual', systems: {}, draft: emptyBodyFinding, onChange() {}, onDraftChange() {} }));
    assert.match(html, /Gambar &amp; anotasi/);
    assert.doesNotMatch(html, /Pemeriksaan manual/);
    assert.match(html, /grid min-w-0 items-stretch gap-4 xl:grid-cols-2/);
    const right = html.match(/<section[^>]*aria-label="Input temuan lokasi tubuh"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    const editor = html.match(/<section[^>]*aria-label="Editor anotasi tubuh"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    assert.ok(right && editor);
    assert.match(right, /id="body-objective-finding"/);
    assert.doesNotMatch(right, /id="body-annotation-note"/);
    assert.doesNotMatch(editor, /annotation-note/);
    assert.doesNotMatch(html, /Keterangan anotasi<\/label>/);
    for (const label of ['Alat anotasi', 'Kelola goresan', 'Warna pena', 'Ketebalan pena']) assert.ok(editor.includes('aria-label="' + label + '"'));
});

test('compact examination requires confirmation before dropping details and preserves the finding text', async () => {
    const { default: ts } = await import('typescript');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const source = readFileSync(new URL('../resources/js/components/anatomy/physical-examination-workspace.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('workspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'changeCompact') fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    const changes = [], confirmations = [], modes = [];
    const draft = { ...emptyBodyFinding, locationId: 'front-head', detail: 'Dahi kanan', method: 'Palpasi', finding: 'Benjolan dahi', pain: '0' };
    const code = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const change = runInNewContext(code + '\nchangeCompact', { disabled: false, compact: false, draft, selected: { id: 'front-head' }, emptyBodyFinding, setError() {}, setCompact: (mode) => modes.push(mode), onDraftChange: (data) => changes.push(data), confirmAction: (...args) => confirmations.push(args) });
    change(true);
    assert.equal(changes.length, 0);
    assert.equal(modes.length, 0);
    assert.equal(confirmations.length, 1);
    confirmations[0][1]();
    assert.equal(changes[0].finding, draft.finding);
    assert.equal(changes[0].locationId, 'front-head');
    assert.equal(changes[0].method, '');
    assert.equal(changes[0].pain, '');
    assert.deepEqual(modes, [true]);
});


for (const clinicType of ['umum', 'gigi']) {
    test(clinicType + ' manual treatment keeps type and description fields with its checkbox beside the add action', async () => {
        const { default: ts } = await import('typescript');
        const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
        const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
        let form;
        function collect(node) {
            if (ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === 'form' && node.openingElement.getText(ast).includes('submitForm(event, treatmentForm,')) form = node.getText(ast);
            ts.forEachChild(node, collect);
        }
        collect(ast);
        const components = {};
        for (const file of ['field', 'input', 'select', 'checkbox', 'button', 'textarea']) Object.assign(components, await server.ssrLoadModule('/resources/js/components/ui/' + file + '.tsx'));
        const { Plus, ClipboardPlus } = await import('lucide-react');
        const { normalizeClinicalAnswer } = await server.ssrLoadModule('/resources/js/lib/clinical-answer.ts');
        const { dentalTreatmentSearches } = await server.ssrLoadModule('/resources/js/lib/dental-diagnosis.ts');
        const code = ts.transpileModule('const element = (' + form + ');', { compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.React } }).outputText;
        const element = runInNewContext(code + '\n element', { React: { createElement }, ...components, Plus, ClipboardPlus, normalizeClinicalAnswer, dentalTreatmentSearches, canSubmitEntry: () => true, visit: { id: 1, clinicType, diagnoses: [] }, isDental: clinicType === 'gigi', treatmentMode: 'manual', selectedProcedure: null, treatments: [], publishedSopProcedures: [], treatmentForm: { data: { nama_tindakan_manual: 'Jenis tindakan dokter', jumlah: '1', catatan: 'Rincian tindakan dokter', tooth_fdis: [] }, errors: {}, processing: false } });
        const html = renderToString(element);
        assert.match(html, /Jenis tindakan/);
        assert.match(html, /Keterangan tindakan/);
        assert.match(html, /Rincian tindakan dokter/);
        assert.match(html, /border-t[^>]*><label[^>]*for="treatment-manual"/);
        assert.doesNotMatch(html, /id="procedure-search"|id="tindakan_id"/);
        const submit = [...html.matchAll(/<button[^>]*type="submit"[^>]*>/g)].at(-1)?.[0];
        assert.ok(submit);
        assert.doesNotMatch(submit, /disabled=""/);
    });
}

test('manual diagnosis description and differential diagnosis remain visible in the treatment summary', async () => {
    const { DiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const html = renderToString(createElement(DiagnosisSummary, { diagnoses: [{ id: 1, code: null, codeSystem: 'manual', name: 'Jenis diagnosis dokter', note: 'Keterangan diagnosis dokter', type: 'utama' }], differentialDiagnosis: 'Diagnosis alternatif yang dipertimbangkan', codeSystems: [], hasUnsavedChanges: false, onReview() {} }));
    assert.match(html, /Jenis diagnosis dokter/);
    assert.match(html, /Keterangan diagnosis dokter/);
    assert.match(html, /Diagnosis banding/);
    assert.match(html, /Diagnosis alternatif yang dipertimbangkan/);
});


async function examinationWorkspaceHandler(name, scope) {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/components/anatomy/physical-examination-workspace.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('workspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    assert.ok(fn, name + ' is missing');
    if (name === 'applyFinding') {
        const { examinationAnnotationNote, findingLocation } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
        Object.assign(scope, { examinationAnnotationNote, findingLocation, onDraftChange() {} });
        attachDerivedState(ts, ast, scope, ['selected', 'autoAnnotation', 'annotationNote', 'preview', 'existingFinding', 'findingChanged', 'canApplyFinding']);
    }
    const code = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    return runInNewContext(code + '\n' + name, scope);
}

test('switching anatomy map view asks before discarding an unfinished finding', async () => {
    const changes = [];
    const confirmations = [];
    const change = await examinationWorkspaceHandler('changeMapMode', {
        disabled: false,
        mode: 'organs',
        pending: true,
        resetDraft: () => changes.push('reset'),
        setMode: value => changes.push(value),
        setView: value => changes.push(value),
        confirmAction: (...args) => confirmations.push(args),
    });
    change('body');
    assert.equal(confirmations.length, 1);
    assert.deepEqual(changes, []);
    confirmations[0][1]();
    assert.deepEqual(changes, ['reset', 'body', 'front']);
});

test('compact examination preserves a selected body location without requiring confirmation when no detailed inputs exist', async () => {
    const { emptyBodyFinding, bodyLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const selected = bodyLocations('back').find((region) => region.id === 'back-elbow-kanan');
    const draft = { ...emptyBodyFinding, locationId: selected.id, locationLabel: selected.label, category: selected.category, side: selected.side, finding: 'Temuan siku kanan' };
    const changes = [], modes = [];
    const change = await examinationWorkspaceHandler('changeCompact', { disabled: false, compact: false, draft, selected, setError() {}, setCompact: (value) => modes.push(value), onDraftChange: (value) => changes.push(value), confirmAction() { assert.fail('A selected location alone must not trigger a data-loss confirmation'); } });
    change(true);
    assert.equal(changes[0].locationId, selected.id);
    assert.equal(changes[0].side, 'kanan');
    assert.equal(changes[0].finding, 'Temuan siku kanan');
    assert.deepEqual(modes, [true]);
});

test('compact mapped finding reopens in compact mode on its matching interactive body view', async () => {
    const { emptyBodyFinding, bodyLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, findingLocation } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const region = bodyLocations('back').find((item) => item.id === 'back-elbow-kanan');
    const { finding } = createRecordedFinding({ ...emptyBodyFinding, locationId: region.id, locationLabel: region.label, category: region.category, side: region.side, finding: 'Temuan siku kanan', annotationNote: 'Tanda siku kanan' }, 'body', 'back', 'female', 'mapped-compact', 'quick');
    const state = {};
    const edit = await examinationWorkspaceHandler('editFinding', { disabled: false, pending: false, tab: 'manual', findingLocation, setCompact: (value) => state.compact = value, setTab: (value) => state.tab = value, setMode: (value) => state.mode = value, setView: (value) => state.view = value, setModel: (value) => state.model = value, setEditingId: (value) => state.editingId = value, setLegacySystem() {}, setError() {}, onDraftChange: (value) => state.draft = value });
    edit(finding);
    assert.equal(state.compact, true);
    assert.equal(state.tab, 'interactive');
    assert.equal(state.mode, 'body');
    assert.equal(state.view, 'back');
    assert.equal(state.model, 'female');
    assert.equal(state.draft.locationId, region.id);
    assert.equal(state.draft.side, 'kanan');
    assert.equal(state.draft.finding, finding.finding);
    assert.equal(state.editingId, finding.id);
    assert.equal(state.draft.annotationNote, 'Tanda siku kanan');
    edit({ ...finding, id: 'another-finding', annotationNote: 'Tanda lain' });
    assert.equal(state.draft.annotationNote, 'Tanda lain');
    edit({ ...finding, id: 'without-note', annotationNote: undefined });
    assert.equal(state.draft.annotationNote, undefined);
});

test('updating compact body findings preserves annotations and other findings without duplicating the edited record', async () => {
    const { emptyBodyFinding, bodyLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, emptyBodyMap } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const region = bodyLocations('back').find((item) => item.id === 'back-elbow-kanan');
    const draft = { ...emptyBodyFinding, locationId: region.id, locationLabel: region.label, category: region.category, side: region.side, finding: 'Temuan siku kanan', annotationNote: '' };
    const original = createRecordedFinding({ ...draft, annotationNote: 'Keterangan siku yang akan dikosongkan' }, 'body', 'back', 'female', 'mapped-compact', 'quick').finding;
    const other = createRecordedFinding({ ...emptyBodyFinding, finding: 'Temuan umum tetap tersedia', annotationNote: 'Keterangan temuan lainnya' }, 'body', 'front', 'female', 'general-compact', 'quick').finding;
    const bodyMap = { ...emptyBodyMap(), findings: [original, other], annotation: { strokes: [{ id: 'mark-1', tool: 'pen', color: '#dc2626', width: 2, points: [{ x: 10, y: 20 }] }], note: 'Keterangan gambar tetap tersedia' } };
    const saved = [];
    const confirmations = [];
    let resets = 0;
    const apply = await examinationWorkspaceHandler('applyFinding', { disabled: false, bodyMap, onBodyMapChange: (value) => saved.push(value), editingId: original.id, compact: true, draft, mode: 'body', view: 'back', model: 'female', tab: 'interactive', legacySystem: null, createRecordedFinding, confirmAction: (...args) => confirmations.push(args), setError: (message) => assert.fail(message), resetDraft: () => resets++ });
    apply();
    assert.equal(saved.length, 0);
    assert.equal(resets, 0);
    assert.equal(confirmations.length, 1);
    confirmations[0][1]();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].findings.length, 2);
    assert.equal(saved[0].findings[0].id, original.id);
    assert.equal(saved[0].findings[0].finding, draft.finding);
    assert.equal(saved[0].findings[0].entryMode, 'quick');
    assert.equal(saved[0].findings[0].locationId, region.id);
    assert.equal(saved[0].findings[1], other);
    assert.equal(saved[0].annotation, bodyMap.annotation);
    assert.equal(saved[0].findings[0].annotationNote, undefined);
    assert.equal(saved[0].findings[1].annotationNote, 'Keterangan temuan lainnya');
    assert.equal(bodyMap.findings[0].annotationNote, 'Keterangan siku yang akan dikosongkan');
    assert.equal(resets, 1);
});

test('editing a detailed finding saves the changed method and local symptom', async () => {
    const { emptyBodyFinding, detailedExamLocations } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, emptyBodyMap } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const location = detailedExamLocations.find((item) => item.id === 'detail:uterus');
    const original = createRecordedFinding({ ...emptyBodyFinding, locationId: location.id, locationLabel: location.label, category: location.category, finding: 'Nyeri tekan uterus (+)', method: 'Inspeksi', symptom: 'Nyeri panggul' }, 'body', 'front', 'female', 'uterus-finding').finding;
    const draft = { ...emptyBodyFinding, locationId: location.id, locationLabel: location.label, category: location.category, finding: 'Nyeri tekan uterus (+)', method: 'Palpasi', symptom: 'Nyeri perut bawah' };
    const saved = [], confirmations = [];
    const apply = await examinationWorkspaceHandler('applyFinding', { disabled: false, bodyMap: { ...emptyBodyMap(), findings: [original] }, onBodyMapChange: (value) => saved.push(value), editingId: original.id, compact: false, draft, mode: 'body', view: 'front', model: 'female', tab: 'interactive', legacySystem: null, createRecordedFinding, confirmAction: (...args) => confirmations.push(args), setError: (message) => assert.fail(message), resetDraft() {} });
    apply();
    confirmations[0][1]();
    assert.equal(saved[0].findings[0].method, 'Palpasi');
    assert.equal(saved[0].findings[0].symptom, 'Nyeri perut bawah');
    assert.equal(original.method, 'Inspeksi');
});

test('a stale body finding edit reports an error without clearing unsaved text', async () => {
    const errors = [];
    const apply = await examinationWorkspaceHandler('applyFinding', { disabled: false, bodyMap: { findings: [] }, editingId: 'removed-finding', onBodyMapChange() { assert.fail('Must not report an unchanged map as successfully updated'); }, resetDraft() { assert.fail('Must preserve unsaved text'); }, setError: (message) => errors.push(message) });
    apply();
    assert.equal(errors.length, 1);
    assert.match(errors[0], /sudah tidak tersedia/);
});

test('read-only physical examination can switch views without changing draft content or body selection', async () => {
    const mutations = [];
    const choose = await examinationWorkspaceHandler('chooseLocation', { disabled: true, mode: 'body', view: 'front', onDraftChange: (value) => mutations.push(value) });
    choose({ id: 'front-head' });
    const edit = await examinationWorkspaceHandler('editFinding', { disabled: true, onDraftChange: (value) => mutations.push(value) });
    edit({ id: 'finding-1' });
    const tabs = [];
    const changeTab = await examinationWorkspaceHandler('changeTab', { disabled: true, compact: false, tab: 'interactive', pending: true, setTab: (value) => tabs.push(value), resetDraft() { assert.fail('Read-only navigation must not discard a draft'); } });
    changeTab('manual');
    assert.deepEqual(tabs, ['manual']);
    assert.equal(mutations.length, 0);
});

test('compact annotation examination keeps existing drawing and note visible without a duplicate input', async () => {
    const { PhysicalExaminationWorkspace } = await server.ssrLoadModule('/resources/js/components/anatomy/physical-examination-workspace.tsx');
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const bodyMap = { version: 1, findings: [], annotation: { strokes: [{ id: 'stored-mark', tool: 'pen', color: '#dc2626', width: 2, points: [{ x: 10, y: 20 }] }], note: 'Tanda pada gambar yang sudah dicatat' } };
    const html = renderToString(createElement(PhysicalExaminationWorkspace, { initialMode: 'manual', initialCompact: true, systems: {}, draft: emptyBodyFinding, bodyMap, onChange() {}, onDraftChange() {} }));
    assert.match(html, /src="\/body-model-reference.jpg"/);
    assert.match(html, /data-annotation-id="stored-mark"/);
    assert.match(html, /Tanda pada gambar yang sudah dicatat/);
    assert.doesNotMatch(html, /id="body-annotation-note"/);
    assert.doesNotMatch(html, /id="body-local-symptom"/);
});


for (const page of ['dokter/appointments', 'pelayanan/pemeriksaan/index']) {
    test(page + ' provides an RME icon action for the patient rather than the visit id', async () => {
        const visit = { id: 17, date: '26/10/2026', number: 'K-17', patient: 'Pasien Uji', medicalRecordNumber: 'RM-88', clinic: 'Poli Umum', status: 'pemeriksaan', canExamine: true, diagnosisCount: 0, recordUrl: '/pelayanan/pasien/88/rekam-medis', examinationUrl: '/pelayanan/pemeriksaan/17' };
        const html = await renderPage(page, { visits: { ...singlePage, data: [visit] }, todayVisits: { ...singlePage, data: [visit] }, filters: { dari: '', sampai: '' }, date: '', stats: { total: 1, waiting: 1, inProgress: 0, completed: 0 } });
        const rme = html.match(/<a[^>]*aria-label="Rekam medis[^"]*"[^>]*>[\s\S]*?<\/a>/)?.[0];
        assert.ok(rme);
        assert.match(rme, /href="\/pelayanan\/pasien\/88\/rekam-medis"/);
        assert.match(rme, /lucide-heart-pulse/);
        assert.doesNotMatch(rme, />Rekam medis</);
        assert.match(html, /href="\/pelayanan\/pemeriksaan\/17"/);
    });
}

test('unassigned examination can be started without exposing an unauthorized RME link', async () => {
    const visit = { id: 17, date: '26/10/2026', number: 'K-17', patient: 'Pasien Uji', medicalRecordNumber: 'RM-88', clinic: 'Poli Umum', status: 'pemeriksaan', canExamine: true, diagnosisCount: 0, recordUrl: null };
    const html = await renderPage('pelayanan/pemeriksaan/index', { visits: { ...singlePage, data: [visit] }, todayVisits: { ...singlePage, data: [visit] }, date: '', stats: { total: 1, waiting: 1, inProgress: 0, completed: 0 } });
    assert.match(html, /Mulai pemeriksaan/);
    assert.doesNotMatch(html, /href="[^"]*rekam-medis/);
});

for (const page of ['dokter/appointments', 'pelayanan/pemeriksaan/index']) {
    test(page + ' disables examination until the nurse assessment has been submitted', async () => {
        const visit = { id: 18, date: '26/10/2026', number: 'K-18', patient: 'Pasien Menunggu', medicalRecordNumber: 'RM-89', clinic: 'Poli Umum', status: 'pemeriksaan', canExamine: false, diagnosisCount: 0, recordUrl: '/pelayanan/pasien/89/rekam-medis', examinationUrl: '/pelayanan/pemeriksaan/18' };
        const html = await renderPage(page, { visits: { ...singlePage, data: [visit] }, todayVisits: { ...singlePage, data: [visit] }, filters: { dari: '', sampai: '' }, date: '', stats: { total: 1, waiting: 1, inProgress: 0, completed: 0 } });
        assert.match(html, /aria-label="Menunggu pengkajian perawat"[^>]*disabled/);
        assert.match(html, page === 'dokter/appointments' ? /Pemeriksaan dokter dapat dimulai setelah pengkajian awal dikirim/ : /Pemeriksaan dokter dapat dimulai setelah pengkajian perawat dikirim/);
        assert.doesNotMatch(html, /<a[^>]+href="\/pelayanan\/pemeriksaan\/18"/);
    });
}

test('medical record uses one shared filter panel with one reset control and no nested filter card', async () => {
    const html = await renderPage('pelayanan/pasien/rekam-medis', { patient: { id: 88, name: 'Pasien Uji', medicalRecordNumber: 'RM-88', age: null }, visits: [], backUrl: '/dokter/pasien', canSelectClinic: false, filters: { search: 'batuk', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [], pagination: { ...singlePage, total: 0 } }, '/pelayanan/pasien/88/rekam-medis?search=batuk');
    assert.equal((html.match(/aria-label="Filter data"/g) ?? []).length, 1);
    assert.equal((html.match(/Reset filter/g) ?? []).length, 1);
    assert.match(html, /value="batuk"/);
    assert.match(html, /aria-expanded="true"/);
    assert.doesNotMatch(html, /Cari riwayat rekam medis|Atur ulang/);
});

for (const [status, reservation, title] of [['menunggu', false, 'Menunggu pengkajian awal'], ['menunggu', true, 'Reservasi'], ['screening', false, 'Pengkajian awal berlangsung'], ['batal', false, 'Kunjungan dibatalkan']]) {
    test('examination status ' + status + ' reservation ' + reservation + ' explains its actual stage before a final record exists', async () => {
        const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('gigi', { status, isReservation: reservation, examination: null }));
        assert.ok(html.includes(title));
        assert.doesNotMatch(html, /Pemeriksaan terkunci|sudah melewati tahap pemeriksaan|Koreksi dicatat sebagai addendum|id="dental-tooth"/);
    });
}

test('examination state allows addenda only for valid signed records and blocks direct edits of signed drafts', async () => {
    const { examinationState } = await server.ssrLoadModule('/resources/js/lib/examination-state.ts');
    const waiting = examinationState({ status: 'pemeriksaan', canClaim: false, screeningSubmitted: true, examination: null });
    assert.equal(waiting.canStart, true);
    assert.equal(waiting.canEdit, false);
    const draft = examinationState({ status: 'pemeriksaan', canClaim: false, screeningSubmitted: true, examination: { status: 'draft' } });
    assert.equal(draft.canStart, false);
    assert.equal(draft.canEdit, true);
    assert.equal(draft.notice, null);
    const direct = examinationState({ status: 'pemeriksaan', canClaim: false, screeningSubmitted: false, serviceCode: 'PU-OBAT', examination: null });
    assert.equal(direct.canStart, true);
    assert.match(direct.notice.description, /tanpa pengkajian perawat/);
    const unsigned = examinationState({ status: 'selesai', canClaim: false, examination: { status: 'selesai' } });
    assert.equal(unsigned.canCorrect, false);
    const signedDraft = examinationState({ status: 'pemeriksaan', canClaim: false, examination: { status: 'draft', signedAt: '26/10/2026', integrityValid: true } });
    assert.equal(signedDraft.canEdit, false);
    assert.equal(signedDraft.canCorrect, false);
    for (const status of ['farmasi', 'selesai']) {
        const finalized = examinationState({ status, canClaim: false, examination: { status: 'selesai', signedAt: '26/10/2026', integrityValid: true } });
        assert.equal(finalized.canEdit, false);
        assert.equal(finalized.canCorrect, true);
        assert.match(finalized.notice.description, /addendum/);
    }
    const invalid = examinationState({ status: 'selesai', canClaim: false, examination: { signedAt: '26/10/2026', integrityValid: false } });
    assert.equal(invalid.canCorrect, false);
    assert.equal(invalid.notice.destructive, true);
});

test('examination detail locks start and editing when the nurse assessment has not been submitted', async () => {
    const props = examinationProps('umum', { screeningSubmitted: false, examination: null, screening: null });
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Menunggu pengkajian awal/);
    assert.doesNotMatch(html, /Mulai pemeriksaan<\/button>/);
    assert.match(html, /dapat dimulai setelah perawat mengirim pengkajian awal pasien/);
});

for (const role of ['admin', 'dokter', 'perawat', 'farmasi', 'pendaftaran', 'manajemen']) {
    test(`${role} navigation hides unavailable modules`, async () => {
        const html = await renderRoleNavigation(role, '/');
        assert.doesNotMatch(html, /href="\/(?:master\/(?:laboratorium|depo-obat|alkes|tindakan)|laporan\/laboratorium)"/);
        assert.doesNotMatch(html, /aria-label="(?:Laboratorium|Laporan laboratorium|Depo obat|Alat kesehatan)"/);
    });
}

test('clinic inventory keeps receipt and reconciliation actions without depot controls', async () => {
    const html = await renderPage('stok/persediaan/show', {
        medicine: { id: 1, code: 'BHP-1', name: 'Kasa steril', stock: 10, unit: 'pcs' },
        batches: [{ id: 1, number: 'OLD-BATCH', stock: 10, status: 'karantina', source: 'retur', depot: 'Depo lama', expired: false, nearExpiry: false }],
        movements: pageOf([]),
    });
    assert.match(html, /Catat penerimaan/);
    assert.match(html, /aria-label="Verifikasi"/);
    assert.match(html, /aria-label="Opname \/ kondisi"/);
    assert.doesNotMatch(html.match(/<table\b[\s\S]*?<\/table>/)?.[0] ?? '', /<th[^>]*>Depo|Depo lama/);
    assert.doesNotMatch(html, /aria-label="Mutasi"/);
    assert.match(html, /Karantina/);
});

test('clinic settings omit depot columns and retain examination-room actions', async () => {
    const html = await renderPage('master/poliklinik/index', {
        clinics: pageOf([{ id: 1, code: 'UMUM', name: 'Poli Umum', type: 'umum', depotId: 2, depotName: 'Depo lama', active: true }]),
        filters: { search: '' }, clinicTypes: [{ value: 'umum', label: 'Umum' }],
    });
    assert.doesNotMatch(html.match(/<table\b[\s\S]*?<\/table>/)?.[0] ?? '', /Depo|depo|sumber stok/);
    assert.match(html, /aria-label="Ruang poli"/);
});


for (const canClaim of [false, true]) {
    test(`doctor starts a waiting examination explicitly (unassigned: ${canClaim})`, async () => {
        const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum', { canClaim, examination: null, diagnoses: [] }));
        assert.match(html, />Menunggu pemeriksaan</);
        assert.match(html, /Mulai pemeriksaan<\/button>/);
        assert.match(html, /Klik Mulai pemeriksaan saat Anda mulai memeriksa pasien/);
        assert.doesNotMatch(html, /id="pemeriksaan-sections"|<fieldset[^>]*disabled=""/);
        assert.doesNotMatch(html, />Sedang diperiksa<|>Ambil kunjungan</);
    });
}

test('started examinations show their active progress and no longer offer a start button', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum'));
    assert.match(html, /aria-label="Konteks klinis pasien"/);
    assert.doesNotMatch(html, /Mulai pemeriksaan<\/button>/);
    assert.match(html, /<fieldset class="[^"]*">/);
});

test('visit progress labels distinguish waiting from active examinations without changing pharmacy context', async () => {
    const { StatusBadge } = await server.ssrLoadModule('/resources/js/components/dashboard/status-badge.tsx');
    for (const [props, label] of [
        [{ status: 'pemeriksaan' }, 'Menunggu pemeriksaan'],
        [{ status: 'pemeriksaan', examinationStarted: true }, 'Sedang diperiksa'],
        [{ status: 'screening' }, 'Pengkajian awal berlangsung'],
        [{ status: 'menunggu' }, 'Menunggu pengkajian awal'],
        [{ status: 'menunggu', context: 'pharmacy', examinationStarted: true }, 'Menunggu penyiapan obat'],
        [{ status: 'selesai', context: 'pharmacy' }, 'Penyerahan obat selesai'],
    ]) {
        assert.match(renderToString(createElement(StatusBadge, props)), new RegExp('>' + label + '<'));
    }
});

test('examination queue separates today\'s patients from all filtered visits and keeps contextual actions', async () => {
    const visit = { date: '26/10/2026', patient: 'Pasien Uji', medicalRecordNumber: 'RM-1', gender: 'P', clinic: 'Poli Umum', doctor: 'Dokter', diagnosisCount: 0, canExamine: true, recordUrl: null };
    const today = pageOf([
        { ...visit, id: 1, number: 'KNJ-1', status: 'pemeriksaan', examinationStarted: false },
        { ...visit, id: 2, number: 'KNJ-2', status: 'pemeriksaan', examinationStarted: true },
    ]);
    const html = await renderPage('pelayanan/pemeriksaan/index', { date: '', search: '', stats: { total: 2, waiting: 1, inProgress: 1, completed: 0 }, todayVisits: today, visits: pageOf([
        ...today.data,
        { ...visit, id: 3, number: 'KNJ-3', status: 'selesai', examinationStarted: true },
    ]) });
    assert.match(html, /Pemeriksaan hari ini/);
    assert.match(html, /Seluruh kunjungan pasien/);
    for (const label of ['Mulai pemeriksaan', 'Lanjutkan pemeriksaan', 'Tinjau pemeriksaan']) {
        assert.match(html, new RegExp('aria-label="' + label + '"'));
    }
    assert.match(html, />Menunggu pemeriksaan</);
    assert.match(html, />Sedang diperiksa</);
    assert.doesNotMatch(html, /Semua periode|filter tersedia|tidak menggunakan filter/);
});


function submitButtonMarkup(html, label) {
    const button = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find((match) => match[2].replace(/<[^>]*>/g, '').replaceAll('&amp;', '&') === label);
    assert.ok(button, label + ' must be present');
    return button[0];
}

for (const clinicType of ['umum']) {
    test(clinicType + ' examination save buttons start disabled for already saved or empty forms', async () => {
        const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps(clinicType));
        for (const label of ['Simpan anamnesis', clinicType === 'gigi' ? 'Simpan pemeriksaan fisik' : 'Simpan pemeriksaan', 'Simpan diagnosis banding', 'Simpan perawatan & tindak lanjut', 'Tambah diagnosis', 'Tambah tindakan', 'Tambahkan resep klinik', 'Simpan resep luar', 'Buat surat medis', 'Kirim rujukan']) {
            assert.match(submitButtonMarkup(html, label), /disabled=""/, label);
        }
    });
}

test('prefilled nursing history can be saved as a doctor note without forcing an artificial edit', async () => {
    const props = examinationProps('umum', { examination: { status: 'draft', anamnesis: null, allergyHistory: null } });
    const waiting = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.doesNotMatch(submitButtonMarkup(waiting, 'Simpan anamnesis'), /disabled=""/);
    props.visit.examination = { ...props.visit.examination, anamnesis: props.visit.examinationFormDefaults.anamnesis, allergyHistory: props.visit.examinationFormDefaults.allergyHistory };
    const saved = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(submitButtonMarkup(saved, 'Simpan anamnesis'), /disabled=""/);
});

test('clinical save guards wait for changes, reject repeated submits, preserve failed drafts and re-enable after later edits', async () => {
    for (const [section, name] of [['anamnesis', 'examinationForm'], ['pemeriksaan', 'physicalForm'], ['diagnosis', 'differentialForm'], ['rencana', 'followUpForm']]) {
        const { handlers, forms, posts, requests, event } = await clinicalSaveHarness();
        const form = forms[name];
        form.isDirty = false;
        handlers.submitClinicalSection(event, section);
        assert.equal(requests.length, 0);
        assert.equal(posts.length, 0);
        form.isDirty = true;
        handlers.submitClinicalSection(event, section);
        assert.equal(requests.length, 0, 'routine draft saves execute in 1 click without modal');
        assert.equal(posts.length, 1);
        handlers.submitClinicalSection(event, section);
        assert.equal(posts.length, 1, 'processing blocks duplicate submissions');
        form.processing = false;
        handlers.submitClinicalSection(event, section);
        assert.equal(posts.length, 2, 'failed validation allows retrying the retained draft');
        posts.at(-1).options.onSuccess();
        form.processing = false;
        handlers.submitClinicalSection(event, section);
        assert.equal(posts.length, 2, 'saved data cannot be submitted again unchanged');
        form.data = { ...form.data, note: 'Perubahan berikutnya' };
        form.isDirty = true;
        handlers.submitClinicalSection(event, section);
        assert.equal(posts.length, 3, 'a later edit re-enables saving');
    }
});

test('entry forms disable after adding and only offer confirmation for official letters and referrals', async () => {
    for (const name of ['diagnosisForm', 'treatmentForm', 'prescriptionForm', 'externalPrescriptionForm', 'letterForm', 'referralForm']) {
        const { handlers, forms, posts, requests, event } = await clinicalSaveHarness();
        const form = forms[name];
        const url = '/pelayanan/pemeriksaan/17/' + name;
        const requiresConfirmation = name === 'letterForm' || name === 'referralForm';
        form.isDirty = false;
        handlers.submitForm(event, form, url);
        assert.equal(requests.length, 0);
        assert.equal(posts.length, 0);
        form.isDirty = true;
        handlers.submitForm(event, form, url);
        if (requiresConfirmation) {
            assert.equal(requests.length, 1);
            requests[0].action();
        } else {
            assert.equal(requests.length, 0);
        }
        handlers.submitForm(event, form, url);
        assert.equal(posts.length, 1);
        posts[0].options.onSuccess();
        form.processing = false;
        handlers.submitForm(event, form, url);
        assert.equal(posts.length, 1);
        if (requiresConfirmation) {
            assert.equal(requests.length, 1);
        } else {
            assert.equal(requests.length, 0);
        }
        assert.equal(handlers.canSubmitEntry(form), false);
    }
});

test('entry forms require their patient-specific input and block writes outside the active examination', async () => {
    const { handlers, forms, scope } = await clinicalSaveHarness();
    for (const [name, missing] of [['diagnosisForm', { nama_diagnosa: '' }], ['treatmentForm', { terminology_id: '' }], ['prescriptionForm', { obat_id: '' }], ['externalPrescriptionForm', { nama_obat: '' }], ['letterForm', { tanggal: '' }], ['referralForm', { ke_poli_id: '1' }]]) {
        assert.equal(handlers.canSubmitEntry(forms[name]), true);
        const original = forms[name].data;
        forms[name].data = { ...original, ...missing };
        assert.equal(handlers.canSubmitEntry(forms[name]), false, name);
        forms[name].data = original;
    }
    scope.canEdit = false;
    assert.equal(handlers.canSubmitEntry(forms.diagnosisForm), false);
    scope.canEdit = true;
    forms.physicalForm.processing = true;
    assert.equal(handlers.canSubmitEntry(forms.prescriptionForm), false, 'another save must finish before a new request starts');
});

test('addendum needs an actual clinical correction and reason, confirms once and retains saved fields', async () => {
    const { handlers, forms, scope, requests, posts, event } = await clinicalSaveHarness();
    scope.canEdit = false;
    scope.canCorrect = true;
    const form = forms.addendumForm;
    form.data = { ...scope.addendumDefaults, reason: 'Penjelasan koreksi pemeriksaan' };
    handlers.submitAddendum(event);
    assert.equal(requests.length, 0, 'a reason alone is not a clinical correction');
    form.data.pemeriksaan_fisik = 'Temuan koreksi';
    scope.addendumBodyPending = true;
    handlers.submitAddendum(event);
    assert.equal(requests.length, 0, 'unapplied body findings block saving');
    scope.addendumBodyPending = false;
    handlers.submitAddendum(event);
    assert.equal(posts.length, 0);
    requests[0].action();
    posts[0].options.onSuccess();
    form.processing = false;
    assert.equal(form.data.pemeriksaan_fisik, 'Temuan koreksi');
    assert.equal(form.data.reason, '');
    assert.equal(form.isDirty, false);
    handlers.submitAddendum(event);
    assert.equal(requests.length, 1);
});

test('odontogram updates require a change, retain the selection after saving and require a reason for signed corrections', async () => {
    const { handlers, forms, scope, requests, posts, event } = await clinicalSaveHarness();
    const form = forms.dentalForm;
    scope.visit.odontogram = [{ toothFdi: '46', surface: 'O', findingCode: 'caries', notes: 'Kavitas baru' }];
    handlers.submitDentalFinding(event);
    assert.equal(requests.length, 0);
    assert.equal(posts.length, 0);
    form.data.notes = 'Kavitas diperbarui';
    handlers.submitDentalFinding(event);
    assert.equal(requests.length, 0, 'active examination odontogram saves in 1 click');
    assert.equal(posts.length, 1);
    posts[0].options.onSuccess();
    form.processing = false;
    assert.equal(form.data.tooth_fdi, '46');
    assert.equal(form.data.notes, 'Kavitas diperbarui');
    handlers.submitDentalFinding(event);
    assert.equal(posts.length, 1);
    scope.canEdit = false;
    scope.canCorrect = true;
    form.data.notes = 'Koreksi ukuran kavitas';
    form.isDirty = true;
    handlers.submitDentalFinding(event);
    assert.equal(requests.length, 0, 'signed corrections need a reason');
    form.data.reason = 'Koreksi setelah pemeriksaan ulang';
    handlers.submitDentalFinding(event);
    assert.equal(requests.length, 1);
});

test('new body findings require confirmation and disable again once added until new input is entered', async () => {
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { emptyBodyMap, createRecordedFinding } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const confirmations = [], errors = [];
    const scope = {
        disabled: false, editingId: null, legacySystem: null, bodyMap: emptyBodyMap(), draft: { ...emptyBodyFinding },
        compact: true, tab: 'interactive', mode: 'body', view: 'front', model: 'female', createRecordedFinding,
        crypto: { randomUUID: () => 'new-finding' }, confirmAction: (...args) => confirmations.push(args),
        setError: (message) => errors.push(message),
        onBodyMapChange: (value) => { scope.bodyMap = value; }, resetDraft: () => { scope.draft = { ...emptyBodyFinding }; },
    };
    const apply = await examinationWorkspaceHandler('applyFinding', scope);
    apply();
    assert.equal(confirmations.length, 0);
    assert.match(errors[0], /Isi temuan pemeriksaan/);
    scope.draft.finding = 'Temuan yang diperiksa';
    apply();
    assert.equal(scope.bodyMap.findings.length, 0);
    assert.equal(scope.draft.finding, 'Temuan yang diperiksa', 'cancelling retains the draft');
    confirmations[0][1]();
    assert.equal(scope.bodyMap.findings.length, 1);
    apply();
    assert.equal(confirmations.length, 1);
    scope.draft.finding = 'Temuan berikutnya';
    apply();
    assert.equal(confirmations.length, 2);
    scope.disabled = true;
    apply();
    assert.equal(confirmations.length, 2);
});


for (const kind of ['surat', 'resep_luar', 'rujukan_internal']) {
    test(`${kind} print includes the issuer signature without altering image colors`, async () => {
        const signature = 'data:image/png;base64,aXNzdWVy';
        const html = await renderPage('persuratan/cetak', { document: {
            kind, clinic: { name: 'Klinik Uji', logoUrl: null }, patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-007' },
            doctor: { name: 'dr. Penerbit', nip: '198001012010011001', sip: 'SIP-007', signatureDataUrl: signature },
            visitNumber: 'K-007', clinicName: 'Poli Umum', number: 'SURAT-007', date: '26 Oktober 2026',
            backUrl: '/persuratan', backLabel: 'Kembali ke persuratan', content: 'Isi surat uji', items: [],
            fromClinic: 'Poli Umum', toClinic: 'Poli Gigi',
        } });
        assert.match(html, kind === 'resep_luar' ? /Cetak resep/ : /Cetak dokumen/);
        assert.doesNotMatch(html, /Aktifkan tema/);
        const signatureImage = html.match(/<img[^>]*alt="Tanda tangan[^>]*>/)?.[0];
        assert.ok(signatureImage);
        assert.ok(signatureImage.includes(signature));
        assert.match(signatureImage, /object-contain/);
        assert.doesNotMatch(signatureImage, /invert|brightness/);
        assert.match(html, /dr\. Penerbit/);
        assert.match(html, /NIP:.*198001012010011001/);
        assert.match(html, /break-inside-avoid/);
    });
}

test('medical record displays a profile signature only after a valid finalization', async () => {
    const signature = 'data:image/png;base64,c2lnbmVy';
    for (const [signedAt, integrityValid, visible] of [[null, null, false], ['26/10/2026', false, false], ['26/10/2026', true, true]]) {
        const html = await renderPage('pelayanan/pasien/rekam-medis', {
            patient: { id: 7, name: 'Pasien Uji', medicalRecordNumber: 'RM-007', gender: 'P', age: 30 },
            visits: [{ id: 1, number: 'K-001', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Uji', date: '26/10/2026', status: 'selesai', screening: null,
                examination: { anamnesis: 'Demam', physicalExamination: 'Suhu 38 C', physicalSystems: {}, diagnoses: [], versions: [], signedAt, signedBy: 'Dokter Penerbit', integrityValid, signatureDataUrl: signature },
                prescriptions: [], treatments: [], odontogram: [] }],
            backUrl: '/pelayanan/pasien/7', canSelectClinic: false, filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [], pagination: singlePage,
        });
        assert.equal(html.includes(signature), visible);
        if (visible) assert.match(html, /alt="Tanda tangan Dokter Penerbit"/);
    }
});

for (const hasMedication of [true, false]) {
    test(`nursing procedure explains next destination with medication=${hasMedication}`, async () => {
        const visit = {
            id: 1, number: 'K-CARE', patient: 'Pasien Uji', medicalRecordNumber: 'RM-CARE', clinic: 'Poli Umum', doctor: 'Dokter Uji', status: 'tindakan', treatmentStartedAt: null, startUrl: '/pelayanan/tindakan-perawat/1/mulai', allergies: null, education: 'Edukasi pasien', nonPharmacological: 'Latihan sesuai toleransi', diagnoses: ['Diagnosis uji'], hasMedication, recordUrl: '/pelayanan/pasien/1/rekam-medis',
            treatments: [{ id: 1, name: 'Perawatan uji', code: null, quantity: 1, toothFdi: null, instructions: 'Instruksi dokter', status: 'pending', result: null, performedBy: null, performedAt: null, completeUrl: '/pelayanan/tindakan-perawat/1/1/selesai' }],
        };
        const html = await renderPage('pelayanan/tindakan/show', { visit });
        assert.match(html, /<div class="space-y-6">/);
        assert.doesNotMatch(html, /mx-auto max-w-5xl/);
        assert.match(html, /href="\/pelayanan\/tindakan-perawat"[^>]*>[\s\S]*?Kembali<\/a>/);
        assert.match(html, /href="\/perawat\/laporan-tindakan\/cetak\?search=K-CARE"[^>]*>[\s\S]*?Cetak tindakan/);
        assert.doesNotMatch(html, /target="_blank"/);
        assert.match(html, /Belum diketahui; konfirmasi bersama pasien sebelum tindakan/);
        assert.match(html, /Latihan sesuai toleransi/);
        assert.match(html, />Mulai tindakan<\/button>/);
        assert.doesNotMatch(html, /Hasil pelaksanaan dan respons pasien|<textarea/);
        assert.match(html, hasMedication ? /pasien melanjutkan ke farmasi/ : /kunjungan berakhir dan pasien dapat pulang/);

        const started = await renderPage('pelayanan/tindakan/show', { visit: { ...visit, treatmentStartedAt: '29/10/2026 09:00' } });
        assert.match(started, /Hasil pelaksanaan dan respons pasien/);
        assert.match(started, /border-t border-neutral-100 pt-4/);
        assert.match(started, /Simpan pelaksanaan tindakan<\/button>/);
        assert.doesNotMatch(started, />Mulai tindakan<\/button>/);
    });
}

test('completed nursing result shows attribution and cannot be resubmitted', async () => {
    const html = await renderPage('pelayanan/tindakan/show', { visit: {
        id: 1, number: 'K-CARE', patient: 'Pasien Uji', medicalRecordNumber: 'RM-CARE', clinic: 'Poli Umum', doctor: 'Dokter Uji', status: 'selesai', treatmentStartedAt: '27/10/2026 08:30', startUrl: '/pelayanan/tindakan-perawat/1/mulai', allergies: null, education: null, nonPharmacological: null, diagnoses: [], hasMedication: false, recordUrl: '/pelayanan/pasien/1/rekam-medis',
        treatments: [{ id: 1, name: 'Perawatan uji', code: null, quantity: 1, toothFdi: null, instructions: 'Instruksi dokter', status: 'completed', result: 'Respons pasien tercatat', performedBy: 'Perawat Uji', performedAt: '27/10/2026 09:00', completeUrl: '/pelayanan/tindakan-perawat/1/1/selesai' }],
    } });
    assert.match(html, /Respons pasien tercatat/);
    assert.match(html, /Perawat Uji/);
    assert.doesNotMatch(html, /<textarea|Simpan pelaksanaan tindakan/);
});

test('nursing consent panels use the theme-aware neutral surface', async () => {
    const html = await renderPage('pelayanan/tindakan/show', { visit: {
        id: 1, number: 'K-UJI', status: 'tindakan', patient: 'Pasien uji', clinic: 'Poli Umum', diagnoses: [],
        delegation: { doctor: 'Dokter uji', verified: true },
        generalConsent: { status: 'accepted', active: true, url: '/persetujuan' },
        treatments: [{ id: 1, name: 'Tindakan uji', status: 'pending', quantity: 1, consent: { decision: 'oral', canPerform: true } }],
    } });
    for (const title of ['Delegasi dokter', 'Persetujuan Umum (General Consent)', 'Persetujuan lisan tercatat']) {
        const heading = html.indexOf(`>${title}</p>`);
        assert.ok(heading >= 0, title);
        const panel = [...html.slice(0, heading).matchAll(/<div class="([^"]*\brounded-xl\b[^"]*)"/g)].at(-1)?.[1] ?? '';
        assert.match(panel, /\bbg-neutral-50\b/, title);
        assert.doesNotMatch(panel, /dark:(?:bg|border)-neutral-[789]00/, title);
    }
});


for (const [type, title] of [
    ['sakit', 'SURAT ISTIRAHAT'], ['sehat', 'SURAT KETERANGAN KESEHATAN'],
    ['rujukan', 'SURAT RUJUKAN EKSTERNAL'], ['laboratorium', 'PENGANTAR LABORATORIUM'],
    ['rontgen_gigi', 'X-RAY DENTAL'], ['ringkasan', 'RINGKASAN PEMERIKSAAN'], ['lainnya', 'SURAT KETERANGAN LAINNYA'],
]) {
    test(`clinical letter ${type} prints the clinic format with saved data and no editable controls`, async () => {
        const html = await renderPage('persuratan/cetak', { document: {
            kind: 'surat', type, clinic: { name: 'Nama lama Ekonomi Kreatif', address: 'Alamat klinik', phone: '021 3838142' },
            patient: { name: '<script>Pasien</script>', medicalRecordNumber: 'RM-001', age: 35, gender: 'P' },
            doctor: { name: 'Dokter pemeriksa', sip: 'SIP-001', signatureDataUrl: null },
            number: 'SK/0001/KP/11/2026', date: '1 November 2026', backUrl: '/persuratan', backLabel: 'Kembali',
            details: { rest_start: '2026-11-01', rest_end: '2026-11-03', purpose: 'Keperluan pasien', conclusion: 'Temuan sesuai pemeriksaan.', recipient: 'RS Tujuan', requested_tests: 'Hematologi rutin\nHbA1c', xray_types: ['Dental'], teeth: [46], result_delivery: 'dokter' },
            clinical: { anamnesis: 'Anamnesis tersimpan', diagnoses: ['Pulpitis (K04.0)'], therapy: 'Terapi tersimpan', height: 160, weight: 55, bloodPressure: '120/80', date: '01/11/2026' },
        } });
        const article = html.slice(html.indexOf('<article')).replace(/<!-- -->/g, '');
        assert.match(article.toUpperCase(), new RegExp(title));
        assert.match(article, /KEMENTERIAN PARIWISATA/);
        assert.doesNotMatch(article, /Ekonomi Kreatif|<input|<textarea|<select|<script>/);
        assert.match(article, /&lt;script&gt;Pasien&lt;\/script&gt;/);
        assert.match(article, /Nomor: SK\/0001\/KP\/11\/2026/);
        if (type === 'sakit') assert.match(article, /selama 3 hari/);
        if (['rujukan', 'laboratorium', 'rontgen_gigi', 'ringkasan'].includes(type)) {
            assert.match(article, /Anamnesis tersimpan/);
            assert.match(article, /Pulpitis \(K04\.0\)/);
        }
        if (type === 'rontgen_gigi') assert.match(article, /letter-tooth selected[^>]*>46</);
        if (type === 'sehat') assert.match(article, /Temuan sesuai pemeriksaan/);
    });
}

 test('dental quick tests generate only observed results and preserve manual notes when toggled', async () => {
    const { updateClinicalTest, clinicalTestSummary } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-clinical-controls.tsx');
    const first = updateClinicalTest({ assessment: 'Catatan manual tetap.' }, 'vitality', 'positive');
    assert.match(first.assessment, /Termal/);
    assert.doesNotMatch(first.assessment, /Palpasi|Perkusi/);
    const next = updateClinicalTest(first, 'percussion', 'negative');
    assert.match(next.assessment, /Perkusi/);
    assert.match(next.assessment, /Catatan manual tetap/);
    const cleared = updateClinicalTest(next, 'vitality', 'positive');
    assert.doesNotMatch(clinicalTestSummary(cleared), /Termal/);
    assert.match(cleared.assessment, /Catatan manual tetap/);
    assert.equal((cleared.assessment.match(/Tes klinis:/g) ?? []).length, 1);
 });

test('dental workspace uses the current FDI map and offers recorded finding edits', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps());
    assert.match(html, /aria-label="Mode odontogram"/);
    assert.match(html, /aria-label="Peta gigi FDI"/);
    assert.match(html, /Catat kondisi/);
    assert.match(html, /Pilih elemen tindakan/);
    assert.match(html, /Temuan odontogram tercatat/);
    assert.match(html, /aria-label="Edit temuan gigi 46"/);
    assert.doesNotMatch(html, /Model peta gigi|Gigi &amp; gusi|Pilih permukaan melalui diagram/);
});

test('dental conditions start unselected and allow the active condition to be toggled off', async () => {
    const { DentalConditionChoices, toggleDentalCondition } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-condition-choices.tsx');
    const emptyHtml = renderToString(createElement(DentalConditionChoices, {
        findings: { caries: 'Karies', sound: 'Sehat', missing: 'Hilang' },
        wholeToothFindings: ['missing'], findingCode: '', disabled: false, onSelect() {},
    }));
    const selectedHtml = renderToString(createElement(DentalConditionChoices, {
        findings: { caries: 'Karies', sound: 'Sehat', missing: 'Hilang' },
        wholeToothFindings: ['missing'], findingCode: 'caries', disabled: false, onSelect() {},
    }));

    assert.match(emptyHtml, /role="group" aria-label="Kondisi permukaan gigi"/);
    assert.match(emptyHtml, /aria-pressed="false"[^>]*>.*Karies/);
    assert.doesNotMatch(emptyHtml, /aria-pressed="true"/);
    assert.match(selectedHtml, /aria-pressed="true"[^>]*>.*Karies/);
    assert.match(emptyHtml, /Kondisi seluruh gigi/);
    assert.match(emptyHtml, /role="group" aria-label="Kondisi seluruh gigi"/);
    assert.match(emptyHtml, /aria-pressed="false"[^>]*>.*Hilang/);
    assert.match(selectedHtml, /bg-neutral-100 text-neutral-950 dark:border-neutral-500 dark:bg-neutral-100 dark:text-neutral-900/);
    assert.match(emptyHtml, /clinic-canvas-control/);
    assert.doesNotMatch(selectedHtml, /bg-neutral-900 text-neutral-50/);
    assert.equal(toggleDentalCondition('', 'caries'), 'caries');
    assert.equal(toggleDentalCondition('caries', 'caries'), '');
});

test('dental examination and correction show the same selectable findings for the chosen tooth', async () => {
    const { DentalToothFindings } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-tooth-findings.tsx');
    const finding = { toothFdi: '16', surface: 'O', findingCode: 'caries', notes: 'Kavitas', detailSummary: 'ICDAS 5' };
    const html = renderToString(createElement(DentalToothFindings, {
        tooth: '16', findings: [finding], findingLabels: { caries: 'Karies' }, selectedFinding: finding, onSelect() {},
    }));
    assert.match(html, /Temuan tercatat pada gigi 16/);
    assert.match(html, /Oklusal[\s\S]*Karies/);
    assert.match(html, /ICDAS 5 · Kavitas/);
    assert.match(html, /aria-pressed="true"/);
    assert.match(html, /bg-neutral-100 text-neutral-950 dark:border-neutral-500 dark:bg-neutral-100 dark:text-neutral-900/);
    assert.doesNotMatch(html, /bg-neutral-900 text-neutral-50/);
});

test('dental examination and correction share one condition, surface, detail, test, and note editor', async () => {
    const examinationSource = readFileSync(new URL('../resources/js/components/pemeriksaan/dental-exam-workspace.tsx', import.meta.url), 'utf8');
    const correctionSource = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    assert.match(examinationSource, /<DentalFindingEditor/);
    assert.match(correctionSource, /<DentalFindingEditor/);
    assert.doesNotMatch(correctionSource, /Kondisi & riwayat perawatan penyerta|Rincian klinis temuan gigi/);

    const { DentalFindingEditor } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-finding-editor.tsx');
    const finding = { toothFdi: '16', surface: 'O', findingCode: 'caries', notes: 'Kavitas', details: { site: 'crown', activity: 'active', vitality: 'positive' }, detailSummary: 'Karies oklusal' };
    const html = renderToString(createElement(DentalFindingEditor, {
        tooth: '16', surface: 'O', selectedSurfaces: ['O'], findingCode: 'caries', details: finding.details, notes: finding.notes,
        findings: [finding], findingLabels: { caries: 'Karies', missing: 'Hilang' },
        detailOptions: {
            site: { crown: 'Mahkota' }, activity: { active: 'Aktif' }, icdas: { '5': '5' }, depth: { deep: 'Dalam' },
            pulpal: { normal: 'Pulpa normal' }, periapical: { normal: 'Jaringan apikal normal' }, black_class: { I: 'Kelas I' },
        },
        wholeToothFindings: ['missing'], selectedFinding: finding, disabled: false, onSelectExisting() {},
        onFindingChange() {}, onSurfaceChange() {}, onDetailsChange() {}, onNotesChange() {},
    }));
    for (const label of ['Temuan tercatat pada gigi 16', 'Kondisi permukaan gigi', 'Rincian kondisi', 'Tes klinis', 'Hasil pemeriksaan dan rencana perawatan', 'Catatan temuan']) {
        assert.ok(html.includes(label), `shared dental finding editor must show ${label}`);
    }
});

test('dental nurse observations remain reference data and do not become physician findings', async () => {
    const props = examinationProps('gigi');
    props.visit.screening = { summary: { 'Visual ekstraoral awal perawat - simetri wajah': 'Tampak asimetris', 'Catatan visual ekstraoral awal perawat': 'Bengkak pipi kanan, dokter dihubungi' }, dentalPainTriggers: [], dentalMedicalRisks: [], dentalInfectionHistory: [] };
    props.visit.examinationFormDefaults.pemeriksaan_ekstraoral = 'Bengkak pipi kanan, dokter dihubungi';
    props.visit.examination.physicalExam = null;
    props.visit.examination.extraoralExam = null;
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(htmlElementById(html, 'dental-objective'), /><\/textarea>/);
    assert.doesNotMatch(html, /id="extraoral"/);
    assert.match(html, /Ringkasan pengkajian/);
    props.visit.examination = null;
    const waiting = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(htmlElementById(waiting, 'nurse-assessment-summary'), /Bengkak pipi kanan, dokter dihubungi/);
});

for (const clinicType of ['umum', 'gigi']) {
    test(`${clinicType} uses the shared start action before examination and keeps test dividers at section boundaries`, async () => {
        const props = examinationProps(clinicType, { examination: null, canClaim: false });
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        assert.match(html, /Mulai pemeriksaan/);
        assert.match(html, /lucide-play/);
        if (clinicType === 'umum') assert.match(html, /Klik Mulai pemeriksaan/);
        assert.doesNotMatch(html, /id="dental-action-panel"/);
        const started = await renderPage('pelayanan/pemeriksaan/show', examinationProps(clinicType));
        assert.doesNotMatch(started, /<button[^>]*>[\s\S]{0,250}Mulai pemeriksaan<\/button>/);
        if (clinicType === 'gigi') assert.match(htmlElementById(started, 'section-treatment-medication'), /border-t border-neutral-200/);
    });
}
 test('clinical quick tests do not add borders above individual test labels', async () => {
    const { DentalClinicalControls } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-clinical-controls.tsx');
    const html = renderToString(createElement(DentalClinicalControls, { tooth: '46', surface: 'O', finding: 'caries', details: {}, disabled: false, mode: 'tests', onSurface() {}, onChange() {} }));
    assert.doesNotMatch(html, /border-t/);
    assert.match(html, /Termal/);
    assert.match(html, /Perkusi/);
 });

test('physician sections use the dental examination title and shared centered tables', async () => {
    const dental = await renderPage('pelayanan/pemeriksaan/show', examinationProps());
    assert.match(dental, /Catatan Klinis \(SOAP\)/);
    const { DentalExaminationSummary, GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const summary = renderToString(createElement(DentalExaminationSummary, { anamnesis: '', findings: [{ toothFdi: '46', surface: 'O', findingCode: 'caries', notes: 'Kavitas' }], options: { surfaces: { O: 'Oklusal' }, findings: { caries: 'Karies' } }, hasUnsavedChanges: false, onReview() {} }));
    assert.match(summary, /px-4 py-3\.5 text-center align-top/);
    const general = renderToString(createElement(GeneralExaminationSummary, { anamnesis: '', physicalExam: '', physicalSystems: { Thorax: 'Vesikuler' }, hasUnsavedChanges: false, onReview() {} }));
    assert.match(general, /aria-label="Temuan pemeriksaan per sistem"/);
    assert.match(general, /<table/);
    assert.match(general, /Vesikuler/);
});

 test('dental completion explains missing tooth fields and permits optional ICDAS', async () => {
    const { missingCariesDetails } = await server.ssrLoadModule('/resources/js/lib/dental-assessment.ts');
    const finding = { findingCode: 'caries', surface: 'O', details: { activity: 'active', site: 'primary', depth: 'dentin', pulpal: 'normal', periapical: 'normal', assessment: 'Kavitas diperiksa, rencana restorasi.' } };
    assert.deepEqual(missingCariesDetails(finding), []);
    assert.deepEqual(missingCariesDetails({ ...finding, surface: 'W' }), ['permukaan spesifik (M/O/D/V/L)']);
    assert.deepEqual(missingCariesDetails({ ...finding, details: { ...finding.details, site: 'root' } }), ['kavitas lesi akar']);
    assert.deepEqual(missingCariesDetails({ ...finding, details: { ...finding.details, site: 'root', root_severity: 'cavitated' } }), []);
 });

test('odontogram pagination prioritizes problems, keeps healthy teeth last and clamps pages', async () => {
    const { paginateOdontogram } = await server.ssrLoadModule('/resources/js/lib/odontogram-selection.ts');
    const findings = [
        { toothFdi: '11', surface: 'W', findingCode: 'sound' },
        { toothFdi: '12', surface: 'W', findingCode: 'sound' },
        { toothFdi: '46', surface: 'O', findingCode: 'caries', details: { periapical: 'acute_abscess' } },
        { toothFdi: '36', surface: 'O', findingCode: 'caries' },
        { toothFdi: '22', surface: 'W', findingCode: 'root_remnant' },
        { toothFdi: '13', surface: 'W', findingCode: 'restored' },
    ];
    const page = paginateOdontogram(findings, 1);
    assert.equal(page.items.length, 4);
    assert.deepEqual(page.items.map(f => f.toothFdi), ['46', '22', '36', '13']);
    assert.deepEqual(paginateOdontogram(findings, 99).items.map(f => f.findingCode), ['sound', 'sound']);
    assert.equal(paginateOdontogram(findings.slice(0, 1), 2).currentPage, 1);
    assert.equal(paginateOdontogram([], 3).from, null);
    assert.equal(findings[0].toothFdi, '11');
});

test('dental diagnosis bridge groups surfaces per tooth and keeps different conditions and teeth distinct', async () => {
    const { groupDentalDiagnoses, dentalSurfaceLabel } = await server.ssrLoadModule('/resources/js/lib/dental-diagnosis.ts');
    const findings = [
        { toothFdi: '46', surface: 'D', findingCode: 'caries', notes: null, details: { depth: 'dentin', pulpal: 'reversible' } },
        { toothFdi: '46', surface: 'O', findingCode: 'caries', notes: null, details: { depth: 'dentin', pulpal: 'reversible' } },
        { toothFdi: '35', surface: 'M', findingCode: 'fractured_crown', notes: null },
        { toothFdi: '11', surface: 'W', findingCode: 'sound', notes: null },
    ];
    const groups = groupDentalDiagnoses(findings);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].toothFdi, '35');
    assert.equal(groups[0].candidates[0].exact, false);
    assert.equal(groups[1].toothFdi, '46');
    assert.equal(dentalSurfaceLabel(groups[1].surfaces), 'DO');
    assert.equal(groups[1].candidates.filter(candidate => candidate.findingCode === 'caries').length, 1);
    assert.equal(groups[1].candidates[0].code, 'K02.1');
    const conflicting = groupDentalDiagnoses([findings[0], { ...findings[1], details: { pulpal: 'normal' } }]);
    assert.equal(conflicting[0].candidates.find(candidate => candidate.label === 'Diagnosis pulpa').exact, false);
    assert.equal(groupDentalDiagnoses([{ ...findings[0], details: { periapical: 'acute_abscess' } }])[0].candidates.find(c => c.label.includes('apikal')).exact, false);
});

test('dental guidance handles noncaries diagnoses and reports changed or inconsistent source findings', async () => {
    const { dentalTreatmentSearches, diagnosisMatchesFindings, groupDentalDiagnoses, dentalDiagnosisDescription } = await server.ssrLoadModule('/resources/js/lib/dental-diagnosis.ts');
    const diagnoses = [{ code: 'K02.1', name: 'Caries', toothFdi: '46' }, { code: 'K04.0', name: 'Pulpitis', toothFdi: '35' }, { code: 'K05.1', name: 'Gingivitis', toothFdi: '36' }];
    assert.deepEqual(dentalTreatmentSearches(diagnoses, ['35']).map(s => s.key), ['endodontik']);
    assert.deepEqual(dentalTreatmentSearches(diagnoses, ['36']).map(s => s.key), ['periodontal']);
    assert.equal(dentalTreatmentSearches(diagnoses, []).length, 3);
    const findings = [{ toothFdi: '46', surface: 'O', findingCode: 'caries', details: { pulpal: 'reversible', vitality: 'negative' } }];
    assert.equal(diagnosisMatchesFindings({ toothFdi: '46', surfaces: ['D'] }, findings), false);
    assert.equal(diagnosisMatchesFindings({ toothFdi: '46', surfaces: ['W'] }, findings), true);
    assert.equal(diagnosisMatchesFindings({ toothFdi: '35' }, findings), false);
    assert.equal(diagnosisMatchesFindings({}, findings), true);
    assert.ok(groupDentalDiagnoses(findings)[0].warnings.some(warning => warning.includes('Respons termal')));
    assert.equal(dentalDiagnosisDescription({ toothFdi: '46', note: 'Gigi 46 (DO) — Dentin terlihat' }), 'Dentin terlihat');
});

test('general recorded diagnoses and treatments preserve notes and line breaks', async () => {
    const note = 'Catatan klinis panjang.\nLanjutan catatan pada baris kedua.';
    for (const clinicType of ['umum']) {
        const props = examinationProps(clinicType);
        props.visit.diagnoses[0].note = note;
        props.visit.treatments = [
            { id: 1, name: 'Tindakan uji', code: '23.2', quantity: 2, executionRole: 'dokter', note },
            { id: 2, name: 'Tindakan tanpa catatan', quantity: 1, executionRole: 'perawat', note: '' },
        ];
        for (const [tab, label] of [['diagnosa', 'Tabel diagnosis tercatat'], ['tindakan', 'Tabel tindakan tercatat']]) {
            props.initialTab = tab;
            const html = await renderPage('pelayanan/pemeriksaan/show', props);
            const table = [...html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/g)].find(([markup]) => markup.includes('aria-label="' + label + '"'))?.[0];
            assert.ok(table, label);
            assert.match(table, /table-fixed/);
            assert.doesNotMatch(table, /Lihat catatan lengkap|Tutup catatan/, 'Render controls after measuring the available width');
            assert.equal(table.split(note).length, 2, 'Render one copy of the note with its original line breaks');
        }
    }
});

test('general examination summaries and prescriptions share the recorded-table note controls', async () => {
    const { GeneralExaminationSummary, DiagnosisSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const props = examinationProps('umum');
    props.visit.examination.physicalSystems = { Abdomen: 'Temuan pemeriksaan pertama.\nLanjutan temuan.' };
    props.visit.diagnoses[0].note = 'Pertimbangan diagnosis tercatat.';
    props.visit.prescription.items = [
        { id: 1, name: 'Resep klinik uji', type: 'jadi', quantity: 2, unit: 'tablet', instructions: 'Instruksi resep klinik uji.', external: false },
        { id: 2, name: 'Resep luar uji', type: 'jadi', quantity: 1, unit: 'tablet', instructions: 'Instruksi resep luar uji.', external: true },
    ];
    for (const [html, label, value] of [
        [renderToString(createElement(GeneralExaminationSummary, { anamnesis: null, physicalExam: null, physicalSystems: props.visit.examination.physicalSystems, hasUnsavedChanges: false, onReview() {} })), 'Temuan pemeriksaan per sistem', props.visit.examination.physicalSystems.Abdomen],
        [renderToString(createElement(DiagnosisSummary, { diagnoses: props.visit.diagnoses, codeSystems: props.diagnosisCodeSystems ?? [], hasUnsavedChanges: false, onReview() {} })), 'Ringkasan diagnosis tercatat', props.visit.diagnoses[0].note],
        [examinationPanel(await renderPage('pelayanan/pemeriksaan/show', { ...props, initialTab: 'resep' }), 'resep'), 'Tabel resep tercatat', 'Instruksi resep klinik uji.'],
        [examinationPanel(await renderPage('pelayanan/pemeriksaan/show', { ...props, initialTab: 'resep-luar' }), 'resep-luar'), 'Tabel resep tercatat', 'Instruksi resep luar uji.'],
    ]) {
        const table = [...html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/g)].find(([markup]) => markup.includes('aria-label="' + label + '"'))?.[0];
        assert.ok(table?.includes('table-fixed'), label);
        assert.doesNotMatch(table, /Lihat catatan lengkap|Tutup catatan/);
        assert.equal(table.split(value).length, 2, label);
    }
});

test('dental finding import selects WHO catalog as a reviewable draft and preserves tooth surfaces', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const functions = [];
    function collect(node) { if (ts.isFunctionDeclaration(node) && ['importDentalDiagnosis', 'prepareDentalDiagnosis'].includes(node.name?.text)) functions.push(node.getText(ast)); ts.forEachChild(node, collect); }
    collect(ast);
    let draft; const searches = []; const sections = [];
    const code = ts.transpileModule(functions.join('\n') + '\nimportDentalDiagnosis', { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const importFinding = runInNewContext(code, {
        canEdit: true, saving: false, physicalChanged: false, dentalForm: { isDirty: false }, hasDiagnosisDraft: false,
        setDentalDiagnosisQueue() {},
        isDentalDiagnosisRecorded: () => false, candidateFindings: () => [{ surface: 'O', notes: 'Temuan dokter' }], wholeToothFindingCodes: [],
        dentalOptions: { diagnosisCatalog: [{ code: 'K02.1', codeSystem: 'icd10_cm', name: 'CM', release: 'FY 2026' }, { code: 'K02.1', codeSystem: 'icd10_who', name: 'Caries of dentine', release: 'WHO 2010' }] },
        diagnosisCodeSystem: 'icd10_who', visit: { diagnoses: [] }, diagnosisForm: { setData(value) { draft = value; }, clearErrors() {} },
        dentalSurfaceLabel: () => 'O', setDiagnosisCodeSystem() {}, setIcdResults() {}, setIcdQuery(value) { searches.push(value); }, navigateSection(value) { sections.push(value); }, toast: { info() {}, error() {} },
    });
    importFinding({ toothFdi: '46' }, { code: 'K02.1', findingCode: 'caries', exact: true });
    assert.equal(draft.code_system, 'icd10_who'); assert.equal(draft.code_release, 'WHO 2010');
    assert.equal(draft.nama_diagnosa, 'Caries of dentine'); assert.equal(draft.tooth_fdi, '46');
    assert.deepEqual(Array.from(draft.surfaces), ['O']); assert.deepEqual(sections, ['diagnosa']); assert.deepEqual(searches, ['']);
});

test('saving a reviewed dental diagnosis prepares the next suggestion without saving it automatically', async () => {
    const { handlers, forms, posts, scope, event } = await clinicalSaveHarness();
    scope.dentalDiagnosisQueue = [{ group: { toothFdi: '47' }, candidate: { code: 'K02.1' } }];
    scope.prepareDentalDiagnosis = (group, candidate) => forms.diagnosisForm.setData({ tooth_fdi: group.toothFdi, kode_icd10: candidate.code, nama_diagnosa: 'Draf berikutnya' });
    scope.setDentalDiagnosisQueue = update => { scope.dentalDiagnosisQueue = update(scope.dentalDiagnosisQueue); };
    handlers.submitForm(event, forms.diagnosisForm, '/pelayanan/pemeriksaan/17/diagnosa');
    assert.equal(posts.length, 1);
    posts[0].options.onSuccess();
    assert.equal(forms.diagnosisForm.data.tooth_fdi, '47');
    assert.equal(forms.diagnosisForm.data.jenis, 'tambahan');
    assert.equal(scope.dentalDiagnosisQueue.length, 0);
    assert.equal(posts.length, 1, 'the next suggestion requires a separate doctor save');
});

test('selecting all dental findings skips recorded diagnoses and retains each tooth for review', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'importAllDentalDiagnoses') fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    const prepared = []; let queue;
    const scope = {
        canEdit: true, saving: false, physicalChanged: false, dentalForm: { isDirty: false }, hasDiagnosisDraft: false,
        dentalDiagnosisGroups: [{ toothFdi: '46', candidates: [{ code: 'K02.1' }] }, { toothFdi: '47', candidates: [{ code: 'K04.0' }, { code: 'K04.1' }] }],
        visit: { diagnoses: [] }, isDentalDiagnosisRecorded: (_, candidate) => candidate.code === 'K04.0',
        prepareDentalDiagnosis: (group, candidate) => prepared.push([group.toothFdi, candidate.code]),
        setDentalDiagnosisQueue: value => { queue = value; }, toast: { info() {}, error() {} },
    };
    const selectAll = runInNewContext(ts.transpileModule(fn + '\nimportAllDentalDiagnoses', { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText, scope);
    selectAll();
    assert.deepEqual(prepared, [['46', 'K02.1']]);
    assert.equal(queue.length, 1);
    assert.equal(queue[0].group.toothFdi, '47');
    assert.equal(queue[0].candidate.code, 'K04.1');
});

test('suggested procedure searches preserve tooth context and do not treat tooth selection as a procedure draft', async () => {
    const { default: ts } = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fn;
    function collect(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'startSuggestedProcedureSearch') fn = node.getText(ast); ts.forEachChild(node, collect); }
    collect(ast);
    const confirmations = []; const queries = [];
    const form = { isDirty: true, data: { tooth_fdis: ['35'], jumlah: '1', catatan: 'Catatan dokter', terminology_id: '', tindakan_id: '', nama_tindakan_manual: '' }, setData(callback) { this.data = callback(this.data); }, clearErrors() {} };
    const code = ts.transpileModule(fn + '\nstartSuggestedProcedureSearch', { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const search = runInNewContext(code, { canEdit: true, saving: false, procedureCatalogAvailable: true, treatmentForm: form, setTreatmentMode() {}, setSelectedProcedure() {}, setProcedureQuery(q) { queries.push(q); }, setProcedureResults() {}, confirmAction(message, action) { confirmations.push(action); } });
    search('root canal'); assert.equal(confirmations.length, 0); assert.deepEqual(queries, ['root canal']); assert.deepEqual(form.data.tooth_fdis, ['35']); assert.equal(form.data.catatan, 'Catatan dokter');
    form.data.terminology_id = '7'; search('periodontal'); assert.equal(confirmations.length, 1); assert.equal(queries.length, 1); confirmations[0](); assert.equal(form.data.terminology_id, ''); assert.equal(queries[1], 'periodontal');
});

test('diagnosis bridge disables only the recorded tooth condition and all its recorded surfaces in both contexts', async () => {
    const { groupDentalDiagnoses, isDentalDiagnosisRecorded, dentalFindingDetails } = await server.ssrLoadModule('/resources/js/lib/dental-diagnosis.ts');
    const findings = [{ toothFdi: '46', surface: 'D', findingCode: 'caries', details: { depth: 'dentin' } }, { toothFdi: '46', surface: 'O', findingCode: 'caries', details: { depth: 'dentin' } }];
    const group = groupDentalDiagnoses(findings)[0];
    const candidate = group.candidates[0];
    const diagnosis = { id: 1, code: 'K02.1', codeSystem: 'icd10_cm', name: 'Caries', toothFdi: '46', surfaces: ['D', 'O'], type: 'utama', sourceFindingCode: 'caries' };
    assert.equal(isDentalDiagnosisRecorded(group, candidate, [diagnosis]), true);
    assert.equal(isDentalDiagnosisRecorded(group, candidate, [{ ...diagnosis, toothFdi: '35' }]), false);
    assert.equal(isDentalDiagnosisRecorded(group, candidate, [{ ...diagnosis, surfaces: ['O'] }]), false);
    const fracture = groupDentalDiagnoses([{ toothFdi: '35', surface: 'M', findingCode: 'fractured_crown' }])[0];
    assert.equal(isDentalDiagnosisRecorded(fracture, fracture.candidates[0], [{ ...diagnosis, code: 'S02.5', toothFdi: '35', surfaces: ['M'], sourceFindingCode: 'fractured_crown' }]), true);
    const restored = dentalFindingDetails('caries', { endodontic: 'treated', prosthesis: 'crown', material: 'porcelain' });
    assert.equal(restored.endodontic, 'treated');
});

test('extended odontogram conditions remain visually recorded and historical treatments are not automatic diagnoses', async () => {
    const { findingColors } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-surface-chart.tsx');
    const { groupDentalDiagnoses } = await server.ssrLoadModule('/resources/js/lib/dental-diagnosis.ts');
    for (const code of ['partial_erupted', 'impacted', 'retained_primary', 'malposition', 'non_vital', 'root_canal', 'crown', 'bridge_pontic', 'bridge_abutment', 'implant', 'removable_denture', 'sealant', 'temporary_restoration', 'anomaly']) {
        assert.ok(findingColors[code], code);
        const group = groupDentalDiagnoses([{ toothFdi: '46', surface: 'W', findingCode: code }])[0];
        assert.ok(group.candidates.length > 0, code);
        assert.equal(group.candidates[0].exact, false, code + ' requires catalog review');
    }
});


test('restored dental nursing form keeps other details and oxygen saturation inside patient assessment', async () => {
    const html = await renderPage('pelayanan/screening/show', {
        visit: { id: 1, number: 'K-SAFETY', status: 'screening', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Uji', patient: { name: 'Pasien Uji', medicalRecordNumber: 'RM-1', gender: null, age: null, bloodType: null, allergyHistory: null }, screening: { status_riwayat_penyakit: 'ada', dental_red_flags: ['other'], risiko_medis_gigi: ['lainnya'], pemicu_nyeri_gigi: ['lainnya'], riwayat_infeksi_gigi: ['infeksi_lain'], dental_medication_categories: ['other'] }, medicationCategories: { other: 'Obat lain' }, triage: null, priority: null, printUrl: null, startedAt: '06/11/2026 09:00' }, staff: [], canSelectStaff: false, currentStaff: 'Perawat Uji',
    });
    for (const id of ['risiko_medis_gigi_lainnya', 'pemicu_nyeri_gigi_lainnya', 'dental_medication_categories_other', 'spo2']) {
        assert.equal((html.match(new RegExp('id="' + id + '"', 'g')) ?? []).length, 1, id);
    }
    assert.ok(html.indexOf('id="dental-nurse-complaint"') < html.indexOf('aria-label="Observasi wajah dan mukosa mulut"'));
    assert.doesNotMatch(html, /id="dental_red_flags_other"|id="riwayat_infeksi_gigi_lainnya"/);
    assert.match(html, /status_alergi-belum_dikonfirmasi/);
    assert.doesNotMatch(html, /status_riwayat_penyakit-belum_dikonfirmasi/);
    assert.doesNotMatch(html, /id="nyeri_karakter"/);
});


test('dental history confirmations belong to the nurse assessment without duplicate doctor fields', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('gigi'));
    assert.doesNotMatch(html, /id="riwayat_obat-none"|id="riwayat_perawatan_gigi-none"|id="kebiasaan_gigi-none"/);
    assert.match(html, /id="dental-anamnesis"/);
    assert.match(html, /Ringkasan pengkajian/);
});


test('medical record odontogram shows examination chart beside findings without examination controls', async () => {
    const { OdontogramRecord } = await server.ssrLoadModule('/resources/js/components/odontogram/odontogram-record.tsx');
    const html = renderToString(createElement(OdontogramRecord, { findings: [{ toothFdi: '11', surface: 'W', findingCode: 'caries', notes: 'Temuan tersimpan' }] }, createElement('p', null, 'Rincian klinis')));
    assert.match(html, /dental-surface-chart/);
    assert.match(html, /Pilih seluruh gigi 11/);
    assert.match(html.replaceAll('<!-- -->', ''), /Temuan pemeriksaan \(1\)/);
    assert.doesNotMatch(html, /role="tablist"/);
    assert.match(html, /Rincian klinis/);
    assert.doesNotMatch(html, /Lepas pilihan|Klik kembali|Sorot kelompok|Pilih gigi untuk/);
});


test('oral observation starts unassessed and disease and medication details are conditional', async () => {
    const props = { visit: { id: 1, number: 'ORAL-1', status: 'screening', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter', patient: { name: 'Pasien', medicalRecordNumber: 'RM-1', age: 30 }, screening: { status_riwayat_penyakit: 'tidak_ada', status_riwayat_obat: 'tidak_ada' }, medicationCategories: { antidiabetic: 'Obat diabetes' }, triage: null, printUrl: null, startedAt: '06/11/2026 09:00' }, staff: [], canSelectStaff: false, currentStaff: 'Perawat' };
    const html = await renderPage('pelayanan/screening/show', props);
    for (const key of ['lidah', 'pipi', 'bibir', 'palatum', 'gusi']) {
        assert.match(html, new RegExp('id="mukosa-' + key + '-normal"'));
        assert.match(html, new RegExp('id="mukosa-' + key + '-notes"'));
    }
    assert.match(htmlElementById(html, 'mukosa-quick-normal'), /aria-checked="false"/);
    assert.doesNotMatch(htmlElementById(html, 'mukosa-quick-normal'), / disabled=""/);
    assert.match(html, /aria-checked="false"[^>]*id="risiko_medis_gigi-diabetes"/);
    assert.doesNotMatch(html, /id="dental_medication_categories-antidiabetic"|Pengkajian sistem tubuh/);
    assert.match(html, /Catatan tambahan/);
    assert.doesNotMatch(html, /\(bila diperlukan\)/);
    assert.match(html, /<textarea[^>]*id="durasi_keluhan_gigi"/);
    assert.ok(html.indexOf('id="lama_keluhan"') < html.indexOf('id="sumber_informasi"'));
    assert.ok(html.indexOf('id="lokasi_nyeri_gigi"') < html.indexOf('id="skala_nyeri"'));
    assert.ok(html.indexOf('id="skala_nyeri"') < html.indexOf('id="durasi_keluhan_gigi"'));
    props.visit.screening.general_assessment = { systems: { respiratory: { status: 'positive', notes: 'Batuk berdahak' } } };
    props.visit.screening.mukosa_mulut = { gusi: 'abnormal', palatum: 'belum_dinilai', catatan: { gusi: 'Gusi kemerahan' } };
    const completed = await renderPage('pelayanan/screening/show', props);
    assert.match(htmlElementById(completed, 'mukosa-quick-normal'), / disabled=""/);
    props.visit.screening.mukosa_mulut = { lidah: 'normal', pipi: 'normal', bibir: 'normal', palatum: 'normal', gusi: 'normal' };
    const normal = await renderPage('pelayanan/screening/show', props);
    assert.match(htmlElementById(normal, 'mukosa-quick-normal'), /aria-checked="true"/);
    const completedMarkup = completed.slice(completed.indexOf('</script>') + 9);
    assert.match(completedMarkup, /Gusi kemerahan/);
    assert.doesNotMatch(completedMarkup, /Ringkasan observasi mukosa mulut/);
    assert.match(completed, /Lokasi dan uraian temuan — Gusi/);
    assert.doesNotMatch(completedMarkup, /Batuk berdahak|Kardiovaskular/);
    for (const key of ['teh_kopi', 'alkohol', 'merokok', 'tidak_ada']) assert.match(html, new RegExp('aria-checked="false"[^>]*id="kebiasaan_gigi_opsi-' + key + '"'));
    for (const key of ['soda', 'satu_sisi', 'sirih_tembakau', 'benda_keras', 'bruksisme']) assert.doesNotMatch(html, new RegExp('id="kebiasaan_gigi_opsi-' + key + '"'));
});

test('all application typography uses the shared Jakarta family, including standalone print documents', () => {
    function sourceFiles(directory) {
        return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
            const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
            return entry.isDirectory() ? sourceFiles(url) : /\.(css|tsx?|php|svg)$/.test(entry.name) ? [url] : [];
        });
    }
    const files = sourceFiles(new URL('../resources/', import.meta.url));
    for (const file of files) {
        // The ministry letterhead has its own regulated typeface.
        const source = readFileSync(file, 'utf8').replace(/\.clinical-document-head\s*\{[^}]*\}/g, '');
        assert.doesNotMatch(source, /Instrument Sans|Times New Roman|\bArial\b|ui-monospace|SFMono-Regular/, file.pathname);
        if (/\.tsx?$/.test(file.pathname)) assert.doesNotMatch(source, /\bfont-(?:mono|serif|black)\b/, file.pathname);
        for (const [, family] of source.matchAll(/font-family\s*:\s*([^;}\n]+)/g)) {
            assert.match(family, /var\(--font-sans\)|Plus Jakarta Sans Variable/, `${file.pathname}: ${family}`);
        }
        if (/\.tsx$/.test(file.pathname)) assert.doesNotMatch(source, /window\.print\(\)|printWindow\.print\(\)/, file.pathname);
    }
});

test('printing waits for both font loading and layout readiness before opening the print dialog', async () => {
    const { printWithFonts } = await server.ssrLoadModule('/resources/js/lib/print-typography.ts');
    const events = [];
    let finishFonts;
    let finishLayout;
    const loading = new Promise((resolve) => { finishFonts = resolve; });
    const ready = new Promise((resolve) => { finishLayout = resolve; });
    const target = {
        closed: false,
        document: { fonts: { load: () => loading, ready } },
        focus: () => events.push('focus'),
        print: () => events.push('print'),
    };

    const printing = printWithFonts(target);
    assert.deepEqual(events, []);
    finishFonts([{}]);
    await Promise.resolve();
    assert.deepEqual(events, []);
    finishLayout();
    await printing;

    assert.deepEqual(events, ['focus', 'print']);
});

for (const failure of ['unavailable', 'network']) {
    test(`printing avoids fallback fonts when Jakarta is ${failure}`, async () => {
        const { printWithFonts } = await server.ssrLoadModule('/resources/js/lib/print-typography.ts');
        let printed = false;
        const target = {
            closed: false,
            document: { fonts: { load: async () => { if (failure === 'network') throw new Error('Font request failed'); return []; }, ready: Promise.resolve() } },
            focus: () => {},
            print: () => { printed = true; },
        };

        await printWithFonts(target);

        assert.equal(printed, false);
    });
}

test('printing leaves an already closed label window alone', async () => {
    const { printWithFonts } = await server.ssrLoadModule('/resources/js/lib/print-typography.ts');
    const events = [];
    const target = {
        closed: true,
        document: { fonts: { load: async () => [{}], ready: Promise.resolve() } },
        focus: () => events.push('focus'),
        print: () => events.push('print'),
    };

    await printWithFonts(target);

    assert.deepEqual(events, []);
});


for (const service of ['umum', 'gigi']) {
    test(`${service} doctor receives shared nursing handover without repeated entry`, async () => {
        const props = examinationProps(service, { examination: null });
        props.visit.screening = { dentalPainTriggers: [], dentalMedicalRisks: [], dentalInfectionHistory: [], ...props.visit.screening, summary: {
            'Masalah / kebutuhan teridentifikasi': 'Perlu bantuan mobilisasi',
            'Tindakan awal sesuai kewenangan': 'Dibantu duduk, pasien nyaman',
            'Tindak lanjut serah terima': 'Disampaikan kepada dokter pukul 09.15',
        } };
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        assert.match(html, /Ringkasan pengkajian awal perawat/);
        assert.match(html, /Disampaikan kepada dokter pukul 09.15/);
        assert.doesNotMatch(html, /id="general-handover_follow_up"/);
    });
}

test('dental handover preserves nursing notes in the reference and keeps the examination uncluttered', async () => {
    const props = examinationProps('gigi', { examination: null });
    props.visit.screening = { dentalPainTriggers: [], dentalMedicalRisks: [], dentalInfectionHistory: [], dentalNotes: 'Konfirmasi pembengkakan gusi', summary: {
        'Hal yang perlu dikonfirmasi dokter gigi': 'Konfirmasi pembengkakan gusi',
        'Diagnosis asuhan kesehatan gigi dan mulut': 'Tidak terpenuhinya integritas jaringan mukosa',
        'Pelaksanaan DHE': 'Ya', 'Catatan DHE': 'Edukasi menyikat gigi dua kali sehari',
    } };
    const waiting = await renderPage('pelayanan/pemeriksaan/show', props);
    const reference = htmlElementById(waiting, 'nurse-assessment-summary');
    for (const value of ['Konfirmasi pembengkakan gusi', 'Tidak terpenuhinya integritas jaringan mukosa', 'Edukasi menyikat gigi dua kali sehari']) assert.ok(reference.includes(value), value);
    props.visit.examination = examinationProps().visit.examination;
    const started = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(started, /Ringkasan pengkajian/);
    assert.doesNotMatch(started, /id="nurse-assessment-summary"|Tampilkan acuan perawat|Sembunyikan acuan perawat/);
});

test('both clinics keep pre-start work focused on the patient and nurse handover', async () => {
    for (const clinic of ['umum', 'gigi']) {
        const props = examinationProps(clinic, { examination: null });
        props.visit.screening = {
            dentalPainTriggers: [], dentalMedicalRisks: [], dentalInfectionHistory: [],
            complaint: 'Keluhan pasien', systolic: 122, diastolic: 79, pulse: 90, temperature: 36,
            allergyHistory: 'Tidak ada alergi', dentalNotes: 'Konfirmasi keluhan sebelum pemeriksaan',
            summary: { 'Catatan verifikasi alergi': 'Riwayat alergi sudah dikonfirmasi perawat' },
        };
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        assert.match(html, /Identitas pasien dan kunjungan/);
        assert.match(html, /Ringkasan pengkajian awal perawat/);
        assert.match(html, /Catatan penting dari perawat/);
        assert.match(html, /Menunggu pemeriksaan/);
        assert.match(html, /Pengkajian awal sudah selesai/);
        assert.ok(html.indexOf('Menunggu pemeriksaan') < html.indexOf('Ringkasan pengkajian awal perawat'));
        assert.doesNotMatch(html, /aria-label="Konteks klinis pasien"/);
        assert.doesNotMatch(html, /id="pemeriksaan-sections"|Resep obat klinik/);
        assert.doesNotMatch(html, /Gol\. Belum diketahui/);
    }
});

test('general doctor keeps the nurse reference out of the started examination until requested', async () => {
    const html = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum'));
    assert.match(html, /Ringkasan pengkajian/);
    assert.match(html, /id="pemeriksaan-sections"/);
    assert.doesNotMatch(html, /id="nurse-assessment-summary"|id="nurse-assessment-summary-dialog"/);
});

test('dashboard statistic cards reserve the same height when descriptions wrap', async () => {
    const { StatCard } = await server.ssrLoadModule('/resources/js/components/dashboard/stat-card.tsx');
    const props = { label: 'Total kunjungan', value: 23, description: 'Kunjungan selesai hari ini', icon: createElement('span'), iconClassName: 'bg-neutral-100' };
    const short = renderToString(createElement(StatCard, props));
    const wrapped = renderToString(createElement(StatCard, { ...props, description: 'Kunjungan dokter yang menunggu atau sedang diperiksa pasien pada hari ini' }));
    assert.match(short, /min-h-\[9\.5rem\]/);
    assert.match(wrapped, /min-h-\[9\.5rem\]/);
});


test('RME handover omits empty optional rows while retaining confirmed and uncertain answers', async () => {
    const screening = { systolic: 120, diastolic: 80, pulse: 80, temperature: 36.5, oxygenSaturation: null, weight: null, height: null, bmi: null, respiration: 18, complaint: 'Nyeri gusi', medicalHistory: 'Tidak ada, telah dikaji', familyHistory: null, allergyHistory: 'Belum dapat dikonfirmasi', fallRisk: null, painScale: 0, dentalPainLocation: '', dentalPainTriggers: [], dentalPainDuration: '', dentalMedicalRisks: ['tidak_ada'], dentalInfectionHistory: [], dentalNotes: null, summary: {
        'Catatan visual ekstraoral awal perawat': null, 'Keterangan pemicu lainnya': '', 'Observasi awal': 'Belum dicatat',
        'Status alergi saat ini': 'Belum dapat dikonfirmasi', 'Kondisi kesehatan yang perlu diketahui dokter gigi': 'Tidak ada, telah dikaji',
        'Observasi mukosa - Gusi': 'Abnormal', 'Skala nyeri': '0 / 10',
    } };
    const html = await renderPage('pelayanan/pasien/rekam-medis', {
        patient: { id: 7, name: 'Pasien Uji', medicalRecordNumber: 'RM-007', gender: 'P', age: 30 },
        visits: [{ id: 1, number: 'K-001', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Gigi', date: '24/10/2026', status: 'screening', screening, examination: null, prescriptions: [], treatments: [], odontogram: [], attachments: [] }],
        backUrl: '/pelayanan/pasien/7', canSelectClinic: false, filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' }, clinics: [], pagination: singlePage,
    });
    assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /Catatan visual ekstraoral awal perawat|Keterangan pemicu lainnya/);
    assert.match(html, /Tidak ada, telah dikaji/);
    assert.match(html, /Belum dapat dikonfirmasi/);
    assert.match(html, /Abnormal/);
    assert.match(html, /0 \/ 10/);
});


test('clinical document header places Kemenpar on the left and Wonderful on the right', async () => {
    const { ClinicalDocumentHeader } = await server.ssrLoadModule('/resources/js/components/clinical-document-header.tsx');
    const html = renderToString(createElement(ClinicalDocumentHeader, { clinic: { address: 'Alamat pengaturan klinik', phone: '021123' } }));
    assert.ok(html.indexOf('/logo_kemenpar.webp') < html.indexOf('/logo_wonderful.png'));
    assert.match(html, /Alamat pengaturan klinik/);
    assert.match(html, /021123/);
});

test('printing waits for logo and signature images to decode', async () => {
    const { printWithFonts } = await server.ssrLoadModule('/resources/js/lib/print-typography.ts');
    let printed = false;
    let resolveImage;
    const imageReady = new Promise((resolve) => { resolveImage = resolve; });
    const target = { closed: false, document: { fonts: { load: async () => [{}], ready: Promise.resolve() }, images: [{ decode: () => imageReady }] }, focus: () => {}, print: () => { printed = true; } };
    const pending = printWithFonts(target);
    await Promise.resolve();
    assert.equal(printed, false);
    resolveImage();
    await pending;
    assert.equal(printed, true);
});


test('printing one RME visit retains selection during preparation and restores the full view afterward', async () => {
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pasien/rekam-medis.tsx', import.meta.url), 'utf8');
    const functionBody = source.slice(source.indexOf('    async function printVisits'), source.indexOf('    function applyFilters'))
        .replace('visitId: number | null = null', 'visitId = null').replace(': Promise<void>', '');
    const states = [];
    let finish;
    const preparation = new Promise((resolve) => { finish = resolve; });
    const scope = { visits: [{ id: 42, examination: { signedAt: '2026-11-06' } }, { id: 84, examination: { signedAt: '2026-11-06' } }, { id: 99, examination: null }], canPrintPage: false, canPrintVisit: visit => Boolean(visit.examination?.signedAt), flushSync: (fn) => fn(), setPrintVisitId: (id) => states.push(id), setPrintedAt() {}, printWithFonts: () => preparation };
    runInNewContext(functionBody + '; this.run = printVisits;', scope);
    await scope.run(99);
    await scope.run();
    assert.deepEqual(states, [], 'unfinished examination and mixed page printing must be blocked');
    const printing = scope.run(42);
    assert.deepEqual(states, [42]);
    finish();
    await printing;
    assert.deepEqual(states, [42, null]);
    scope.printWithFonts = async () => { throw new Error('Print interrupted'); };
    await assert.rejects(scope.run(84), /Print interrupted/);
    assert.deepEqual(states, [42, null, 84, null]);
});


test('dental assessment sends only dental and handover fields from a saved assessment', async () => {
    const { dentalNursingAssessment } = await server.ssrLoadModule('/resources/js/pages/pelayanan/screening/show.tsx');
    assert.deepEqual(dentalNursingAssessment({
        general_condition: 'baik',
        progression: 'menetap',
        needs_status: 'ada',
        needs: 'Observasi',
        complaint_notes: '',
        systems_notes: 'Catatan lama',
        systems: { respiratory: { status: 'negative' } },
        airway: 'baik',
    }), { general_condition: 'baik', progression: 'menetap', needs_status: 'ada', needs: 'Observasi' });
    assert.deepEqual(dentalNursingAssessment({}), {});
});

for (const [path, href] of [
    ['/pelayanan/kunjungan/7', '/pelayanan/antrian'],
    ['/pendaftaran/kunjungan-per-poli', '/pelayanan/antrian'],
    ['/admin/audit-bantuan', '/admin/audit-bantuan'],
]) {
    test('admin consolidated menu stays selected for ' + path, async () => {
        const html = await renderRoleNavigation('admin', path);
        const navigation = html.match(/<nav\b[^>]*aria-label="Navigasi utama"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
        const links = navigation.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
        assert.equal(links.length, 1);
        assert.ok(links[0].includes('href="' + href + '"'));
        assert.doesNotMatch(navigation, /href="\/pelayanan\/kunjungan"|href="\/pendaftaran\/kunjungan-per-poli"/);
    });
}

test('staff management keeps accounts and profiles in the master data submenu', async () => {
    for (const path of ['/users', '/master/nakes']) {
        const html = await renderRoleNavigation('admin', path);
        assert.match(html, /<button[^>]*aria-expanded="true"[^>]*>[\s\S]*?Master data/);
        const submenu = html.match(/<ul[^>]*aria-label="Master data"[^>]*>([\s\S]*?)<\/ul>/)?.[1];
        assert.match(submenu, /href="\/users"/);
        assert.match(submenu, /href="\/master\/nakes"/);
    }
});

test('activity log labels scope accurately and escapes operator and object values', async () => {
    const html = await renderPage('admin/audit-bantuan', {
        activityLog: true, filters: { from: '2026-11-18', to: '2026-11-18', action: '', search: '' }, actions: [],
        events: pageOf([{ id: 1, label: 'Akun diperbarui', actor: '<script>actor</script>', occurredAt: '2026-11-18T09:00:00+07:00', visitNumber: null, clinic: null, reason: null, result: 'Tercatat', subject: 'Akun #42' }]),
    });
    assert.match(html, /Log aktivitas/);
    assert.match(html, /Akun #42/);
    assert.match(html, /&lt;script&gt;actor&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>actor<\/script>/);
    assert.match(html, /tidak direkonstruksi/);
    assert.doesNotMatch(html, /aria-label="Jenis audit"|href="\/admin\/audit-bantuan"/);
});

test('admin separates professional profiles from account permissions within master data', async () => {
    for (const path of ['/users', '/master/nakes']) {
        const html = await renderRoleNavigation('admin', path);
        const navigation = html.match(/<nav\b[^>]*aria-label="Navigasi utama"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
        assert.match(navigation, /href="\/users"/);
        assert.match(navigation, /href="\/master\/nakes"/);
        const active = navigation.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
        assert.equal(active.length, 1);
        assert.ok(active[0].includes('href="' + path + '"'));
    }
});

test('admin audit submenu opens its active child and keeps only one current page', async () => {
    for (const path of ['/admin/log-aktivitas', '/admin/audit-bantuan']) {
        const html = await renderRoleNavigation('admin', path);
        const submenu = html.match(/<ul([^>]*aria-label="Audit &amp; aktivitas"[^>]*)>([\s\S]*?)<\/ul>/);
        assert.ok(submenu);
        assert.doesNotMatch(submenu[1], /hidden/);
        assert.match(submenu[2], /href="\/admin\/log-aktivitas"/);
        assert.match(submenu[2], /href="\/admin\/audit-bantuan"/);
        assert.equal((submenu[2].match(/aria-current="page"/g) ?? []).length, 1);
        const unrelated = html.match(/<ul([^>]*aria-label="Master data"[^>]*)>/);
        assert.match(unrelated[1], /hidden/);
    }
});

test('nested navigation keeps matching leaves and collapses branches to accessible icon triggers', async () => {
    const { SidebarNavigationItem, navigationLinks } = await server.ssrLoadModule('/resources/js/components/sidebar-navigation-item.tsx');
    const { ShieldCheck } = await server.ssrLoadModule('lucide-react');
    const item = { label: 'Audit', icon: ShieldCheck, children: [{ label: 'Aktivitas', href: '/audit', icon: ShieldCheck }] };
    assert.deepEqual(navigationLinks([item]).map((link) => link.href), ['/audit']);
    const html = renderToString(createElement(SidebarNavigationItem, { item, activeHref: '/audit', pathname: '/audit', isCollapsed: true, onNavigate() {} }));
    assert.match(html, /aria-haspopup="menu"/);
    assert.match(html, /aria-label="Audit"/);
    assert.doesNotMatch(html, /href="\/audit"/);
});


test('pharmacy review exposes signing only for a verified apoteker and keeps prior notes escaped', async () => {
    const props = { visit: { id: 1, number: 'KNJ-SYNTHETIC', patient: 'Pasien sintetis' }, qualification: 'ttk', sourceHash: 'a'.repeat(64), currentId: 1, canReview: false,
        history: { data: [{ id: 1, decision: 'hold', at: '20/11/2026 10:00', data: { notes: '<script>catatan</script>', clarification: 'pending' } }] } };
    const readonly = await renderPage('pelayanan/farmasi/review', props);
    assert.doesNotMatch(readonly, /Simpan telaah resep|<script>catatan/);
    assert.match(readonly, /&lt;script&gt;catatan&lt;\/script&gt;/);
    const writable = await renderPage('pelayanan/farmasi/review', { ...props, qualification: 'apoteker', canReview: true });
    assert.match(writable, /Simpan telaah resep/);
    assert.match(writable, /Klarifikasi dokter/);
    assert.match(writable, /kata sandi apoteker/i);
    assert.doesNotMatch(writable, /type="checkbox"[^>]*checked/);
});

test('information release keeps registration review administrative and escapes requester values', async () => {
    const html = await renderPage('persuratan/pelepasan', {
        visit: { id: 1, number: 'KNJ-SYNTHETIC', patient: 'Pasien sintetis' }, canAuthorize: false, documents: [],
        profileUrl: '/pelayanan/pasien/7?bagian=pelepasan', newRequestId: 'synthetic-new',
        events: { data: [{ id: 1, requestId: 'synthetic', version: 1, state: 'requested', at: '20/11/2026 10:00', data: {
            requester: '<script>pemohon</script>', recipient: 'Pasien sintetis', scope: 'ringkasan', purpose: 'Salinan untuk pasien.',
            identity_verification: 'Identitas diperiksa.', authority: 'Permintaan tertulis pasien.',
        } }], links: [] },
    });
    assert.match(html, /Register permintaan/);
    assert.match(html, /Dasar dan bukti verifikasi/);
    assert.match(html, /&lt;script&gt;pemohon&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>pemohon|Tindak lanjuti|Dokumen yang diotorisasi|SOAP/);
});

test('patient profile presents active navigation and authorized consent links', async () => {
    const html = await renderPage('pelayanan/pasien/show', {
        patient: { name: 'Pasien <Contoh>', medicalRecordNumber: 'RM-001', gender: 'P', age: 30, allergies: null,
            visits: [{ id: 1, number: 'KNJ-01', clinic: 'Poli Umum', doctor: 'Dokter Uji', status: 'selesai',
                records: [{ title: 'Persetujuan umum', category: 'Persetujuan umum', summary: 'Belum terdokumentasi', author: null, date: null, actions: [{ label: 'Persetujuan umum', url: '/kunjungan/1/persetujuan-umum?asal=profil' }] }], actions: [{ label: 'Persetujuan umum', url: '/kunjungan/1/persetujuan-umum?asal=profil' }] }] },
        section: 'persetujuan',
        menu: [{ id: 'informasi', label: 'Informasi pasien', url: '/pelayanan/pasien/7' },
            { id: 'persetujuan', label: 'Persetujuan dan penolakan', url: '/pelayanan/pasien/7?bagian=persetujuan' }],
        backUrl: '/pendaftaran/database-pasien', editUrl: null, openVisitUrl: null, recordUrl: null, pagination: singlePage,
        directRecords: [], generalConsent: { status: 'undocumented', recordedAt: null, versionCurrent: false },
    });
    assert.match(html, /aria-current="page"[^>]*href="\/pelayanan\/pasien\/7\?bagian=persetujuan"/);
    assert.match(html, /href="\/kunjungan\/1\/persetujuan-umum\?asal=profil"/);
    assert.match(html, /Belum terdokumentasi|Pasien &lt;Contoh&gt;/);
    assert.doesNotMatch(html, /Rekam medis lengkap|Riwayat alergi|Edit data/);
});

test('patient profile assessment table shows the document, nurse and specific document action', async () => {
    const html = await renderPage('pelayanan/pasien/show', {
        patient: { id: 7, name: 'Pasien Sintetis', medicalRecordNumber: 'RM-007', visits: [{
            id: 1, number: 'KNJ-01', clinic: 'Poli Umum', actions: [], records: [{
                title: 'Pengkajian awal Poli Umum', category: 'Terkirim', summary: 'Keluhan sintetis',
                date: '11/12/2026', author: 'Perawat Sintetis', actions: [
                    { label: 'Dokumen pengkajian awal', url: '/pelayanan/screening/1/cetak?asal=profil' },
                    { label: 'Rekam medis lengkap', url: '/pelayanan/pasien/7/rekam-medis?kunjungan_id=1' },
                ],
            }],
        }] },
        section: 'pengkajian', menu: [{ id: 'pengkajian', label: 'Pengkajian awal', url: '/pelayanan/pasien/7?bagian=pengkajian' }],
        backUrl: '/dokter/pasien', editUrl: null, openVisitUrl: null, recordUrl: null,
        pagination: singlePage, directRecords: [], generalConsent: null,
    });
    assert.match(html, /Dokumen pengkajian awal/);
    assert.match(html, /Tanggal &amp; perawat/);
    assert.match(html, /Perawat Sintetis/);
    assert.match(html, /Keluhan sintetis/);
    assert.match(html, /href="\/pelayanan\/screening\/1\/cetak\?asal=profil"/);
    assert.doesNotMatch(html, /<th[^>]*>No\. kunjungan<\/th>|<th[^>]*>Dokter<\/th>/);
});

test('patient profile groups current odontogram findings into one row per visit', async () => {
    const action = [{ label: 'Lihat odontogram kunjungan', url: '/pelayanan/pasien/7/rekam-medis?kunjungan_id=31#odontogram-31' }];
    const html = await renderPage('pelayanan/pasien/show', {
        patient: { id: 7, name: 'Pasien Gigi', medicalRecordNumber: 'RM-007', visits: [
            { id: 31, number: 'KNJ-031', date: '12/12/2026', clinic: 'Poli Gigi', doctor: 'drg. Gigi Satu', status: 'selesai', actions: action, records: [
                { title: 'Gigi 46', toothFdi: '46', category: 'Oklusal · Karies', summary: 'Kavitas dentin', author: 'drg. Gigi Satu', date: '12/12/2026', actions: action },
                { title: 'Gigi 36', toothFdi: '36', category: 'Distal · Restorasi', summary: 'Restorasi komposit', author: 'drg. Gigi Satu', date: '12/12/2026', actions: action },
            ] },
            { id: 32, number: 'KNJ-032', date: '13/12/2026', clinic: 'Poli Gigi', doctor: 'drg. Gigi Dua', status: 'selesai', actions: action, records: [
                { title: 'Gigi 11', toothFdi: '11', category: 'Labial · Sensitif', summary: 'Sensitif dingin', author: 'drg. Gigi Dua', date: '13/12/2026', actions: action },
            ] },
        ] },
        section: 'odontogram',
        menu: [{ id: 'odontogram', label: 'Odontogram', url: '/pelayanan/pasien/7?bagian=odontogram' }],
        backUrl: '/pendaftaran/database-pasien', editUrl: null, openVisitUrl: null, recordUrl: null,
        pagination: singlePage, directRecords: [], generalConsent: null,
    });
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
    const table = visible.match(/<table\b[^>]*>[\s\S]*?<\/table>/)?.[0];
    assert.ok(table, 'odontogram history should render as a table');
    assert.match(table, /No\. Kunjungan &amp; tanggal/);
    assert.match(table, /Gigi terlibat \(FDI\)/);
    assert.match(table, /Ringkasan temuan/);
    assert.match(table, /Pencatat/);
    assert.match(table, /Aksi/);
    assert.equal((table.match(/<tr\b/g) ?? []).length, 3, 'two visits should produce two data rows, regardless of findings per visit');
    assert.match(table, /KNJ-031[\s\S]*?46[\s\S]*?36[\s\S]*?Kavitas dentin[\s\S]*?Restorasi komposit[\s\S]*?drg\. Gigi Satu/);
    assert.match(table, /KNJ-032[\s\S]*?11[\s\S]*?Sensitif dingin[\s\S]*?drg\. Gigi Dua/);
    assert.match(table, /href="\/pelayanan\/pasien\/7\/rekam-medis\?kunjungan_id=31#odontogram-31"/);
});

test('focused clinical detail renders only its section and preserves explicit profile and RME actions', async () => {
    const visit = {
        id: 1, number: 'KNJ-DETAIL', clinic: 'Poli Gigi', clinicType: 'gigi', doctor: 'Dokter Detail', date: '11/12/2026',
        screening: null, examination: { anamnesis: 'ANAMNESIS_KHUSUS', physicalExamination: 'OBJEKTIF_KHUSUS', differentialDiagnosis: 'ASESMEN_KHUSUS',
            notes: 'RENCANA_KHUSUS', dentalFollowUp: 'kontrol', dentalFollowUpNotes: 'TINDAK_LANJUT_KHUSUS', nextControl: '25/12/2026',
            signedAt: '11/12/2026', signedBy: 'Dokter Detail', integrityValid: true, diagnoses: [],
            versions: [{ version: 1, kind: 'final', reason: null, actor: 'Dokter Detail', recordedAt: '11/12/2026 10:00',
                anamnesis: 'SUBJEKTIF_VERSI', physicalExamination: 'OBJEKTIF_VERSI', odontogramSummary: 'RINGKASAN_ODONTOGRAM_VERSI',
                differentialDiagnosis: 'ASESMEN_VERSI', notes: 'RENCANA_VERSI', dentalFollowUp: 'kontrol', dentalFollowUpNotes: 'KONTROL_VERSI',
                nextControl: '25/12/2026', oralHygieneIndex: 1.2, nonPharmacological: 'NONFARMAKOLOGIS_VERSI', education: 'EDUKASI_VERSI',
                generalClinicalSummary: {}, physicalSystems: {}, odontogram: [{ toothFdi: '26', surface: 'O', findingCode: 'caries', detailSummary: 'Karies oklusal', notes: 'CATATAN_FDI_VERSI' }],
            }], generalClinicalSummary: { 'Penunjang - Laboratorium': 'HASIL_LAB_KHUSUS' },
        },
        prescriptions: [{ id: 1, name: 'OBAT_KHUSUS', quantity: 3, unit: 'tablet', instructions: 'Aturan sintetis', note: 'Catatan obat' }],
        treatments: [{ id: 1, name: 'TINDAKAN_KHUSUS', quantity: 1, code: '99.99' }], procedureExecutions: [],
        odontogram: [{ toothFdi: '26', surface: 'O', findingCode: 'caries', notes: 'TEMUAN_GIGI_KHUSUS' }],
        pharmacy: { status: 'selesai', dispensedAt: '11/12/2026', recipient: 'PENERIMA_KHUSUS', pharmacist: 'Apoteker Detail',
            recipientVerified: true, counselingCompleted: true, counselingNotes: 'KONSELING_KHUSUS',
            items: [{ id: 1, name: 'Obat diserahkan', quantity: 2, unit: 'tablet', instructions: 'Aturan penyerahan' }],
        },
    };
    const sections = { 'catatan-medis': 'ANAMNESIS_KHUSUS', odontogram: 'TEMUAN_GIGI_KHUSUS', penunjang: 'HASIL_LAB_KHUSUS', tindakan: 'TINDAKAN_KHUSUS', obat: 'OBAT_KHUSUS' };
    for (const [section, expected] of Object.entries(sections)) {
        const html = await renderPage('pelayanan/pasien/catatan-detail', {
            visit, section, patient: { id: 7, name: 'Pasien Detail', medicalRecordNumber: 'RM-DETAIL', gender: 'P' },
            clinicProfile: {}, backUrl: `/pelayanan/pasien/7?bagian=${section}`, recordUrl: '/pelayanan/pasien/7/rekam-medis?kunjungan_id=1', documentsUrl: '/pelayanan/pasien/7?bagian=dokumen',
        });
        const visibleHtml = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/data-page="[^"]*"/g, '');
        assert.ok(visibleHtml.includes(expected), `${section} must show its own detail`);
        for (const other of Object.values(sections).filter((value) => value !== expected)) assert.ok(!visibleHtml.includes(other), `${section} must omit ${other}`);
        assert.ok(html.includes(`href="/pelayanan/pasien/7?bagian=${section}"`));
        assert.match(html, /Rekam medis lengkap|Cetak catatan/);
        assert.match(visibleHtml, /clinical-sheet patient-clinical-document print-preview-paper/);
        assert.match(visibleHtml, /max-w-\[210mm\]/);
        assert.match(visibleHtml, /clinical-document-head/);
        assert.match(visibleHtml, /Identitas pasien dan pelayanan/);
        assert.match(visibleHtml, /Dokumen rekam medis, bersifat rahasia/);
        assert.match(visibleHtml, /Cetak dokumen/);
        if (section === 'odontogram') {
            assert.match(visibleHtml, /dental-surface-chart/);
            assert.doesNotMatch(visibleHtml, /odontogram-fdi/);
        }
        const paper = visibleHtml.match(/<article[\s\S]*?<\/article>/)?.[0];
        assert.ok(paper && !paper.includes('hidden print:block'), 'letterhead must appear on the document preview');
        assert.doesNotMatch(paper, /DATA KOSONG|Data yang tersedia akan ditampilkan/);
        if (section === 'obat') {
            assert.match(paper, /patient-document-rx/);
            assert.match(paper, /R\//);
            assert.match(paper.replace(/<!--.*?-->/g, ''), /S\. Aturan sintetis/);
            assert.match(paper, /Jumlah aktual/);
            assert.match(paper, /Pengesahan dokter berlaku untuk resep/);
            assert.match(html, /PENERIMA_KHUSUS/);
            assert.match(html, /KONSELING_KHUSUS/);
            assert.match(html, /Obat diserahkan/);
        }
    }
    const history = await renderPage('pelayanan/pasien/catatan-detail', {
        visit, section: 'catatan-medis', patient: { id: 7, name: 'Pasien Detail', medicalRecordNumber: 'RM-DETAIL', gender: 'P' },
        clinicProfile: {}, backUrl: '/profil', recordUrl: '/rme', documentsUrl: '/dokumen',
    });
    const normalizedHistory = history.replace(/<!-- -->/g, '');
    for (const expected of ['Catatan SOAP pada versi ini', 'Subjektif (S)', 'OBJEKTIF_VERSI', 'Asesmen (A)', 'Rencana (P)', 'KONTROL_VERSI', 'Gigi 26', 'CATATAN_FDI_VERSI']) {
        assert.ok(normalizedHistory.includes(expected), `dental version history must show ${expected}`);
    }
    const invalid = await renderPage('pelayanan/pasien/catatan-detail', {
        visit: { ...visit, examination: { integrityValid: false } }, section: 'catatan-medis',
        patient: { name: 'Pasien Detail', medicalRecordNumber: 'RM-DETAIL' }, clinicProfile: {}, backUrl: '/profil', recordUrl: '/rme', documentsUrl: '/dokumen',
    });
    assert.match(invalid, /Integritas catatan belum valid/);
    assert.doesNotMatch(invalid, /ANAMNESIS_KHUSUS/);
    assert.match(invalid, /disabled=""[^>]*title="Cetak tersedia/);
});

test('clinical documents present body findings as figures and tables without interactive application controls', async () => {
    const html = await renderPage('pelayanan/pasien/catatan-detail', {
        section: 'catatan-medis', patient: { name: 'Pasien Sintetis', medicalRecordNumber: 'RM-DOC' }, clinicProfile: {},
        visit: { id: 1, number: 'KNJ-DOC', clinic: 'Poli Umum', clinicType: 'umum', doctor: 'Dokter Sintetis', date: '11/12/2026',
            examination: { integrityValid: true, signedAt: '11/12/2026', diagnoses: [], versions: [], extraoralExamination: 'EKSTRAORAL_GIGI', oralHygieneIndex: 2,
                bodyMap: { version: 1, annotation: { strokes: [], note: 'CATATAN_GAMBAR' }, findings: [{ id: 'quick-1', locationId: 'general', entryMode: 'quick', mode: 'body', view: 'front', model: 'male', category: '', side: '', detail: '', method: '', symptom: '', finding: 'TEMUAN_DOKUMEN', pain: 0, annotationNote: 'ANOTASI_DOKUMEN' }] },
            }, prescriptions: [], treatments: [], procedureExecutions: [], odontogram: [],
        }, backUrl: '/profil', recordUrl: '/rme', documentsUrl: '/dokumen',
    });
    const paper = html.match(/<article[\s\S]*?<\/article>/)?.[0];
    assert.match(paper, /Rincian temuan pemeriksaan fisik/);
    assert.match(paper, /TEMUAN_DOKUMEN/);
    assert.match(paper, /ANOTASI_DOKUMEN/);
    assert.match(paper, /CATATAN_GAMBAR/);
    assert.match(paper, /Nyeri <!-- -->0/);
    assert.doesNotMatch(paper, /EKSTRAORAL_GIGI|Indeks kebersihan mulut|<button|role="tab/);
});

test('a detailed examination location remains in the clinical document without an empty body map', async () => {
    const { DocumentBodyMap } = await server.ssrLoadModule('/resources/js/components/pasien/clinical-document-content.tsx');
    const html = renderToString(createElement(DocumentBodyMap, { data: {
        version: 1, annotation: { strokes: [], note: '' }, findings: [{
            id: 'reproductive-detail', locationId: 'detail:uterus', entryMode: 'interactive', mode: 'body', view: 'front', model: 'female',
            category: 'Reproduksi', side: '', detail: '', method: 'Palpasi', symptom: '', finding: 'Temuan sintetis dokter', pain: null,
        }],
    } }));
    assert.match(html, /Rincian temuan pemeriksaan fisik/);
    assert.match(html, /Rahim \/ uterus/);
    assert.match(html, /Temuan sintetis dokter/);
    assert.doesNotMatch(html, /Peta temuan pemeriksaan fisik/);
});

test('general consent records separate decisions and renders no clinical narrative', async () => {
    const props = {
        visit: { id: 1, number: 'KNJ-SYNTHETIC', patientName: 'Pasien Sintetis', medicalRecordNumber: 'RM-SYNTHETIC' },
        summary: { status: 'undocumented', currentId: null, recordedAt: null, versionCurrent: false, required: true, url: '/kunjungan/1/persetujuan-umum' },
        text: 'Penjelasan hak pasien sintetis.', textVersion: 'GC-TEST', canWrite: true, storeUrl: '/kunjungan/1/persetujuan-umum', requestId: 'synthetic', backUrl: '/pelayanan/kunjungan/1', history: [],
    };
    const html = await renderPage('pelayanan/kunjungan/general-consent', props);
    assert.match(html, /Belum terdokumentasi/);
    assert.doesNotMatch(html, /type="file"/);
    assert.match(html, /Konfirmasi penjelasan/);
    assert.match(html, /Konfirmasi keputusan pasien/);
    assert.doesNotMatch(html, /data-state="checked"/);
    const readonly = await renderPage('pelayanan/kunjungan/general-consent', { ...props, canWrite: false });
    assert.doesNotMatch(readonly, /Konfirmasi keputusan pasien/);
    assert.match(readonly, /Petugas Pendaftaran atau Admin/);
    assert.match(readonly, /Riwayat keputusan/);
    const approved = await renderPage('pelayanan/kunjungan/general-consent', {
        ...props,
        summary: { ...props.summary, status: 'accepted', currentId: 1, versionCurrent: true },
        history: [{ id: 1, decision: 'accepted', version: 'GC-TEST', signer: 'Pasien Sintetis', relationship: 'patient', reason: null, at: '23/11/2026 10:00', evidenceUrl: null, verificationUrl: '/verifikasi/persetujuan-umum/synthetic' }],
    });
    assert.match(approved, /Lihat \/ cetak bukti verifikasi/);
    assert.match(approved, /Catat pencabutan/);
    assert.doesNotMatch(approved, /Catat keputusan pasien|Konfirmasi keputusan pasien/);
    const outdated = await renderPage('pelayanan/kunjungan/general-consent', {
        ...props,
        summary: { ...props.summary, status: 'accepted', currentId: 1, versionCurrent: false },
    });
    assert.match(outdated, /Konfirmasi keputusan pasien/);
});

test('pharmacy history displays shared notes once and preserves distinct historical notes', async () => {
    const { PharmacyRecord } = await server.ssrLoadModule('/resources/js/components/pasien/pharmacy-record.tsx');
    const render = (counselingNotes, notes) => renderToString(createElement(PharmacyRecord, {
        pharmacy: { status: 'selesai', items: [], counselingCompleted: true, counselingNotes, notes },
    }));
    assert.equal(render('Pesan uji', 'Pesan uji').split('Pesan uji').length - 1, 1);
    assert.match(render('Petunjuk uji', 'Tambahan lama'), /Petunjuk uji.*Tambahan lama/s);
    assert.doesNotMatch(render(null, ''), /Catatan konseling|Catatan farmasi/);
});

test('procedure consent choices and PIN guidance follow the action classification and finalization return flow', async () => {
    const props = {
        visit: { id: 1, patient: 'Pasien Sintetis', medicalRecordNumber: 'RM-SINTETIS' },
        procedure: { id: 2, name: 'Tindakan uji', code: '86.3', tooth: null, quantity: 1, role: 'dokter' },
        summary: { decision: 'unreviewed', currentId: null, recordedAt: null, planMatches: true, requiredReview: true },
        history: [], textVersion: 'IC-TEST', planHash: 'a'.repeat(64), canWrite: true,
        requestId: 'request-sintetis', storeUrl: '/kunjungan/1/tindakan/2/persetujuan', backUrl: '/pelayanan/pemeriksaan/1',
        signatureAvailable: false, emergencyAvailable: false,
        effectiveRequirement: { mode: 'oral', source: 'master', label: 'Persetujuan lisan', allowsNotRequired: false, allowsOral: true, masterMode: 'oral' },
    };
    const oral = await renderPage('pelayanan/pemeriksaan/procedure-consent', props, '/kunjungan/1/tindakan/2/persetujuan');
    assert.match(oral, /Klasifikasi tindakan: <strong>Persetujuan lisan<\/strong>/);

    const written = await renderPage('pelayanan/pemeriksaan/procedure-consent', {
        ...props,
        effectiveRequirement: { ...props.effectiveRequirement, mode: 'written', label: 'Wajib tertulis', allowsOral: false, masterMode: 'written' },
    }, '/kunjungan/1/tindakan/2/persetujuan');
    assert.match(written, /Klasifikasi tindakan: <strong>Wajib tertulis<\/strong>/);

    const nested = await renderPage('pelayanan/pemeriksaan/procedure-consent', {
        ...props, returnToFinalization: true, credentialDraft: '123456',
    }, '/kunjungan/1/tindakan/2/persetujuan?finalisasi=1');
    assert.match(nested, /Pilih keputusan untuk melihat persyaratan pengesahan/);
    assert.doesNotMatch(nested, /id="procedure-password"|value="123456"/);
    assert.doesNotMatch(nested, /Gunakan konfirmasi ini selama 15 menit/);

    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/procedure-consent.tsx', import.meta.url), 'utf8');
    assert.match(source, /\{allowsWritten && <option value="accepted">/);
    assert.match(source, /\{allowsOral && !\["accepted", "refused", "withdrawn"\]\.includes\(summary\.decision\)/);
    assert.match(source, /const needsPassword = Boolean\(form\.errors\.signature_password\) \|\| \(!oralDecision && !passwordVerified\)/);
    assert.match(source, /Persetujuan lisan tidak memerlukan PIN pengesahan klinis tambahan/);
});

test('page and inline skeletons mirror real card structures across screen archetypes', async () => {
    const {
        ConsentDialogSkeleton,
        PageSkeleton,
        SearchResultsSkeleton,
        resolvePageSkeletonVariant,
    } = await server.ssrLoadModule('/resources/js/components/loading-skeletons.tsx');

    for (const [pathname, expected] of [
        ['/login', 'auth-login'],
        ['/bantuan-akses', 'auth-public'],
        ['/', 'dashboard'],
        ['/pendaftaran', 'dashboard'],
        ['/perawat/dashboard', 'dashboard'],
        ['/farmasi/dashboard', 'dashboard'],
        ['/dokter', 'dashboard-doctor'],
        ['/admin/laporan', 'report-hub'],
        ['/pelayanan/pasien/12', 'patient-profile'],
        ['/pelayanan/pemeriksaan/45', 'clinical-workspace'],
        ['/pelayanan/screening/45', 'clinical-workspace'],
        ['/pelayanan/tindakan-perawat/45', 'clinical-workspace'],
        ['/pelayanan/farmasi/45', 'clinical-workspace'],
        ['/pelayanan/pasien/12/rekam-medis', 'clinical-workspace'],
        ['/setting', 'settings-profile'],
        ['/profile', 'settings-profile'],
        ['/pendaftaran/pendaftaran-baru', 'form-tabs'],
        ['/farmasi/pemberian-obat/baru', 'form'],
        ['/kunjungan/7/persetujuan-umum', 'form'],
        ['/stok/persediaan/9', 'stock-detail'],
        ['/pelayanan/kunjungan/7', 'detail'],
        ['/kepesertaan/4', 'detail'],
        ['/persuratan/surat/3/cetak', 'print'],
        ['/master/nakes', 'table'],
        ['/pelayanan/antrian', 'table'],
    ]) {
        assert.equal(resolvePageSkeletonVariant(pathname), expected, `unexpected skeleton variant for ${pathname}`);
        const html = renderToString(createElement(PageSkeleton, { pathname }));
        assert.match(html, new RegExp(`data-page-skeleton="${expected}"`));
        assert.match(html, /rounded-2xl bg-surface/);
    }

    const tableHtml = renderToString(createElement(PageSkeleton, { pathname: '/master/nakes' }));
    assert.match(tableHtml, /data-skeleton-stats/);
    assert.match(tableHtml, /min-h-32/);
    assert.match(tableHtml, /data-skeleton-table/);

    const consentHtml = renderToString(createElement(ConsentDialogSkeleton, { label: 'Memuat persetujuan…' }));
    assert.match(consentHtml, /role="status"/);
    assert.match(consentHtml, /Memuat persetujuan…/);

    const searchHtml = renderToString(createElement(SearchResultsSkeleton, { label: 'Mencari diagnosis…' }));
    assert.match(searchHtml, /role="status"/);
    assert.match(searchHtml, /Mencari diagnosis…/);
});

test('patient profile renders icon-only table actions and role-aware document descriptions', async () => {
    const registrationHtml = await renderPage('pelayanan/pasien/show', {
        patient: {
            id: 7,
            name: 'Pasien Administrasi',
            medicalRecordNumber: 'RM-007',
            gender: 'L',
            age: 34,
            allergies: null,
            visits: [{
                id: 1,
                number: 'KNJ-07',
                date: '27 Nov 2026',
                clinic: 'Poli Umum',
                doctor: 'dr. Umum',
                status: 'selesai',
                examinationStarted: true,
                isReservation: false,
                actions: [{ label: 'Detail kunjungan', url: '/pendaftaran/kunjungan/1' }],
            }],
        },
        section: 'informasi',
        menu: [
            { id: 'informasi', label: 'Informasi pasien', url: '/pelayanan/pasien/7' },
            { id: 'dokumen', label: 'Dokumen pasien', url: '/pelayanan/pasien/7?bagian=dokumen' },
        ],
        backUrl: '/pendaftaran/database-pasien',
        editUrl: '/pelayanan/pasien/7/edit',
        openVisitUrl: '/pendaftaran/pendaftaran-baru?tab=registered&pasien_id=7',
        recordUrl: null,
        pagination: singlePage,
        directRecords: [],
        generalConsent: null,
        permissions: { viewRme: false, editPatient: true, openVisit: true, isPharmacy: false, role: 'pendaftaran', clinicType: null, clinicName: null },
        documentPermissions: {
            canUpload: true,
            role: 'pendaftaran',
            clinicType: null,
            allowedCategories: [{ value: 'dokumen_identitas', label: 'Dokumen Identitas / Kepesertaan / Persetujuan', sensitivity: 'administrative' }],
            allCategories: [{ value: 'dokumen_identitas', label: 'Dokumen Identitas / Kepesertaan / Persetujuan' }],
            uploadUrl: '/pelayanan/pasien/7/dokumen',
            visitOptions: [],
        },
    });
    assert.match(registrationHtml, /aria-label="Detail kunjungan"[^>]*href="\/pendaftaran\/kunjungan\/1"/);
    assert.doesNotMatch(registrationHtml, />Detail kunjungan<\/a>/);
    assert.match(registrationHtml, /Arsip dokumen identitas, bukti kepesertaan, dan persetujuan administratif pasien/);
    assert.doesNotMatch(registrationHtml, /hasil laboratorium/);
});

test('clinic settings renders tabbed profile and clinical workflow configuration', async () => {
    const html = await renderPage('setting/index', {
        initialTab: 'alur-klinis',
        sessionIdle: { configuredMinutes: null, effectiveMinutes: 15, defaultMinutes: 15 },
        backupStatus: { scheduled: false, archive: null, lastAt: null, localOnly: true, archiveVerified: false, restoreAt: null, restoreArchive: null, downloadUrl: null },
        clinicQuotas: [{ id: 1, name: 'Poli Umum', dailyQuota: null, mode: 'warning', urgentOverrideEnabled: false, urgentReasonRequired: true, activeToday: 0 }],
        setting: {
            namaKlinik: 'Klinik Pratama Kemenpar',
            alamat: 'Jl. Medan Merdeka Barat',
            telepon: '0213838142',
            email: 'klinik@kemenpar.go.id',
            kepalaKlinik: 'dr. Kepala',
            nipKepala: '19800101',
            tagline: 'Layanan Prima',
            website: 'https://klinik.kemenpar.go.id',
            pelaksanaTtv: 'perawat',
            logoUrl: null,
        },
        clinicalWorkflow: {
            umum_complaint_details: 'nonaktif',
            umum_system_review: 'dokter',
            umum_nutrition_needs: 'perawat',
            umum_anthropometry_mode: 'ringkas',
            gigi_pain_details: 'nonaktif',
            gigi_mucosa_observation: 'perawat',
            gigi_additional_assessment: 'perawat',
            dokter_soap_tab: false,
            dokter_repeat_vitals: true,
        },
    });
    assert.match(html, /Pengaturan klinik/);
    assert.match(html, /Profil klinik/);
    assert.match(html, /Pengkajian &amp; pemeriksaan/);
    assert.match(html, /Parameter sistem/);
    assert.match(html, /Cadangan data/);
    assert.match(html, /Poli Umum — Distribusi bagian pengkajian &amp; pemeriksaan/);
    assert.match(html, /Poli Gigi &amp; Mulut — Distribusi bagian pengkajian &amp; pemeriksaan/);
    assert.match(html, /Batasan keselamatan &amp; kepatuhan regulasi/);
    assert.match(html, /PMK No\. 24 Tahun 2022/);
    assert.match(html, /Default: Nonaktif/);
    assert.match(html, /Default: Perawat/);
    assert.match(html, /Default: Tampil langsung/);
    assert.doesNotMatch(html, /Perawat saja|terapis\/perawat gigi/);
});

test('SATUSEHAT settings describe local readiness without a sent status', async () => {
    const html = await renderPage('setting/index', {
        initialTab: 'satusehat',
        sessionIdle: { configuredMinutes: null, effectiveMinutes: 15, defaultMinutes: 15 },
        backupStatus: { scheduled: false, archive: null, lastAt: null, localOnly: true, archiveVerified: false, restoreAt: null, restoreArchive: null, downloadUrl: null },
        clinicQuotas: [],
        setting: { namaKlinik: 'Klinik Uji', alamat: '', telepon: '', email: '', kepalaKlinik: '', nipKepala: '', tagline: '', website: '', pelaksanaTtv: 'perawat', logoUrl: null },
        satusehatReadiness: [{ number: 'KNJ-UJI', date: '17/12/2026', encounter: 'Tertahan: persetujuan belum terverifikasi', condition: 'Perlu verifikasi kode diagnosis ICD-10 WHO', observation: 'Perlu screening' }],
    });
    assert.match(html, /Kesiapan data lokal SATUSEHAT/);
    assert.match(html, /KNJ-UJI/);
    assert.match(html, /Pengiriman Encounter, Condition, dan Observation belum diaktifkan/);
    assert.doesNotMatch(html, /terkirim ke Kemenkes/);
});

test('clinical workflow settings streamline nurse screening and remove redundant doctor complaint forms while preserving read-only nurse reference', async () => {
    const doctorWorkflow = {
        umum_complaint_details: 'nonaktif',
        umum_system_review: 'dokter',
        umum_nutrition_needs: 'nonaktif',
        umum_anthropometry_mode: 'lengkap',
        gigi_pain_details: 'nonaktif',
        gigi_mucosa_observation: 'dokter',
        gigi_additional_assessment: 'nonaktif',
        dokter_soap_tab: false,
        dokter_repeat_vitals: false,
    };

    const nurseHtml = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 91,
            number: 'KNJ-WF-91',
            status: 'screening',
            examinationStarted: false,
            editable: true,
            submitted: false,
            clinic: 'Poli Umum',
            clinicType: 'umum',
            doctor: 'dr. Umum',
            patient: { name: 'Pasien Umum', medicalRecordNumber: 'RM-91', gender: 'L', age: 30, bloodType: 'O', allergyHistory: null },
            screening: {
                general_assessment: {
                    complaint_notes: 'Ringkasan otomatis. Keluhan utama: Demam. Lama keluhan: 2 hari.',
                    systems_notes: 'Ringkasan otomatis. Seluruh sistem tubuh negatif setelah dikaji.',
                },
            },
            triage: null,
            priority: null,
            printUrl: null,
            startedAt: '27/11/2026 09:00',
        },
        staff: [],
        canSelectStaff: false,
        currentStaff: 'Ns. Rina',
        workflowSettings: doctorWorkflow,
    });
    assert.match(nurseHtml, /Keluhan dan informasi pasien/);
    assert.match(nurseHtml, /Tanda vital/);
    assert.match(nurseHtml, /Kondisi awal dan triase/);
    assert.doesNotMatch(nurseHtml, /Rincian keluhan<\/h[34]>/);
    assert.doesNotMatch(nurseHtml, /Pengkajian sistem tubuh<\/h[34]>/);
    assert.doesNotMatch(nurseHtml, /Ringkasan sistem tubuh/);
    assert.doesNotMatch(nurseHtml, /Nutrisi dan kebutuhan pasien/);
    assert.doesNotMatch(nurseHtml, /Sesuai pengaturan alur klinik, bagian lanjutan/);
    assert.match(nurseHtml, /Pengkajian awal dikirim ke dokter/);
    assert.match(nurseHtml, /Simpan serah terima/);
    assert.match(nurseHtml, /id="general-nurse-complaint"/);

    // When nutrition is enabled on nurse side, it appears right below Anthropometry and before Triage,
    // while Catatan pengkajian appears below Kondisi awal dan triase.
    const nurseWithNutritionHtml = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 92,
            number: 'KNJ-WF-92',
            status: 'screening',
            examinationStarted: false,
            editable: true,
            submitted: false,
            clinic: 'Poli Umum',
            clinicType: 'umum',
            doctor: 'dr. Umum',
            patient: { name: 'Pasien Nutrisi', medicalRecordNumber: 'RM-92', gender: 'L', age: 28, bloodType: 'O', allergyHistory: null },
            screening: {},
            triage: null,
            priority: null,
            printUrl: null,
            startedAt: '27/11/2026 09:00',
        },
        staff: [],
        canSelectStaff: false,
        currentStaff: 'Ns. Rina',
        workflowSettings: { ...doctorWorkflow, umum_anthropometry_mode: 'ringkas', umum_nutrition_needs: 'perawat', perawat_catatan_pengkajian: true },
    });
    const idxAnthro = nurseWithNutritionHtml.indexOf('Berat, tinggi, dan lingkar perut');
    const idxNutrition = nurseWithNutritionHtml.indexOf('Nutrisi dan kebutuhan pasien');
    const idxTriage = nurseWithNutritionHtml.indexOf('Kondisi awal dan triase');
    const idxCatatanPengkajian = nurseWithNutritionHtml.indexOf('id="general-nurse-assessment_note"');
    assert.ok(idxAnthro > -1 && idxNutrition > idxAnthro && idxTriage > idxNutrition && idxCatatanPengkajian > idxTriage,
        'Expected order: Anthropometry -> Nutrisi dan kebutuhan pasien -> Kondisi awal dan triase -> Catatan pengkajian');

    // Doctor Anamnesis removes the redundant 9-field complaint input form by default,
    // keeps ROS collapsed by default, and surfaces nurse complaint/pain notes as read-only reference when present.
    const docProps = examinationProps('umum', {
        screening: {
            summary: { 'Lokasi keluhan': 'Epigastrium', 'Skala nyeri': '5 / 10', 'Faktor pemicu': 'Telat makan' },
            systolic: 120, diastolic: 80, pulse: 82, temperature: 36.8, oxygenSaturation: 99,
            weight: 65, height: 170, bmi: 22.5, waistCircumference: 80, respiration: 18,
            complaint: 'Nyeri ulu hati', medicalHistory: null, familyHistory: null, allergyHistory: null,
            painScale: 5, fallRisk: null, triage: 'hijau', priority: null,
            dentalPainLocation: null, dentalPainTriggers: [], dentalPainDuration: null,
            dentalMedicalRisks: [], dentalInfectionHistory: [], dentalNotes: null,
        },
    });
    docProps.initialTab = 'anamnesis';
    docProps.workflowSettings = doctorWorkflow;
    const doctorHtml = await renderPage('pelayanan/pemeriksaan/show', docProps);
    const anamnesisPanel = examinationPanel(doctorHtml, 'anamnesis');
    assert.doesNotMatch(anamnesisPanel, /id="doctor-complaint-location"/, 'doctor anamnesis must not render redundant editable 9-field complaint form');
    assert.doesNotMatch(anamnesisPanel, /Acuan rincian keluhan &amp; skala nyeri dari perawat/);
    assert.match(anamnesisPanel, /Pengkajian sistem tubuh \(ROS\)/);
    assert.match(anamnesisPanel, /Diisi dokter/);
    assert.doesNotMatch(doctorHtml, /SOAP langsung/);
    assert.doesNotMatch(doctorHtml, /Pengukuran ulang tanda vital \(opsional\)/);
    assert.doesNotMatch(anamnesisPanel, /<dt[^>]*>Dokter pemeriksa<\/dt>/);
});

test('doctor examination defaults procedures to clinic master list, syncs server consent canPerform, and unifies supporting files label', async () => {
    const props = examinationProps('umum', {
        attachments: [{ id: 1, name: 'Lab.pdf', url: '/lampiran/1', mimeType: 'application/pdf', sizeLabel: '120 KB', uploadedAt: '27/11/2026', uploader: 'Ns. Rina' }],
        treatments: [
            {
                id: 11, name: 'Jahit luka', code: '86.59', quantity: 1, executionRole: 'dokter',
                consent: {
                    decision: 'unreviewed', currentId: null, recordedAt: null, planMatches: false, requiredReview: true,
                    effectiveMode: 'written', effectiveModeLabel: 'Informed Consent Tertulis Wajib',
                    canPerform: false, blockReason: 'Informed consent tertulis wajib ditandatangani sebelum tindakan.',
                    url: '/persetujuan-tindakan/1/11',
                },
            },
            {
                id: 12, name: 'Nebulisasi', code: '93.94', quantity: 1, executionRole: 'perawat',
                consent: {
                    decision: 'not_required', currentId: 2, recordedAt: '27/11/2026 09:30', planMatches: true, requiredReview: false,
                    effectiveMode: 'general_consent', effectiveModeLabel: 'Cukup General Consent',
                    canPerform: true, blockReason: null,
                    url: '/persetujuan-tindakan/1/12',
                },
            },
        ],
    });
    props.treatments = [
        { id: 5, name: 'Nebulisasi', icd9Code: '93.94', canDelegateToNurse: true, consentMode: 'general_consent', consentModeLabel: 'Cukup General Consent' },
        { id: 6, name: 'Ekstraksi benda asing', icd9Code: '98.20', canDelegateToNurse: false, consentMode: 'written', consentModeLabel: 'Informed Consent Tertulis Wajib' },
    ];
    props.initialTab = 'tindakan';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const tindakanPanel = examinationPanel(html, 'tindakan');

    assert.match(html, /Berkas pendukung/);
    assert.doesNotMatch(html, /Lampiran pasien/);
    assert.match(tindakanPanel, /id="tindakan_id"/, 'clinic master procedure select should be active by default when clinic treatments exist');
    assert.match(tindakanPanel, /Tindakan klinik/);
    assert.match(tindakanPanel, /Informed consent tertulis wajib ditandatangani sebelum tindakan\./);
    assert.match(tindakanPanel, /Cukup General Consent/);
    assert.doesNotMatch(html, /1 bagian belum disimpan/, 'fresh unmodified examination must not show false unsaved badge');
    assert.doesNotMatch(html, /Riwayat versi pengkajian perawat/, 'doctor view must omit nurse screening version history card');
    const contextAside = html.match(/<aside[^>]*aria-label="Konteks klinis pasien"[^>]*>/)?.[0] ?? '';
    assert.ok(contextAside, 'patient context bar should render');
    assert.doesNotMatch(contextAside, /shadow-sm|shadow-md|shadow-lg/, 'patient context bar must not apply card drop shadow');
});

test('workflow setting nonaktif hides ROS and dental mucosa from both nurse and doctor views', async () => {
    const disabledWorkflow = {
        umum_complaint_details: 'nonaktif',
        umum_system_review: 'nonaktif',
        umum_nutrition_needs: 'nonaktif',
        umum_anthropometry_mode: 'ringkas',
        gigi_pain_details: 'nonaktif',
        gigi_mucosa_observation: 'nonaktif',
        gigi_additional_assessment: 'nonaktif',
        dokter_soap_tab: false,
        dokter_repeat_vitals: false,
    };

    const generalNurse = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 95, number: 'KNJ-OFF-95', status: 'screening', examinationStarted: false, editable: true, submitted: false,
            clinic: 'Poli Umum', clinicType: 'umum', doctor: 'dr. Umum',
            patient: { name: 'Pasien Nonaktif', medicalRecordNumber: 'RM-95', gender: 'L', age: 30, bloodType: 'A', allergyHistory: null },
            screening: {}, triage: null, priority: null, printUrl: null, startedAt: '28/11/2026 09:00',
        },
        staff: [], canSelectStaff: false, currentStaff: 'Ns. Rina', workflowSettings: disabledWorkflow,
    });
    assert.doesNotMatch(generalNurse, /Pengkajian sistem tubuh<\/h[34]>/);
    assert.doesNotMatch(generalNurse, /Bagian Pengkajian sistem tubuh dinonaktifkan sesuai pengaturan alur klinik\./);

    const generalDoctorProps = examinationProps('umum');
    generalDoctorProps.initialTab = 'anamnesis';
    generalDoctorProps.workflowSettings = disabledWorkflow;
    const generalDoctor = await renderPage('pelayanan/pemeriksaan/show', generalDoctorProps);
    assert.doesNotMatch(examinationPanel(generalDoctor, 'anamnesis'), /Pengkajian sistem tubuh \(ROS\)/);

    const dentalDoctorProps = examinationProps('gigi');
    dentalDoctorProps.initialTab = 'odontogram';
    dentalDoctorProps.workflowSettings = disabledWorkflow;
    const dentalDoctor = await renderPage('pelayanan/pemeriksaan/show', dentalDoctorProps);
    assert.match(dentalDoctor, /id="section-odontogram"/);
    assert.doesNotMatch(dentalDoctor, /Observasi mukosa mulut|oral-hygiene-index|Skor OHI-S/);
});

test('nurse assessment note builds short narrative from complaint, duration, symptoms, source, BP, and BMI', async () => {
    const { assessmentNoteNarrative } = await server.ssrLoadModule('/resources/js/lib/general-screening-narrative.ts');
    const summary = assessmentNoteNarrative({
        keluhan: 'Demam dan batuk',
        lama_keluhan: '3 hari',
        keluhan_tambahan: 'Mual; Lemas',
        sumber_informasi: 'pasien',
        td_sistole: '120',
        td_diastole: '80',
        bmi: '22.49',
        bmiCategory: 'Normal',
    });
    assert.match(summary, /Keluhan Demam dan batuk sejak 3 hari/);
    assert.match(summary, /gejala penyerta Mual, Lemas/);
    assert.match(summary, /sumber informasi pasien sendiri/);
    assert.match(summary, /TD 120\/80 mmHg/);
    assert.match(summary, /IMT 22\.49 kg\/m²/);
    assert.doesNotMatch(summary, /IMT 22\.49 kg\/m² \(Normal\)/);
});

test('conditional pagination hides when single page and renders when records exceed max per page', async () => {
    const { Pagination } = await server.ssrLoadModule('/resources/js/components/dashboard/pagination.tsx');
    const { paginateItems } = await server.ssrLoadModule('/resources/js/lib/client-pagination.ts');
    const fitSlice = paginateItems([1, 2, 3], 1, 5);
    const overflowSlice = paginateItems([1, 2, 3, 4, 5, 6], 1, 5);
    assert.equal(renderToString(createElement(Pagination, { pagination: fitSlice, onlyWhenNeeded: true })), '');
    const overflowHtml = renderToString(createElement(Pagination, { pagination: overflowSlice, onlyWhenNeeded: true }));
    assert.match(overflowHtml, /1–5 dari 6 data/);
    assert.match(overflowHtml, /Navigasi halaman/);
});

test('medical record places filter panel below Riwayat kunjungan title and renders QR zoom trigger on print views', async () => {
    const rmeHtml = await renderPage('pelayanan/pasien/rekam-medis', {
        patient: { id: 88, name: 'Pasien Uji', medicalRecordNumber: 'RM-88', age: 29 },
        visits: [],
        backUrl: '/dokter/pasien',
        canSelectClinic: false,
        filters: { search: '', poliklinik_id: '', status: '', dari: '', sampai: '' },
        clinics: [],
        pagination: { ...singlePage, total: 0 },
    }, '/pelayanan/pasien/88/rekam-medis');
    assert.ok(rmeHtml.indexOf('Riwayat kunjungan') < rmeHtml.indexOf('aria-label="Filter data"'));

    const signatureHtml = await renderPage('pelayanan/pemeriksaan/procedure-signature', {
        id: 'sesi-1',
        procedure: 'Terapi Inhalasi',
        decision: 'accepted',
        signer: 'Pasien Uji',
        status: 'signed',
        patientUrl: 'https://klinik.test/persetujuan-tindakan/pasien/token',
        qr: 'data:image/svg+xml;base64,PHN2Zy8+',
        code: '123456',
        canWitness: true,
        canCancel: false,
        backUrl: '/pelayanan/pemeriksaan/1',
        workflowUrl: '/perawat/dashboard',
        evidenceUrl: null,
    });
    assert.match(signatureHtml, /Menunggu saksi/);
    assert.match(signatureHtml, /aria-label="Perbesar QR"/);
    assert.match(signatureHtml, /href="https:\/\/klinik.test\/persetujuan-tindakan\/pasien\/token" target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(signatureHtml, /<iframe/);
});

test('dental and general screening/examination follow aligned structure and keep retired OHI-S controls hidden', async () => {
    const dentalScreeningHtml = await renderPage('pelayanan/screening/show', {
        visit: {
            id: 101,
            number: 'KNJ-DENT-101',
            status: 'screening',
            examinationStarted: false,
            editable: true,
            submitted: false,
            clinic: 'Poli Gigi dan Mulut',
            clinicType: 'gigi',
            doctor: 'drg. Sari',
            patient: { name: 'Pasien Gigi', medicalRecordNumber: 'RM-101', gender: 'P', age: 27, bloodType: 'B', allergyHistory: null },
            screening: {},
            triage: null,
            priority: null,
            printUrl: null,
            startedAt: '29/11/2026 09:00',
        },
        staff: [],
        canSelectStaff: false,
        currentStaff: 'Ns. Gigi',
        workflowSettings: { gigi_dental_history: 'perawat', perawat_catatan_pengkajian: true },
    });
    const idxHistory = dentalScreeningHtml.indexOf('Riwayat penyakit, alergi &amp; obat');
    assert.doesNotMatch(dentalScreeningHtml, /id="no-special-history"/);
    const idxDentalHistory = dentalScreeningHtml.indexOf('Riwayat perawatan dan kebiasaan gigi');
    const idxDentalHabits = dentalScreeningHtml.indexOf('Kebiasaan yang dilaporkan pasien');
    const idxVitals = dentalScreeningHtml.indexOf('Tanda vital');
    const idxAnthropometry = dentalScreeningHtml.indexOf('id="dental-nurse-anthropometry"');
    const idxDiagnosis = dentalScreeningHtml.indexOf('Diagnosis asuhan kesehatan gigi dan mulut');
    const idxAssessmentNote = dentalScreeningHtml.indexOf('id="dental-nurse-assessment_note"');
    const idxHandover = dentalScreeningHtml.indexOf('Ringkasan dan serah terima');
    assert.match(dentalScreeningHtml, /Simpan serah terima/);
    assert.ok(idxHistory > -1 && idxDentalHistory > idxHistory && idxDentalHabits > idxDentalHistory && idxVitals > idxDentalHabits,
        'Dental history and patient habits must follow health history and appear before vital signs');
    assert.doesNotMatch(dentalScreeningHtml, /Kondisi awal dan triase/, 'general triage fields are not added to the dental screening form');
    assert.ok(idxAnthropometry > idxVitals && idxDiagnosis > idxAnthropometry && idxAssessmentNote > idxDiagnosis && idxHandover > idxAssessmentNote,
        'Diagnosis asuhan must precede Catatan pengkajian and Ringkasan dan serah terima');

    const dentalExamDefaultProps = examinationProps('gigi', {
        cancelledDraftEntries: [{ id: 7, kind: 'Diagnosis', label: 'K02.9 · Karies gigi', details: null, reason: 'Koreksi salah pilih gigi', at: '29/11/2026 09:15', actorId: 3 }],
    });
    dentalExamDefaultProps.initialTab = 'anamnesis';
    const dentalAnamnesisHtml = await renderPage('pelayanan/pemeriksaan/show', dentalExamDefaultProps);
    assert.match(dentalAnamnesisHtml, /id="section-anamnesis"/);
    assert.doesNotMatch(dentalAnamnesisHtml, /Acuan rincian nyeri gigi dari perawat/);
    assert.doesNotMatch(dentalAnamnesisHtml, /oral-hygiene-index|Skor OHI-S/);

    const dentalExamWithOhisProps = examinationProps('gigi');
    dentalExamWithOhisProps.initialTab = 'odontogram';
    dentalExamWithOhisProps.workflowSettings = { gigi_ohis: true };
    const dentalOdontogramHtml = await renderPage('pelayanan/pemeriksaan/show', dentalExamWithOhisProps);
    assert.match(dentalOdontogramHtml, /id="section-odontogram"/);
    assert.doesNotMatch(dentalOdontogramHtml, /oral-hygiene-index|Skor OHI-S/);
    assert.match(dentalOdontogramHtml, /Peta Gigi/);
    assert.match(dentalOdontogramHtml, /Temuan odontogram tercatat/);
    assert.match(dentalOdontogramHtml, /Temuan gusi &amp; mukosa oral tercatat/);
    assert.doesNotMatch(dentalOdontogramHtml, /Lokasi\/area dan catatan singkat jaringan lunak pasien/);
    assert.doesNotMatch(dentalOdontogramHtml, /dark:aria-selected:text-neutral-100/);
    assert.doesNotMatch(dentalOdontogramHtml, /dark:text-neutral-100/);

    const nurseDashboardHtml = await renderPage('perawat/dashboard', {
        clinicName: 'Poli Gigi dan Mulut',
        schedules: [],
        followUp: { upcoming: 0, overdue: 0, href: '/pendaftaran/laporan-kunjungan' },
        stats: { menunggu_tindakan: 0, total_kunjungan: 1, total_kunjungan_hari_ini: 1, menunggu_ttv: 1, menunggu_ttv_hari_ini: 1, siap_dokter: 0, siap_dokter_hari_ini: 0, triase_darurat: 0 },
        visits: pageOf([]),
        signatureWitnessQueue: [{ id: 'wit-1', patient: 'Pasien Uji', visitNumber: 'KNJ-01', procedure: 'Ekstraksi Gigi', signed: true, url: '/persetujuan-tindakan/sesi/wit-1' }],
    });
    const witnessCard = htmlElementById(nurseDashboardHtml, 'saksi-persetujuan');
    assert.ok(witnessCard.indexOf('Menunggu saksi') > -1 && witnessCard.indexOf('Menunggu saksi') < witnessCard.indexOf('Konfirmasi saksi'));
});

test('pharmacist dispensing combines counseling and additional notes into one large textarea and restores saved handover draft', async () => {
    const html = await renderPage('pelayanan/farmasi/show', {
        appName: 'Klinik Uji',
        today: '2026-12-03',
        visit: {
            id: 12,
            number: 'KNJ-012',
            status: 'farmasi',
            prescriptionNumber: 'RSP-012',
            doctor: 'dr. Uji',
            reviewSummary: { decision: 'approved', at: '03/12/2026 14:20', isCurrent: true },
            patient: {
                id: 7,
                name: 'Pasien Uji',
                defaultRecipient: { name: 'Pasien Uji', relationship: 'Pasien sendiri' },
                medicalRecordNumber: 'RM-007',
                allergies: null,
                screeningAllergies: null,
                examinationAllergies: null,
            },
            pharmacy: {
                status: 'diproses',
                recipientName: 'Pendamping Tersimpan',
                recipientRelationship: 'Suami / istri',
                recipientVerified: true,
                counselingCompleted: true,
                counselingNotes: 'Catatan konseling dan tambahan tersimpan utuh setelah telaah.',
                notes: 'Catatan konseling dan tambahan tersimpan utuh setelah telaah.',
                items: [],
            },
            prescriptionItems: [],
            allocations: [],
        },
    });
    assert.match(html, /Catatan tambahan/);
    assert.match(html, /<textarea[^>]*id="pharmacy-counseling-notes"[^>]*>Catatan konseling dan tambahan tersimpan utuh setelah telaah\.<\/textarea>/);
    assert.doesNotMatch(html, /id="catatan-farmasi"/);
    assert.match(html, /id="pharmacy-recipient"[^>]*value="Pendamping Tersimpan"/);
    assert.match(html, /id="pharmacy-recipient-relationship"[^>]*value="Suami \/ istri"/);
    assert.match(html, /Telaah disetujui/);
});

test('migrated Inertia verification, audit print, signature, and specific feature print screens render complete headers and paper framing', async () => {
    const clinic = {
        name: 'Klinik Pratama Kementerian Pariwisata',
        license: 'IZIN-001/2026',
        facilityCode: 'FASYANKES-3171',
        address: 'Jl. Medan Merdeka Barat No. 17',
        phone: '021 3838142',
        email: 'klinik@kemenpar.go.id',
        website: 'https://kemenpar.go.id',
        logoUrl: null,
    };

    const consentVerifyHtml = await renderPage('pelayanan/kunjungan/general-consent-verification', {
        valid: true,
        current: true,
        clinic,
        backUrl: '/pelayanan/kunjungan/1/persetujuan-umum',
        visit: {
            number: 'KNJ-101',
            patientName: 'Pasien Verifikasi',
            medicalRecordNumber: 'RM-101',
        },
        consent: {
            decision: 'accepted',
            decisionLabel: 'Setuju',
            signerName: 'Pasien Verifikasi',
            relationshipLabel: 'Pasien sendiri',
            representativeVerification: null,
            recorder: 'Petugas Pendaftaran',
            recordedAt: '03/12/2026 10:00 WIB',
            reason: null,
            textVersion: 'v2026.1',
            textSnapshot: 'Isi penjelasan persetujuan umum.',
        },
        qrDataUrl: null,
    });
    assert.match(consentVerifyHtml, /Catatan terverifikasi/);
    assert.match(consentVerifyHtml, /clinical-document-head/);
    assert.match(consentVerifyHtml, /logo_kemenpar\.webp/);
    assert.match(consentVerifyHtml, /logo_wonderful\.png/);
    assert.match(consentVerifyHtml, /Kode Fasyankes: FASYANKES-3171/);
    assert.match(consentVerifyHtml, /Cetak bukti/);
    assert.doesNotMatch(consentVerifyHtml, /Aktifkan tema/);

    const auditPrintHtml = await renderPage('admin/log-aktivitas-print', {
        clinic,
        printedAt: '03/12/2026 15:00',
        backUrl: '/admin/log-aktivitas',
        events: [{ id: 1, occurredAt: '03/12/2026 14:00', activity: 'Cetak resep', actorName: 'Apoteker Uji', actorRole: 'farmasi', outcome: 'Berhasil', ipAddress: '127.0.0.1', visitNumber: 'KNJ-101' }],
    });
    assert.match(auditPrintHtml, /Cetak \/ Simpan PDF/);
    assert.match(auditPrintHtml, /Kode Fasyankes: FASYANKES-3171/);
    assert.match(auditPrintHtml, /print-preview-paper/);
    assert.doesNotMatch(auditPrintHtml, /Aktifkan tema/);

    const patientSignHtml = await renderPage('pelayanan/pemeriksaan/procedure-signature-patient', {
        submitted: false,
        token: 'tok',
        pairUrl: '/persetujuan-tindakan/tanda-tangan/tok/pasangkan',
        signUrl: '/persetujuan-tindakan/tanda-tangan/tok',
        snapshot: {
            patient: 'Pasien Uji',
            medical_record_number: 'RM-202',
            signer_name: 'Wakil Pasien Sintetis',
            signer_relationship: 'guardian',
            relationship_label: 'Wali / pengampu',
            representative_verification: 'Kewenangan wali telah diperiksa oleh dokter.',
            decision: 'accepted',
            reason: null,
            plan: {
                name: 'Ekstraksi Gigi',
                tooth: '46',
                quantity: 1,
                code: '23.09',
            },
            explanation: {
                indication: 'Indikasi sintetis',
                method: 'Tahapan prosedur.',
                benefits: 'Mengatasi infeksi.',
                risks: 'Perdarahan ringan.',
                alternatives: 'Observasi sementara.',
                without_procedure: 'Nyeri berlanjut.',
                prognosis: 'Baik.',
            },
        },
    });
    assert.match(patientSignHtml, /Hubungan dengan pasien:[\s\S]*?Wali \/ pengampu/);
    assert.match(patientSignHtml, /Dasar kewenangan wakil:[\s\S]*?Kewenangan wali telah diperiksa oleh dokter\./);
    assert.doesNotMatch(patientSignHtml, /Navigasi utama/);

    const patientDoneHtml = await renderPage('pelayanan/pemeriksaan/procedure-signature-patient', {
        snapshot: null,
        token: null,
        pairUrl: null,
        signUrl: null,
        submitted: true,
    });
    assert.match(patientDoneHtml, /Tanda tangan diterima/);

    const externalRxHtml = await renderPage('persuratan/cetak', {
        document: {
            kind: 'resep_luar',
            clinic,
            patient: { name: 'Pasien Resep Luar', medicalRecordNumber: 'RM-303', gender: 'L', age: 40, address: 'Jakarta', weight: 68, allergy: 'Tidak ada' },
            visitNumber: 'KNJ-303',
            clinicName: 'Poli Umum',
            doctor: { name: 'dr. Pemeriksa', sip: 'SIP-303', str: 'STR-303', signatureDataUrl: null },
            number: 'RSP-303',
            date: '3 Desember 2026',
            backUrl: '/farmasi/resep-luar',
            backLabel: 'Kembali ke resep luar',
            items: [{ name: 'Amoksisilin 500 mg', type: 'jadi', quantity: 10, unit: 'kaplet', instructions: '3 x 1 sesudah makan', note: 'Dialihkan oleh farmasi karena stok klinik kosong.' }],
        },
    });
    assert.match(externalRxHtml, /Pelayanan farmasi · Resep luar/);
    assert.match(externalRxHtml, /Cetak Resep Obat/);
    assert.match(externalRxHtml, /Kunjungan \/ poliklinik/);
    assert.match(externalRxHtml, /KNJ-303 · Poli Umum/);
    assert.match(externalRxHtml, /Kode Fasyankes: FASYANKES-3171/);
    assert.doesNotMatch(externalRxHtml, /https:\/\/kemenpar\.go\.id/);
    assert.match(externalRxHtml, /class="clinical-document-footer"/);

    const directPrintHtml = await renderPage('farmasi/pemberian-obat/cetak', {
        clinic,
        backUrl: '/farmasi/pemberian-obat',
        record: {
            number: 'FMD-001',
            date: '03/12/2026 11:00',
            patient: 'Pasien Obat Langsung',
            medicalRecordNumber: 'RM-404',
            medicine: 'Parasetamol 500 mg',
            quantity: 6,
            unit: 'tablet',
            instruction: '3 x 1 bila demam',
            recipientName: 'Pasien Obat Langsung',
            recipientRelationship: 'Pasien sendiri',
            counselingNotes: 'Minum setelah makan.',
            pharmacist: 'apt. Petugas Farmasi',
        },
    });
    assert.match(directPrintHtml, /Pelayanan farmasi · Obat langsung/);
    assert.match(directPrintHtml, /Cetak bukti pemberian obat langsung/);
    assert.match(directPrintHtml, /Cetak bukti/);
    assert.match(directPrintHtml, /print-preview-paper/);

    const queueTicketHtml = await renderPage('pendaftaran/cetak-antrian', {
        clinic,
        backUrl: '/pendaftaran/kunjungan-per-poli',
        ticket: {
            isReservation: false,
            queueNumber: 5,
            visitNumber: 'KNJ-505',
            date: '03/12/2026',
            patient: 'Pasien Antrean',
            medicalRecordNumber: 'RM-505',
            clinic: 'Poli Gigi',
            doctor: 'drg. Uji',
        },
    });
    assert.match(queueTicketHtml, /Pelayanan pendaftaran · Poli Gigi/);
    assert.match(queueTicketHtml, /Cetak tiket antrean kunjungan/);
    assert.match(queueTicketHtml, /Cetak tiket/);
    assert.match(queueTicketHtml, /clinical-sheet print-preview-paper[^>]*max-w-\[210mm\]/);
    assert.match(queueTicketHtml, /queue-ticket mx-auto w-full max-w-\[80mm\]/);
});

test('editing an old physical finding preserves hidden method and local complaint in compact mode', async () => {
    const { emptyBodyFinding } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const previous = { id: 'legacy-finding', method: 'Lainnya', methodDetail: 'Dermatoskopi', symptom: 'Gatal lokal', finding: 'Lesi lama' };
    let saved;
    const apply = await examinationWorkspaceHandler('applyFinding', {
        disabled: false, editingId: previous.id, compact: true,
        draft: { ...emptyBodyFinding, ...previous, finding: 'Lesi diperbarui' },
        mode: 'body', view: 'front', model: 'female', tab: 'interactive', createRecordedFinding,
        bodyMap: { findings: [previous] },
        onBodyMapChange: (value) => saved = value,
        legacySystem: null, setError() {}, resetDraft() {},
        confirmAction: (_message, action) => action(),
    });
    apply();
    assert.equal(saved.findings[0].finding, 'Lesi diperbarui');
    assert.equal(saved.findings[0].method, previous.method);
    assert.equal(saved.findings[0].methodDetail, previous.methodDetail);
    assert.equal(saved.findings[0].symptom, previous.symptom);
});

test('general anatomy offers distinct cardiovascular locations and location-specific signs', async () => {
    const { organLocations, detailedExamLocations, emptyBodyFinding, matchesExamLocation } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { generalFindingOptions } = await server.ssrLoadModule('/resources/js/lib/general-finding-options.ts');
    const { createRecordedFinding } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    assert.equal(organLocations.find((location) => location.id === 'heart')?.category, 'Kardiovaskular');
    assert.equal(organLocations.find((location) => location.id === 'vessels')?.label, 'Pembuluh darah');
    assert.equal(detailedExamLocations.find((location) => location.id === 'detail:peripheral-arteries')?.category, 'Kardiovaskular');
    assert.ok(generalFindingOptions('vessels', 'Kardiovaskular').includes('Nadi perifer melemah'));
    assert.ok(!generalFindingOptions('vessels', 'Kardiovaskular').includes('Murmur'));
    assert.ok(generalFindingOptions('heart', 'Kardiovaskular').includes('Murmur'));
    const result = createRecordedFinding({ ...emptyBodyFinding, locationId: 'detail:peripheral-arteries', category: 'Kardiovaskular', finding: 'Nadi perifer melemah (+)' }, 'body', 'front', 'male', 'vascular-1');
    assert.equal(result.finding?.locationId, 'detail:peripheral-arteries');
    assert.equal(result.finding?.category, 'Kardiovaskular');
    for (const category of ['Respiratologi', 'Kardiovaskular', 'Neurologi', 'Ophtalmologi', 'THT', 'Gastroenterologi', 'Endokrinologi', 'Bedah', 'Onkologi', 'Orthopedi', 'Dermatologi', 'Muskuloskeletal', 'Reproduksi', 'Urologi', 'Haematologi', 'Rheumatologi']) {
        assert.ok([...organLocations, ...detailedExamLocations].some((location) => matchesExamLocation(location, category)), `search should find a physical examination focus for ${category}`);
    }
});

test('every mapped organ and body region can become a recorded finding', async () => {
    const { organLocations, bodyLocations, detailedExamLocations, emptyBodyFinding, matchesExamLocation } = await server.ssrLoadModule('/resources/js/lib/body-examination.ts');
    const { createRecordedFinding, findingLocation } = await server.ssrLoadModule('/resources/js/lib/body-map.ts');
    const { generalFindingOptions } = await server.ssrLoadModule('/resources/js/lib/general-finding-options.ts');
    const locations = [
        ...organLocations.map(location => ({ location, mode: 'organs', view: 'front' })),
        ...['front', 'back'].flatMap(view => bodyLocations(view).map(location => ({ location, mode: 'body', view }))),
        ...detailedExamLocations.map(location => ({ location, mode: 'body', view: 'front' })),
    ];
    const ids = locations.map(({ location }) => location.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const { location, mode, view } of locations) {
        const { finding, error } = createRecordedFinding({ ...emptyBodyFinding, locationId: location.id, locationLabel: location.label, category: location.category, side: location.side ?? '', finding: 'Temuan yang benar-benar diperiksa' }, mode, view, 'female', `finding-${location.id}`);
        assert.equal(error, undefined, location.id);
        assert.equal(findingLocation(finding)?.label, location.label, location.id);
        assert.ok(generalFindingOptions(location.id, location.category).length > 0, location.id);
    }
    for (const query of ['wajah', 'sternum', 'sakrum', 'tiroid', 'esofagus', 'empedu', 'limpa', 'pleura', 'saraf perifer', 'organ reproduksi']) {
        assert.ok(locations.some(({ location }) => matchesExamLocation(location, query)), query);
    }
});

test('counseling scope renders real observation fields without prefilled normal findings', async () => {
    const { ExaminationScopeFields } = await server.ssrLoadModule('/resources/js/components/anatomy/examination-scope-fields.tsx');
    const html = renderToString(createElement(ExaminationScopeFields, { value: { mode: 'counseling' }, onChange() {} }));
    assert.match(html, /Kondisi yang teramati saat konsultasi/);
    assert.match(html, /Tujuan konsultasi dan pertimbangan klinis/);
    assert.doesNotMatch(html, /Catat tujuan konsultasi dan kondisi yang teramati selama sesi|Pemeriksaan fisik tidak dilakukan/);
    assert.doesNotMatch(html, /Tinjau tanda vital perawat jika tersedia/);
    assert.doesNotMatch(html, />Compos mentis<|>Dalam batas normal</);
    const edit = renderToString(createElement(ExaminationScopeFields, { prefix: 'addendum-', value: { mode: 'counseling', observation: 'Observasi tersimpan' }, onChange() {} }));
    assert.match(edit, /id="addendum-scope-observation"/);
    assert.match(edit, /Observasi tersimpan/);
});

test('general counseling document uses the same labels as its clinical form', async () => {
    const { ClinicalDocumentContent } = await server.ssrLoadModule('/resources/js/components/pasien/clinical-document-content.tsx');
    const html = renderToString(createElement(ClinicalDocumentContent, {
        visit: {
            clinicType: 'umum',
            examination: {
                integrityValid: true,
                encounterScopeMode: 'counseling',
                anamnesis: 'Meminta konsultasi pengelolaan stres',
                currentHistory: 'Kesulitan tidur selama satu minggu',
                physicalExamination: null,
                generalClinicalSummary: {
                    'Tujuan konsultasi dan pertimbangan klinis': 'Edukasi tanpa indikasi pemeriksaan fisik',
                    'Kondisi yang teramati saat konsultasi': 'Komunikasi terarah',
                },
                physicalSystems: {},
                diagnoses: [],
            },
        },
        section: 'catatan-medis',
    }));
    assert.match(html, /Tujuan konsultasi \/ keluhan utama/);
    assert.match(html, /Anamnesa/);
    assert.match(html, /Konsultasi nonfisik/);
    assert.doesNotMatch(html, /Riwayat penyakit sekarang|Observasi kondisi umum non-fisik/);
});

test('clinical treatment document prints readable code systems without catalog internals', async () => {
    const { ClinicalDocumentContent } = await server.ssrLoadModule('/resources/js/components/pasien/clinical-document-content.tsx');
    const html = renderToString(createElement(ClinicalDocumentContent, {
        visit: {
            clinicType: 'gigi', examination: { integrityValid: true },
            treatments: [{ id: 1, name: 'Restorasi sintetis', code: '23.2', codeSystem: 'icd9cm_procedure', codeRelease: '2026-dental-rme', quantity: 1, toothFdi: '46', surfaces: 'O', note: null }],
            procedureExecutions: [], supplyUsage: [],
        },
        section: 'tindakan',
    }));
    assert.match(html, /23\.2 · ICD-9-CM/);
    assert.doesNotMatch(html, /icd9cm_procedure|2026-dental-rme/);
});

test('clinical detail preserves dental doctor history and general diagnosis category with follow-up', async () => {
    const { ClinicalDocumentContent } = await server.ssrLoadModule('/resources/js/components/pasien/clinical-document-content.tsx');
    const { generalFollowUpLabel } = await server.ssrLoadModule('/resources/js/lib/clinical-follow-up.ts');
    assert.equal(generalFollowUpLabel('rujukan', '2026-12-25'), 'Rujukan');
    assert.equal(generalFollowUpLabel('pulang', '2026-12-25'), 'Kontrol / Lanjutan');
    const dental = renderToString(createElement(ClinicalDocumentContent, {
        visit: { clinicType: 'gigi', oralSoftTissueFindings: [], examination: {
            integrityValid: true, anamnesis: 'Keluhan gigi kanan', currentHistory: 'Nyeri sejak kemarin',
            pastHistory: 'Hipertensi', allergyHistory: 'Alergi penisilin', riwayat_obat: 'Amlodipin',
            kebiasaan_gigi: 'Merokok', physicalSystems: {}, diagnoses: [],
        } }, section: 'catatan-medis',
    }));
    for (const value of ['Nyeri sejak kemarin', 'Hipertensi', 'Alergi penisilin', 'Amlodipin', 'Merokok']) {
        assert.match(dental, new RegExp(value));
    }

    const general = renderToString(createElement(ClinicalDocumentContent, {
        visit: { clinicType: 'umum', examination: {
            integrityValid: true, anamnesis: 'Keluhan utama', physicalSystems: {},
            diagnoses: [{ code: 'N80.0', type: 'utama', name: 'Diagnosis uji', diseaseCategory: 'Reproduksi' }],
            generalClinicalSummary: { 'Status akhir': 'pulang' }, nextControl: null,
        } }, section: 'catatan-medis',
    }));
    assert.match(general, /Kategori penyakit:[\s\S]{0,30}Reproduksi/);
    assert.match(general, /Tindak lanjut/);
    assert.match(general, />Selesai</);
    assert.doesNotMatch(general, /Status akhir/);
});

test('general counseling summary shows consultation notes without suggesting a physical examination', async () => {
    const { GeneralExaminationSummary } = await server.ssrLoadModule('/resources/js/components/kunjungan/clinical-workflow-summary.tsx');
    const html = renderToString(createElement(GeneralExaminationSummary, {
        counseling: true,
        anamnesis: 'Konsultasi pengelolaan stres',
        counselingReason: 'Edukasi tanpa pemeriksaan fisik',
        counselingObservation: 'Komunikasi terarah',
        physicalExam: null,
        physicalSystems: {},
        hasUnsavedChanges: false,
        onReview() {},
    }));
    assert.match(html, /Ringkasan konsultasi/);
    assert.match(html, /Tujuan konsultasi \/ keluhan utama/);
    assert.match(html, /Kondisi yang teramati saat konsultasi/);
    assert.doesNotMatch(html, /Ringkasan pemeriksaan fisik|Belum ada temuan fisik tersimpan/);
});


test('general nonphysical mode hides anatomy and complaint location across examination and SOAP', async () => {
    const props = examinationProps('umum');
    props.visit.examination.clinicalAssessment = { encounter_scope: { mode: 'counseling', reason: 'Konseling', observation: 'Komunikasi terarah' } };
    props.visit.examination.localComplaint = 'Keluhan tersimpan';
    props.visit.examinationFormDefaults.localComplaint = 'Keluhan tersimpan';
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    const physical = examinationPanel(html, 'pemeriksaan');
    assert.match(physical, /<section hidden=""[^>]*aria-label="Temuan fisik dan diagram anatomi"/);
    assert.match(physical, /Komunikasi terarah/);
    assert.doesNotMatch(physical, /Pilih cakupan, periksa lokasi yang relevan|Tinjau tanda vital perawat jika tersedia/);
    assert.doesNotMatch(examinationPanel(html, 'anamnesis'), /id="keluhan-lokal"/);
    assert.match(examinationPanel(html, 'anamnesis'), /Tujuan konsultasi \/ keluhan utama|Riwayat keluhan \/ kebutuhan saat ini/);
    const diagnosis = examinationPanel(html, 'diagnosa');
    assert.doesNotMatch(diagnosis, /Usulan kode berdasarkan catatan/);
    assert.doesNotMatch(diagnosis, /Ringkasan pemeriksaan fisik|Pemeriksaan kesehatan umum dewasa/);
    props.initialTab = 'soap';
    const soap = examinationPanel(await renderPage('pelayanan/pemeriksaan/show', props), 'soap');
    assert.doesNotMatch(soap, /id="soap-local-complaint"|id="soap-physical"/);
    assert.match(soap, /id="soap-scope-observation"/);
    assert.match(soap, /Tujuan konsultasi \/ keluhan utama|Riwayat keluhan \/ kebutuhan saat ini/);
    const source = readFileSync('resources/js/pages/pelayanan/pemeriksaan/show.tsx', 'utf8');
    assert.doesNotMatch(source, /\(opsional\)/i);
});

test('doctor examination keeps patient navigation and action defaults clear in both clinics', async () => {
    for (const clinic of ['umum', 'gigi']) {
        const props = examinationProps(clinic);
        props.initialTab = 'tindakan';
        props.visit.recordUrl = '/pelayanan/pasien/1/rekam-medis';
        props.visit.serviceCode = clinic === 'umum' ? 'PU-UMUM' : 'PG-PERIKSA';
        const html = await renderPage('pelayanan/pemeriksaan/show', props);
        assert.ok(html.includes('Profil pasien'));
        assert.ok(html.includes('href="/pelayanan/pasien/1"'));
        assert.ok(html.includes('Riwayat RME'));
        assert.ok(html.includes('href="/pelayanan/pasien/1/rekam-medis"'));
        assert.doesNotMatch(html, /Cetak RME kunjungan/);
        if (clinic === 'umum') {
            assert.match(examinationPanel(html, 'tindakan'), /id="execution-role"/);
            assert.match(html, /aria-label="Tutup panduan layanan"/);
        }
        else {
            assert.match(html, /id="section-treatment-medication"/);
            assert.match(html, /id="dental-proc-role"/);
            assert.match(html, /Peta Gigi/);
        }
    }
    const unclaimed = await renderPage('pelayanan/pemeriksaan/show', examinationProps('umum', { canClaim: true }));
    assert.doesNotMatch(unclaimed, /href="\/pelayanan\/pasien\/1"/);
    assert.match(unclaimed, /Ambil kunjungan terlebih dahulu untuk membuka profil pasien/);
});


test('odontogram action sync keeps every target and never reapplies cleared prefill', async () => {
    const { syncProcedureTeeth, safeDentalFindings } = await server.ssrLoadModule('/resources/js/lib/dental-procedure-location.ts');
    const findings = [null, { toothFdi: '16', surface: 'M', findingCode: 'caries' }, { toothFdi: '64', surface: 'O', findingCode: 'caries' }];
    assert.deepEqual(syncProcedureTeeth(['16', '64', '23', '16'], {}, findings), { 16: ['M'], 64: ['O'], 23: [] });
    assert.deepEqual(syncProcedureTeeth(['16', '64'], { 16: [], 23: ['D'] }, findings), { 16: [], 64: ['O'] });
    assert.deepEqual(syncProcedureTeeth([], { 16: ['M'] }, findings), {});
    assert.deepEqual(safeDentalFindings(null), []);
    assert.deepEqual(safeDentalFindings(undefined), []);
    const props = examinationProps('gigi');
    props.visit.odontogram = null;
    const html = await renderPage('pelayanan/pemeriksaan/show', props);
    assert.match(html, /Tindakan medis/);
});

test('general examination offers published SOP procedures inside the clinical treatment catalog', async () => {
    const props = examinationProps('umum');
    props.initialTab = 'tindakan';
    props.publishedSopProcedures = [{ id: 17, code: '93.94', display: 'Terapi inhalasi', clinicName: 'Terapi inhalasi', release: 'ICD9CM_2010', sopReference: 'SOP-TERBIT-UJI', sopVersion: 'v1', sopMode: 'oral', sopModeLabel: 'Persetujuan lisan / tertulis' }];
    props.sopDraftCount = 2;
    const panel = examinationPanel(await renderPage('pelayanan/pemeriksaan/show', props), 'tindakan');
    assert.doesNotMatch(panel, /id="published-sop-procedure"|versi SOP masih draf dan belum berlaku/);
    assert.match(panel, /Sumber tindakan/);
    assert.match(panel, /id="tindakan_id"/);
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    assert.match(source, /clinicSopOnly\.map\(\(item\) => <option/);
    assert.match(source, /treatmentMode === 'clinic' \? treatmentForm\.data\.tindakan_id \|\| treatmentForm\.data\.terminology_id/);
});

test('clinical treatment selection links a matching SOP and accepts an SOP without a master entry', async () => {
    const ts = await import('typescript');
    const source = readFileSync(new URL('../resources/js/pages/pelayanan/pemeriksaan/show.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('show.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const component = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'GeneralExaminationDetail');
    const chooser = component.body.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'chooseClinicProcedure');
    const code = ts.transpileModule(chooser.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ESNext } }).outputText;
    const treatments = [{ id: 1, icd9Code: '93.94', canDelegateToNurse: true }];
    const publishedSopProcedures = [{ id: 17, code: '93.94' }, { id: 18, code: '93.96' }];
    const clinicSopOnly = publishedSopProcedures.filter(item => !treatments.some(master => master.icd9Code === item.code));
    const form = {
        data: { terminology_id: '', tindakan_id: '', nama_tindakan_manual: '', execution_role: 'dokter' },
        clearErrors() {},
        setData(update) { this.data = update(this.data); },
    };
    const choose = runInNewContext(`${code}; chooseClinicProcedure`, { treatments, publishedSopProcedures, clinicSopOnly, treatmentForm: form, setSelectedProcedure() {}, setProcedureQuery() {}, setProcedureResults() {} });
    choose('master:1');
    assert.equal(form.data.tindakan_id, '1');
    assert.equal(form.data.terminology_id, '17');
    choose('sop:18');
    assert.equal(form.data.tindakan_id, '');
    assert.equal(form.data.terminology_id, '18');
    choose('');
    assert.equal(form.data.terminology_id, '');
});


test('odontogram procedure events synchronize chips, editable per-tooth prefill and submitted payload', async () => {
    const ts = await import('typescript');
    const source = readFileSync(new URL('../resources/js/components/pemeriksaan/dental-quick-procedure.tsx', import.meta.url), 'utf8');
    const ast = ts.createSourceFile('procedure.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const component = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name.text === 'DentalQuickProcedure');
    const code = ts.transpileModule(component.getText(ast).replace(/^export /, ''), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext } }).outputText;
    const helpers = await server.ssrLoadModule('/resources/js/lib/dental-procedure-location.ts');
    const { toothSurfaceLabel } = await server.ssrLoadModule('/resources/js/components/odontogram/dental-surface-chart.tsx');
    let state = [], cursor = 0, payload;
    const form = { data: null, errors: {}, setData(key, value) { this.data = typeof key === 'function' ? key(this.data) : { ...this.data, [key]: value }; }, transform(fn) { this.transformer = fn; }, post() { payload = this.transformer(this.data); } };
    const scope = { ...helpers, toothSurfaceLabel, React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity).filter(Boolean) } }) }, useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value; }]; }, useEffect() {}, useMemo: fn => fn(), useForm(initial) { form.data ??= initial; return form; } };
    for (const node of ast.statements.filter(ts.isImportDeclaration)) for (const item of node.importClause?.namedBindings?.elements ?? []) if (!(item.name.text in scope)) scope[item.name.text] = item.name.text;
    const Component = runInNewContext(code + '; DentalQuickProcedure;', scope);
    const props = { selectedTeeth: ['16', '64'], findings: [{ toothFdi: '16', surface: 'M', findingCode: 'caries' }, { toothFdi: '64', surface: 'O', findingCode: 'caries' }], findingLabels: { caries: 'Karies' }, visitId: 1, editable: true, masterTreatments: [{ id: 1, name: 'Tambal', defaultDentalRegion: 'tooth' }], catalogProcedures: [], recordedProcedures: [] };
    const render = () => { cursor = 0; return Component(props); };
    const nodes = tree => tree && typeof tree === 'object' ? [tree, ...(tree.props?.children ?? []).flatMap(nodes)] : [];
    const find = predicate => { const value = nodes(render()).find(predicate); assert.ok(value); return value; };
    const button = label => find(node => node.type === 'Button' && node.props.children.join('').includes(label));
    find(node => node.type === 'SearchSelect').props.onChange('1');
    assert.deepEqual(JSON.parse(JSON.stringify(form.data.tooth_fdis)), ['16', '64']);
    assert.deepEqual(JSON.parse(JSON.stringify(form.data.tooth_surfaces)), { 16: ['M'], 64: ['O'] });
    button('Kosongkan permukaan 16').props.onClick();
    props.selectedTeeth = ['16', '64', '23'];
    button('Ambil elemen').props.onClick();
    assert.deepEqual(JSON.parse(JSON.stringify(form.data.tooth_surfaces)), { 16: [], 64: ['O'], 23: [] });
    find(node => node.props?.['aria-label'] === 'Gigi 23: Distal').props.onClick();
    find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.deepEqual(JSON.parse(JSON.stringify(payload.tooth_surfaces)), { 16: [], 64: ['O'], 23: ['D'] });
    assert.equal(payload.surfaces, null);
    assert.deepEqual(JSON.parse(JSON.stringify(payload.tooth_fdis)), ['16', '64', '23']);
    props.selectedTeeth = [];
    assert.equal(nodes(render()).some(node => node.type === 'Button' && node.props.children.join('').includes('Ambil elemen')), false);
    assert.deepEqual(JSON.parse(JSON.stringify(form.data.tooth_fdis)), ['16', '64', '23']);
    props.masterTreatments[0].name = 'Penambalan Tetap (Composite, GIC)';
    const keywords = find(node => node.props?.id === 'dental-proc-selected').props.options[0].keywords;
    assert.match(keywords, /tambalan/);
    assert.match(keywords, /komposit/);
});

test('visit time correction stays collapsed outside the registration form', async () => {
    const html = await renderPage('pelayanan/kunjungan/show', {
        visit: { ...visitDetail, arrivalTime: '09:00', arrivalDateTime: '14/12/2026 09:00', registeredAt: '14/12/2026 09:00' },
        backUrl: '/pendaftaran/kunjungan-per-poli',
        permissions: { editVisit: true, viewRme: false, processScreening: false },
        links: { edit: '/edit', patient: null, screening: null, medicalRecord: null, arrivalCorrection: '/arrival' },
    });
    assert.match(html, /<details[^>]*><summary/);
    assert.doesNotMatch(html, /<details[^>]*\sopen/);
    assert.match(html, /Sesuaikan waktu kedatangan jika diperlukan/);
    assert.match(html, /Alasan penyesuaian/);
    assert.match(html.replaceAll('<!-- -->', ''), /14\/12\/2026 09:00 WIB/);
});

test('dental estimated arrival is optional and general registration has no manual arrival input', async () => {
    const { VisitFields } = await server.ssrLoadModule('/resources/js/components/pendaftaran/visit-fields.tsx');
    const props = {
        clinics: [{ id: 1, name: 'Poli Gigi', type: 'gigi' }], today: '2026-12-14', doctorsUrl: '/doctors',
        values: { tanggal: '2026-12-14', poliklinik_id: '1', layanan_poli_id: '', dokter_id: '', catatan: '', estimated_arrival_time: '' },
        errors: {}, onChange: () => {},
    };
    const sameDay = renderToString(createElement(VisitFields, props));
    assert.doesNotMatch(sameDay, /estimated-arrival-time|Perkiraan jam kedatangan/);
    const dental = renderToString(createElement(VisitFields, { ...props, values: { ...props.values, tanggal: '2026-12-15' } }));
    const input = dental.match(/<input[^>]*id="estimated-arrival-time"[^>]*>/)?.[0];
    assert.ok(input);
    assert.match(dental, /Perkiraan jam kedatangan/);
    assert.doesNotMatch(dental, /Perkiraan jam kedatangan \(opsional\)/i);
    assert.match(dental, /class="[^"]*md:col-span-2[^"]*"[^>]*>[\s\S]{0,300}<label[^>]*for="estimated-arrival-time"/);
    assert.doesNotMatch(input, /required|aria-required="true"/);
    assert.match(dental, /Pelayanan tetap mengikuti antrean dan prioritas klinis/);
    const general = renderToString(createElement(VisitFields, { ...props, clinics: [{ id: 1, name: 'Poli Umum', type: 'umum' }] }));
    assert.doesNotMatch(general, /estimated-arrival-time|arrival-correction/);
});
