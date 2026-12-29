import type { Metadata } from 'next';
import Link from 'next/link';
import { correctionPath } from '@/lib/feedback';
import { notFound, permanentRedirect } from 'next/navigation';
import { getApprovedPdf } from '@/data/publicCatalog';
import BookmarkButton from '@/components/BookmarkButton';
import CatalogUnavailable from '@/components/CatalogUnavailable';
import { generations } from '@/data/generations';
import type { PdfDocument } from '@/types';
import { pdfManualPath, pdfViewUrl } from '@/lib/pdfUrls';
import {
  absoluteUrl,
  breadcrumbJsonLd,
  createMetadata,
  jsonLd,
  missingResourceMetadata,
  siteName,
  truncateDescription,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

function manualTitle(title: string) {
  return /\b(?:manual|pdf)\b/i.test(title) ? title : `${title} PDF Manual`;
}

function manualDescription(pdf: PdfDocument) {
  const generation = generations.find((item) => item.id === pdf.generation || item.slug === pdf.generation);
  const models = [...new Set([pdf.model, ...(pdf.models || [])].filter((model): model is string => Boolean(model)))];
  const applicability = [generation?.name || pdf.generation, models.join(', '), pdf.system]
    .filter(Boolean)
    .join(' ');

  return truncateDescription(
    pdf.description || `View and download this Volkswagen ${applicability} technical PDF document, with applicability and file details.`,
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; slug: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const pdf = await getApprovedPdf(id);

  if (pdf === null) return missingResourceMetadata('Manual temporarily unavailable');
  if (!pdf) return missingResourceMetadata('Volkswagen Manual Not Found');

  return createMetadata({
    title: manualTitle(pdf.title),
    description: manualDescription(pdf),
    path: pdfManualPath(pdf),
    type: 'article',
    includeLanguageAlternates: false,
  });
}

export default async function ManualPage({
  params,
}: {
  params: Promise<{ id: string; slug: string }>;
}) {
  const { id, slug } = await params;
  const pdf = await getApprovedPdf(id);
  if (pdf === null) return <CatalogUnavailable resource="manual" />;
  if (!pdf) notFound();

  const canonicalPath = pdfManualPath(pdf);
  if (canonicalPath.split('/').at(-1) !== slug) permanentRedirect(canonicalPath);

  const generation = generations.find((item) => item.id === pdf.generation || item.slug === pdf.generation);
  const system = generation?.systems.find((item) => item.slug === pdf.system || item.id === pdf.system);
  const models = [...new Set([pdf.model, ...(pdf.models || [])].filter((model): model is string => Boolean(model)))];
  const description = manualDescription(pdf);
  const contributorPath = pdf.uploadedBy && pdf.uploadedBy !== 'Deleted user'
    ? `/users/${encodeURIComponent(pdf.uploadedBy)}`
    : undefined;
  const documentJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'DigitalDocument',
    name: pdf.title,
    description,
    url: absoluteUrl(canonicalPath),
    datePublished: pdf.uploadedAt,
    encodingFormat: 'application/pdf',
    isAccessibleForFree: true,
    mainEntityOfPage: absoluteUrl(canonicalPath),
    associatedMedia: {
      '@type': 'MediaObject',
      contentUrl: absoluteUrl(pdf.url),
      encodingFormat: 'application/pdf',
      contentSize: `${pdf.fileSize} bytes`,
    },
    about: [generation?.name, ...models, system?.name || pdf.system]
      .filter(Boolean)
      .map((name) => ({ '@type': 'Thing', name })),
    ...(pdf.uploadedBy ? {
      contributor: {
        '@type': 'Person',
        name: pdf.uploadedBy,
        ...(contributorPath ? { url: absoluteUrl(contributorPath) } : {}),
      },
    } : {}),
    publisher: {
      '@type': 'Organization',
      name: siteName,
      url: absoluteUrl('/'),
    },
  };
  const breadcrumbs = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'PDF Library', path: '/library' },
    { name: pdf.title, path: canonicalPath },
  ]);

  return (
    <div className="flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(documentJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />

      <header className="border-b border-vw-line bg-vw-cream py-6 sm:py-9">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-vw-link-blue">
            <Link href="/library" className="hover:underline">Manuals</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/library?generation=${encodeURIComponent(pdf.generation)}`} className="hover:underline">{generation?.name || pdf.generation}</Link>
            <span aria-hidden="true">/</span>
            <span className="text-vw-muted">{system?.name || pdf.system}</span>
          </nav>
          <h1 className="max-w-3xl text-3xl font-bold text-vw-blue sm:text-4xl">{pdf.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-vw-muted">
            <span className="font-semibold text-vw-red">PDF</span> · {formatFileSize(pdf.fileSize)} · {pdf.downloads || 0} downloads
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-sm sm:text-base">
            <a href={pdf.url} download className="btn-primary inline-flex min-h-11 items-center">Download PDF</a>
            <a href={pdfViewUrl(pdf)} target="_blank" rel="noreferrer" className="btn-secondary inline-flex min-h-11 items-center">Preview</a>
            <BookmarkButton itemId={pdf.id} itemType="pdf" />
          </div>
        </div>
      </header>

      <section className="bg-vw-surface py-6 sm:py-9">
        <div className="mx-auto grid max-w-5xl gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:px-8">
          <article className="min-w-0 rounded-xl border border-vw-line bg-vw-paper p-5 sm:p-7">
            {pdf.description && <p className="mb-6 leading-relaxed text-vw-dark">{pdf.description}</p>}

            <h2 className="text-2xl font-bold text-vw-blue">Vehicle applicability</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-vw-line/70 bg-vw-cream p-4">
                <dt className="text-sm font-medium text-vw-muted">Volkswagen generation</dt>
                <dd className="mt-1 font-semibold text-vw-dark">{generation?.name || pdf.generation}</dd>
              </div>
              <div className="rounded-lg border border-vw-line/70 bg-vw-cream p-4">
                <dt className="text-sm font-medium text-vw-muted">System</dt>
                <dd className="mt-1 font-semibold text-vw-dark">{system?.name || pdf.system}</dd>
              </div>
              <div className="rounded-lg border border-vw-line/70 bg-vw-cream p-4 sm:col-span-2">
                <dt className="text-sm font-medium text-vw-muted">Models</dt>
                <dd className="mt-1 font-semibold text-vw-dark">{models.length > 0 ? models.join(', ') : 'Multiple or unspecified models'}</dd>
              </div>
            </dl>

            <div className="mt-8 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
              Confirm that the document matches your exact model year, engine code, transmission, and market before beginning a repair. Specifications can vary between vehicles.
            </div>

            <h2 className="mt-8 text-2xl font-bold text-vw-blue">Related Volkswagen resources</h2>
            <ul className="mt-4 space-y-3">
              {generation && (
                <li><Link href={`/generation/${generation.slug}`} className="font-medium text-vw-link-blue hover:underline">Browse {generation.name} specifications, guides, and manuals</Link></li>
              )}
              {system && (
                <li><Link href={`/systems/${system.slug}${generation ? `?gen=${generation.slug}` : ''}`} className="font-medium text-vw-link-blue hover:underline">View {generation?.name || 'Volkswagen'} {system.name.toLowerCase()} resources</Link></li>
              )}
              <li><Link href="/guides" className="font-medium text-vw-link-blue hover:underline">Browse Volkswagen DIY guides</Link></li>
            </ul>
          </article>

          <aside className="h-fit min-w-0 rounded-xl border border-vw-line bg-vw-paper p-5 lg:sticky lg:top-24">
            <h2 className="text-xl font-bold text-vw-blue">Document details</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div><dt className="text-vw-muted">Format</dt><dd className="font-medium text-vw-dark">PDF</dd></div>
              <div><dt className="text-vw-muted">File size</dt><dd className="font-medium text-vw-dark">{formatFileSize(pdf.fileSize)}</dd></div>
              <div><dt className="text-vw-muted">Added</dt><dd className="font-medium text-vw-dark">{formatDate(pdf.uploadedAt)}</dd></div>
              <div><dt className="text-vw-muted">Original filename</dt><dd className="[overflow-wrap:anywhere] font-medium text-vw-dark">{pdf.originalName}</dd></div>
              {pdf.provenance?.credit && <div><dt>Credit</dt><dd>{pdf.provenance.credit}</dd></div>}
              {pdf.uploadedBy && (
                <div>
                  <dt className="text-vw-muted">Uploaded by</dt>
                  <dd>{contributorPath ? (
                    <Link href={contributorPath} className="font-medium text-vw-link-blue hover:underline">{pdf.uploadedBy}</Link>
                  ) : pdf.uploadedBy}</dd>
                </div>
              )}
            </dl>
            <Link href={correctionPath(canonicalPath)} className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-vw-link-blue underline underline-offset-4">
              Report a correction or request removal
            </Link>
          </aside>
        </div>
      </section>
    </div>
  );
}
