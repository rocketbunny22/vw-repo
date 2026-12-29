'use client';

import { diagnosticCode } from '@/lib/diagnosticLookup';
import ContributionPrompt from '@/components/ContributionPrompt';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { generations } from '@/data/generations';
import UiIcon from '@/components/UiIcon';
import ResourceSearch from '@/components/ResourceSearch';
import { useLanguage } from '@/components/LanguageProvider';
import { useSelectedVehicle } from '@/components/SelectedVehicleProvider';
import { localizedPath } from '@/lib/localization';
import { parseResourceQuery, systemName, systemNames, type SearchResult } from '@/lib/resourceSearch';

function generationName(id: string) {
  return generations.find((gen) => gen.id === id)?.name || id;
}

function highlight(text: string, terms: string[]) {
  // Only normalized alphanumeric terms from parseResourceQuery reach the pattern.
  if (!terms.length) return text;
  const pattern = new RegExp('(' + terms.join('|') + ')', 'gi');
  return text.split(pattern).map((part, i) => i % 2
    ? <mark key={i} className="rounded-sm bg-vw-gold/20 text-inherit">{part}</mark>
    : part);
}

const labels = {
  en: { all: 'All', pdf: 'Manuals', guide: 'Guides', generation: 'Specs' },
  'es-MX': { all: 'Todo', pdf: 'Manuales', guide: 'Guías', generation: 'Datos' },
};

function BrowseLinks() {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const links = [
    { href: '/library', name: es ? 'Manuales PDF' : 'PDF manuals', icon: 'pdf' },
    { href: '/guides', name: es ? 'Guías de reparación' : 'DIY guides', icon: 'guide' },
    { href: '/#generations', name: es ? 'Generaciones' : 'Generations', icon: 'vehicle' },
  ] as const;
  return (
    <div className="space-y-7">
      <div className="grid gap-3 sm:grid-cols-3">
        {links.map(({ href, name, icon }) => (
          <Link key={href} href={href === '/#generations' ? localizedPath('/', locale) + '#generations' : localizedPath(href, locale)}
            className="group flex items-center gap-3 rounded-xl border border-vw-line bg-vw-paper p-4 font-bold text-vw-blue hover:border-vw-gold">
            <UiIcon name={icon} className="size-6" />{name}
            <span className="ml-auto text-vw-link-blue group-hover:translate-x-0.5" aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
      <div>
        <h2 className="mb-3 text-xl font-semibold text-vw-blue">{es ? 'Explora por sistema' : 'Browse by system'}</h2>
        <div className="flex flex-wrap gap-2">
          {Object.keys(systemNames).map((id) => (
            <Link key={id} href={localizedPath('/systems/' + id, locale)}
              className="rounded-full border border-vw-line bg-vw-paper px-4 py-2.5 text-sm font-medium text-vw-blue hover:border-vw-gold">
              {systemName(id, locale)}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

interface SearchResponse {
  results: SearchResult[];
  total?: number;
  moreResults?: boolean;
  moreFiles?: boolean;
}

function Results({ request, query, reset }: { request: string; query: string; reset: string }) {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const [response, setResponse] = useState<SearchResponse>();
  const [failure, setFailure] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const { generation, terms, system } = parseResourceQuery(query);
  const highlights = generation ? [generation, ...terms] : terms;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch('/api/search?' + request, { signal: controller.signal });
        if (!res.ok) {
          setFailure(res.status);
          return;
        }
        const data = await res.json();
        if (!Array.isArray(data.results)) throw new Error('Invalid search response');
        if (!controller.signal.aborted) setResponse(data);
      } catch {
        if (!controller.signal.aborted) setFailure(500);
      }
    }
    void load();
    return () => controller.abort();
  }, [request, attempt]);

  if (failure === 400) return (
    <p role="alert">{es ? 'Revisa la búsqueda y los filtros.' : 'Check the query and filters.'}{' '}
      <Link href={localizedPath('/search', locale)} className="underline">{es ? 'Limpiar' : 'Clear search'}</Link>
    </p>
  );
  if (failure) {
    return (
      <div role="alert" className="rounded-xl border border-vw-line bg-vw-paper p-5 text-vw-blue">
        <h2 className="text-2xl font-bold">{es ? 'No se pudo completar la búsqueda' : 'Search is temporarily unavailable'}</h2>
        <p className="mt-2">{failure === 429
          ? (es ? 'Espera un minuto antes de volver a intentarlo.' : 'Please wait a minute before searching again.')
          : (es ? 'Inténtalo de nuevo o consulta nuestras guías.' : 'Try again or browse the repair guides.')}</p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button className="btn-primary" onClick={() => { setFailure(undefined); setAttempt(attempt + 1); }}>
            {es ? 'Reintentar' : 'Try again'}
          </button>
          <Link href={localizedPath('/guides', locale)} className="font-semibold text-vw-link-blue hover:underline">{es ? 'Ver guías' : 'Browse guides'} →</Link>
        </div>
      </div>
    );
  }

  if (!response) return <p role="status" className="text-vw-muted">{es ? 'Buscando…' : 'Searching…'}</p>;
  const { results, total = results.length } = response;
  const params = new URLSearchParams(request);
  const section = Number(params.get('window'));
  const page = Number(params.get('page'));
  function link(nextPage: number, nextSection: number) {
    const next = new URLSearchParams(params);
    next.delete('locale');
    next.set('page', String(nextPage));
    next.set('window', String(nextSection));
    return localizedPath('/search', locale) + '?' + next;
  }
  const navigation = (
    <nav className="my-5 flex flex-wrap gap-4" aria-label={es ? 'Más resultados' : 'More results'}>
      {(section > 1 || page > 1) && <Link prefetch={false} className="btn-secondary" href={link(1, 1)}>{es ? 'Volver al inicio' : 'First results'}</Link>}
      {page > 1 && <Link prefetch={false} className="btn-secondary" href={link(page - 1, section)}>{es ? 'Anterior' : 'Previous'}</Link>}
      {response.moreResults && <Link className="btn-primary" prefetch={false} href={link(page + 1, section)}>{es ? 'Siguiente' : 'Next results'}</Link>}
      {response.moreFiles && <Link className="btn-secondary" prefetch={false} href={link(1, section + 1)}>{es ? 'Buscar en más manuales' : 'Search remaining manuals'}</Link>}
    </nav>
  );
  if (!results.length) return (
    <div className="space-y-6">
      <div role="status">
        <h2 className="text-2xl font-bold text-vw-blue">{response.moreFiles || section > 1 || page > 1
          ? (es ? 'Sin resultados en este grupo' : 'No matches in this group')
          : (es ? 'Sin coincidencias' : 'No matches found')}</h2>
        <p className="mt-1 text-vw-muted">{es ? 'Prueba con menos palabras o explora por sistema.' : 'Try fewer words or browse by system.'}</p>
        {reset && <Link className="mt-3 inline-block font-semibold text-vw-link-blue underline" href={reset}>{es ? 'Quitar filtros' : 'Clear filters'}</Link>}
      </div>
      {navigation}
      <ContributionPrompt generation={generation || new URLSearchParams(request).get('gen') || undefined} system={system} />
      <BrowseLinks />
    </div>
  );
  return (
    <>
      <p className="mb-3 text-sm text-vw-muted" role="status">
        {(section > 1 || response.moreFiles) && (es ? 'Grupo ' : 'Group ') + section + ' · '}
        {total > results.length && (es ? 'Página ' : 'Page ') + page + ' · '}
        {total} {es ? (total === 1 ? 'resultado' : 'resultados') : (total === 1 ? 'result' : 'results')}
      </p>
      <ul className="divide-y divide-vw-line overflow-hidden rounded-xl border border-vw-line bg-vw-paper">
        {results.map((result) => (
          <li key={result.type + '-' + result.id}>
            <Link href={result.url} prefetch={false} className="group flex items-start gap-3 px-4 py-4 transition-colors hover:bg-vw-cream focus-visible:-outline-offset-4 sm:gap-4 sm:p-5">
              <span className="hidden size-11 shrink-0 items-center justify-center rounded-lg bg-vw-blue/5 text-vw-blue sm:flex">
                <UiIcon name={result.type} className="size-6" />
              </span>
              <div className="min-w-0 flex-1 wrap-anywhere">
                <p className="mb-1 text-xs font-semibold text-vw-blue-light">
                  {[
                    result.type === 'pdf' ? 'PDF' : result.type === 'guide' ? (es ? 'Guía' : 'DIY guide') : (es ? 'Datos técnicos' : 'Specs'),
                    generationName(result.generation),
                    result.model,
                    result.system && systemName(result.system, locale),
                  ].filter(Boolean).join(' · ')}
                </p>
                <h2 className="text-xl font-bold leading-tight text-vw-blue group-hover:text-vw-link-blue sm:text-2xl">{highlight(result.title, highlights)}</h2>
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-vw-muted sm:text-base">{highlight(result.description, highlights)}</p>
              </div>
              <span className="self-center text-xl text-vw-link-blue group-hover:translate-x-0.5" aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
      {navigation}
    </>
  );
}

function SearchContent() {
  const { locale } = useLanguage();
  const { vehicle } = useSelectedVehicle();
  const es = locale === 'es-MX';
  const params = useSearchParams();
  const path = localizedPath('/search', locale);
  const query = params.get('q')?.trim().slice(0, 200) || '';
  const { generation, system, remaining } = parseResourceQuery(query);
  const type = params.get('type') || '';
  const gen = params.get('gen') || '';
  const url = (q: string, filter = type, selected = gen) => {
    if (!q) return path;
    const queryParams = new URLSearchParams({ q });
    if (filter) queryParams.set('type', filter);
    if (selected) queryParams.set('gen', selected);
    return path + '?' + queryParams;
  };
  const request = new URLSearchParams({ q: query, locale, type, gen,
    page: params.get('page') || '1', window: params.get('window') || '1',
  }).toString();
  const filterClass = 'inline-flex min-h-10 items-center justify-center rounded-full border border-vw-line bg-vw-paper px-3 text-sm font-semibold text-vw-blue hover:border-vw-gold';
  return (
    <>
      <section className="bg-vw-dark px-4 py-6 sm:py-9">
        <div className="mx-auto max-w-4xl">
          <h1 className="mb-4 text-3xl font-bold text-white sm:text-4xl">{es ? 'Buscar en VW Repo' : 'Search VW Repo'}</h1>
          <ResourceSearch key={query} initialQuery={query} />
        </div>
      </section>
      <section className="mx-auto w-full max-w-[58rem] px-4 py-5 sm:py-7">
        {!query ? <BrowseLinks /> : (
          <>
            <nav aria-label={es ? 'Filtrar resultados' : 'Filter results'} className="mb-5 flex flex-wrap items-center gap-2">
              {Object.entries(labels[locale]).map(([key, name]) => {
                const value = key === 'all' ? '' : key;
                return (
                  <Link key={key} href={url(query, value)} scroll={false} aria-current={type === value ? 'page' : undefined}
                    className={filterClass + ' aria-[current=page]:border-vw-blue aria-[current=page]:bg-vw-blue aria-[current=page]:text-white'}>
                    {name}
                  </Link>
                );
              })}
              <Link href={path} className="ml-auto py-2 text-sm font-semibold text-vw-link-blue hover:underline">{es ? 'Limpiar' : 'Clear'}</Link>
            </nav>
            {(generation || system || gen || vehicle) && (
              <div className="mb-4 flex flex-wrap gap-2">
                {(generation || gen) && (
                  <Link href={url(remaining, type, '')} aria-label={(es ? 'Quitar ' : 'Remove ') + generationName(gen || generation)} className={filterClass + ' gap-2 bg-vw-steel'}>
                    {generationName(gen || generation)} <span aria-hidden="true">×</span>
                  </Link>
                )}
                {system && (
                  <Link href={url(generation)} aria-label={(es ? 'Quitar ' : 'Remove ') + systemName(system, locale)} className={filterClass + ' gap-2 bg-vw-steel'}>
                    {systemName(system, locale)} <span aria-hidden="true">×</span>
                  </Link>
                )}
                {vehicle && !generation && !gen && (
                  <Link href={url(query, type, vehicle.generation)} className={filterClass + ' gap-2'}>
                    <UiIcon name="vehicle" />{es ? 'Solo ' : 'Only '}{generationName(vehicle.generation)}
                  </Link>
                )}
              </div>
            )}
            {diagnosticCode(remaining) && (
              <p className="mb-4 text-sm text-vw-muted">
                {es ? 'Un código por sí solo no confirma una avería. Verifica el modelo, año y motor.'
                  : 'A code alone does not identify a failed part. Check the model, year and engine before using a resource.'}
              </p>
            )}
            {generation && gen && generation !== gen && (
              <p role="alert">{es ? 'Las generaciones no coinciden.' : 'The query and generation filter do not match.'}</p>
            )}
            <Results key={request} request={request} query={query} reset={type || gen ? url(query, '', '') : ''} />
          </>
        )}
      </section>
    </>
  );
}

export default function SearchPage() {
  return <Suspense><SearchContent /></Suspense>;
}
