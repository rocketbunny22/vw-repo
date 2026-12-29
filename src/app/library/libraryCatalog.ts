import { generations } from '@/data/generations';
import { normalizeSearch, parseResourceQuery, systemName } from '@/lib/resourceSearch';
import type { PublicPdfSummary } from '@/types';

const generationNames = new Map(generations.map((gen) => [gen.id, gen.name]));

export function generationName(id: string) {
  return generationNames.get(id) || id;
}

export function documentModels(pdf: PublicPdfSummary) {
  return [...new Set([...(pdf.model ? [pdf.model] : []), ...(pdf.models || [])])];
}

export function availableModels(pdfs: PublicPdfSummary[], generation: string) {
  const models = generations.filter((gen) => !generation || gen.id === generation).flatMap((gen) => gen.models);
  const uploaded = pdfs.filter((pdf) => !generation || pdf.generation === generation).flatMap(documentModels);
  return [...new Set([...models, ...uploaded])].sort();
}

interface Filters {
  generation: string;
  model: string;
  system: string;
  query: string;
  sort: string;
  myVehicle: boolean;
}

export function findManuals(pdfs: PublicPdfSummary[], filters: Filters) {
  const { generation, model, system, query, sort, myVehicle } = filters;
  const parsed = parseResourceQuery(query);
  const terms = normalizeSearch(parsed.remaining).split(' ').filter(Boolean);
  const matches = pdfs.filter((pdf) => {
    if (generation && pdf.generation !== generation) return false;
    if (parsed.generation && pdf.generation !== parsed.generation) return false;
    if (system && pdf.system !== system) return false;
    const models = documentModels(pdf);
    // Many older manuals apply to a generation without specifying individual models.
    if (model && (models.length || !myVehicle) && !models.includes(model)) return false;
    if (!terms.length || (parsed.system && parsed.system === pdf.system)) return true;
    const text = normalizeSearch([
      pdf.title, pdf.description, pdf.originalName, pdf.generation, generationName(pdf.generation),
      ...models, systemName(pdf.system, 'en'), systemName(pdf.system, 'es-MX'),
    ].join(' '));
    return terms.every((term) => text.includes(term));
  });

  const byTitle = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  return matches.sort((a, b) => {
    if (sort === 'downloads') return b.downloads - a.downloads || byTitle.compare(a.title, b.title);
    if (sort === 'title') return byTitle.compare(a.title, b.title);
    return Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt) || byTitle.compare(a.title, b.title);
  });
}

export const pageSize = 24;

// One canonical set of inputs for server rendering and subsequent filter changes.
export function libraryQuery(params: Pick<URLSearchParams, 'get'>) {
  const query = new URLSearchParams();
  for (const key of ['generation', 'model', 'system', 'vehicle', 'q', 'sort', 'page']) {
    const value = params.get(key)?.slice(0, key === 'q' ? 200 : 80);
    if (value) query.set(key, value);
  }
  return query;
}

export interface LibraryResult {
  pdfs: PublicPdfSummary[];
  models: string[];
  total: number;
  page: number;
  hasManuals: boolean;
  countsAvailable: boolean;
}
