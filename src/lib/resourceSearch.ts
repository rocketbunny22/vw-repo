import { diagnosticCode } from '@/lib/diagnosticLookup';
import { generations } from '@/data/generations';
import { systemNamesEs, type SiteLocale } from '@/lib/localization';

export interface SearchResult {
  type: 'generation' | 'pdf' | 'guide';
  id: string;
  title: string;
  description: string;
  generation: string;
  system?: string;
  model?: string;
  url: string;
  matchContext?: string;
  matchSource?: 'metadata' | 'content' | 'pdf-text';
  score: number;
}

export const systemNames: Record<string, string> = {
  engine: 'Engine', suspension: 'Suspension', brakes: 'Brakes', electrical: 'Electrical',
  transmission: 'Transmission', body: 'Body', cooling: 'Cooling',
};

export function systemName(id: string, locale: SiteLocale) {
  return (locale === 'es-MX' ? systemNamesEs[id] : systemNames[id]) || id;
}

export function normalizeSearch(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

const generationPattern = /\b(mk\s*([1-8])|(?:type|tipo)\s*([12]))\b/i;
const systemAliases: Record<string, string> = {
  brake: 'brakes', freno: 'brakes', frenos: 'brakes', motor: 'engine',
  electrico: 'electrical', transmision: 'transmission', carroceria: 'body', enfriamiento: 'cooling',
};

// A generation is a constraint. Search the remaining words independently so
// e.g. "Mk1 alternator" does not match every document mentioning Mk1.
export function parseResourceQuery(input: string) {
  const aliases = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii'];
  input = input.replace(/\bmk[ -]?(v?i{1,3}|iv|v)\b/i, (original, roman: string) => {
    const index = aliases.indexOf(roman.toLowerCase());
    return index < 0 ? original : 'mk' + (index + 1);
  });
  const match = input.match(generationPattern);
  const generation = match ? (match[2] ? 'mk' + match[2] : 'type' + match[3]) : '';
  const remaining = input.replace(generationPattern, '').trim();
  const normalized = diagnosticCode(remaining)?.toLowerCase() || normalizeSearch(remaining);
  const systemWord = normalized.replace(/^sistema (de )?/, '').replace(/ system$/, '').replace(/ e interior$/, '');
  const system = Object.hasOwn(systemNames, systemWord) ? systemWord
    : Object.hasOwn(systemAliases, systemWord) ? systemAliases[systemWord] : '';
  const query = system || normalized || generation;
  const terms = [...new Set(query.split(' ').filter((term) => term.length > 1))];
  return { query, terms, system, generation, remaining };
}

export function searchSnippet(text: string, terms: string[] = []): string | undefined {
  const lower = text.toLowerCase();
  const match = terms.map((term) => lower.indexOf(term)).filter((index) => index >= 0);
  const start = match.length ? Math.max(0, Math.min(...match) - 64) : 0;
  const clean = text.slice(start, start + 270)
    .replace(/\b(?:page|página)\s+\d+\s+(?:of|de)\s+\d+/gi, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '')
    .replace(/(^|\n)\s*[-+>]\s+/g, ' ')
    .replace(/[#*`_]+/g, '')
    .replace(/\s+/g, ' ').trim();
  // PDF extraction sometimes repeats individual glyphs throughout a heading.
  if (!clean || /(?:\b[a-z]{1,3}\s+){7}/i.test(clean) || clean.includes('�')) return undefined;
  const snippet = clean.length > 175 ? clean.slice(0, 175).replace(/\s+\S*$/, '') + '…' : clean;
  return start ? '…' + snippet : snippet;
}

export function searchSuggestions(query: string, locale: SiteLocale) {
  const normalized = normalizeSearch(query);
  if (!normalized) return [];
  const terms = normalized.split(' ');
  const systems = Object.keys(systemNames).map((id) => systemName(id, locale));
  const options = [
    ...systems,
    ...generations.flatMap((gen) => gen.models),
    ...generations.flatMap((gen) => {
      const available = gen.systems.map((item) => systemName(item.slug, locale));
      return [gen.name, ...[...gen.models, ...available].map((name) => gen.name + ' ' + name)];
    }),
  ];
  return [...new Set(options)].filter((option) => {
    const text = normalizeSearch(option);
    const words = text.split(' ');
    return text !== normalized && terms.every((term) => words.some((word) => word.startsWith(term)));
  }).slice(0, 5);
}
