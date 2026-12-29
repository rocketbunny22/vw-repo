import type { MetadataRoute } from 'next';
import { diyGuides } from '@/data/diyGuides';
import { generations } from '@/data/generations';
import { spanishGuideContent, hasEquivalentSpanishGuide } from '@/data/diyGuides.es-MX';
import { getApprovedUserGuides } from '@/data/publicCatalog';
import { getAllPdfs } from '@/data/pdfs';
import { absoluteUrl } from '@/lib/seo';
import { toSpanishPath } from '@/lib/localization';
import { pdfManualPath } from '@/lib/pdfUrls';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    '/',
    '/guides',
    '/privacy-policy',
    '/terms-of-use',
  ].flatMap((path) => localizedEntries(path));

  const generationRoutes = generations.flatMap((generation) => localizedEntries(
    `/generation/${generation.slug}`,
    { images: [absoluteUrl(generation.image)] },
  ));

  const systemSlugs = new Set<string>();
  generations.forEach((generation) => {
    generation.systems.forEach((system) => systemSlugs.add(system.slug));
  });

  const systemRoutes: MetadataRoute.Sitemap = Array.from(systemSlugs).map((slug) => ({
    url: absoluteUrl(`/systems/${slug}`),
  }));
  const generationSystemRoutes = generations.flatMap((generation) => (
    generation.systems.map((system) => ({
      url: absoluteUrl(`/systems/${system.slug}?gen=${generation.slug}`),
    }))
  ));

  const staticGuideRoutes = diyGuides.flatMap((guide) => {
    const path = `/guides/${guide.slug}`;
    const englishEntry = { url: absoluteUrl(path), lastModified: validDate(guide.updatedAt) };
    // No independent Spanish update dates are recorded.
    if (hasEquivalentSpanishGuide(guide.slug)) {
      const [english, spanish] = localizedEntries(path);
      return [{ ...english, ...englishEntry }, spanish];
    }
    return Object.hasOwn(spanishGuideContent, guide.slug)
      ? [englishEntry, { url: absoluteUrl(toSpanishPath(path)) }]
      : [englishEntry];
  });

  // Publishing a contribution does not opt the account into a profile directory.
  // Keep each healthy source discoverable even if the other is offline.
  const [guides, pdfs] = await Promise.allSettled([
    getApprovedUserGuides(),
    getAllPdfs({ withDownloads: false }),
  ]);
  const userGuideRoutes = guides.status === 'fulfilled' && guides.value
    ? guides.value.filter((guide) => guide.approved === true).map((guide) => ({
        url: absoluteUrl(`/guides/${encodeURIComponent(guide.slug)}`),
        lastModified: validDate(guide.updatedAt || guide.createdAt),
      }))
    : [];
  const pdfRoutes = pdfs.status === 'fulfilled'
    ? pdfs.value.filter((pdf) => pdf.approved !== false).map((pdf) => ({
        url: absoluteUrl(pdfManualPath(pdf)),
        lastModified: validDate(pdf.uploadedAt),
      }))
    : [];

  const routes = [
    ...staticRoutes,
    ...generationRoutes,
    ...systemRoutes,
    ...generationSystemRoutes,
    ...staticGuideRoutes,
    ...userGuideRoutes,
    ...pdfRoutes,
    ...(pdfs.status === 'fulfilled' ? localizedEntries('/library') : []),
  ];

  return Array.from(new Map(routes.map((route) => [route.url, route])).values());
}

function localizedEntries(
  englishPath: string,
  fields: Omit<MetadataRoute.Sitemap[number], 'url' | 'alternates'> = {},
): MetadataRoute.Sitemap {
  const spanishPath = toSpanishPath(englishPath);
  const englishUrl = absoluteUrl(englishPath);
  const spanishUrl = absoluteUrl(spanishPath);
  const alternates = {
    languages: {
      'en-US': englishUrl,
      'es-MX': spanishUrl,
      'x-default': englishUrl,
    },
  };

  return [
    { ...fields, url: englishUrl, alternates },
    { ...fields, url: spanishUrl, alternates },
  ];
}

function validDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}
