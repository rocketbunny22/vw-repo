import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/search/route';
import { parseResourceQuery, searchSuggestions, searchSnippet, type SearchResult } from '@/lib/resourceSearch';

const data = vi.hoisted(() => ({ pdfs: vi.fn(), texts: vi.fn(), guides: vi.fn() }));
vi.mock('@/lib/redis', () => ({ consumeRateLimit: async () => ({ allowed: true }) }));
vi.mock('@/data/pdfs', () => ({ getAllPdfs: data.pdfs, getPdfSearchTexts: data.texts }));
vi.mock('@/data/guides', () => ({ getUserGuides: data.guides }));

async function search(params: string): Promise<SearchResult[]> {
  const response = await GET(new NextRequest('http://localhost/api/search?' + params));
  expect(response.status).toBe(200);
  return (await response.json()).results;
}

describe('workshop search', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    data.guides.mockResolvedValue([]);
    data.texts.mockResolvedValue(new Map());
    const manual = {
      id: 'disc', filename: 'brakes.pdf', title: 'Replacing disc brakes', description: 'Removing the front caliper.',
      generation: 'mk1', system: 'brakes', searchText: 'Page 1 of 2 www.cabby-info.com Brakes V V Vo o oll lk ks s sw w wa a',
    };
    data.pdfs.mockResolvedValue([
      manual,
      { ...manual, id: 'second', generation: 'mk2' },
      { ...manual, id: 'other', system: 'engine' },
      { ...manual, id: 'pending', approved: false },
    ]);
  });

  it('suggests words beginning with the typed prefix in either language', () => {
    expect(searchSuggestions('mk1 b', 'en')[0]).toBe('Mk1 Brakes');
    expect(searchSuggestions('fren mk1', 'es-MX')).toContain('Mk1 Frenos');
    expect(searchSuggestions('...', 'en')).toEqual([]);
  });

  it('recognizes generation and system names in English and Spanish', () => {
    expect(parseResourceQuery('MK 1 brakes')).toMatchObject({ generation: 'mk1', system: 'brakes' });
    expect(parseResourceQuery('Suspensión tipo 2')).toMatchObject({ generation: 'type2', system: 'suspension' });
    expect(parseResourceQuery('Mk1 brake light')).toMatchObject({ generation: 'mk1', system: '', terms: ['brake', 'light'] });
    expect(parseResourceQuery('MK12')).toMatchObject({ generation: '' });
  });

  it('prioritizes matching titles and falls back to descriptions for scrambled PDF text', async () => {
    const results = await search('q=mk1+brakes');
    expect(results[0]).toMatchObject({ id: 'disc', type: 'pdf', description: 'Removing the front caliper.' });
    expect(results.every((item) => item.generation === 'mk1' && item.system === 'brakes')).toBe(true);
    expect(data.texts).toHaveBeenCalledWith([expect.objectContaining({ id: 'disc' })]);
  });

  it('applies locale, generation and result type filters before grouping', async () => {
    const results = await search('q=frenos&locale=es-MX&type=generation&gen=mk1');
    expect(results).toEqual([expect.objectContaining({ url: '/es-mx/sistemas/frenos?gen=mk1' })]);
    expect(data.pdfs).not.toHaveBeenCalled();
    expect(data.guides).not.toHaveBeenCalled();
  });

  it('does not count the generation alone as a match for a repair', async () => {
    expect(await search('q=mk1+unknownrepair')).toEqual([]);
  });

  it('cleans source markup and repeated page headers without changing original content', () => {
    expect(searchSnippet('Page 1 of 3 www.example.com\n## **Front** brakes\n- [Caliper](https://example.com)')).toBe('Front brakes Caliper');
  });
});
