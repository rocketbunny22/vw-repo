import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import GuideHeader from '@/app/guides/GuideHeader';
import GuideReader from '@/app/guides/GuideReader';
import { splitGuide } from '@/app/guides/guideSteps';
import CommentsSection from '@/components/CommentsSection';
import { diyGuides } from '@/data/diyGuides';
import { hasEquivalentSpanishGuide, spanishGuideContent } from '@/data/diyGuides.es-MX';
import { getApprovedGuide } from '@/data/publicCatalog';
import CatalogUnavailable from '@/components/CatalogUnavailable';
import { generations } from '@/data/generations';
import { absoluteUrl, breadcrumbJsonLd, createMetadata, jsonLd, missingResourceMetadata, siteName, truncateDescription } from '@/lib/seo';
import { englishGuideSlug, guideSlugsEs, systemNamesEs, toSpanishPath } from '@/lib/localization';

export const dynamic = 'force-dynamic';

export function generateStaticParams() {
  return diyGuides.filter((guide) => spanishGuideContent[guide.slug]).map((guide) => ({ slug: guideSlugsEs[guide.slug] }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const englishSlug = englishGuideSlug(slug);
  const guide = await getApprovedGuide(englishSlug);
  if (guide === null) return missingResourceMetadata('Guía no disponible por el momento');
  if (!guide) return missingResourceMetadata('Guía no encontrada');
  if (!Object.hasOwn(spanishGuideContent, englishSlug)) {
    return {
      title: guide.title,
      alternates: { canonical: absoluteUrl(`/guides/${guide.slug}`) },
      robots: { index: false, follow: true },
    };
  }
  const translated = spanishGuideContent[englishSlug];

  const generation = generations.find((item) => item.id === guide.generation);
  return createMetadata({
    title: translated.title,
    description: truncateDescription(`${translated.title}. Procedimiento Volkswagen paso a paso con herramientas, refacciones y tiempo estimado.`),
    path: toSpanishPath(`/guides/${englishSlug}`),
    image: generation?.image,
    type: 'article',
    locale: 'es-MX',
    includeLanguageAlternates: hasEquivalentSpanishGuide(englishSlug),
  });
}

export default async function SpanishGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const englishSlug = englishGuideSlug(slug);
  const guide = await getApprovedGuide(englishSlug);
  if (guide === null) return <CatalogUnavailable resource="guide" />;
  if (!guide) notFound();
  if (!Object.hasOwn(spanishGuideContent, englishSlug)) permanentRedirect(`/guides/${guide.slug}`);
  const translated = spanishGuideContent[englishSlug];
  const canonicalPath = toSpanishPath(`/guides/${englishSlug}`);
  if (slug !== (guideSlugsEs[englishSlug] || englishSlug)) permanentRedirect(canonicalPath);

  const generation = generations.find((item) => item.id === guide.generation);
  const relatedGuides = diyGuides.filter((item) => (
    item.slug !== guide.slug
    && item.generation === guide.generation
    && item.system === guide.system
    && Boolean(spanishGuideContent[item.slug])
  )).slice(0, 3);
  const path = canonicalPath;
  const article = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    inLanguage: 'es-MX',
    headline: translated.title,
    description: truncateDescription(translated.content),
    url: absoluteUrl(path),
    ...(generation ? { image: absoluteUrl(generation.image) } : {}),
    author: {
      '@type': 'Person',
      name: guide.author,
      ...(guide.authorId ? { url: absoluteUrl(`/users/${encodeURIComponent(guide.author)}`) } : {}),
    },
    publisher: { '@type': 'Organization', name: siteName, url: absoluteUrl('/') },
    mainEntityOfPage: absoluteUrl(path),
    isAccessibleForFree: true,
  };
  const breadcrumbs = breadcrumbJsonLd([
    { name: 'Inicio', path: '/es-mx' },
    { name: 'Guías', path: '/es-mx/guias' },
    { name: translated.title, path },
  ]);

  const { intro, steps, tools } = splitGuide(translated.content, true);
  const progressKey = `vw-guide:es-MX:${guide.id}:${guide.updatedAt || guide.createdAt}`;

  return (
    <div className="flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(article) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      <GuideHeader guide={{ ...guide, title: translated.title }} generation={generation?.name} system={systemNamesEs[guide.system]} spanish />
      <section className="flex-1 bg-vw-surface py-5 sm:py-8 print:bg-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <GuideReader
            key={progressKey}
            progressKey={progressKey}
            intro={intro}
            steps={steps}
            tools={[...new Set([...tools, ...(translated.tools ?? [])])]}
            parts={translated.parts ?? []}
            spanish
          />

          <aside className="mt-8 print:hidden rounded-xl border border-vw-line bg-vw-paper p-6" aria-labelledby="recursos-relacionados-title">
            <h2 id="recursos-relacionados-title" className="text-2xl font-bold text-vw-blue">Recursos relacionados del Volkswagen {generation?.name}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {generation && (
                <Link href={toSpanishPath(`/generation/${generation.slug}`)} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  Especificaciones y manuales del Volkswagen {generation.name}
                </Link>
              )}
              {generation?.systems.some((item) => item.slug === guide.system) && (
                <Link href={toSpanishPath(`/systems/${guide.system}?gen=${generation.slug}`)} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  {systemNamesEs[guide.system]} del Volkswagen {generation.name}: especificaciones y problemas
                </Link>
              )}
              {generation && (
                <Link href={toSpanishPath(`/library?generation=${generation.id}&system=${guide.system}`)} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  Manuales PDF de {systemNamesEs[guide.system]?.toLowerCase()} para {generation.name}
                </Link>
              )}
              {relatedGuides.map((relatedGuide) => (
                <Link key={relatedGuide.id} href={toSpanishPath(`/guides/${relatedGuide.slug}`)} className="rounded-lg border border-vw-line bg-vw-cream p-4 font-medium text-vw-link-blue hover:border-vw-gold hover:underline">
                  {spanishGuideContent[relatedGuide.slug].title}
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
