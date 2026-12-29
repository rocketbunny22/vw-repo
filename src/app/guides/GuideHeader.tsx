import Link from 'next/link';
import { correctionPath } from '@/lib/feedback';
import BookmarkButton from '@/components/BookmarkButton';
import type { DiyGuide } from '@/types';
import { difficultyNamesEs, formatTimeEstimateEs, localizedPath } from '@/lib/localization';

export default function GuideHeader({ guide, generation, system, spanish = false }: {
  guide: DiyGuide;
  generation?: string;
  system?: string;
  spanish?: boolean;
}) {
  const locale = spanish ? 'es-MX' : 'en';
  return (
    <header className="border-b border-vw-gold/60 bg-vw-blue text-white print:bg-white print:text-black">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-vw-steel print:hidden">
          <Link href={localizedPath('/guides', locale)} className="font-medium text-vw-gold-light hover:underline">
            ← {spanish ? 'Guías' : 'DIY guides'}
          </Link>
          <span aria-hidden="true">/</span>
          {generation} · {system}
        </div>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-3xl leading-tight font-bold text-balance [overflow-wrap:anywhere] sm:text-4xl">{guide.title}</h1>
          <span className="shrink-0 print:hidden [&_button]:bg-vw-paper [&_button]:text-vw-blue">
            <BookmarkButton itemType="guide" itemId={guide.id} />
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-vw-steel print:text-black">
          <span className="badge bg-vw-gold-light text-vw-dark capitalize">
            {spanish ? difficultyNamesEs[guide.difficulty] : guide.difficulty}
          </span>
          {guide.timeEstimate && <span>{spanish ? formatTimeEstimateEs(guide.timeEstimate) : guide.timeEstimate}</span>}
          <span>
            {spanish ? 'Por' : 'By'}{' '}
            {guide.authorId ? (
              <Link href={localizedPath(`/users/${encodeURIComponent(guide.author)}`, locale)} className="underline underline-offset-4">
                {guide.author}
              </Link>
            ) : guide.author}
          </span>
          {!spanish && guide.updatedAt && Number.isFinite(Date.parse(guide.updatedAt)) && (
            <span>
              Updated{' '}
              <time dateTime={guide.updatedAt}>{new Date(guide.updatedAt).toLocaleDateString(locale, { timeZone: 'UTC' })}</time>
            </span>
          )}
          <span>{(guide.views ?? 0).toLocaleString(locale)} {spanish ? 'vistas' : 'views'}</span>
        </div>
        <Link
          href={correctionPath(localizedPath(`/guides/${guide.slug}`, locale), locale)}
          className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-vw-gold-light underline underline-offset-4 print:hidden"
        >
          {spanish ? 'Reportar un error o solicitar el retiro de la guía' : 'Report a correction or request removal'}
        </Link>
      </div>
    </header>
  );
}
