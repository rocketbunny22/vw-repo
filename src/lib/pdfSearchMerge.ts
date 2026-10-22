import type { PdfDocument } from '@/types';

export type PdfSearchTextPatch = Pick<PdfDocument, 'searchTextExtractedAt'>;

export function resolvePdfSearchText(pdf: PdfDocument, storedTexts: ReadonlyMap<string, string>): string {
  return pdf.searchText || storedTexts.get(pdf.filename) || '';
}

export function sharedPdfInlineText(pdfs: PdfDocument[], filename: string): { text?: string; conflict: boolean } {
  const texts = [...new Set(pdfs.filter((pdf) => pdf.filename === filename && pdf.searchText).map((pdf) => pdf.searchText as string))];
  return { text: texts[0], conflict: texts.length > 1 };
}

export function mergePdfSearchTextPatches(
  currentPdfs: PdfDocument[],
  patches: ReadonlyMap<string, PdfSearchTextPatch>,
): PdfDocument[] {
  return currentPdfs.map((pdf) => {
    const patch = patches.get(pdf.id);
    return patch ? { ...pdf, ...patch, searchText: undefined } : pdf;
  });
}
