export function ClinicalDocumentFooter({ reference, printedAt, description, confidential = true }: { reference: string; printedAt?: string | null; description: string; confidential?: boolean }) {
    return <footer className="clinical-document-footer">
        {reference}{printedAt && <> · Dicetak {printedAt}</>}{confidential && <> · Dokumen rekam medis, bersifat rahasia.</>}
        <br />{description}
    </footer>;
}
