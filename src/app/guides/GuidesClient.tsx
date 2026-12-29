'use client';

import ContributionPrompt from '@/components/ContributionPrompt';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { PublicGuideSummary } from '@/types';
import { generations } from '@/data/generations';
import { useAuth } from '@/components/AuthProvider';
import BookmarkButton from '@/components/BookmarkButton';
import UiIcon from '@/components/UiIcon';
import { useSelectedVehicle } from '@/components/SelectedVehicleProvider';
import { difficultyNamesEs, formatTimeEstimateEs, guideSlugsEs, localizedPath } from '@/lib/localization';
import { systemName, systemNames } from '@/lib/resourceSearch';

const selectClass = 'min-h-11 min-w-0 rounded-md border border-vw-line bg-vw-paper px-2 text-base text-vw-dark sm:px-3';

export default function GuidesClient({ initialGuides, spanish = false }: {
  initialGuides: PublicGuideSummary[];
  spanish?: boolean;
}) {
  const locale = spanish ? 'es-MX' : 'en';
  const { user } = useAuth();
  const { vehicle } = useSelectedVehicle();
  const params = useSearchParams();
  const generation = params.get('generation') || '';
  const system = params.get('system') || '';
  const difficulty = params.get('difficulty') || '';
  const [bookmarkedGuideIds, setBookmarkedGuideIds] = useState<string[]>([]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetch('/api/user/bookmarks?view=ids', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (Array.isArray(data?.bookmarks?.guideIds)) setBookmarkedGuideIds(data.bookmarks.guideIds);
      }).catch(() => { /* Optional for guests */ });
    return () => controller.abort();
  }, [user]);

  function updateFilters(changes: Record<string, string>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  }

  const filtered = initialGuides.filter((guide) => (
    (!generation || guide.generation === generation)
    && (!system || guide.system === system)
    && (!difficulty || guide.difficulty === difficulty)
  ));
  const levels = { easy: 'Easy', moderate: 'Moderate', hard: 'Hard' };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-9 lg:px-8">
      <h1 className="mb-2 text-4xl font-bold text-vw-blue">
        {spanish ? 'Guías de reparación' : 'DIY guides'}
      </h1>
      <p className="text-vw-muted">
        {spanish ? 'Elige una guía y marca cada tarea en el modo taller.' : 'Choose a repair and check off tasks in workshop mode.'}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <select className={selectClass} aria-label={spanish ? 'Generación' : 'Generation'}
          value={generation} onChange={(e) => updateFilters({ generation: e.target.value })}>
          <option value="">{spanish ? 'Generaciones' : 'All generations'}</option>
          {generations.map((gen) => <option key={gen.id} value={gen.id}>{gen.name}</option>)}
        </select>
        <select className={selectClass} aria-label={spanish ? 'Sistema' : 'System'}
          value={system} onChange={(e) => updateFilters({ system: e.target.value })}>
          <option value="">{spanish ? 'Sistemas' : 'All systems'}</option>
          {Object.keys(systemNames).map((id) => <option key={id} value={id}>{systemName(id, locale)}</option>)}
        </select>
        <select className={selectClass} aria-label={spanish ? 'Dificultad' : 'Difficulty'}
          value={difficulty} onChange={(e) => updateFilters({ difficulty: e.target.value })}>
          <option value="">{spanish ? 'Dificultad' : 'All levels'}</option>
          {Object.entries(levels).map(([id, name]) => <option key={id} value={id}>{spanish ? difficultyNamesEs[id] : name}</option>)}
        </select>
        {vehicle && (
          <button type="button" onClick={() => updateFilters({ generation: generation === vehicle.generation ? '' : vehicle.generation })}
            aria-pressed={generation === vehicle.generation}
            className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-vw-line bg-vw-paper px-3 font-medium text-vw-blue aria-pressed:bg-vw-blue aria-pressed:text-white">
            <UiIcon name="vehicle" />
            {spanish ? 'Mi VW' : 'My VW'}
          </button>
        )}
      </div>
      <div className="my-2 flex min-h-11 items-center justify-between text-sm text-vw-muted">
        <p role="status">
          {filtered.length} {spanish ? (filtered.length === 1 ? 'guía' : 'guías') : (filtered.length === 1 ? 'guide' : 'guides')}
        </p>
        {(generation || system || difficulty) && (
          <button type="button" onClick={() => updateFilters({ generation: '', system: '', difficulty: '' })}
            className="min-h-11 font-semibold text-vw-link-blue underline">
            {spanish ? 'Borrar filtros' : 'Clear filters'}
          </button>
        )}
      </div>
      {!filtered.length && (
        <div className="rounded-xl border border-dashed border-vw-line bg-vw-paper px-4 py-10 text-center">
          <h2 className="mb-2 text-2xl font-bold text-vw-blue">{spanish ? 'No hay guías con estos filtros' : 'No guides match these filters'}</h2>
          <Link className="text-vw-link-blue underline" href={localizedPath('/library', locale)}>
            {spanish ? 'Consultar manuales' : 'Browse manuals'}
          </Link>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 lg:gap-5">
        {filtered.map((guide) => {
          const gen = generations.find((item) => item.id === guide.generation);
          const englishOnly = spanish && !guideSlugsEs[guide.slug];
          return (
            <article key={guide.id} className="group relative flex min-w-0 gap-3 overflow-hidden rounded-xl border border-vw-line bg-vw-paper transition-colors hover:border-vw-gold sm:gap-5">
              {gen && (
                <div className="relative w-20 shrink-0 bg-vw-blue sm:w-32 lg:w-40">
                  <Image src={gen.image} alt="" fill className="object-cover" sizes="(min-width:1024px) 160px, (min-width:640px) 128px, 80px" />
                  <span className="absolute inset-x-0 bottom-0 bg-vw-dark/90 py-1.5 text-center text-xs font-bold text-white">{gen.name}</span>
                </div>
              )}
              <div className="min-w-0 flex-1 py-4 pr-3 [overflow-wrap:anywhere]">
                <div className="mb-1.5 flex min-h-7 flex-wrap items-center gap-1.5 pr-10 text-xs font-bold text-vw-link-blue">
                  {systemName(guide.system, locale)}
                  {guide.featured && <span className="badge badge-gold">{spanish ? 'Destacada' : 'Featured'}</span>}
                  {englishOnly && <span className="badge badge-blue">En inglés</span>}
                </div>
                <h2 className="text-xl leading-tight font-bold text-vw-blue group-hover:text-vw-link-blue sm:text-2xl">
                  <Link href={localizedPath(`/guides/${guide.slug}`, englishOnly ? 'en' : locale)} className="after:absolute after:inset-0">
                    {guide.title}
                  </Link>
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold capitalize">{spanish ? difficultyNamesEs[guide.difficulty] : guide.difficulty}</span>
                  {guide.timeEstimate && <span>· {spanish ? formatTimeEstimateEs(guide.timeEstimate) : guide.timeEstimate}</span>}
                </div>
                <p className="mt-1 text-sm text-vw-muted">
                  {spanish ? 'Por' : 'By'}{' '}
                  {guide.authorId ? (
                    <Link href={localizedPath(`/users/${encodeURIComponent(guide.author)}`, locale)} className="relative hover:underline">{guide.author}</Link>
                  ) : guide.author}
                  <span className="hidden lg:inline"> · {(guide.views ?? 0).toLocaleString(locale)} {spanish ? 'vistas' : 'views'} · {new Date(guide.createdAt).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}</span>
                </p>
                <BookmarkButton itemType="guide" itemId={guide.id} initialBookmarked={!!user && bookmarkedGuideIds.includes(guide.id)}
                  className="absolute top-2 right-2"
                  onChange={(saved) => setBookmarkedGuideIds((ids) => saved ? [...ids, guide.id] : ids.filter((id) => id !== guide.id))} />
              </div>
            </article>
          );
        })}
      </div>
      <ContributionPrompt primary="guide" generation={generation} system={system} />
    </div>
  );
}
