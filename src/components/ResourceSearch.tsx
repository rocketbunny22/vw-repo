'use client';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import UiIcon from '@/components/UiIcon';
import { useLanguage } from '@/components/LanguageProvider';
import { localizedPath } from '@/lib/localization';
import { searchSuggestions } from '@/lib/resourceSearch';

const historyKey = 'vw-repo-recent-searches';

function recentSearches(): string[] {
  try {
    const items = JSON.parse(localStorage.getItem(historyKey) || '[]');
    return Array.isArray(items) ? items.filter((item) => typeof item === 'string').slice(0, 4) : [];
  } catch {
    return [];
  }
}

export default function ResourceSearch({ initialQuery = '' }: { initialQuery?: string }) {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const router = useRouter();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialQuery);
  const [recent, setRecent] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(-1);
  const query = value.trim();
  const options = open ? (query ? searchSuggestions(query, locale) : recent) : [];
  const expanded = options.length > 0;
  const path = localizedPath('/search', locale);

  function close() {
    setOpen(false);
    setSelected(-1);
  }

  function submit(term: string) {
    if (!term) return;
    close();
    input.current?.blur();
    setValue(term);
    const items = [term, ...recentSearches().filter((item) => item.toLowerCase() !== term.toLowerCase())].slice(0, 4);
    try {
      localStorage.setItem(historyKey, JSON.stringify(items));
    } catch {
      // Browsing without storage still permits searching.
    }
    router.push(path + '?' + new URLSearchParams({ q: term }));
  }

  return (
    <form role="search" action={path}
      className="relative flex w-full items-center gap-1.5 rounded-xl border border-vw-line bg-vw-paper p-1.5 text-left text-vw-dark shadow-lg focus-within:ring-2 focus-within:ring-vw-gold"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
      onSubmit={(event) => {
        event.preventDefault();
        submit(options[selected] ?? query);
      }}
    >
      <UiIcon name="search" className="ml-2 size-5 shrink-0 text-vw-blue sm:ml-3" />
      <input ref={input} type="search" name="q" role="combobox" autoComplete="off" maxLength={200} required
        aria-label={es ? 'Buscar manuales, guías y especificaciones' : 'Search manuals, guides and specifications'}
        aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && selected >= 0 ? listId + '-' + selected : undefined}
        className="min-w-0 flex-1 px-1 py-2 text-base font-normal text-vw-dark placeholder:text-vw-muted focus:outline-none sm:px-2 sm:text-lg"
        placeholder={es ? 'Modelo o reparación' : 'Model or repair'}
        value={value}
        onChange={(event) => { setValue(event.target.value); setOpen(true); setSelected(-1); }}
        onFocus={() => { setRecent(recentSearches()); setOpen(true); }}
        onClick={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded) {
            event.preventDefault();
            close();
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            setOpen(true);
            if (!expanded) return;
            event.preventDefault();
            const next = event.key === 'ArrowDown' ? selected + 1 : selected - 1;
            const index = next < 0 ? options.length - 1 : next % options.length;
            setSelected(index);
            document.getElementById(listId + '-' + index)?.scrollIntoView({ block: 'nearest' });
          }
        }}
      />
      <button type="submit" className="min-h-11 rounded-lg bg-vw-gold px-4 text-base font-bold text-vw-dark transition-colors hover:bg-vw-gold-light sm:min-h-12 sm:px-7">
        {es ? 'Buscar' : 'Search'}
      </button>
      {expanded && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 max-h-[38dvh] overflow-y-auto rounded-xl border border-vw-line bg-vw-paper text-base shadow-xl">
          <div className="flex items-center justify-between bg-vw-cream px-4 py-2 text-xs font-semibold text-vw-muted">
            <span>{query ? (es ? 'Sugerencias' : 'Suggestions') : (es ? 'Búsquedas recientes' : 'Recent searches')}</span>
            {!query && (
              <button type="button" className="py-1 text-vw-link-blue hover:underline"
                onClick={() => {
                  try { localStorage.removeItem(historyKey); } catch { /* Storage is optional. */ }
                  setRecent([]);
                  input.current?.focus();
                  close();
                }}>
                {es ? 'Borrar historial' : 'Clear history'}
              </button>
            )}
          </div>
          <ul id={listId} role="listbox" aria-label={es ? 'Búsquedas' : 'Searches'}>
            {options.map((term, index) => (
              <li key={term} role="option" aria-selected={selected === index} id={listId + '-' + index}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-4 py-2 font-medium hover:bg-vw-steel aria-selected:bg-vw-steel"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => submit(term)}>
                <span className="truncate">{term}</span><span aria-hidden="true" className="text-vw-muted">↗</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
