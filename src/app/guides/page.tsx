import { diyGuides } from '@/data/diyGuides';
import { getApprovedUserGuides } from '@/data/publicCatalog';
import { toPublicGuideSummary } from '@/lib/publicSummaries';
import GuidesClient from './GuidesClient';

export const dynamic = 'force-dynamic';

type GuidesSearchParams = {
  generation?: string;
  system?: string;
};

export default async function GuidesPage({
  searchParams,
}: {
  searchParams: Promise<GuidesSearchParams>;
}) {
  const params = await searchParams;
  const userGuides = await getApprovedUserGuides();
  const guides = [
    ...diyGuides,
    ...(userGuides ?? []),
  ].map(toPublicGuideSummary);

  return (
    <GuidesClient
      initialGuides={guides}
      initialGeneration={params.generation || 'all'}
      initialSystem={params.system || 'all'}
    />
  );
}
