import { publicGuide } from '@/lib/guideReview';
import { cache } from 'react';
import { diyGuides } from '@/data/diyGuides';
import { getUserGuides } from '@/data/guides';
import { getAllPdfs, getApprovedPdfById } from '@/data/pdfs';
import { isRedisUnavailableError, redisIncident } from '@/lib/redis';

// For public pages, null means storage is offline. An empty list or an
// undefined lookup means storage answered and there was no matching record.
async function readCatalog<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (!isRedisUnavailableError(error)) throw error;
    redisIncident('catalog', error);
    return null;
  }
}

export async function getApprovedUserGuides() {
  const guides = await readCatalog(() => getUserGuides({ publishedOnly: true }));
  return guides === null ? null : guides.filter((guide) => guide.approved === true).map(publicGuide);
}

export const getApprovedGuide = cache(async (slug: string) => {
  const staticGuide = diyGuides.find((guide) => guide.slug === slug);
  if (staticGuide) return staticGuide;

  const guides = await getApprovedUserGuides();
  return guides === null ? null : guides.find((guide) => guide.slug === slug);
});

export async function getApprovedPdfs() {
  const pdfs = await readCatalog(() => getAllPdfs({ withDownloads: false }));
  return pdfs === null ? null : pdfs.filter((pdf) => pdf.approved !== false);
}

export const getApprovedPdf = cache((id: string) =>
  readCatalog(async () => (await getApprovedPdfById(id)) ?? undefined)
);
