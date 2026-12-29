'use client';

import ContributionPrompt from '@/components/ContributionPrompt';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { generations } from '@/data/generations';
import { useAuth } from '@/components/AuthProvider';
import { useLanguage } from '@/components/LanguageProvider';
import { useSelectedVehicle } from '@/components/SelectedVehicleProvider';
import UiIcon from '@/components/UiIcon';
import { contributionPath } from '@/lib/contributions';
import { systemName, systemNames } from '@/lib/resourceSearch';
import { libraryQuery, generationName, pageSize, type LibraryResult } from './libraryCatalog';
import LibraryManual from './LibraryManual';

const selectStyle = 'min-h-11 min-w-0 w-full rounded-lg border border-vw-line bg-vw-paper px-2 text-sm text-vw-dark hover:border-vw-gold lg:w-40';

export default function LibraryClient({ initial, initialQuery }: { initial: LibraryResult; initialQuery: string }) {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const { user } = useAuth();
  const { vehicle } = useSelectedVehicle();
  const [expanded, setExpanded] = useState(false);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const search = useRef<HTMLInputElement>(null);
  const start = useRef<HTMLDivElement>(null);
  const params = useSearchParams();
  const myVehicle = params.get('vehicle') === '1' && !!vehicle;
  const generation = myVehicle ? vehicle.generation : generations.find((gen) => gen.id === params.get('generation'))?.id || '';
  const request = libraryQuery(params);
  if (myVehicle) {
    request.set('generation', generation);
    request.set('model', vehicle.model);
  }
  const key = request.toString();
  const [result, setResult] = useState({ key: initialQuery, data: initial });
  const [errorKey, setErrorKey] = useState<string>();
  const loading = result.key !== key;
  const { pdfs: visible, models, page, total, hasManuals, countsAvailable } = result.data;

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/pdfs?view=library&' + key, { signal: controller.signal });
        if (!response.ok) throw new Error('Catalog unavailable');
        const data: LibraryResult = await response.json();
        if (!controller.signal.aborted) {
          setResult({ key, data });
          setErrorKey(undefined);
        }
      } catch {
        if (!controller.signal.aborted) setErrorKey(key);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, loading]);
  const model = myVehicle ? vehicle.model : models.find((name) => name === params.get('model')) || '';
  const system = Object.keys(systemNames).find((id) => id === params.get('system')) || '';
  const query = params.get('q') || '';
  const sort = params.get('sort') || 'newest';
  const grid = params.get('view') === 'grid';
  const filters = [generation && generationName(generation), model, system && systemName(system, locale)].filter(Boolean);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetch('/api/user/bookmarks?view=ids', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (Array.isArray(data?.bookmarks?.pdfIds)) setBookmarks(data.bookmarks.pdfIds);
      })
      .catch(() => { /* Bookmarks are optional for browsing. */ });
    return () => controller.abort();
  }, [user]);

  // Keep the list position and filters in the URL for reload, sharing and Back.
  function change(values: Record<string, string>, resetPage = true) {
    const url = new URL(window.location.href);
    for (const [name, value] of Object.entries(values)) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    if (resetPage) {
      url.searchParams.delete('page');
      if (start.current && start.current.getBoundingClientRect().top < 64) start.current.scrollIntoView();
    }
    window.history.replaceState(null, '', url);
    if (values.page) start.current?.scrollIntoView({ block: 'start' });
  }

  function reset() {
    if (search.current) search.current.value = '';
    change({ generation: '', system: '', model: '', q: '', vehicle: '' });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 pt-7 pb-3 sm:pt-10 sm:pb-5">
        <h1 className="text-4xl font-bold text-vw-blue md:text-5xl">{es ? 'Manuales' : 'Manuals'}</h1>
        <Link href={contributionPath('pdf', { generation, system }, locale)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-vw-link-blue hover:underline">
          <span className="text-lg" aria-hidden="true">+</span> {es ? 'Subir PDF' : 'Upload PDF'}
        </Link>
      </header>

      <div ref={start} className="scroll-mt-16" />
      <section aria-label={es ? 'Buscar y filtrar' : 'Search and filter'} className="sticky top-16 z-20 -mx-4 max-h-[60dvh] overflow-y-auto border-y border-vw-line bg-vw-cream px-4 py-3 sm:mx-0 sm:rounded-xl sm:border lg:flex lg:items-center lg:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-vw-line bg-vw-paper px-3 text-vw-muted focus-within:border-vw-blue focus-within:ring-2 focus-within:ring-vw-gold">
            <UiIcon name="search" className="size-5 shrink-0" />
            <input
              ref={search}
              type="search"
              aria-label={es ? 'Buscar manuales' : 'Search manuals'}
              placeholder={es ? 'Buscar manuales' : 'Search manuals'}
              maxLength={200}
              defaultValue={query}
              onChange={(event) => change({ q: event.target.value })}
              className="w-full min-w-0 bg-transparent text-base text-vw-dark placeholder:text-vw-muted focus-visible:outline-none"
            />
          </label>
          <button
            type="button"
            aria-controls="manual-filters"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-vw-blue px-3 text-sm font-semibold text-white lg:hidden"
          >
            {es ? 'Filtros' : 'Filters'} {filters.length > 0 && `(${filters.length})`}
            <UiIcon name="down" className={`size-4 ${expanded ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div id="manual-filters" className={`${expanded ? 'grid' : 'hidden'} mt-3 grid-cols-2 gap-2 lg:mt-0 lg:flex lg:items-center lg:gap-3`}>
          {vehicle && (
            <button
              type="button"
              aria-pressed={myVehicle}
              onClick={() => change({ vehicle: myVehicle ? '' : '1', generation: '', model: '' })}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-vw-line bg-vw-paper px-3 text-sm font-semibold text-vw-blue hover:border-vw-gold aria-pressed:border-vw-blue aria-pressed:bg-vw-blue aria-pressed:text-white"
            >
              <UiIcon name="vehicle" />{es ? 'Mi VW' : 'My VW'}
            </button>
          )}
          <select
            value={generation}
            aria-label={es ? 'Generación' : 'Generation'}
            onChange={(event) => {
              const next = event.target.value;
              change({ generation: next, vehicle: '', model: !next || generations.find(gen => gen.id === next)?.models.includes(model) ? model : '' });
            }}
            className={selectStyle}
          >
            <option value="">{es ? 'Generaciones' : 'All generations'}</option>
            {generations.map((gen) => <option key={gen.id} value={gen.id}>{gen.name}</option>)}
          </select>
          <select
            value={model}
            aria-label={es ? 'Modelo' : 'Model'}
            onChange={(event) => change({ model: event.target.value, vehicle: '', generation })}
            className={selectStyle}
          >
            <option value="">{es ? 'Modelos' : 'All models'}</option>
            {models.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select value={system} aria-label={es ? 'Sistema' : 'System'} onChange={(event) => change({ system: event.target.value })} className={selectStyle}>
            <option value="">{es ? 'Sistemas' : 'All systems'}</option>
            {Object.keys(systemNames).map((id) => (
              <option key={id} value={id}>{systemName(id, locale)}</option>
            ))}
          </select>
        </div>
      </section>

      {(filters.length > 0 || query) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-vw-blue">
          {filters.length > 0 && <span>{filters.join(' · ')}</span>}
          <button type="button" onClick={reset} className="inline-flex min-h-10 items-center gap-1 font-semibold text-vw-link-blue hover:underline">
            <UiIcon name="close" className="size-4" /> {es ? 'Borrar filtros' : 'Clear filters'}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm text-vw-muted">
        <p role="status" className="tabular-nums">
          {loading ? (es ? 'Buscando…' : 'Searching…')
            : total === 1 ? '1 manual' : total + (es ? ' manuales' : ' manuals')}
        </p>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1">
            <span className="hidden sm:inline">{es ? 'Ordenar por' : 'Sort by'}</span>
            <select
              value={sort}
              aria-label={es ? 'Ordenar por' : 'Sort by'}
              onChange={(event) => change({ sort: event.target.value })}
              className="min-h-11 bg-transparent font-semibold text-vw-blue"
            >
              <option value="newest">{es ? 'Más recientes' : 'Newest'}</option>
              <option value="downloads">{es ? 'Más descargados' : 'Most downloads'}</option>
              <option value="title">{es ? 'Título A–Z' : 'Title A–Z'}</option>
            </select>
          </label>
          <div role="group" aria-label={es ? 'Vista' : 'View'} className="hidden rounded-lg border border-vw-line bg-vw-paper p-0.5 md:flex">
            {['list', 'grid'].map((mode) => {
              const isGrid = mode === 'grid';
              const label = isGrid ? (es ? 'Cuadrícula' : 'Grid view') : (es ? 'Lista' : 'List view');
              return (
                <button key={mode} type="button" aria-label={label} title={label} aria-pressed={isGrid === grid} onClick={() => change({ view: isGrid ? 'grid' : '' }, false)} className="grid size-10 place-items-center rounded-md text-vw-blue aria-pressed:bg-vw-blue aria-pressed:text-white">
                  <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={isGrid ? 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' : 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11'} />
                  </svg>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {loading && errorKey === key ? (
        <p role="alert" className="py-6 text-vw-blue">
          {es ? 'No se pudo cargar la biblioteca.' : 'Could not load the library.'}{' '}
          <button className="underline" onClick={() => window.location.reload()}>{es ? 'Reintentar' : 'Retry'}</button>
        </p>
      ) : loading ? null : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-vw-line bg-vw-paper px-4 py-10 text-center">
          <h2 className="text-2xl font-bold text-vw-blue">{es ? 'No se encontraron manuales' : 'No manuals found'}</h2>
          {hasManuals && (
            <button className="btn-primary mt-5" type="button" onClick={reset}>{es ? 'Ver todos los manuales' : 'Show all manuals'}</button>
          )}
        </div>
      ) : (
        <ul className={`divide-y divide-vw-line overflow-hidden rounded-xl border border-vw-line ${grid ? 'md:grid md:grid-cols-2 md:gap-4 md:divide-y-0 md:rounded-none md:border-0 xl:grid-cols-3' : ''}`}>
          {visible.map((pdf) => (
            <LibraryManual
              key={pdf.id}
              pdf={pdf}
              grid={grid}
              countsAvailable={countsAvailable}
              bookmarked={!!user && bookmarks.includes(pdf.id)}
              onBookmark={(saved) => setBookmarks((ids) => saved ? [...ids, pdf.id] : ids.filter((id) => id !== pdf.id))}
            />
          ))}
        </ul>
      )}

      {!loading && !countsAvailable && (
        <p role="status" className="mt-4 text-vw-muted">
          {es ? 'Recuentos de descargas no disponibles.' : 'Download counts are unavailable.'}
          {sort === 'downloads' && (es ? ' Primero los más recientes.' : ' Showing newest first.')}
        </p>
      )}
      {!loading && total > pageSize && (
        <nav aria-label={es ? 'Páginas' : 'Pages'} className="mt-6 flex items-center justify-center gap-4">
          <button type="button" className="btn-secondary disabled:opacity-50" disabled={page === 1} onClick={() => change({ page: String(page - 1) }, false)}>
            {es ? 'Anterior' : 'Previous'}
          </button>
          <span>{page} / {Math.ceil(total / pageSize)}</span>
          <button type="button" className="btn-primary disabled:opacity-50" disabled={page * pageSize >= total} onClick={() => change({ page: String(page + 1) }, false)}>
            {es ? 'Siguiente' : 'Next'}
          </button>
        </nav>
      )}
      <ContributionPrompt generation={generation} system={system} />
    </div>
  );
}
