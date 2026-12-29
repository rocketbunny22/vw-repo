import { diyGuides } from '@/data/diyGuides';
import { getApprovedUserGuides } from '@/data/publicCatalog';
import type { DiyGuide } from '@/types';

export async function getRelatedGuides(generation: string, system?: string) {
  const matches = (guide: DiyGuide) => guide.generation === generation && (!system || guide.system === system);
  const published = await getApprovedUserGuides();
  const community = (published ?? [])
    .filter((guide) => guide.approved === true && matches(guide))
    .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''))
    .slice(0, 3);

  return [...diyGuides.filter(matches), ...community];
}
