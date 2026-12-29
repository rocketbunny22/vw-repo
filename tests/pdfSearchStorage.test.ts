import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/search/route';
import { getAllPdfs, readApprovedFile, getPdfSearchTexts } from '@/data/pdfs';
import { pdfBandwidthReport } from '@/data/pdfCatalog';
import type { PdfDocument } from '@/types';

const redis = vi.hoisted(() => ({ get: vi.fn(), mget: vi.fn(), evalRo: vi.fn() }));
vi.mock('@/data/guides', () => ({ getUserGuides: async () => [] }));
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
    redis.evalRo.mockResolvedValueOnce([1, [
      ...records, pdf('old', { searchText: 'legacy uniqueword' }),
      pdf('shared', { filename: '0.pdf', generation: 'mk2' }),
      pdf('hidden', { approved: false }),
    ]]);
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
    redis.evalRo.mockResolvedValueOnce([2, [pdf('uniqueword')]]);
    redis.mget.mockResolvedValue([null]);
    const response = await GET(new NextRequest('http://localhost/api/search?q=uniqueword'));
    const { results } = await response.json();
    expect(results).toEqual([expect.objectContaining({ id: 'uniqueword', matchSource: 'metadata' })]);
  });
});

describe('PDF bandwidth', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    redis.get.mockResolvedValue(10);
  });

  it('reuses bodies across different queries and rechecks moderation before serving results', async () => {
    const doc = pdf('cache');
    redis.evalRo.mockResolvedValue([10, [doc]]);
    redis.mget.mockResolvedValue(['alternator housing']);
    const search = async (q: string) => {
      const response = await GET(new NextRequest('http://localhost/api/search?type=pdf&q=' + q));
      return (await response.json()).results;
    };
    expect(await search('alternator')).toHaveLength(1);
    expect(await search('housing')).toHaveLength(1);
    expect(redis.mget).toHaveBeenCalledTimes(1);
    expect(redis.evalRo).toHaveBeenCalledTimes(1);

    redis.get.mockResolvedValue(11);
    redis.evalRo.mockResolvedValue([11, [{ ...doc, approved: false }]]);
    expect(await search('housing')).toEqual([]);
    expect(redis.mget).toHaveBeenCalledTimes(1);
    redis.get.mockRejectedValueOnce(new Error('offline'));
    await expect(getAllPdfs({ withDownloads: false })).rejects.toThrow('offline');
  });

  it('reloads changed text and never caches a missing value', async () => {
    const doc = pdf('changed');
    redis.mget.mockResolvedValueOnce([null]).mockResolvedValueOnce(['old']).mockResolvedValueOnce(['new']);
    expect((await getPdfSearchTexts([doc])).size).toBe(0);
    expect((await getPdfSearchTexts([doc])).get(doc.filename)).toBe('old');
    expect((await getPdfSearchTexts([{ ...doc, searchTextExtractedAt: 'later' }])).get(doc.filename)).toBe('new');
  });

  it('filters before fetching visible counters, without accumulating cached counts', async () => {
    redis.evalRo.mockResolvedValue([10, [pdf('a'), pdf('b', { downloads: 3 }), pdf('c')]]);
    redis.mget.mockResolvedValue([2]);
    const read = () => getAllPdfs({ filter: item => item.id !== 'a', downloadLimit: 1 });
    expect((await read()).map(item => item.downloads)).toEqual([5, 0]);
    expect((await read())[0].downloads).toBe(5);
    expect(redis.evalRo).toHaveBeenCalledWith(expect.any(String), ['pdfs', 'pdfs:version'], ['metadata']);
    expect(redis.evalRo).toHaveBeenCalledTimes(1);
    expect(redis.mget.mock.calls).toEqual([['pdf:downloads:b']]);
  });

  it('reports aggregate sizes once per filename without fetching file data', async () => {
    redis.get.mockResolvedValue(20);
    redis.evalRo.mockResolvedValueOnce([20, [pdf('a'), pdf('also', { filename: 'a.pdf' })]])
      .mockResolvedValueOnce([500, 1, 2000, 100]);
    expect(await pdfBandwidthReport()).toMatchObject({
      files: 1, records: 2, inlineRecords: 1, fileBytes: 2000, textBytes: 100,
    });
    expect(redis.evalRo).toHaveBeenLastCalledWith(expect.any(String), ['pdfs', 'pdf:a.pdf', 'pdf:search:a.pdf'], []);
    expect(redis.mget).not.toHaveBeenCalled();
  });

  it('reuses approved file bytes but refuses a pending record even when warm', async () => {
    const doc = pdf('file');
    redis.get.mockResolvedValue(Buffer.from('sample').toString('base64'));
    expect((await readApprovedFile(doc))?.toString()).toBe('sample');
    expect((await readApprovedFile(doc))?.toString()).toBe('sample');
    expect(await readApprovedFile({ ...doc, approved: false })).toBeNull();
    expect(redis.get).toHaveBeenCalledTimes(1);
    await readApprovedFile({ ...doc, id: 'replacement' });
    expect(redis.get).toHaveBeenCalledTimes(2);
  });
});

it('measures cold and warm catalog and search payloads without logging queries or text', async () => {
  const records = Array.from({ length: 110 }, (_, i) => pdf('benchmark-' + i));
  const text = 'privatebody '.repeat(4000);
  redis.get.mockResolvedValue(100);
  redis.evalRo.mockImplementation((_: string, keys: string[]) =>
    keys[0] === 'pdfs' ? [100, records] : keys.map(() => text));
  redis.mget.mockImplementation((...keys: string[]) => keys.map(() => text));
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.stubEnv('PDF_READ_METRICS', '1');
  try {
    const read = async (term: string) => {
      log.mockClear();
      const response = await GET(new NextRequest('http://localhost/api/search?type=pdf&q=' + term));
      expect(response.status).toBe(200);
      const events = log.mock.calls.map(([, metric]) => metric);
      expect(JSON.stringify(events)).not.toMatch(/privatebody|benchmark-|secondterm/);
      return events.reduce((sum, event) => sum + event.bytes, 0);
    };
    expect(await read('privatebody')).toBeGreaterThan(5_000_000);
    expect(await read('secondterm')).toBe(3); // version 100 only
  } finally {
    vi.unstubAllEnvs();
    log.mockRestore();
  }
});
