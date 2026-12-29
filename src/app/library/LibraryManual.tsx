import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import { useLanguage } from '@/components/LanguageProvider';
import UiIcon from '@/components/UiIcon';
import { systemName } from '@/lib/resourceSearch';
import { pdfManualPath, pdfViewUrl } from '@/lib/pdfUrls';
import type { PublicPdfSummary } from '@/types';
import { documentModels, generationName } from './libraryCatalog';

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Preview({ pdf, close }: { pdf: PublicPdfSummary; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const es = useLanguage().locale === 'es-MX';

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`preview-${pdf.id}`}
      onClose={close}
      className="m-auto flex h-[92dvh] max-h-[94dvh] w-[96vw] max-w-5xl flex-col rounded-xl border border-vw-line bg-vw-paper text-vw-dark shadow-xl backdrop:bg-vw-dark/80"
    >
      <header className="flex items-center justify-between gap-4 px-4 py-2">
        <h2 id={`preview-${pdf.id}`} className="line-clamp-2 text-lg font-bold">{pdf.title}</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label={es ? 'Cerrar vista previa' : 'Close preview'} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-vw-steel">
          <UiIcon name="close" />
        </button>
      </header>
      <iframe src={pdfViewUrl(pdf)} className="min-h-0 w-full flex-1 border-y border-vw-line bg-vw-surface" title={pdf.title} />
      <div className="flex flex-wrap items-center justify-end gap-2 p-3 text-sm">
        <span className="mr-auto hidden text-vw-muted sm:inline">PDF · {fileSize(pdf.fileSize)}</span>
        <a href={pdfViewUrl(pdf)} target="_blank" rel="noreferrer" className="btn-secondary">{es ? 'Abrir PDF' : 'Open PDF'}</a>
        <a href={pdf.url} download className="btn-primary">{es ? 'Descargar' : 'Download'}</a>
      </div>
    </dialog>
  );
}

interface ManualProps {
  pdf: PublicPdfSummary;
  grid: boolean;
  countsAvailable: boolean;
  bookmarked: boolean;
  onBookmark: (saved: boolean) => void;
}

export default function LibraryManual({ pdf, grid, countsAvailable, bookmarked, onBookmark }: ManualProps) {
  const es = useLanguage().locale === 'es-MX';
  const [preview, setPreview] = useState(false);
  const system = systemName(pdf.system, es ? 'es-MX' : 'en');
  const vehicle = [generationName(pdf.generation), ...documentModels(pdf)].join(' · ');
  const previewLabel = es ? 'Vista previa' : 'Preview';
  const downloadLabel = es ? 'Descargar' : 'Download';

  return (
    <li className={`group relative flex scroll-mt-20 items-center gap-2 bg-vw-paper px-3 py-4 transition-colors hover:bg-vw-cream sm:gap-4 sm:px-5 ${grid ? 'md:flex-col md:items-start md:rounded-xl md:border md:border-vw-line md:p-5 md:hover:border-vw-gold' : ''}`}>
      <span aria-hidden="true" className="relative flex h-10 w-8 shrink-0 items-end justify-center rounded-sm border border-vw-red/40 bg-vw-red/5 pb-1 text-[10px] font-bold tracking-wide text-vw-red">
        <span className="absolute -top-px -right-px size-3 border-b border-l border-vw-red/50 bg-vw-paper [clip-path:polygon(0_0,100%_100%,0_100%)]" />
        PDF
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-vw-blue">
          <Link
            href={pdfManualPath(pdf)}
            prefetch={false}
            className="[overflow-wrap:anywhere] after:absolute after:inset-0 group-hover:text-vw-link-blue group-hover:underline group-hover:underline-offset-3"
          >
            {pdf.title}
          </Link>
        </h3>
        <p className="mt-1 text-xs leading-5 text-vw-muted sm:text-sm">
          <span className="font-medium text-vw-blue-light">{vehicle}</span> · {system} · {fileSize(pdf.fileSize)}
        </p>
        {grid && pdf.description && <p className="mt-2 hidden text-sm leading-relaxed text-vw-muted md:line-clamp-2">{pdf.description}</p>}
      </div>
      <div className={`flex shrink-0 items-center gap-1 text-sm text-vw-muted ${grid ? 'md:w-full md:flex-wrap md:justify-between md:border-t md:border-vw-line md:pt-3' : 'sm:gap-3'}`}>
        <div className={`text-xs ${grid ? 'hidden md:flex md:w-full md:justify-between' : 'hidden xl:block xl:w-32'}`}>
          {countsAvailable && <div>{pdf.downloads || 0} {es ? 'descargas' : 'downloads'}</div>}
          <time dateTime={pdf.uploadedAt}>{new Date(pdf.uploadedAt).toLocaleDateString(es ? 'es-MX' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' })}</time>
        </div>
        <button type="button" title={previewLabel} aria-label={`${previewLabel} — ${pdf.title}`} onClick={() => setPreview(true)} className="relative flex min-h-11 min-w-10 items-center justify-center gap-1.5 rounded-md font-semibold text-vw-blue hover:text-vw-link-blue hover:underline">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <span className="hidden sm:inline">{previewLabel}</span>
        </button>
        <a href={pdf.url} download aria-label={`${downloadLabel} — ${pdf.title}`} className="btn-secondary relative hidden sm:inline-flex">
          {downloadLabel}
        </a>
        <BookmarkButton
          itemType="pdf"
          itemId={pdf.id}
          initialBookmarked={bookmarked}
          onChange={onBookmark}
          className={grid ? 'relative md:absolute md:top-4 md:right-5' : 'relative'}
        />
      </div>
      {preview && <Preview pdf={pdf} close={() => setPreview(false)} />}
    </li>
  );
}
