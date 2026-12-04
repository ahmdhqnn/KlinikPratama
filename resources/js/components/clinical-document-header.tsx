import { clinicBrand } from '@/components/clinic-brand';

export interface ClinicProfile {
    name?: string;
    license?: string | null;
    facilityCode?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    logoUrl?: string | null;
}

export function ClinicalDocumentHeader({ clinic = {} }: { clinic?: ClinicProfile }) {
    const unitName = clinic.name && !/ekonomi\s+kreatif/i.test(clinic.name) ? clinic.name : undefined;
    const headline = unitName?.replace(/\s*Kementerian Pariwisata.*$/i, '').trim() || 'Klinik Pratama';
    const contact = [clinic.phone && `Telp. ${clinic.phone}`, clinic.email].filter(Boolean).join(' · ');
    const registration = [
        clinic.license && `Izin Operasional Klinik Nomor: ${clinic.license}`,
        clinic.facilityCode && `Kode Fasyankes: ${clinic.facilityCode}`,
    ].filter(Boolean).join(' · ');

    return <header className="clinical-document-head">
        <img className="clinical-logo" src={clinic.logoUrl || clinicBrand.logo} alt={clinicBrand.ministry} />
        <div className="clinical-head-copy">
            <strong className="clinical-ministry">KEMENTERIAN PARIWISATA REPUBLIK INDONESIA</strong>
            <strong className="clinical-unit">{headline}</strong>
            {clinic.address && <p>{clinic.address}</p>}
            {contact && <p>{contact}</p>}
            {clinic.website && <p>{clinic.website}</p>}
            {registration && <p className="clinical-license">{registration}</p>}
        </div>
        <img className="clinical-logo" src="/logo_wonderful.png" alt="Wonderful Indonesia" />
    </header>;
}
