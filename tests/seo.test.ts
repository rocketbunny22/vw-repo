import { beforeEach, describe, expect, it, vi } from 'vitest';

const dataMocks = vi.hoisted(() => ({
  getApprovedUserGuides: vi.fn(),
  getAllPdfs: vi.fn(),
  getUsers: vi.fn(),
}));

vi.mock('@/data/publicCatalog', () => ({ getApprovedUserGuides: dataMocks.getApprovedUserGuides }));
vi.mock('@/data/pdfs', () => ({ getAllPdfs: dataMocks.getAllPdfs }));
vi.mock('@/data/users', () => ({ getUsers: dataMocks.getUsers }));

import sitemap from '@/app/sitemap';
import robots from '@/app/robots';
import { absoluteUrl } from '@/lib/seo';
import { toSpanishPath } from '@/lib/localization';
import { generations } from '@/data/generations';

describe('SEO discovery routes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dataMocks.getApprovedUserGuides.mockResolvedValue([]);
    dataMocks.getAllPdfs.mockResolvedValue([]);
    dataMocks.getUsers.mockResolvedValue([]);
  });

  it('publishes reciprocal language alternates for translated landing pages', async () => {
    const routes = await sitemap();
    const english = routes.find((route) => route.url.endsWith('/generation/mk4'));
    const spanish = routes.find((route) => route.url.endsWith('/es-mx/generaciones/mk4'));

    expect(english?.alternates?.languages?.['en-US']).toBe(english?.url);
    expect(english?.alternates?.languages?.['es-MX']).toBe(spanish?.url);
    expect(spanish?.alternates?.languages?.['en-US']).toBe(english?.url);
    expect(spanish?.alternates?.languages?.['es-MX']).toBe(spanish?.url);
  });

  it('keeps successful mutable collections when another data source fails', async () => {
    dataMocks.getApprovedUserGuides.mockRejectedValue(new Error('guides unavailable'));
    dataMocks.getAllPdfs.mockResolvedValue([{
      id: 'manual-1',
      title: 'Mk4 Engine Manual',
      uploadedAt: '2026-09-01T00:00:00.000Z',
      approved: true,
    }]);

    const routes = await sitemap();

    expect(routes.some((route) => route.url.includes('/manuals/manual-1/mk4-engine-manual'))).toBe(true);
  });

  it('does not publish untranslated Spanish system pages or hreflang claims', async () => {
    const routes = await sitemap();
    const systemRoute = routes.find((route) => route.url.endsWith('/systems/engine?gen=mk4'));

    expect(systemRoute).toBeDefined();
    expect(systemRoute?.alternates).toBeUndefined();
    expect(routes.some((route) => route.url.includes('/es-mx/sistemas/'))).toBe(false);
  });

  it('publishes only approved details and legacy PDFs, without user or counter reads', async () => {
    dataMocks.getApprovedUserGuides.mockResolvedValue([
      { slug: 'public-guide', updatedAt: '2026-09-01', approved: true },
      { slug: 'pending-guide', approved: false },
      { slug: 'private-draft' },
    ]);
    dataMocks.getAllPdfs.mockResolvedValue([
      { id: 'legacy', title: 'Owner Manual', uploadedAt: 'invalid' },
      { id: 'pending', title: 'Private Upload', approved: false },
    ]);
    const routes = await sitemap();
    const urls = routes.map((route) => route.url);
    expect(dataMocks.getUsers).not.toHaveBeenCalled();
    expect(dataMocks.getAllPdfs).toHaveBeenCalledExactlyOnceWith({ withDownloads: false });
    expect(new Set(urls).size).toBe(urls.length);
    expect(routes).toContainEqual({
      url: absoluteUrl('/guides/public-guide'),
      lastModified: new Date('2026-09-01'),
    });
    expect(routes).toContainEqual({
      url: absoluteUrl('/manuals/legacy/owner-manual'),
      lastModified: undefined,
    });
    expect(urls.join(' ')).not.toMatch(/pending|private-|\/(?:users|search|admin|api)\b|es-mx\/guias\/public-guide/);

    dataMocks.getApprovedUserGuides.mockResolvedValue([{ slug: 'public-guide', approved: false }]);
    dataMocks.getAllPdfs.mockResolvedValue([{ id: 'legacy', title: 'Owner Manual', approved: false }]);
    const nextUrls = (await sitemap()).map((route) => route.url);
    expect(nextUrls.join(' ')).not.toMatch(/public-guide|manuals\/legacy/);
  });

  it('excludes the offline library and restores both languages after recovery', async () => {
    dataMocks.getAllPdfs.mockRejectedValueOnce(new Error('offline'));
    const libraryUrls = [absoluteUrl('/library'), absoluteUrl('/es-mx/biblioteca')];
    expect((await sitemap()).filter((route) => libraryUrls.includes(route.url))).toHaveLength(0);
    expect((await sitemap()).filter((route) => libraryUrls.includes(route.url))).toHaveLength(2);
  });

  it('keeps translated URLs reciprocal without claiming different articles are translations', async () => {
    const routes = await sitemap();
    const byUrl = new Map(routes.map((entry) => [entry.url, entry]));
    for (const route of routes) {
      const languages = route.alternates?.languages;
      if (!languages) continue;
      expect(languages['x-default']).toBe(languages['en-US']);
      for (const url of Object.values(languages)) {
        expect(byUrl.get(String(url))?.alternates?.languages).toEqual(languages);
      }
    }
    const path = '/guides/mk3-vr6-timing-belt';
    for (const page of [path, toSpanishPath(path)]) {
      const route = byUrl.get(absoluteUrl(page));
      expect(route).toBeDefined();
      expect(route?.alternates).toBeUndefined();
    }
  });

  it('limits sitemap queries to actual generation and system pairs', async () => {
    const expected = generations.flatMap((generation) => generation.systems.map((system) =>
      absoluteUrl(`/systems/${system.slug}?gen=${generation.slug}`),
    ));
    const withQueries = (await sitemap()).map(({ url }) => url).filter((url) => url.includes('?'));
    expect(withQueries.sort()).toEqual(expected.sort());
  });

  it('normalizes production canonical URLs but preserves the configured fixture origin', async () => {
    try {
      for (const [base, expected] of [
        ['http://vwrepo.com/', 'https://www.vwrepo.com'],
        ['https://www.vwrepo.com/', 'https://www.vwrepo.com'],
        ['http://localhost:3198/', 'http://localhost:3198'],
      ]) {
        vi.stubEnv('NEXT_PUBLIC_SITE_URL', base);
        vi.resetModules();
        const seo = await import('@/lib/seo');
        expect(seo.absoluteUrl('/guides')).toBe(`${expected}/guides`);
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('lets crawlers see search noindex while keeping API traffic out of robots discovery', () => {
    const { rules, sitemap: sitemapUrl } = robots();
    expect(sitemapUrl).toBe(absoluteUrl('/sitemap.xml'));
    expect(rules).toMatchObject({ allow: '/', disallow: expect.arrayContaining(['/api/', '/admin']) });
    expect(JSON.stringify(rules)).not.toMatch(/search|buscar|manuals|api\/pdfs/);
  });
});
