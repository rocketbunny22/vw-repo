import { generations } from '@/data/generations';
import { getApprovedPdfs } from '@/data/publicCatalog';
import { availableModels, findManuals, pageSize, type LibraryResult } from '@/app/library/libraryCatalog';
import { toPublicPdfSummary } from '@/lib/publicSummaries';
import { systemNames } from '@/lib/resourceSearch';
import { addCounts } from './pdfCounts';
import { isRedisUnavailableError, redisIncident } from '@/lib/redis';

export async function libraryPage(params: URLSearchParams): Promise<LibraryResult | null> {
  const catalog = await getApprovedPdfs();
  if (catalog === null) return null;
  const generation = generations.find(gen => gen.id === params.get('generation'))?.id || '';
  const models = availableModels(catalog, generation);
  const model = models.find(name => name === params.get('model')) || '';
  const system = Object.keys(systemNames).find(id => id === params.get('system')) || '';
  const sort = params.get('sort') || 'newest';
  const filters = { generation, model, system, query: params.get('q') || '', myVehicle: params.get('vehicle') === '1' };
  const matches = findManuals(catalog.map(toPublicPdfSummary), { ...filters, sort: sort === 'downloads' ? 'newest' : sort });
  const requested = Number(params.get('page'));
  const last = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(last, requested) : 1;
  const start = (page - 1) * pageSize;
  let pdfs = matches.slice(start, start + pageSize);
  let countsAvailable = true;
  try {
    // Only popularity sorting needs counts outside the visible page.
    pdfs = sort === 'downloads'
      ? findManuals(await addCounts(matches), { ...filters, sort }).slice(start, start + pageSize)
      : await addCounts(pdfs);
  } catch (error) {
    if (!isRedisUnavailableError(error)) throw error;
    redisIncident('counters', error);
    countsAvailable = false;
  }
  return { pdfs, models, total: matches.length, page, hasManuals: !!catalog.length, countsAvailable };
}
