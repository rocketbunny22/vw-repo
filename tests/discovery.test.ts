import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { absoluteUrl, jsonLd } from '@/lib/seo';
import { diyGuides } from '@/data/diyGuides';
import { getRelatedGuides } from '@/lib/relatedGuides';
import { toSpanishPath } from '@/lib/localization';
import { correctionPath, correctionResource } from '@/lib/feedback';
import { metadata as searchMetadata } from '@/app/search/layout';
import { metadata as spanishSearchMetadata } from '@/app/es-mx/buscar/page';
import { generateMetadata as guidesMetadata } from '@/app/guides/page';
import { generateMetadata as spanishGuidesMetadata } from '@/app/es-mx/guias/page';
import { generateMetadata as guideMetadata } from '@/app/guides/[slug]/page';
import { generateMetadata as spanishGuideMetadata } from '@/app/es-mx/guias/[slug]/page';
import ManualPage, { generateMetadata as manualMetadata } from '@/app/manuals/[id]/[slug]/page';
import SystemPage, { generateMetadata as systemMetadata } from '@/app/systems/[slug]/page';
import { generateMetadata as spanishSystemMetadata } from '@/app/es-mx/sistemas/[slug]/page';
import { generateMetadata as profileMetadata } from '@/app/users/[username]/page';

const data = vi.hoisted(() => ({
  getApprovedGuide: vi.fn(),
  getApprovedPdf: vi.fn(),
  getApprovedUserGuides: vi.fn(),
  getAllPdfs: vi.fn(),
  findPublicProfile: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/data/publicCatalog', () => data);
vi.mock('@/data/pdfs', () => data);
vi.mock('@/data/users', () => data);
vi.mock('@/components/BookmarkButton', () => ({ default: () => null }));

beforeEach(() => {
  vi.resetAllMocks();
  data.getAllPdfs.mockResolvedValue([]);
  data.getApprovedUserGuides.mockResolvedValue([]);
});

describe('indexing and applicability', () => {
  it('keeps both searches and filtered guide lists out of search results', async () => {
    const searchParams = Promise.resolve({ generation: 'mk4', system: 'engine' });
    const metadata = [
      searchMetadata, spanishSearchMetadata,
      await guidesMetadata({ searchParams }), await spanishGuidesMetadata({ searchParams }),
    ];
    for (const page of metadata) {
      expect(page.robots).toMatchObject({ index: false, follow: true });
      expect(page.alternates?.languages).toBeUndefined();
      expect(page.alternates?.canonical).not.toContain('?');
    }
  });

  it('keeps the guide alternates reciprocal and leaves community guides monolingual', async () => {
    const guide = diyGuides.find((item) => item.slug.startsWith('mk4-'))!;
    data.getApprovedGuide.mockResolvedValue(guide);
    const path = `/guides/${guide.slug}`;
    const localized = toSpanishPath(path);
    const english = await guideMetadata({ params: Promise.resolve({ slug: guide.slug }) });
    const spanish = await spanishGuideMetadata({ params: Promise.resolve({ slug: localized.split('/').at(-1)! }) });
    expect(english.alternates?.canonical).toBe(absoluteUrl(path));
    expect(spanish.alternates?.canonical).toBe(absoluteUrl(localized));
    expect(english.alternates?.languages).toEqual(spanish.alternates?.languages);
    expect(spanish.alternates?.languages?.['es-MX']).toBe(absoluteUrl(localized));

    data.getApprovedGuide.mockResolvedValue({ ...guide, slug: 'user-submission' });
    const community = await guideMetadata({ params: Promise.resolve({ slug: 'user-submission' }) });
    expect(community.alternates?.languages).toBeUndefined();
  });

  it('removes parent canonicals and indexing on detail outages and missing resources', async () => {
    const params = Promise.resolve({ slug: 'unavailable', id: 'manual' });
    for (const value of [null, undefined]) {
      data.getApprovedGuide.mockResolvedValue(value);
      data.getApprovedPdf.mockResolvedValue(value);
      for (const generate of [manualMetadata, guideMetadata, spanishGuideMetadata]) {
        const metadata = await generate({ params });
        expect(metadata.robots).toMatchObject({ index: false });
        expect(metadata.alternates).toBeNull();
      }
    }
  });

  it('skips PDF reads for system overviews and rejects unsupported vehicle combinations', async () => {
    const params = Promise.resolve({ slug: 'engine' });
    await SystemPage({ params, searchParams: Promise.resolve({}) });
    expect(data.getAllPdfs).not.toHaveBeenCalled();
    expect(data.getApprovedUserGuides).not.toHaveBeenCalled();
    const valid = { params, searchParams: Promise.resolve({ gen: 'mk4' }) };
    await SystemPage(valid);
    expect(data.getAllPdfs).toHaveBeenCalledWith(expect.objectContaining({ downloadLimit: 3 }));
    expect((await systemMetadata(valid)).alternates?.canonical).toBe(absoluteUrl('/systems/engine?gen=mk4'));
    for (const gen of ['aircooled', 'unknown', ['mk3', 'mk4']]) {
      const request = { params, searchParams: Promise.resolve({ gen }) };
      await expect(systemMetadata(request)).rejects.toThrow(/404/);
      await expect(spanishSystemMetadata(request)).rejects.toThrow(/404/);
      await expect(SystemPage(request)).rejects.toThrow(/404/);
    }
    expect(data.getAllPdfs).toHaveBeenCalledTimes(1);
  });

  it('links only matching approved community guides and falls back to static content', async () => {
    const guide = { generation: 'mk4', system: 'electrical', approved: true };
    data.getApprovedUserGuides.mockResolvedValue([
      ...['01', '02', '03', '04'].map((day) => ({ ...guide, slug: day, updatedAt: `2026-01-${day}` })),
      { ...guide, slug: 'pending', approved: false },
      { ...guide, slug: 'different-system', system: 'brakes', updatedAt: '2026-02-01' },
      { ...guide, slug: 'different-model', generation: 'mk3', updatedAt: '2026-02-01' },
    ]);
    const links = await getRelatedGuides('mk4', 'electrical');
    expect(links.map((item) => item.slug)).toEqual(['04', '03', '02']);
    expect((await getRelatedGuides('mk4')).some((item) => item.slug === 'different-system')).toBe(true);
    data.getApprovedUserGuides.mockResolvedValue(null);
    expect(await getRelatedGuides('mk4')).toEqual(diyGuides.filter((item) => item.generation === 'mk4'));
  });

  it('omits profile indexing and private garage details', async () => {
    data.findPublicProfile.mockResolvedValue({
      username: 'author', vehiclePublic: false, vehicle: { model: 'private-car' }, email: 'private@example.test',
    });
    const metadata = await profileMetadata({ params: Promise.resolve({ username: 'author' }) });
    expect(metadata.robots).toMatchObject({ index: false });
    expect(metadata.alternates?.languages).toBeUndefined();
    expect(JSON.stringify(metadata)).not.toMatch(/private-car|private@example/);
  });
});

describe('public detail rendering and corrections', () => {
  it('renders an approved manual with a canonical URL, uploader credit and correction context', async () => {
    data.getApprovedPdf.mockResolvedValue({
      id: 'test-id', title: 'Test manual', uploadedBy: 'Contributor', uploadedById: 'u1',
      uploadedAt: '2026-01-01', fileSize: 1024, url: '/api/pdfs/test.pdf', generation: 'mk4',
      system: 'engine', originalName: 'test.pdf',
    });
    const params = Promise.resolve({ id: 'test-id', slug: 'test-manual' });
    const path = '/manuals/test-id/test-manual';
    const metadata = await manualMetadata({ params });
    expect(metadata.alternates?.canonical).toBe(absoluteUrl(path));
    const html = renderToStaticMarkup(await ManualPage({ params }));
    expect(html).toContain(correctionPath(path));
    expect(html).toContain('"contributor"');
    expect(html).not.toContain('"author"');
    expect(html).toContain('href="/systems/engine?gen=mk4"');
    await expect(ManualPage({ params: Promise.resolve({ id: 'test-id', slug: 'old' }) })).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it('keeps untrusted fields inside the JSON-LD script', () => {
    const title = '</script><h1>fixture</h1>';
    const encoded = jsonLd({ title });
    expect(encoded).not.toContain('<');
    expect(JSON.parse(encoded).title).toBe(title);
  });

  it('carries only bounded public resource paths into reports', () => {
    for (const path of ['/guides/test-1', '/es-mx/guias/prueba', '/manuals/test-id/test-manual']) {
      const es = path.startsWith('/es-mx/');
      const url = new URL(correctionPath(path, es ? 'es-MX' : 'en'), 'https://example.test');
      expect(url.pathname).toBe(es ? '/es-mx/comentarios' : '/feedback');
      expect(correctionResource(url.searchParams.get('resource'))).toBe(path);
    }
    for (const path of [null, '/profile', '/guides/../admin', 'https://example.test', '/guides/test?token=abc', '/guides/' + 'a'.repeat(300)]) {
      expect(correctionResource(path)).toBeNull();
    }
  });
});
