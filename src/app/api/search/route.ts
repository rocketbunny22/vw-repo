import { recordWorkflow } from '@/lib/metrics';
import { NextRequest, NextResponse } from 'next/server';
import { generations } from '@/data/generations';
import { diyGuides } from '@/data/diyGuides';
import { getAllPdfs, getPdfSearchTexts, loadLegacyTexts } from '@/data/pdfs';
import { DiyGuide, PdfDocument } from '@/types';
import { spanishGuideContent } from '@/data/diyGuides.es-MX';
import { generationDescriptionsEs, systemNamesEs, toSpanishPath } from '@/lib/localization';
import { getUserGuides } from '@/data/guides';
import { consumeRateLimit, isRedisUnavailableError, redisUnavailableResponse } from '@/lib/redis';
import { diagnosticCode } from '@/lib/diagnosticLookup';
import { requestClientIdentifier, isValidGeneration } from '@/lib/validation';
import { pdfManualPath } from '@/lib/pdfUrls';
import { resolvePdfSearchText } from '@/lib/pdfSearchMerge';
import { normalizeSearch, parseResourceQuery, searchSnippet, type SearchResult } from '@/lib/resourceSearch';

export const dynamic = 'force-dynamic';

const MAX_RESULTS = 80;
const PDF_FILES_PER_BATCH = 8;
const FILES_PER_WINDOW = 128;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const input = searchParams.get('q')?.trim() || '';
    const locale = searchParams.get('locale') === 'es-MX' ? 'es-MX' : 'en';

    if (!input) {
      return NextResponse.json({ results: [] });
    }

    if (input.length > 200) {
      return NextResponse.json({ error: 'Search query is too long' }, { status: 400 });
    }

    const { query, terms, generation, system } = parseResourceQuery(input);
    const requestedGeneration = searchParams.get('gen') || generation;
    const type = searchParams.get('type');
    const page = Number(searchParams.get('page') ?? 1);
    const window = Number(searchParams.get('window') ?? 1);
    if ((type && !['generation', 'guide', 'pdf'].includes(type))
      || (requestedGeneration && !isValidGeneration(requestedGeneration))
      || ![window, page].every(value => Number.isSafeInteger(value) && value >= 1 && value <= 10000)
      || (window > 1 && type && type !== 'pdf')) {
      return NextResponse.json({ error: 'Invalid search filter' }, { status: 400 });
    }
    if (generation && generation !== requestedGeneration) return NextResponse.json({ results: [], total: 0 });
    const fits = (item: { generation: string; system?: string }) =>
      (!requestedGeneration || item.generation === requestedGeneration)
      && (!system || item.system === system);
    if (terms.length === 0) {
      return NextResponse.json({ results: [] });
    }

    const rateLimit = await consumeRateLimit(
      `search:client:${requestClientIdentifier(request)}`,
      60,
      60,
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many searches' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfter) } },
      );
    }

    const pdfs = !type || type === 'pdf'
      ? (await getAllPdfs({ withDownloads: false })).filter((pdf) => pdf.approved !== false && fits(pdf))
      : [];
    // Keep generation records for one file together so its body is fetched once.
    const byFile = new Map<string, PdfDocument[]>();
    for (const pdf of pdfs) {
      const group = byFile.get(pdf.filename);
      if (group) group.push(pdf);
      else byFile.set(pdf.filename, [pdf]);
    }
    const start = (window - 1) * FILES_PER_WINDOW;
    const groups = Array.from(byFile.values()).slice(start, start + FILES_PER_WINDOW);
    const moreFiles = start + groups.length < byFile.size;
    const pdfResults: SearchResult[] = [];
    for (let i = 0; i < groups.length; i += PDF_FILES_PER_BATCH) {
      const batch = await loadLegacyTexts(groups.slice(i, i + PDF_FILES_PER_BATCH).flat());
      const texts = groups.length > 16 && terms.length <= 8
        ? await getPdfSearchTexts(batch, terms)
        : await getPdfSearchTexts(batch);
      pdfResults.push(...searchPdfs(batch, texts, query, terms));
    }

    const includeGuides = window === 1 && (!type || type === 'guide');
    const approvedUserGuides = includeGuides
      ? (await getUserGuides({ publishedOnly: true })).filter((guide) => guide.approved === true)
      : [];
    const allGuides = [...diyGuides, ...approvedUserGuides];
    const searchableGuides = locale === 'es-MX'
      ? allGuides.map((guide) => {
          const translated = spanishGuideContent[guide.slug];
          return translated ? { ...guide, title: translated.title, content: translated.content, tools: translated.tools, parts: translated.parts } : guide;
        })
      : allGuides;

    const includeSpecs = window === 1 && (!type || type === 'generation');
    const matches = [
      ...(includeSpecs ? searchGenerationSystems(query, terms, locale) : []),
      ...(includeSpecs ? searchGenerations(query, terms, locale) : []),
      ...pdfResults,
      ...(includeGuides ? searchGuides(searchableGuides, query, terms, locale) : []),
    ]
      .filter((result) => (!type || result.type === type) && fits(result))
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

    if (page === 1 && window === 1) {
      recordWorkflow(matches.length ? 'search_matches' : moreFiles ? 'search_incomplete' : 'search_no_results');
    }
    const offset = (page - 1) * MAX_RESULTS;
    return NextResponse.json({
      results: matches.slice(offset, offset + MAX_RESULTS), total: matches.length,
      moreResults: offset + MAX_RESULTS < matches.length, moreFiles,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    console.error('Search failed');
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}

function searchPdfs(pdfs: PdfDocument[], searchTexts: ReadonlyMap<string, string>, query: string, terms: string[]): SearchResult[] {
  return pdfs
    .map((pdf): SearchResult | null => {
      const metadata = [
        pdf.title,
        pdf.description,
        pdf.generation,
        pdf.system,
        pdf.model,
        ...(pdf.models || []),
        pdf.originalName,
      ].filter(Boolean).join(' ');

      const metadataScore = scoreText(metadata, query, terms, 12);
      const searchText = resolvePdfSearchText(pdf, searchTexts);
      const bodyScore = scoreText(searchText, query, terms, 3);
      const score = metadataScore + bodyScore + scoreText(pdf.title, query, terms, 14);

      if (score <= 0) return null;

      const context = bodyScore > 0 && searchText
        ? searchSnippet(searchText, terms)
        : undefined;

      return {
        type: 'pdf' as const,
        id: pdf.id,
        title: pdf.title,
        description: context || searchSnippet(pdf.description || '') || pdf.originalName,
        generation: pdf.generation,
        system: pdf.system,
        model: pdf.model || pdf.models?.[0],
        url: pdfManualPath(pdf),
        matchContext: context,
        matchSource: bodyScore > 0 ? 'pdf-text' as const : 'metadata' as const,
        score,
      };
    })
    .filter((result): result is SearchResult => result !== null);
}

function searchGuides(guides: DiyGuide[], query: string, terms: string[], locale: 'en' | 'es-MX'): SearchResult[] {
  return guides
    .map((guide): SearchResult | null => {
      const metadata = [
        guide.title,
        guide.generation,
        guide.system,
        guide.author,
        guide.difficulty,
        guide.tools.join(' '),
        guide.parts.join(' '),
      ].join(' ');

      const metadataScore = scoreText(metadata, query, terms, 10);
      const contentScore = scoreText(guide.content, query, terms, 3);
      const score = metadataScore + contentScore + scoreText(guide.title, query, terms, 14);

      if (score <= 0) return null;

      const context = contentScore > 0 ? searchSnippet(guide.content, terms) : undefined;

      return {
        type: 'guide' as const,
        id: guide.id,
        title: guide.title,
        description: context || searchSnippet(guide.content) || guide.title,
        generation: guide.generation,
        system: guide.system,
        url: locale === 'es-MX' ? toSpanishPath(`/guides/${guide.slug}`) : `/guides/${guide.slug}`,
        matchContext: context,
        matchSource: contentScore > 0 ? 'content' as const : 'metadata' as const,
        score,
      };
    })
    .filter((result): result is SearchResult => result !== null);
}

function searchGenerations(query: string, terms: string[], locale: 'en' | 'es-MX'): SearchResult[] {
  return generations
    .map((generation): SearchResult | null => {
      const text = [
        generation.name,
        generation.slug,
        generation.years,
        locale === 'es-MX' ? generationDescriptionsEs[generation.slug] : generation.description,
        generation.models.join(' '),
      ].join(' ');
      const score = scoreText(text, query, terms, 8);

      if (score <= 0) return null;

      return {
        type: 'generation' as const,
        id: generation.id,
        title: generation.name,
        description: locale === 'es-MX' ? generationDescriptionsEs[generation.slug] : generation.description,
        generation: generation.id,
        url: locale === 'es-MX' ? toSpanishPath(`/generation/${generation.slug}`) : `/generation/${generation.slug}`,
        matchSource: 'metadata' as const,
        score,
      };
    })
    .filter((result): result is SearchResult => result !== null);
}

function searchGenerationSystems(query: string, terms: string[], locale: 'en' | 'es-MX'): SearchResult[] {
  const results: SearchResult[] = [];

  generations.forEach((generation) => {
    generation.systems.forEach((system) => {
      const metadata = [
        generation.name,
        generation.slug,
        generation.models.join(' '),
        system.name,
        locale === 'es-MX' ? systemNamesEs[system.slug] : '',
        system.description,
        system.slug,
        Object.entries(system.specs || {}).map(([key, value]) => `${key} ${value}`).join(' '),
        system.commonIssues?.join(' '),
        system.maintenanceTips?.join(' '),
      ].filter(Boolean).join(' ');

      const metadataScore = scoreText(metadata, query, terms, 8);
      const contentScore = locale === 'es-MX' ? 0 : scoreText(system.content, query, terms, 3);
      const score = metadataScore + contentScore;

      if (score <= 0) return;

      const context = contentScore > 0 ? searchSnippet(system.content, terms) : undefined;

      results.push({
        type: 'generation',
        id: `${generation.slug}-${system.slug}`,
        title: `${generation.name} - ${locale === 'es-MX' ? systemNamesEs[system.slug] || system.name : system.name}`,
        description: locale === 'es-MX'
          ? `Información técnica, especificaciones y recursos de ${systemNamesEs[system.slug]?.toLowerCase() || system.name.toLowerCase()} para ${generation.name}.`
          : context || system.description,
        generation: generation.slug,
        system: system.slug,
        url: locale === 'es-MX'
          ? toSpanishPath(`/systems/${system.slug}?gen=${generation.slug}`)
          : `/systems/${system.slug}?gen=${generation.slug}`,
        matchContext: context,
        matchSource: contentScore > 0 ? 'content' : 'metadata',
        score,
      });
    });
  });

  return results;
}

function scoreText(text: string, query: string, terms: string[], weight: number): number {
  const normalized = normalizeSearch(text);
  if (!normalized) return 0;

  // A standalone code must match a complete token, not a longer part number.
  if (diagnosticCode(query)) return (' ' + normalized + ' ').includes(' ' + query + ' ') ? weight * 5 : 0;
  let score = 0;
  if (normalized.includes(query)) {
    score += weight * 4;
  }

  terms.forEach((term) => {
    if (normalized.includes(term)) {
      score += weight;
    }
  });

  return score;
}
