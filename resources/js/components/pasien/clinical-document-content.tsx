import { BodyAnnotationView } from '@/components/anatomy/body-annotation';
import { HumanBodyModel } from '@/components/anatomy/human-body-model';
import { DentalSurfaceChart, toothSurfaceLabel } from '@/components/odontogram/dental-surface-chart';
import { pharmacyNoteRows } from '@/components/pasien/pharmacy-record';
import { normalizeClinicalAnswer } from '@/lib/clinical-answer';
import { clinicalCodeSystemLabel } from '@/lib/clinical-code-display';
import { generalFollowUpLabel } from '@/lib/clinical-follow-up';
import { dentalDiagnosisDescription, dentalSurfaceLabel } from '@/lib/dental-diagnosis';
import { formatNumber } from '@/lib/format';
import { findingLocation, recordedAnnotationNote, type BodyMapData, type RecordedBodyFinding } from '@/lib/body-map';
import type { ClinicalSection, Visit } from '@/pages/pelayanan/pasien/rekam-medis';
import type { ReactNode } from 'react';

type Row = [string, string | number | null | undefined];

export function DocumentRows({ title, rows }: { title: string; rows: Row[] }) {
    const recorded = rows.filter(([, value]) => value != null && String(value).trim());
    if (!recorded.length) return null;
    return <table className="patient-document-table patient-document-rows"><colgroup><col className="w-[32%]" /><col /></colgroup>
        <thead><tr><th colSpan={2} scope="colgroup">{title}</th></tr></thead>
        <tbody>{recorded.map(([label, value], index) => <tr key={index} className={String(value).length > 1600 ? 'patient-document-long-row' : undefined}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody>
    </table>;
}

function DocumentTable({ title, columns, children }: { title: string; columns: string[]; children: ReactNode }) {
    return <section className="patient-document-section"><h2>{title}</h2><table className="patient-document-table"><thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>{children}</tbody></table></section>;
}

export function DocumentBodyMap({ data }: { data: BodyMapData }) {
    const groups = new Map<string, RecordedBodyFinding[]>();
    for (const finding of data.findings ?? []) {
        if (!findingLocation(finding) || finding.locationId.startsWith('detail:') || finding.entryMode === 'manual') continue;
        const key = `${finding.mode}-${finding.view}-${finding.model}`;
        groups.set(key, [...(groups.get(key) ?? []), finding]);
    }
    return <>
        {groups.size > 0 && <section className="patient-document-section"><h2>Peta temuan pemeriksaan fisik</h2><div className="patient-document-body-maps">{[...groups].map(([key, findings]) => {
            const first = findings[0];
            return <figure key={key}><HumanBodyModel mode={first.mode} view={first.view} model={first.model} highlightedIds={findings.map(item => item.locationId)} selectedId="" disabled onSelect={() => undefined} /><figcaption>{first.mode === 'organs' ? 'Peta organ' : 'Peta tubuh'} · {first.model === 'female' ? 'Perempuan' : 'Laki-laki'} · {first.view === 'front' ? 'Tampak depan' : 'Tampak belakang'}. Kanan dan kiri mengikuti sisi pasien.</figcaption></figure>;
        })}</div></section>}
        {!!data.annotation?.strokes?.length && <figure className="patient-document-annotation"><BodyAnnotationView value={{ strokes: data.annotation.strokes, note: '' }} /><figcaption>Gambar dan anotasi pemeriksaan fisik</figcaption></figure>}
        {!!data.findings?.length && <DocumentTable title="Rincian temuan pemeriksaan fisik" columns={['Lokasi / pemeriksaan', 'Temuan dan keterangan']}>{data.findings.map(item => <tr key={item.id}><td>{findingLocation(item)?.label ?? item.locationLabel ?? 'Pemeriksaan fisik'}{item.side && <p>{item.side}</p>}{item.detail && <p>{item.detail}</p>}{item.method && <p>{item.method}{item.methodDetail && `: ${item.methodDetail}`}</p>}{item.pain != null && <p>Nyeri {item.pain}/10</p>}</td><td>{item.finding}{item.symptom && <p>Keluhan lokal: {item.symptom}</p>}{item.annotationNote && <p>Catatan gambar: {item.annotationNote}</p>}</td></tr>)}</DocumentTable>}
        <DocumentRows title="Catatan gambar pemeriksaan" rows={[["Keterangan anotasi", recordedAnnotationNote(data)]]} />
    </>;
}

export function ClinicalDocumentContent({ visit, section, findingLabels }: { visit: Visit; section: ClinicalSection; findingLabels?: Record<string, string> }) {
    const exam = visit.examination;
    const counseling = visit.clinicType === 'umum' && exam?.encounterScopeMode === 'counseling';
    if (exam?.integrityValid === false) return <p role="alert" className="patient-document-notice">Integritas catatan belum valid. Isi catatan tidak ditampilkan sampai sumber rekam medis diverifikasi.</p>;
    const summary = Object.entries(exam?.generalClinicalSummary ?? {}).flatMap(([label, value]): Row[] => {
        const answer = normalizeClinicalAnswer(value);
        return answer ? [[label, answer]] : [];
    });
    return <>
        {section === 'catatan-medis' && (exam ? <>
            <DocumentRows title={visit.clinicType === 'gigi' ? 'S · Subjektif (Anamnesis dokter)' : 'Anamnesis dan riwayat kesehatan'} rows={visit.clinicType === 'gigi' ? [
                ['Subjektif (S)', exam.anamnesis],
                ['Anamnesa', exam.currentHistory], ['Riwayat penyakit dahulu', exam.pastHistory],
                ['Riwayat alergi', exam.allergyHistory], ['Obat yang sedang digunakan', exam.riwayat_obat],
                ['Riwayat perawatan gigi', exam.riwayat_perawatan_gigi], ['Kebiasaan terkait gigi dan mulut', exam.kebiasaan_gigi],
            ] : [
                [counseling ? 'Tujuan konsultasi / keluhan utama' : 'Keluhan utama', exam.anamnesis], ['Anamnesa', exam.currentHistory], ['Keluhan lokal', exam.localComplaint],
                ['Riwayat penyakit dahulu', exam.pastHistory], ['Riwayat keluarga', exam.familyHistory], ['Riwayat alergi', exam.allergyHistory],
                ['Obat yang sedang digunakan', exam.riwayat_obat], ['Riwayat perawatan gigi di luar klinik.', exam.riwayat_perawatan_gigi], ['Kebiasaan terkait gigi dan mulut', exam.kebiasaan_gigi],
                ...summary.filter(([label]) => label === 'Riwayat sosial'),
            ]} />
            <DocumentRows title={visit.clinicType === 'gigi' ? 'Pemeriksaan gigi dan mulut' : counseling ? 'Konsultasi nonfisik' : 'Pemeriksaan fisik'} rows={[
                [visit.clinicType === 'gigi' ? 'Objektif (O)' : 'Ringkasan pemeriksaan', exam.physicalExamination],
                ...(visit.clinicType === 'gigi' ? [
                    ['Ringkasan odontogram', exam.odontogramSummary],
                ] as Row[] : [
                    ...summary.filter(([label]) => !label.startsWith('Penunjang - ') && !['Riwayat sosial', 'Kondisi akhir', 'Status akhir'].includes(label)),
                    ...Object.entries(exam.physicalSystems ?? {}),
                ]),
            ]} />
            {visit.clinicType === 'umum' && exam.bodyMap && <DocumentBodyMap data={exam.bodyMap} />}
            <DocumentTable title="Diagnosis" columns={['Kode / jenis', 'Diagnosis dan keterangan']}>
                {exam.diagnoses?.length ? exam.diagnoses.map((diagnosis, index) => <tr key={index}><td>{diagnosis.code ?? 'Manual'}<br />{diagnosis.type}</td><td>{diagnosis.name}{diagnosis.diseaseCategory && <p>Kategori penyakit: {diagnosis.diseaseCategory}</p>}{diagnosis.locationLabel ? <p>{diagnosis.locationLabel}</p> : diagnosis.toothFdi && <p>Gigi {diagnosis.toothFdi} · {dentalSurfaceLabel(diagnosis.surfaces ?? []) || 'Tanpa permukaan spesifik'}</p>}{dentalDiagnosisDescription(diagnosis) && <p>{dentalDiagnosisDescription(diagnosis)}</p>}</td></tr>) : <tr><td colSpan={2}>Tidak ada diagnosis yang tercatat.</td></tr>}
            </DocumentTable>
            {visit.clinicType === 'gigi' && <DocumentRows title="A · Asesmen" rows={[
                ['Asesmen (A)', exam.differentialDiagnosis],
            ]} />}
            <DocumentRows title="Rencana, edukasi dan tindak lanjut" rows={[
                ...(visit.clinicType !== 'gigi' ? [['Diagnosis banding', exam.differentialDiagnosis]] as Row[] : []),
                ['Terapi nonfarmakologis', exam.nonPharmacological], ['Edukasi / anjuran', exam.education],
                [visit.clinicType === 'gigi' ? 'Rencana dokter (P)' : 'Catatan dokter', exam.notes],
                ...(visit.clinicType === 'gigi' ? [
                    ['Tindak lanjut', ({ selesai: 'Selesai', kontrol: 'Kontrol / Lanjutan', rujuk_foto: 'Rujuk foto' } as Record<string, string>)[String(exam.dentalFollowUp)] ?? exam.dentalFollowUp],
                    [exam.dentalFollowUp === 'rujuk_foto' ? 'Jenis foto & catatan rujukan' : 'Rencana perawatan lanjutan', exam.dentalFollowUpNotes],
                    ['Tanggal kontrol / lanjutan', exam.nextControl],
                ] as Row[] : ([['Tindak lanjut', generalFollowUpLabel(exam.generalClinicalSummary?.['Status akhir'], exam.nextControl)], ['Tanggal kontrol / lanjutan', exam.nextControl], ['Kondisi akhir', exam.generalClinicalSummary?.['Kondisi akhir']]] as Row[])),
                ...(exam.dentalEscalation ? [['Keputusan eskalasi DPJP', ({ deferred: 'Tindakan ditunda', stabilized: 'Penanganan awal sesuai kemampuan klinik', referred: 'Koordinasi penilaian lanjutan atau rujukan', reassessed: 'Dinilai ulang dan dapat melanjutkan' } as Record<string, string>)[exam.dentalEscalation.dental_escalation_decision]], ['Temuan dan tindak lanjut eskalasi', exam.dentalEscalation.dental_escalation_note]] as Row[] : []),
            ]} />
            {visit.clinicType === 'gigi' && <DocumentTable title="Temuan gusi & mukosa oral" columns={['Jenis temuan', 'Lokasi/area', 'Catatan singkat']}>
                {(visit.oralSoftTissueFindings ?? []).length ? (visit.oralSoftTissueFindings ?? []).map((finding, index) => <tr key={`${finding.findingCode}-${index}`}><td>{finding.findingLabel}</td><td>{finding.location || '—'}</td><td>{finding.notes ?? 'Tidak ada catatan tambahan'}</td></tr>) : <tr><td colSpan={3}>Belum ada temuan jaringan lunak yang tercatat. Kondisi kosong tidak menyatakan jaringan telah dinilai normal.</td></tr>}
            </DocumentTable>}
        </> : <p className="patient-document-notice">Belum ada catatan pemeriksaan dokter.</p>)}

        {section === 'obat' && <>
            <section className="patient-document-section"><h2>Resep dokter</h2>
                {visit.prescriptions.length ? <ol className="patient-document-prescriptions">{visit.prescriptions.map(item => <li key={item.id}>
                    <div className="flex justify-between gap-4"><strong><span className="patient-document-rx">R/</span> {item.name}</strong><span className="shrink-0">{formatNumber(Number(item.quantity))} {item.unit}</span></div>
                    <p className="mt-2 pl-8 whitespace-pre-wrap">S. {item.instructions || 'Aturan pakai belum tercatat'}</p>
                    {item.note && <p className="pl-8 whitespace-pre-wrap">Catatan: {item.note}</p>}
                    {item.allergyOverrideReason && <p className="pl-8 whitespace-pre-wrap">Pertimbangan alergi: {item.allergyOverrideReason}</p>}
                    <p className="mt-1 pl-8 text-xs">{item.external ? 'Resep luar' : 'Resep klinik'}</p>
                </li>)}</ol> : <p>Tidak ada obat yang diresepkan pada catatan ini.</p>}
            </section>
            {visit.pharmacy ? <>
                <DocumentTable title="Realisasi penyiapan dan penyerahan obat" columns={['Obat', 'Jumlah aktual', 'Aturan pakai dan catatan']}>
                    {visit.pharmacy.items.length ? visit.pharmacy.items.map(item => <tr key={item.id}><td>{item.name}</td><td>{formatNumber(Number(item.quantity))} {item.unit}</td><td>{item.instructions}{item.daysSupply != null && <p>Persediaan {item.daysSupply} hari</p>}{item.notes && <p>{item.notes}</p>}</td></tr>) : <tr><td colSpan={3}>Belum ada obat yang disiapkan.</td></tr>}
                </DocumentTable>
                <DocumentRows title="Catatan pelayanan farmasi" rows={[
                    ['Status', visit.pharmacy.status === 'selesai' ? 'Sudah diserahkan' : 'Dalam proses farmasi'], ['Disiapkan', visit.pharmacy.preparedAt], ['Waktu penyerahan', visit.pharmacy.dispensedAt ?? 'Belum diserahkan'],
                    ['Apoteker penyerah', visit.pharmacy.pharmacist ?? 'Belum dicatat'], ['Penerima obat', visit.pharmacy.recipient], ['Hubungan dengan pasien', ['pasien', 'patient'].includes(visit.pharmacy.relationship ?? '') ? 'Pasien sendiri' : visit.pharmacy.relationship],
                    ['Verifikasi penerima', visit.pharmacy.recipientVerified ? 'Terverifikasi' : 'Belum dikonfirmasi'], ['Konseling obat', visit.pharmacy.counselingCompleted ? 'Sudah diberikan' : 'Belum dikonfirmasi'],
                    ...pharmacyNoteRows(visit.pharmacy),
                ]} />
            </> : <p className="patient-document-notice">Belum ada pencatatan penyerahan obat.</p>}
            {!!visit.externalPrescriptions?.length && <DocumentTable title="Obat yang ditebus di luar klinik" columns={['Obat', 'Alasan', 'Pencatat']}>{visit.externalPrescriptions.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.reason}</td><td>{item.recordedBy ?? 'Belum dicatat'}</td></tr>)}</DocumentTable>}
        </>}

        {section === 'tindakan' && <>
            <DocumentTable title="Rencana tindakan medis" columns={['Tindakan / kode', 'Jumlah / lokasi', 'Catatan']}>
                {visit.treatments.length ? visit.treatments.map(item => <tr key={item.id}><td>{item.name}<p className="text-xs">{item.code ? `${item.code} · ${clinicalCodeSystemLabel(item.codeSystem) ?? 'ICD-9-CM'}` : 'Tanpa kode ICD-9-CM'}</p></td><td>{item.quantity} kali{item.locationLabel ? <p>{item.locationLabel}</p> : item.toothFdi && <p>Gigi {item.toothFdi}{item.surfaces && ` · ${item.surfaces}`}</p>}</td><td>{item.note ?? 'Tidak ada catatan tambahan'}</td></tr>) : <tr><td colSpan={3}>Tidak ada rencana tindakan yang tercatat.</td></tr>}
            </DocumentTable>
            <DocumentTable title="Pelaksanaan tindakan" columns={['Tindakan / pelaksana', 'Status / waktu', 'Hasil pelaksanaan']}>
                {visit.procedureExecutions.length ? visit.procedureExecutions.map(item => <tr key={item.id}><td>{item.name}<p>{item.performedBy ?? 'Pelaksana belum dicatat'} · {item.role === 'perawat' ? 'Perawat' : 'Dokter'}</p></td><td>{item.status === 'completed' ? 'Dilaksanakan' : item.status === 'pending' ? 'Menunggu pelaksanaan' : 'Catatan lama'}<p>{item.performedAt}</p></td><td>{item.result ?? 'Hasil belum dicatat'}</td></tr>) : <tr><td colSpan={3}>Belum ada pencatatan pelaksanaan tindakan.</td></tr>}
            </DocumentTable>
            {!!visit.supplyUsage?.length && <DocumentTable title="Bahan medis yang digunakan" columns={['Bahan', 'Jumlah']}>{visit.supplyUsage.map((item, index) => <tr key={index}><td>{item.name}</td><td>{formatNumber(item.quantity)} {item.unit}</td></tr>)}</DocumentTable>}
        </>}

        {section === 'odontogram' && <>
            <DocumentRows title="Ringkasan odontogram" rows={[["Ringkasan", exam?.odontogramSummary]]} />
            <section className="patient-document-section patient-document-chart"><h2>Peta gigi FDI</h2>
                <DentalSurfaceChart findings={visit.odontogram} findingLabels={findingLabels ?? {}} selectedTooth="" disabled printView onSelect={() => undefined} />
            </section>
            <DocumentTable title="Temuan per gigi" columns={['Gigi / permukaan', 'Temuan', 'Rincian dan catatan']}>
                {visit.odontogram.length ? visit.odontogram.map((item, index) => <tr key={index}><td>{item.toothFdi} · {toothSurfaceLabel(item.toothFdi, item.surface)}</td><td>{findingLabels?.[item.findingCode] ?? item.findingCode}</td><td>{[item.detailSummary, item.notes].filter(Boolean).join('\n') || 'Tidak ada catatan tambahan'}</td></tr>) : <tr><td colSpan={3}>Tidak ada temuan per gigi yang terdokumentasi. Hal ini tidak menyatakan seluruh gigi telah diperiksa.</td></tr>}
            </DocumentTable>
        </>}

        {section === 'jaringan-lunak' && <DocumentTable title="Temuan gusi & mukosa oral" columns={['Jenis temuan', 'Lokasi/area', 'Catatan singkat']}>
            {(visit.oralSoftTissueFindings ?? []).length ? (visit.oralSoftTissueFindings ?? []).map((finding, index) => <tr key={`${finding.findingCode}-${index}`}><td>{finding.findingLabel}</td><td>{finding.location || '—'}</td><td>{finding.notes ?? 'Tidak ada catatan tambahan'}</td></tr>) : <tr><td colSpan={3}>Belum ada temuan jaringan lunak yang tercatat. Kondisi kosong tidak menyatakan jaringan telah dinilai normal.</td></tr>}
        </DocumentTable>}

        {section === 'penunjang' && <>
            {summary.some(([label]) => label.startsWith('Penunjang - ')) ? <DocumentRows title="Hasil pemeriksaan penunjang" rows={summary.filter(([label]) => label.startsWith('Penunjang - ')).map(([label, value]) => [label.replace(/^Penunjang - /, ''), value])} /> : <p className="patient-document-notice">Belum ada hasil pemeriksaan penunjang yang dicatat oleh dokter.</p>}
            {!!visit.attachments?.length && <DocumentTable title="Daftar lampiran klinis" columns={['Berkas', 'Keterangan']}>{visit.attachments.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.note ?? 'Tidak ada keterangan tambahan'}</td></tr>)}</DocumentTable>}
        </>}
        {['odontogram', 'catatan-medis'].includes(section) && exam?.dentalScope?.dental_scope && <DocumentRows title="Lingkup pemeriksaan gigi" rows={[
            ['Alasan pembatasan', exam.dentalScope.dental_scope_reason], ['Fokus dan temuan', exam.dentalScope.dental_focus], ['Rencana tindak lanjut', exam.dentalScope.dental_follow_up_plan], ['Odontogram awal', exam.dentalScope.dental_prior_chart],
        ]} />}
    </>;
}
