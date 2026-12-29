import { getAllPdfs, getMissingPdfSearchTextFilenames, readApprovedFile, getPdfSearchText, mutatePdfs, savePdfSearchText } from '@/data/pdfs';
import { hasVerifiedScan } from './pdfReview';
import { PdfDocument } from '@/types';
import { extractPdfText } from './pdfText';
import { mergePdfSearchTextPatches, sharedPdfInlineText, type PdfSearchTextPatch } from './pdfSearchMerge';

export { mergePdfSearchTextPatches } from './pdfSearchMerge';

export interface PdfSearchTextBackfillResult {
  total: number;
  candidates: number;
  processed: number;
  updated: number;
  skipped: number;
  failed: number;
  failures: Array<{
    id: string;
    title: string;
    reason: string;
  }>;
}

export async function backfillPdfSearchText(options: { force?: boolean } = {}): Promise<PdfSearchTextBackfillResult> {
  const pdfs = await getAllPdfs({ withDownloads: false, withSearchText: true, filter: eligibleForExtraction });
  const missingKeys = await getMissingPdfSearchTextFilenames(pdfs);
  const candidates = pdfs.filter((pdf) => shouldBackfillPdf(pdf, missingKeys, options.force));
  const result: PdfSearchTextBackfillResult = {
    total: pdfs.length,
    candidates: candidates.length,
    processed: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    failures: [],
  };

  const patches = new Map<string, PdfSearchTextPatch>();

  const filenames = [...new Set(candidates.map((pdf) => pdf.filename))];
  for (const filename of filenames) {
    const matching = candidates.filter((pdf) => pdf.filename === filename);
    const pdf = matching[0];
    result.processed += matching.length;

    try {
      const extractedAt = await preparePdfSearchText(filename, pdfs, Boolean(options.force));
      for (const record of pdfs.filter((item) => item.filename === filename)) {
        patches.set(record.id, { searchTextExtractedAt: extractedAt });
      }
      result.updated += matching.length;
    } catch (error) {
      if (error instanceof PdfSearchTextSkippedError) result.skipped += matching.length;
      else result.failed += matching.length;
      result.failures.push({
        id: pdf.id,
        title: pdf.title,
        reason: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  if (patches.size > 0) await applyPdfSearchTextPatches(patches);

  return result;
}

export async function ensurePdfSearchText(pdfs: PdfDocument[]): Promise<PdfDocument[]> {
  const eligible = pdfs.filter(eligibleForExtraction);
  const missingKeys = await getMissingPdfSearchTextFilenames(eligible);
  const missingText = eligible.filter((pdf) => shouldBackfillPdf(pdf, missingKeys));
  if (missingText.length === 0) return pdfs;

  const patches = new Map<string, PdfSearchTextPatch>();

  for (const filename of new Set(missingText.map((pdf) => pdf.filename))) {
    let extractedAt: string;
    try {
      extractedAt = await preparePdfSearchText(filename, eligible, false);
    } catch (error) {
      if (error instanceof PdfSearchTextSkippedError) continue;
      throw error;
    }
    for (const pdf of eligible.filter((item) => item.filename === filename)) {
      patches.set(pdf.id, { searchTextExtractedAt: extractedAt });
    }
  }

  if (patches.size > 0) await applyPdfSearchTextPatches(patches);

  return mergePdfSearchTextPatches(pdfs, patches);
}

async function applyPdfSearchTextPatches(
  patches: ReadonlyMap<string, PdfSearchTextPatch>,
): Promise<void> {
  await mutatePdfs((currentPdfs) => {
    const stillApproved = new Map(patches);
    for (const pdf of currentPdfs) {
      if (!eligibleForExtraction(pdf)) stillApproved.delete(pdf.id);
    }
    return mergePdfSearchTextPatches(currentPdfs, stillApproved);
  });
}

class PdfSearchTextSkippedError extends Error {}

async function preparePdfSearchText(filename: string, pdfs: PdfDocument[], force: boolean): Promise<string> {
  const { text: inlineText, conflict } = sharedPdfInlineText(pdfs, filename);
  if (conflict) throw new PdfSearchTextSkippedError('Records sharing this file have conflicting search text');
  const storedText = await getPdfSearchText(filename);
  if (!force && inlineText && storedText && inlineText !== storedText) {
    throw new PdfSearchTextSkippedError('Stored and inline PDF search text differ');
  }

  let text = force ? undefined : inlineText || storedText;
  if (!text) {
    const approved = pdfs.find(pdf => pdf.filename === filename && eligibleForExtraction(pdf));
    if (!approved) throw new PdfSearchTextSkippedError('No approved record for extraction');
    const buffer = await readApprovedFile(approved);
    if (!buffer) throw new PdfSearchTextSkippedError('Stored PDF file was not found');
    const extraction = await extractPdfText(buffer);
    if ('error' in extraction) throw new PdfSearchTextSkippedError(extraction.error);
    text = extraction.text;
  }
  if (storedText !== text) await savePdfSearchText(filename, text, { overwrite: force });
  return new Date().toISOString();
}

function eligibleForExtraction(pdf: PdfDocument): boolean {
  return pdf.provenance ? pdf.approved === true && hasVerifiedScan(pdf) : pdf.approved !== false;
}

function shouldBackfillPdf(pdf: PdfDocument, missingKeys: ReadonlySet<string>, force = false): boolean {
  return Boolean(eligibleForExtraction(pdf) && pdf.filename && (force || (!pdf.searchText && (!pdf.searchTextExtractedAt || missingKeys.has(pdf.filename)))));
}
