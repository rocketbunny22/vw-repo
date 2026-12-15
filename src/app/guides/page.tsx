import { diyGuides } from '@/data/diyGuides';
import { getApprovedUserGuides } from '@/data/publicCatalog';
import { toPublicGuideSummary } from '@/lib/publicSummaries';
import GuidesClient from './GuidesClient';

export const dynamic = 'force-dynamic';

export default async function GuidesPage() {
  const userGuides = await getApprovedUserGuides();
  const guides = [
    ...diyGuides,
    ...(userGuides ?? []),
  ].map(toPublicGuideSummary);

  return <GuidesClient initialGuides={guides} />;
}
