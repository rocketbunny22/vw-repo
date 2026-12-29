import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/pdfs/[filename]/route';
import { PdfStorageError } from '@/lib/pdfR2';
import { RedisUnavailableError } from '@/lib/redis';
import type { PdfDocument } from '@/types';

const fixture = vi.hoisted(() => ({
  rate: vi.fn(), metadata: vi.fn(), read: vi.fn(), count: vi.fn(), legacy: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/redis', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/redis')>(),
  consumeRateLimit: fixture.rate,
  runRedis: async () => { throw new Error('Unexpected Redis read'); },
}));
vi.mock('@/lib/pdfR2', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/pdfR2')>(),
  pdfBucket: () => ({ read: fixture.read }),
}));
vi.mock('@/data/pdfs', async importOriginal => ({
  ...await importOriginal<typeof import('@/data/pdfs')>(),
  getApprovedPdfByFilename: fixture.metadata,
  incrementPdfDownloads: fixture.count,
  getPublicPdfFile: fixture.legacy,
}));

function pdf(id: string): PdfDocument {
  return {
    id, filename: id + '.pdf', originalName: 'fixture.pdf', approved: true,
    title: 'Fixture', generation: 'mk4', system: 'engine', description: '',
    uploadedAt: '2026-01-01', fileSize: 12, downloads: 0, url: '/api/pdfs/' + id + '.pdf',
  };
}

function download(filename: string, preview = false) {
  const url = 'http://localhost/api/pdfs/' + encodeURIComponent(filename) + (preview ? '?view=true' : '');
  return GET(new NextRequest(url), { params: Promise.resolve({ filename }) });
}

describe('PDF download authorization and cache reuse', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('PDF_STORAGE', 'r2');
    fixture.rate.mockResolvedValue({ allowed: true });
    fixture.read.mockResolvedValue(Buffer.from('%PDF-fixture'));
  });
  afterEach(() => vi.unstubAllEnvs());

  it('rechecks publication before reusing warm bytes and only counts downloads', async () => {
    const record = pdf('warm');
    fixture.metadata.mockResolvedValue(record);
    const view = await download(record.filename, true);
    expect(view.status).toBe(200);
    expect(view.headers.get('Content-Type')).toBe('application/pdf');
    expect(view.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(view.headers.get('Content-Disposition')).toContain('inline');
    expect(view.headers.get('Cache-Control')).toBe('private, no-store');
    expect(view.headers.get('Link')).toContain('/manuals/warm/fixture');
    expect(await view.text()).toBe('%PDF-fixture');
    expect(fixture.count).not.toHaveBeenCalled();

    const attachment = await download(record.filename);
    expect(attachment.headers.get('Content-Disposition')).toContain('attachment');
    expect(attachment.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await attachment.text()).toBe('%PDF-fixture');
    expect(fixture.count).toHaveBeenCalledWith(record.id);
    fixture.metadata.mockResolvedValue(null);
    const removed = await download(record.filename);
    expect(removed.status).toBe(404);
    expect(await removed.text()).not.toContain('%PDF-fixture');
    expect(fixture.count).toHaveBeenCalledTimes(1);
    expect(fixture.read).toHaveBeenCalledTimes(1);
  });

  it('does not read pending, absent or invalid files', async () => {
    expect((await download('../other.pdf')).status).toBe(400);
    expect(fixture.metadata).not.toHaveBeenCalled();
    fixture.metadata.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...pdf('pending'), approved: false });
    expect((await download('absent.pdf')).status).toBe(404);
    expect((await download('pending.pdf', true)).status).toBe(404);
    expect(fixture.read).not.toHaveBeenCalled();
    expect(fixture.count).not.toHaveBeenCalled();
  });

  it('limits access before metadata lookup or serving bytes', async () => {
    fixture.rate.mockResolvedValueOnce({ allowed: false, retryAfter: 45 });
    const response = await download('limited.pdf');
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('45');
    expect(fixture.metadata).not.toHaveBeenCalled();
    expect(fixture.read).not.toHaveBeenCalled();
  });

  it('fails closed during a metadata outage except for existing public assets', async () => {
    fixture.metadata.mockRejectedValue(new RedisUnavailableError('offline'));
    fixture.legacy.mockResolvedValueOnce(null).mockResolvedValueOnce(Buffer.from('%PDF-public'));
    const privateFile = await download('unverified.pdf');
    expect(privateFile.status).toBe(503);
    expect(await privateFile.json()).toMatchObject({ code: 'REDIS_UNAVAILABLE' });
    const legacyFile = await download('legacy.pdf');
    expect(legacyFile.status).toBe(200);
    expect(await legacyFile.text()).toBe('%PDF-public');
    expect(fixture.read).not.toHaveBeenCalled();
  });

  it('distinguishes object storage failure from a missing approval without serving other bytes', async () => {
    fixture.metadata.mockResolvedValue(pdf('unavailable'));
    fixture.read.mockRejectedValue(new PdfStorageError());
    const response = await download('unavailable.pdf');
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBeTruthy();
    expect(await response.json()).toMatchObject({ code: 'PDF_STORAGE_UNAVAILABLE' });
    expect(fixture.count).not.toHaveBeenCalled();
    expect(fixture.legacy).not.toHaveBeenCalled();
  });
});
