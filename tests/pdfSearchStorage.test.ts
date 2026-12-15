import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/search/route';
import type { PdfDocument } from '@/types';

const redis = vi.hoisted(() => ({ get: vi.fn(), mget: vi.fn() }));
vi.mock('@/lib/redis', () => ({
  runRedis: (operation: (client: typeof redis) => unknown) => operation(redis),
  consumeRateLimit: async () => ({ allowed: true }),
  isRedisUnavailableError: () => false,
}));

function pdf(id: string, extra: Partial<PdfDocument> = {}): PdfDocument {
  return {
    id, title: id, filename: id + '.pdf', originalName: 'manual.pdf',
    generation: 'mk1', system: 'engine', description: '', downloads: 0,
    uploadedAt: '2026-01-01', fileSize: 100, url: '/api/pdfs/' + id + '.pdf',
    searchTextExtractedAt: '2026-01-01',
    ...extra,
  };
}

describe('PDF body search', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    redis.get.mockResolvedValue([]);
  });

  it('batches unique approved files and searches both legacy and separate text', async () => {
    const records = Array.from({ length: 9 }, (_, i) => pdf(String(i)));
    redis.get.mockResolvedValueOnce([
      ...records, pdf('old', { searchText: 'legacy uniqueword' }),
      pdf('shared', { filename: '0.pdf', generation: 'mk2' }),
      pdf('hidden', { approved: false }),
    ]);
    redis.mget.mockImplementation((...keys: string[]) => keys.map((key) =>
      key === 'pdf:search:0.pdf' || key === 'pdf:search:8.pdf' ? 'new uniqueword' : null
    ));
    const response = await GET(new NextRequest('http://localhost/api/search?q=uniqueword'));
    const { results } = await response.json();
    expect(results).toHaveLength(4);
    expect(results).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'old', matchSource: 'pdf-text', matchContext: 'legacy uniqueword' }),
      ...['0', '8', 'shared'].map((id) => expect.objectContaining({
        id, matchSource: 'pdf-text', matchContext: 'new uniqueword',
      })),
    ]));
    expect(redis.mget.mock.calls).toEqual([
      records.slice(0, 8).map((item) => 'pdf:search:' + item.filename), ['pdf:search:8.pdf'],
    ]);
  });

  it('keeps metadata matches when the text key is missing', async () => {
    redis.get.mockResolvedValueOnce([pdf('uniqueword')]);
    redis.mget.mockResolvedValue([null]);
    const response = await GET(new NextRequest('http://localhost/api/search?q=uniqueword'));
    const { results } = await response.json();
    expect(results).toEqual([expect.objectContaining({ id: 'uniqueword', matchSource: 'metadata' })]);
  });
});
