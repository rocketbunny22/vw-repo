import { Suspense } from 'react';
import Link from 'next/link';
import { getAllPdfs } from '@/data/pdfs';
import { diyGuides } from '@/data/diyGuides';
import { spanishGuideContent } from '@/data/diyGuides.es-MX';
import { generations } from '@/data/generations';
import { isRedisUnavailableError } from '@/lib/redis';
import { localizedPath, type SiteLocale } from '@/lib/localization';
import { pdfManualPath } from '@/lib/pdfUrls';
import UiIcon from './UiIcon';

function Resource({ title, href, generation, guide }: { title: string; href: string; generation: string; guide?: boolean }) {
  return (
    <li>
      <Link href={href} className="group flex min-h-16 items-center gap-3 border-b border-vw-line py-3 font-semibold text-vw-blue hover:text-vw-link-blue">
        <UiIcon name={guide ? 'guide' : 'pdf'} className="size-5 shrink-0 text-vw-link-blue"/>
        <span className="line-clamp-2 grow group-hover:underline">{title}</span>
        <span className="shrink-0 text-xs text-vw-muted">{generations.find((gen) => gen.id === generation)?.name}</span>
      </Link>
    </li>
  );
}

async function LatestManuals({ locale }: { locale: SiteLocale }) {
  const es = locale === 'es-MX';
  const catalog = await getAllPdfs({ withDownloads: false }).catch((error: unknown) => {
    if (!isRedisUnavailableError(error)) throw error;
    return null;
  });
  if (!catalog) return <p className="py-4 text-vw-muted">{es ? 'Manuales no disponibles por el momento.' : 'Manuals are temporarily unavailable.'}</p>;
  const manuals = catalog
    .filter((pdf) => pdf.approved !== false)
    .sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
  const unique = new Set<string>();
  const recent = manuals.filter(({ filename }) => {
    if (unique.has(filename)) return false;
    unique.add(filename);
    return true;
  }).slice(0, 3);
  if (recent.length) return <ul>{recent.map((pdf) => (
    <Resource key={pdf.id} title={pdf.title} generation={pdf.generation} href={pdfManualPath(pdf)} />
  ))}</ul>;
  return <p className="py-4 text-vw-muted">{es ? 'Aún no hay manuales.' : 'No manuals have been published yet.'}</p>;
}

export default function HomeResources({ locale }: { locale: SiteLocale }) {
  const es = locale === 'es-MX';
  const href = (path: string) => localizedPath(path, locale);
  // Feature guides with consistent procedures in both languages.
  const picks = ['mk1-gti-carburetor-rebuild', 'mk4-gti-18t-turbo-replacement', 'mk2-gti-brake-upgrade'];
  const popular = diyGuides.filter((guide) => picks.includes(guide.slug)).sort((a, b) => b.views - a.views).slice(0, 3);
  return (
    <>
      <div className="grid gap-7 border-t border-vw-line py-8 lg:grid-cols-2 lg:gap-16">
        <section>
          <h2 className="text-2xl font-bold text-vw-blue"><Link className="hover:underline" href={href('/library')}>{es ? 'Manuales recientes' : 'Latest manuals'} →</Link></h2>
          <Suspense fallback={<p className="py-4">{es ? 'Cargando…' : 'Loading manuals…'}</p>}><LatestManuals locale={locale} /></Suspense>
        </section>
        <section>
          <h2 className="text-2xl font-bold text-vw-blue"><Link className="hover:underline" href={href('/guides')}>{es ? 'Guías destacadas' : 'Featured DIY guides'} →</Link></h2>
          <ul>{popular.map((guide) => <Resource guide key={guide.id} title={es ? spanishGuideContent[guide.slug]?.title ?? guide.title : guide.title}
            generation={guide.generation} href={href('/guides/' + guide.slug)} />)}</ul>
        </section>
      </div>
      <p className="pb-6 text-center text-sm font-medium text-vw-muted">
        {generations.length} {es ? 'generaciones' : 'generations'} · {new Set(generations.flatMap((gen) => gen.models)).size} {es ? 'modelos y variantes' : 'models and variants'} · {es ? 'Desde 1938' : 'From 1938 to today'}
      </p>
    </>
  );
}
