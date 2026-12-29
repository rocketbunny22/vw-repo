import type { Metadata } from 'next';
import GuidesClient from '@/app/guides/GuidesClient';
import { diyGuides } from '@/data/diyGuides';
import { spanishGuideContent } from '@/data/diyGuides.es-MX';
import { getApprovedUserGuides } from '@/data/publicCatalog';
import { toPublicGuideSummary } from '@/lib/publicSummaries';
import { createMetadata, guideFilterMetadata } from '@/lib/seo';

const listingMetadata = createMetadata({
  title: 'Guías de reparación Volkswagen',
  description: 'Guías Volkswagen paso a paso en español con herramientas, refacciones, dificultad y tiempo estimado.',
  path: '/es-mx/guias',
  locale: 'es-MX',
});

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  return { ...listingMetadata, ...guideFilterMetadata(await searchParams, '/es-mx/guias') };
}

export default async function SpanishGuidesPage() {
  const userGuides = await getApprovedUserGuides();
  const guides = [
    ...diyGuides.filter((guide) => spanishGuideContent[guide.slug]),
    ...(userGuides ?? []),
  ].map((guide) => toPublicGuideSummary({ ...guide, ...spanishGuideContent[guide.slug] }));

  return <GuidesClient initialGuides={guides} spanish />;
}
