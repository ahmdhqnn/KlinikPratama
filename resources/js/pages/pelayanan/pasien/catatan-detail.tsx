import { ClinicalDocumentHeader, type ClinicProfile } from '@/components/clinical-document-header';
import { ClinicalDocumentFooter } from '@/components/clinical-document-footer';
import { DocumentPreviewModal, DocumentUploadModal, type DocumentPermissions, type PatientDocumentItem } from '@/components/pasien/document-uploader-modal';
import { ActionButton } from '@/components/ui/action-button';
import { ClinicalDocumentContent, DocumentBodyMap, DocumentRows } from '@/components/pasien/clinical-document-content';
import { toothSurfaceLabel } from '@/components/odontogram/dental-surface-chart';
import { VisitAttachments } from '@/components/kunjungan/visit-attachments';
import { Button } from '@/components/ui/button';
import { Empty } from '@/components/ui/empty';
import { PageHeaderWithActions } from '@/components/ui/page-header';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from '@/components/ui/table';
import { printWithFonts } from '@/lib/print-typography';
import { type ClinicalSection, type Patient, type Visit } from './rekam-medis';
import { Head, Link } from '@inertiajs/react';
import { FilePlus2, Printer } from 'lucide-react';
import { useState } from 'react';

interface Props {
    patient: Patient; visit: Visit; section: ClinicalSection; clinicProfile: ClinicProfile;
    backUrl: string; recordUrl: string; documentsUrl: string; odontogramFindingLabels?: Record<string, string>;
    externalDocuments?: PatientDocumentItem[]; documentPermissions?: DocumentPermissions | null;
    cancelledEntries?: Array<{ id: number; name: string; reason: string | null; at: string | null; actor: string | null }>;
    sectionHistory?: Array<{ version: number; kind: string; reason: string | null; at: string | null; actor: string | null; entries: Array<{ title: string; text: string }> }>;
}

const titles: Record<ClinicalSection, string> = {
    'catatan-medis': 'Catatan pemeriksaan dokter', odontogram: 'Odontogram', 'jaringan-lunak': 'Temuan gusi & mukosa oral',
    penunjang: 'Hasil penunjang dan lampiran', tindakan: 'Rencana dan pelaksanaan tindakan', obat: 'Resep dan penyerahan obat',
};

export default function PatientClinicalDetail({ patient, visit, section, clinicProfile, backUrl, recordUrl, documentsUrl, odontogramFindingLabels, externalDocuments = [], documentPermissions, cancelledEntries = [], sectionHistory = [] }: Props) {
    const [preview, setPreview] = useState<PatientDocumentItem | null>(null);
    const [uploadOpen, setUploadOpen] = useState(false);
    const title = titles[section];
    const verified = visit.examination?.integrityValid === true;
    return <>
        <Head title={`${title} · ${patient.name}`} />
        <div className="min-w-0 space-y-6 print:space-y-0">
            <div className="print:hidden"><PageHeaderWithActions eyebrow="Profil pasien" title={title} description={`${patient.name} · No. RM ${patient.medicalRecordNumber}`} actions={<>
                <Button asChild size="sm" variant="secondary"><Link href={backUrl}>Kembali ke daftar {section === 'obat' ? 'resep' : section === 'catatan-medis' ? 'catatan medis' : section}</Link></Button>
                <Button asChild size="sm" variant="secondary"><Link href={recordUrl}>Rekam medis lengkap</Link></Button>
                <Button disabled={!verified} onClick={() => void printWithFonts()} size="sm" title={!verified ? 'Cetak tersedia setelah pemeriksaan final dan terverifikasi.' : `Cetak ${title.toLowerCase()}`}><Printer className="size-4" />Cetak dokumen</Button>
            </>} /></div>
            <article className="clinical-sheet patient-clinical-document print-preview-paper mx-auto w-full max-w-[210mm] p-6 sm:p-10 print:max-w-none print:p-0">
                <ClinicalDocumentHeader clinic={clinicProfile} />
                <header className="patient-document-title"><h1>{title}</h1><p>Kunjungan {visit.number} · {visit.date ?? 'Tanggal belum dicatat'}</p></header>
                {!verified && <p className="patient-document-notice" role="status">{visit.examination?.integrityValid === false ? 'INTEGRITAS CATATAN PERLU DIVERIFIKASI' : 'DRAF — PEMERIKSAAN BELUM FINAL'}</p>}
                <DocumentRows title="Identitas pasien dan pelayanan" rows={[
                    ['Nama pasien', patient.name], ['Nomor rekam medis', patient.medicalRecordNumber],
                    ['Tanggal lahir / umur', [patient.birthDate, patient.age != null ? `${patient.age} tahun` : null].filter(Boolean).join(' / ') || 'Belum tercatat'],
                    ['Jenis kelamin', patient.gender === 'L' ? 'Laki-laki' : patient.gender === 'P' ? 'Perempuan' : 'Belum tercatat'],
                    ['Alamat', patient.address || 'Belum tercatat'], ['Poliklinik / layanan', `${visit.clinic} · ${visit.serviceName ?? 'Belum dicatat'}`],
                    ['Dokter pemeriksa', visit.doctor], ['SIP dokter', visit.doctorSip],
                    ...(section === 'obat' ? [['Riwayat alergi pasien', patient.allergies || 'Tidak ada riwayat alergi tercatat pada profil pasien']] as [string, string][] : []),
                ]} />
                <ClinicalDocumentContent section={section} visit={visit} findingLabels={odontogramFindingLabels} />
                {section === 'penunjang' && externalDocuments.length > 0 && <DocumentRows title="Register dokumen pendukung kunjungan" rows={externalDocuments.map(doc => [doc.title, [doc.categoryLabel, doc.documentDate, doc.issuerFacility].filter(Boolean).join(' · ')])} />}
                {section === 'penunjang' && externalDocuments.length >= 50 && <p className="text-xs">Register memuat 50 dokumen terbaru. Arsip lengkap tersedia pada menu Dokumen pasien.</p>}
                {verified && <section className="patient-document-authentication"><p>Dokter pemeriksa,</p>{visit.examination?.signatureDataUrl && <img alt={`Tanda tangan ${visit.examination.signedBy ?? visit.doctor}`} src={visit.examination.signatureDataUrl} />}<strong>{visit.examination?.signedBy ?? visit.doctor}</strong><p>NIP: {visit.doctorNip || '—'}</p>{visit.doctorSip && <p>SIP: {visit.doctorSip}</p>}{visit.doctorStr && <p>STR: {visit.doctorStr}</p>}<p className="mt-2 text-xs">Pemeriksaan difinalisasi {visit.examination?.signedAt}.</p></section>}
                <ClinicalDocumentFooter reference={`${visit.number} · No. RM ${patient.medicalRecordNumber}`} description={section === 'obat' ? 'Pengesahan dokter berlaku untuk resep. Realisasi penyerahan dan konseling mengikuti catatan pelayanan farmasi.' : section === 'tindakan' ? 'Pengesahan dokter berlaku untuk rencana pemeriksaan. Pelaksanaan tindakan mengikuti waktu dan petugas yang tercatat.' : 'Dokumen memuat data yang tercatat pada pelayanan ini.'} />
            </article>
            <div className="mx-auto w-full max-w-[210mm] space-y-4 print:hidden">
                {section === 'catatan-medis' && verified && !!visit.examination?.versions?.length && <details className="rounded-xl border border-neutral-200 bg-surface p-4">
                    <summary className="cursor-pointer text-sm font-semibold">Riwayat versi pemeriksaan ({visit.examination.versions.length})</summary>
                    <div className="mt-4 space-y-4">{visit.examination.versions.map((version) => <section key={version.version} className="space-y-3 border-t border-neutral-200 pt-3">
                        <h3 className="text-sm font-semibold">Versi {version.version} · {version.kind === 'addendum' ? 'Addendum' : 'Final'}</h3>
                        <p className="text-xs text-neutral-500">{version.recordedAt} · {version.actor}</p>
                        <DocumentRows title={visit.clinicType === 'gigi' ? 'Catatan SOAP pada versi ini' : 'Catatan pada versi ini'} rows={visit.clinicType === 'gigi' ? [
                            ['Alasan koreksi', version.reason], ['Subjektif (S)', version.anamnesis], ['Objektif (O)', version.physicalExamination],
                            ['Ringkasan odontogram', version.odontogramSummary], ['Asesmen (A)', version.differentialDiagnosis], ['Rencana (P)', version.notes],
                            ['Terapi nonfarmakologis', version.nonPharmacological], ['Edukasi pasien', version.education],
                            ['Tindak lanjut', ({ selesai: 'Selesai', kontrol: 'Kontrol / Lanjutan', rujuk_foto: 'Rujuk foto' } as Record<string, string>)[String(version.dentalFollowUp)] ?? version.dentalFollowUp],
                            [version.dentalFollowUp === 'rujuk_foto' ? 'Jenis foto & catatan rujukan' : 'Rencana perawatan lanjutan', version.dentalFollowUpNotes],
                            ['Tanggal kontrol / lanjutan', version.nextControl],
                            ...Object.entries(version.generalClinicalSummary ?? {}).filter(([label]) => !['Kondisi akhir', 'Status akhir'].includes(label) && !label.endsWith('ulang dokter')),
                        ] : [
                            ['Alasan koreksi', version.reason], [version.encounterScopeMode === 'counseling' ? 'Tujuan konsultasi / keluhan utama' : 'Anamnesis', version.anamnesis], ['Keluhan lokal', version.localComplaint],
                            ['Anamnesa', version.currentHistory], ['Riwayat penyakit dahulu', version.pastHistory], ['Riwayat keluarga', version.familyHistory],
                            ['Riwayat alergi', version.allergyHistory], ['Pemeriksaan fisik', version.physicalExamination], ['Pemeriksaan ekstraoral', version.extraoralExamination],
                            ...Object.entries(version.generalClinicalSummary ?? {}), ...Object.entries(version.physicalSystems ?? {}),
                            ['Diagnosis banding', version.differentialDiagnosis], ['Terapi nonfarmakologis', version.nonPharmacological], ['Edukasi', version.education],
                        ]} />
                        {visit.clinicType === 'gigi' && !!version.odontogram?.length && <section className="space-y-2 rounded-xl border border-neutral-200 p-3">
                            <h4 className="text-sm font-semibold">Temuan odontogram versi ini</h4>
                            {version.odontogram.map((finding) => <div className="rounded-lg bg-neutral-50 p-3 text-sm" key={`${finding.toothFdi}-${finding.surface}`}>
                                <p className="font-medium">Gigi {finding.toothFdi} · {toothSurfaceLabel(finding.toothFdi, finding.surface)}</p>
                                <p className="mt-1">{odontogramFindingLabels?.[finding.findingCode] ?? finding.findingCode}{finding.detailSummary ? ` · ${finding.detailSummary}` : ''}</p>
                                {finding.notes && <p className="mt-1 whitespace-pre-wrap text-neutral-600">{finding.notes}</p>}
                            </div>)}
                        </section>}
                        {visit.clinicType === 'umum' && version.bodyMap && <DocumentBodyMap data={version.bodyMap} />}
                    </section>)}</div>
                </details>}
                {section !== 'catatan-medis' && sectionHistory.length > 0 && <details className="rounded-xl border border-neutral-200 p-4 print:hidden"><summary className="cursor-pointer text-sm font-semibold">Riwayat versi {title.toLowerCase()} ({sectionHistory.length})</summary><div className="mt-4 space-y-4">{sectionHistory.map((version) => <section className="space-y-2 border-t border-neutral-100 pt-3" key={version.version}><h4 className="text-sm font-medium">Versi {version.version} · {version.kind === 'addendum' ? 'Addendum' : 'Final'}</h4><p className="text-xs text-neutral-500">{version.at} · {version.actor ?? 'Dokter'}</p>{version.reason && <p className="whitespace-pre-wrap text-sm">Alasan: {version.reason}</p>}{version.entries.length ? version.entries.map((entry, index) => <div className="rounded-lg bg-neutral-50 p-3 text-sm" key={index}><p className="font-medium">{entry.title}</p><p className="mt-1 whitespace-pre-wrap">{entry.text}</p></div>) : <p className="text-sm text-neutral-500">Tidak ada catatan pada versi ini.</p>}</section>)}</div></details>}
                {cancelledEntries.length > 0 && <details className="rounded-xl border border-neutral-200 p-4 print:hidden"><summary className="cursor-pointer text-sm font-semibold">Entri dibatalkan ({cancelledEntries.length})</summary><div className="mt-4 space-y-3">{cancelledEntries.map((item) => <div className="rounded-lg bg-neutral-50 p-3 text-sm" key={item.id}><p className="font-medium">{item.name}</p><p className="mt-1 whitespace-pre-wrap">Alasan: {item.reason ?? 'Belum dicatat'}</p><p className="mt-1 text-xs text-neutral-500">{item.at} · {item.actor ?? 'Petugas belum dicatat'}</p></div>)}</div></details>}
                {section === 'penunjang' && !!(visit.attachments?.length || visit.attachmentArchive?.length) && <section className="space-y-3 rounded-xl border border-neutral-200 bg-surface p-4"><h3 className="text-sm font-semibold">Buka lampiran klinis dan arsipnya</h3><VisitAttachments attachments={visit.attachments} archive={visit.attachmentArchive} /></section>}
            </div>
            {section === 'penunjang' && <section className="space-y-3 rounded-xl border border-neutral-200 bg-surface p-5 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">Dokumen pendukung kunjungan</h3><div className="flex flex-wrap gap-2"><Button asChild size="sm" variant="secondary"><Link href={documentsUrl}>Semua dokumen pasien</Link></Button>{documentPermissions?.canUpload && <Button size="sm" onClick={() => setUploadOpen(true)}><FilePlus2 className="size-4" />Tambah dokumen pendukung</Button>}</div></div>
                <TableScroll><Table><TableHeader><TableRow><TableHead>Dokumen</TableHead><TableHead>Kategori</TableHead><TableHead>Tanggal & penerbit</TableHead><TableHead className="text-center">Aksi</TableHead></TableRow></TableHeader><TableBody>{externalDocuments.length ? externalDocuments.map((doc) => <TableRow key={doc.id}><TableCell>{doc.title}</TableCell><TableCell>{doc.categoryLabel}</TableCell><TableCell>{doc.documentDate ?? 'Belum dicatat'}<p className="text-xs text-neutral-500">{doc.issuerFacility}</p></TableCell><TableCell><div className="flex justify-center gap-2">{doc.canPreview && doc.previewUrl && <ActionButton action="detail" label={`Lihat ${doc.title}`} onClick={() => setPreview(doc)} />}{doc.canDownload && doc.downloadUrl && <ActionButton action="download" label={`Unduh ${doc.title}`} asChild><a href={doc.downloadUrl} /></ActionButton>}</div></TableCell></TableRow>) : <TableRow><TableCell colSpan={4}><Empty size="compact" title="Belum ada dokumen pendukung yang ditautkan ke kunjungan ini." /></TableCell></TableRow>}</TableBody></Table></TableScroll>
                {externalDocuments.length >= 50 && <p className="text-xs text-neutral-500">Menampilkan 50 dokumen terbaru. Buka Semua dokumen pasien untuk arsip lengkap.</p>}
            </section>}
        </div>
        <DocumentPreviewModal document={preview} onOpenChange={(open) => { if (!open) setPreview(null); }} />
        {section === 'penunjang' && documentPermissions?.canUpload && <DocumentUploadModal permissions={documentPermissions} open={uploadOpen} onOpenChange={setUploadOpen} defaultCategory="hasil_lab" defaultVisitId={visit.id} />}
    </>;
}
