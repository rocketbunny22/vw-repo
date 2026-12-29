import type { PdfDocument } from '@/types';

export function hasVerifiedScan(pdf: Pick<PdfDocument, 'provenance'>) {
  const record = pdf.provenance;
  return Boolean(record && /^[a-f0-9]{64}$/.test(record.sha256)
    && record.scan?.status === 'clean' && record.scan.sha256 === record.sha256
    && record.scan.reference?.trim());
}

export function canPublishPdf(pdf: PdfDocument, reviewerId: string) {
  const record = pdf.provenance;
  return pdf.approved === false && !!pdf.uploadedById && pdf.uploadedById !== reviewerId
    && !!record?.credit?.trim() && !!record.attestedAt && hasVerifiedScan(pdf)
    && (record.rights === 'original' || (record.rights === 'permission' && !!record.evidence?.trim()));
}

// A single physical file can be listed against multiple generations. Withdraw
// every reference together, leaving the file in private storage for review.
export function withdrawFile(pdfs: PdfDocument[], filename: string, reviewedBy: string, reviewedAt: string) {
  return pdfs.map(pdf => pdf.filename === filename
    ? { ...pdf, approved: false, reviewedBy, reviewedAt }
    : pdf);
}
