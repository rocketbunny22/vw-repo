import { beforeEach, expect, it, vi } from 'vitest';
import { backfillPdfSearchText, ensurePdfSearchText } from '@/lib/pdfBackfill';
import type { PdfDocument } from '@/types';

const mocks = vi.hoisted(() => ({
  read: vi.fn(), parse: vi.fn(), save: vi.fn(),
}));
let records: PdfDocument[];
vi.mock('@/data/pdfs', () => ({
  getAllPdfs: ({ filter }: { filter: (pdf: PdfDocument) => boolean }) => records.filter(filter),
  getMissingPdfSearchTextFilenames: () => new Set(),
  getPdfSearchText: () => null,
  readApprovedFile: mocks.read,
  savePdfSearchText: mocks.save,
  mutatePdfs: async (update: (pdfs: PdfDocument[]) => PdfDocument[]) => { records = update(records); },
}));
vi.mock('@/lib/pdfText', () => ({ extractPdfText: mocks.parse }));

beforeEach(() => {
  vi.resetAllMocks();
  const record = { id: 'private', filename: 'one.pdf', approved: false } as PdfDocument;
  records = [record, {
    ...record, id: 'unverified', approved: true, filename: 'two.pdf',
    provenance: { sha256: 'a'.repeat(64), credit: 'Fixture', attestedAt: '2026-01-01', rights: 'original' },
  }];
});

it('keeps pending files and unverified submissions away from both extraction paths', async () => {
  expect((await backfillPdfSearchText({ force: true })).processed).toBe(0);
  expect(await ensurePdfSearchText(records)).toEqual(records);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.parse).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});

it('extracts a legacy file once and skips metadata updates after withdrawal', async () => {
  const legacy = { ...records[0], id: 'legacy', approved: undefined };
  records.push(legacy);
  mocks.read.mockResolvedValue(Buffer.from('fixture'));
  mocks.parse.mockImplementation(() => {
    records = records.map(item => ({ ...item, approved: false }));
    return { text: 'fixture' };
  });
  await backfillPdfSearchText({ force: true });
  expect(mocks.read).toHaveBeenCalledExactlyOnceWith(legacy);
  expect(mocks.parse).toHaveBeenCalledTimes(1);
  expect(records.every(item => !item.searchTextExtractedAt)).toBe(true);
});
