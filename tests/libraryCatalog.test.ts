import { describe, expect, it } from 'vitest';
import { availableModels, findManuals } from '@/app/library/libraryCatalog';
import type { PublicPdfSummary } from '@/types';

const base = {
  id: '1', title: 'Front brakes', description: '', system: 'brakes', generation: 'mk1',
  model: 'Rabbit', models: ['Rabbit', 'Golf'], downloads: 5, uploadedAt: '2025-01-01',
  originalName: 'service.pdf', fileSize: 200, url: '/api/pdfs/service.pdf',
} satisfies PublicPdfSummary;
const pdfs = [
  base,
  { ...base, id: '2', title: 'Air intake', model: undefined, models: undefined, system: 'engine', downloads: 7 },
  { ...base, id: '3', generation: 'mk2', model: 'Jetta', models: [], uploadedAt: '2026-02-01' },
  { ...base, id: '4', title: 'Rear brakes', model: 'Caddy', models: [], downloads: 20 },
];
const all = { generation: '', system: '', model: '', sort: 'newest', query: '', myVehicle: false };

describe('manual library', () => {
  it('supports model-first browsing, secondary models and generation changes', () => {
    expect(availableModels(pdfs, '')).toContain('Jetta');
    expect(availableModels(pdfs, 'mk1')).not.toContain('Jetta');
    expect(findManuals(pdfs, { ...all, model: 'Golf' })).toEqual([base]);
  });

  it('includes generation-wide manuals with My VW while excluding other models', () => {
    const filters = { ...all, myVehicle: true, generation: 'mk1', model: 'Golf' };
    expect(findManuals(pdfs, filters)).toEqual([pdfs[1], base]);
    expect(findManuals(pdfs, { ...filters, system: 'brakes' })).toEqual([base]);
  });

  it('combines bilingual metadata search and filters', () => {
    expect(findManuals(pdfs, { ...all, query: 'FRENOS mk1', model: 'Golf' })).toEqual([base]);
    expect(findManuals(pdfs, { ...all, query: 'mk2 frenos', system: 'engine' })).toEqual([]);
  });

  it('orders without changing the original catalog', () => {
    expect(findManuals(pdfs, all)[0].id).toBe('3');
    expect(findManuals(pdfs, { ...all, sort: 'downloads' })[0].id).toBe('4');
    expect(findManuals(pdfs, { ...all, sort: 'title' })[0].id).toBe('2');
    expect(pdfs[0]).toBe(base);
  });
});
