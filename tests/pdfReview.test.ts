import { expect, it } from 'vitest';
import { canPublishPdf, withdrawFile } from '@/lib/pdfReview';
import type { PdfDocument } from '@/types';

it('binds a trusted scan to this upload, enforces separate review and withdraws every shared listing', () => {
  const sha256 = 'a'.repeat(64);
  const entry = {
    id: 'one', filename: 'shared.pdf', approved: false, uploadedById: 'owner',
    provenance: { rights: 'original', credit: 'Fixture', attestedAt: '2026-12-29', sha256 },
  } as PdfDocument;
  expect(canPublishPdf(entry, 'reviewer')).toBe(false);
  const provenance = entry.provenance!;
  provenance.scan = { status: 'clean', sha256: 'b'.repeat(64), reference: 'fixture' };
  expect(canPublishPdf(entry, 'reviewer')).toBe(false);
  provenance.scan.sha256 = sha256;
  expect(canPublishPdf(entry, 'owner')).toBe(false);
  expect(canPublishPdf(entry, 'reviewer')).toBe(true);
  provenance.rights = 'permission';
  expect(canPublishPdf(entry, 'reviewer')).toBe(false);
  const listing = { ...entry, approved: true };
  const records = withdrawFile([listing, { ...listing, id: 'two' }, { ...listing, filename: 'keep.pdf' }],
    'shared.pdf', 'reviewer', '2026-12-29');
  expect(records.map(pdf => pdf.approved)).toEqual([false, false, true]);
});
