import { describe, expect, it } from 'vitest';
import { mergePdfSearchTextPatches, resolvePdfSearchText, sharedPdfInlineText } from '@/lib/pdfSearchMerge';
import type { PdfDocument } from '@/types';

function pdf(id: string, approved: boolean): PdfDocument {
  return {
    id,
    filename: `${id}.pdf`,
    originalName: `${id}.pdf`,
    generation: 'mk4',
    system: 'engine',
    title: id,
    description: '',
    uploadedAt: '2026-01-01T00:00:00.000Z',
    fileSize: 100,
    url: `/api/pdfs/${id}.pdf`,
    downloads: 0,
    approved,
  };
}

describe('PDF search-text merge', () => {
  it('uses separate text after migration and inline text before migration', () => {
    const stored = new Map([['shared.pdf', 'stored searchable text']]);
    const migrated = { ...pdf('migrated', true), filename: 'shared.pdf', searchTextExtractedAt: '2026-02-01' };
    expect(resolvePdfSearchText(migrated, stored)).toBe('stored searchable text');
    expect(resolvePdfSearchText({ ...migrated, searchText: 'legacy text' }, stored)).toBe('legacy text');
    expect(resolvePdfSearchText(pdf('missing', true), stored)).toBe('');
  });

  it('detects conflicting text on records sharing one PDF file', () => {
    const records = [
      { ...pdf('one', true), filename: 'shared.pdf', searchText: 'first' },
      { ...pdf('two', false), filename: 'shared.pdf', searchText: 'second' },
    ];
    expect(sharedPdfInlineText(records, 'shared.pdf')).toEqual({ text: 'first', conflict: true });
    expect(sharedPdfInlineText([records[0], { ...records[1], searchText: undefined }], 'shared.pdf'))
      .toEqual({ text: 'first', conflict: false });
  });

  it('records extraction and removes inline text without dropping pending records', () => {
    const records = [{ ...pdf('approved', true), searchText: 'old inline text' }, pdf('pending', false)];
    const result = mergePdfSearchTextPatches(records, new Map([
      ['approved', { searchTextExtractedAt: '2026-02-01T00:00:00.000Z' }],
    ]));

    expect(result).toHaveLength(2);
    expect(result.find((item) => item.id === 'approved')?.searchText).toBeUndefined();
    expect(result.find((item) => item.id === 'approved')?.searchTextExtractedAt).toBe('2026-02-01T00:00:00.000Z');
    expect(result.find((item) => item.id === 'pending')).toEqual(records[1]);
  });
});
