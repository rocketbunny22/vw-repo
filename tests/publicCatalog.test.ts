import { beforeEach, describe, expect, it, vi } from 'vitest';
import { diyGuides } from '@/data/diyGuides';
import { getApprovedGuide, getApprovedPdfs, getApprovedPdf, getApprovedUserGuides } from '@/data/publicCatalog';
import { RedisUnavailableError } from '@/lib/redis';

const data = vi.hoisted(() => ({
  getUserGuides: vi.fn(),
  getAllPdfs: vi.fn(),
  getApprovedPdfById: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/data/guides', () => ({ getUserGuides: data.getUserGuides }));
vi.mock('@/data/pdfs', () => ({ getAllPdfs: data.getAllPdfs, getApprovedPdfById: data.getApprovedPdfById }));

describe('public catalog availability', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const outage = new RedisUnavailableError('offline');
    data.getUserGuides.mockRejectedValue(outage);
    data.getAllPdfs.mockRejectedValue(outage);
    data.getApprovedPdfById.mockRejectedValue(outage);
  });

  it('serves built-in guides without consulting storage', async () => {
    for (const guide of diyGuides) {
      expect(await getApprovedGuide(guide.slug)).toBe(guide);
    }
    expect(data.getUserGuides).not.toHaveBeenCalled();
  });

  it('distinguishes offline collections and lookups from empty or missing records', async () => {
    expect(await getApprovedUserGuides()).toBeNull();
    expect(await getApprovedGuide('community-guide')).toBeNull();
    expect(await getApprovedPdfs()).toBeNull();
    expect(await getApprovedPdf('manual')).toBeNull();

    data.getUserGuides.mockResolvedValue([]);
    data.getAllPdfs.mockResolvedValue([]);
    data.getApprovedPdfById.mockResolvedValue(null);
    expect(await getApprovedUserGuides()).toEqual([]);
    expect(await getApprovedGuide('community-guide')).toBeUndefined();
    expect(await getApprovedPdfs()).toEqual([]);
    expect(await getApprovedPdf('manual')).toBeUndefined();
  });

  it('keeps approval rules for listings and detail pages, including legacy PDFs', async () => {
    const guide = { slug: 'published', approved: true };
    const pdf = { id: 'published', approved: true };
    const legacy = { id: 'legacy' };
    data.getApprovedPdfById.mockResolvedValueOnce(legacy).mockResolvedValueOnce(null);
    data.getUserGuides.mockResolvedValue([guide, { slug: 'pending', approved: false }]);
    data.getAllPdfs.mockResolvedValue([pdf, legacy, { id: 'pending', approved: false }]);

    expect(await getApprovedUserGuides()).toEqual([guide]);
    expect(await getApprovedGuide('published')).toEqual(guide);
    expect(await getApprovedGuide('pending')).toBeUndefined();
    expect(await getApprovedPdfs()).toEqual([pdf, legacy]);
    expect(await getApprovedPdf('legacy')).toEqual(legacy);
    expect(await getApprovedPdf('pending')).toBeUndefined();
  });

  it('propagates unexpected failures', async () => {
    const error = new Error('unexpected failure');
    data.getUserGuides.mockRejectedValue(error);
    data.getAllPdfs.mockRejectedValue(error);
    await expect(getApprovedUserGuides()).rejects.toBe(error);
    await expect(getApprovedPdfs()).rejects.toBe(error);
  });
});
