import { guideFilterMetadata } from '@/lib/seo';
import { diyGuides } from '@/data/diyGuides';
import { getApprovedUserGuides } from '@/data/publicCatalog';
import { toPublicGuideSummary } from '@/lib/publicSummaries';
import GuidesClient from './GuidesClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return guideFilterMetadata(await searchParams, '/guides');
}

export default async function GuidesPage() {
  const userGuides = await getApprovedUserGuides();
  const guides = [
    ...diyGuides,
    ...(userGuides ?? []),
  ].map(toPublicGuideSummary);

  return <GuidesClient initialGuides={guides} />;
}
