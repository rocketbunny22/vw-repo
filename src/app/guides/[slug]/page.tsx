import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { diyGuides } from '@/data/diyGuides';
import { hasEquivalentSpanishGuide } from '@/data/diyGuides.es-MX';
import { generations } from '@/data/generations';
import { getApprovedGuide } from '@/data/publicCatalog';
import CatalogUnavailable from '@/components/CatalogUnavailable';
import CommentsSection from '@/components/CommentsSection';
import GuideHeader from '@/app/guides/GuideHeader';
import GuideReader from '@/app/guides/GuideReader';
import { splitGuide } from '@/app/guides/guideSteps';
import { absoluteUrl, breadcrumbJsonLd, createMetadata, jsonLd, missingResourceMetadata, siteName, truncateDescription } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const systemsList = [
  { id: 'engine', name: 'Engine' },
  { id: 'suspension', name: 'Suspension' },
  { id: 'brakes', name: 'Brakes' },
  { id: 'electrical', name: 'Electrical' },
  { id: 'transmission', name: 'Transmission' },
  { id: 'body', name: 'Body & Interior' },
  { id: 'cooling', name: 'Cooling System' },
];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getApprovedGuide(slug);

  if (guide === null) return missingResourceMetadata('Guide temporarily unavailable');
  if (!guide) return missingResourceMetadata('DIY Guide Not Found');

  const gen = generations.find((generation) => generation.id === guide.generation);
  const sys = systemsList.find((system) => system.id === guide.system);
  const description = truncateDescription(
    `${guide.title}. Volkswagen ${gen?.name || ''} ${sys?.name.toLowerCase() || 'maintenance'} guide by ${guide.author}.`
  );

  return createMetadata({
    title: /\bguide\b/i.test(guide.title) ? guide.title : `${guide.title} DIY Guide`,
    description,
    path: `/guides/${guide.slug}`,
    image: gen?.image,
    type: 'article',
    includeLanguageAlternates: hasEquivalentSpanishGuide(guide.slug),
  });
}

export default async function GuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = await getApprovedGuide(slug);
  
  if (guide === null) return <CatalogUnavailable resource="guide" />;
  if (!guide) {
    notFound();
  }
  
  const gen = generations.find((g) => g.id === guide.generation);
  const sys = systemsList.find((s) => s.id === guide.system);
  const relatedGuides = diyGuides.filter((item) => (
    item.slug !== guide.slug
    && item.generation === guide.generation
    && item.system === guide.system
  )).slice(0, 3);
  const pagePath = `/guides/${guide.slug}`;
  const guideJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    inLanguage: 'en-US',
    headline: guide.title,
    description: truncateDescription(guide.content),
    url: absoluteUrl(pagePath),
    ...(gen ? { image: absoluteUrl(gen.image) } : {}),
    datePublished: guide.createdAt,
    dateModified: guide.updatedAt || guide.createdAt,
    author: {
      '@type': 'Person',
      name: guide.author,
      ...(guide.authorId ? { url: absoluteUrl(`/users/${encodeURIComponent(guide.author)}`) } : {}),
    },
    publisher: {
      '@type': 'Organization',
      name: siteName,
      url: absoluteUrl('/'),
    },
    about: [
      gen ? `${gen.name} Volkswagen` : 'Volkswagen',
      sys?.name || 'Volkswagen maintenance',
    ],
    mainEntityOfPage: absoluteUrl(pagePath),
    isAccessibleForFree: true,
  };
  const breadcrumbs = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'DIY Guides', path: '/guides' },
    { name: guide.title, path: pagePath },
  ]);
  
  const { intro, steps, tools } = splitGuide(guide.content, diyGuides.includes(guide));
  const progressKey = `vw-guide:en:${guide.id}:${guide.updatedAt || guide.createdAt}`;

  return (
    <div className="flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(guideJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }}
      />
      <GuideHeader guide={guide} generation={gen?.name} system={sys?.name} />
      <section className="flex-1 bg-vw-surface py-5 sm:py-8 print:bg-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <GuideReader
            key={progressKey}
            progressKey={progressKey}
            intro={intro}
            steps={steps}
            tools={[...new Set([...tools, ...(guide.tools ?? [])])]}
            parts={guide.parts ?? []}
          />

          <aside className="mt-8 print:hidden rounded-xl border border-vw-line bg-vw-paper p-6" aria-labelledby="related-resources-title">
            <h2 id="related-resources-title" className="text-2xl font-bold text-vw-blue">Related {gen?.name || 'Volkswagen'} resources</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {gen && (
                <Link href={`/generation/${gen.slug}`} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  {gen.name} Volkswagen specifications and manuals
                </Link>
              )}
              {gen && sys && gen.systems.some((item) => item.slug === guide.system) && (
                <Link href={`/systems/${guide.system}?gen=${gen.slug}`} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  {gen.name} Volkswagen {sys.name.toLowerCase()} specifications and common issues
                </Link>
              )}
              {gen && (
                <Link href={`/library?generation=${gen.id}&system=${guide.system}`} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  {gen.name} {sys?.name.toLowerCase() || ''} PDF manuals
                </Link>
              )}
              {relatedGuides.map((relatedGuide) => (
                <Link key={relatedGuide.id} href={`/guides/${relatedGuide.slug}`} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  {relatedGuide.title}
                </Link>
              ))}
            </div>
          </aside>

          <div className="print:hidden">
            <CommentsSection guideId={guide.id} />
          </div>
        </div>
      </section>
    </div>
  );
}
