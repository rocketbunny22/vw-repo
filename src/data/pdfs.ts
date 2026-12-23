import { PdfDocument } from '@/types';
import path from 'path';
import { measurePdfRead } from '@/lib/pdfReadMetrics';
import { readPdfCatalog } from './pdfCatalog';
import { ByteCache } from '@/lib/byteCache';
import { readFile } from 'fs/promises';
import { mutateJsonValue, runRedis } from '@/lib/redis';
import { createHash } from 'node:crypto';

const texts = new ByteCache<{ stamp: string; text: string }>(32 * 1024 * 1024, 900_000);
const files = new ByteCache<{ id: string; buffer: Buffer }>(24 * 1024 * 1024, 600_000);

export async function getAllPdfs(options: {
  withDownloads?: boolean;
  withSearchText?: boolean;
  downloadLimit?: number;
  filter?: (pdf: PdfDocument) => boolean;
} = {}): Promise<PdfDocument[]> {
  const catalog = await readPdfCatalog(options.withSearchText === true);
  const pdfs = options.filter ? catalog.filter(options.filter) : catalog;
  if (!pdfs.length || options.withDownloads === false) return pdfs;

  const counted = pdfs.slice(0, options.downloadLimit);
  if (!counted.length) return pdfs;
  const counters = await runRedis((redis) => redis.mget<Array<number | null>>(
    ...counted.map((pdf) => `pdf:downloads:${pdf.id}`),
  ));
  measurePdfRead('counters', counters);
  return pdfs.map((pdf, index) => ({
    ...pdf,
    downloads: (pdf.downloads || 0) + Number(counters[index] || 0),
  }));
}

const FIND_APPROVED_PDF_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value then return nil end
local pdfs = cjson.decode(value)
for _, pdf in ipairs(pdfs) do
  if pdf[ARGV[1]] == ARGV[2] and pdf.approved ~= false then
    pdf.searchText = nil
    return cjson.encode(pdf)
  end
end
return nil
`;

async function findApprovedPdf(field: 'id' | 'filename', value: string): Promise<PdfDocument | null> {
  const result = await runRedis((redis) => redis.evalRo<string[], PdfDocument | string | null>(
    FIND_APPROVED_PDF_SCRIPT, ['pdfs'], [field, value],
  ));
  if (!result) return null;
  return typeof result === 'string' ? JSON.parse(result) as PdfDocument : result;
}

export async function getApprovedPdfById(id: string): Promise<PdfDocument | null> {
  const pdf = await findApprovedPdf('id', id);
  if (!pdf) return null;
  const counter = await runRedis((redis) => redis.get<number>(`pdf:downloads:${id}`));
  return { ...pdf, downloads: (pdf.downloads || 0) + Number(counter || 0) };
}

export function getApprovedPdfByFilename(filename: string): Promise<PdfDocument | null> {
  return findApprovedPdf('filename', filename);
}

export async function savePdfSearchText(filename: string, text: string, options: { overwrite?: boolean } = {}): Promise<void> {
  // The SDK JSON-deserializes GET/MGET responses. Encode text once so even
  // extracted bodies that happen to be valid JSON return as strings.
  const encoded = JSON.stringify(text);
  await runRedis((redis) => redis.set(`pdf:search:${filename}`, encoded,
    options.overwrite === false ? { nx: true } : undefined));
  texts.delete(filename);
  const digest = createHash('sha1').update(encoded).digest('hex');
  const verified = await runRedis((redis) => redis.evalRo<string[], number>(
    `local value = redis.call('GET', KEYS[1])
return value and redis.sha1hex(value) == ARGV[1] and 1 or 0`,
    [`pdf:search:${filename}`], [digest],
  ));
  if (Number(verified) !== 1) throw new Error('PDF search text verification failed');
}

export async function getPdfSearchText(filename: string): Promise<string | null> {
  const value = await runRedis((redis) => redis.get<unknown>(`pdf:search:${filename}`));
  return typeof value === 'string' ? value : null;
}

export async function getMissingPdfSearchTextFilenames(pdfs: PdfDocument[]): Promise<Set<string>> {
  const filenames = [...new Set(pdfs.filter((pdf) => pdf.searchTextExtractedAt && !pdf.searchText).map((pdf) => pdf.filename))];
  if (filenames.length === 0) return new Set();
  const missing = await runRedis((redis) => redis.evalRo<string[], string[]>(
    `local missing = {}
for i, key in ipairs(KEYS) do
  if redis.call('EXISTS', key) == 0 then table.insert(missing, ARGV[i]) end
end
return missing`,
    filenames.map((filename) => `pdf:search:${filename}`), filenames,
  ));
  return new Set(missing);
}

export async function getPdfSearchTexts(pdfs: PdfDocument[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const missing = new Map<string, string>();
  for (const pdf of pdfs) {
    if (pdf.approved === false || !pdf.searchTextExtractedAt || pdf.searchText) continue;
    const cached = texts.get(pdf.filename);
    if (cached?.stamp === pdf.searchTextExtractedAt) result.set(pdf.filename, cached.text);
    else missing.set(pdf.filename, pdf.searchTextExtractedAt);
  }
  if (!missing.size) return result;
  const filenames = [...missing.keys()];
  const values = await runRedis(redis => redis.mget<Array<string | null>>(
    ...filenames.map(filename => 'pdf:search:' + filename),
  ));
  measurePdfRead('search', values);
  filenames.forEach((filename, index) => {
    const text = values[index];
    if (typeof text !== 'string') return;
    result.set(filename, text);
    texts.set(filename, { stamp: missing.get(filename)!, text }, text.length * 2);
  });
  return result;
}

export async function mutatePdfs(updater: (pdfs: PdfDocument[]) => PdfDocument[]): Promise<PdfDocument[]> {
  return mutateJsonValue('pdfs', () => [], updater);
}

export async function savePdfFile(filename: string, buffer: Buffer): Promise<void> {
  await runRedis((redis) => redis.set(`pdf:${filename}`, buffer.toString('base64')));
  files.delete(filename);
}

export async function getPdfFile(filename: string): Promise<Buffer | null> {
  if (!isSafePdfFilename(filename)) return null;

  const pdfData = await runRedis((redis) => redis.get<string>(`pdf:${filename}`));
  measurePdfRead('file', pdfData);
  if (pdfData) {
    return Buffer.from(pdfData, 'base64');
  }

  return getPublicPdfFile(filename);
}

// Uploads use immutable UUID filenames. Only reuse bytes after the route
// has checked the current approval record and enforced its rate limit.
export async function readApprovedFile(pdf: PdfDocument): Promise<Buffer | null> {
  if (pdf.approved === false) return null;
  const cached = files.get(pdf.filename);
  if (cached?.id === pdf.id) return cached.buffer;
  const buffer = await getPdfFile(pdf.filename);
  if (buffer) files.set(pdf.filename, { id: pdf.id, buffer }, buffer.length);
  return buffer;
}

export async function deletePdfFile(filename: string): Promise<void> {
  await runRedis((redis) => redis.del(`pdf:${filename}`, `pdf:search:${filename}`));
  files.delete(filename);
  texts.delete(filename);
}

export async function incrementPdfDownloads(id: string): Promise<void> {
  await runRedis((redis) => redis.incr(`pdf:downloads:${id}`));
}

export async function deletePdfDownloadCounter(id: string): Promise<void> {
  await runRedis((redis) => redis.del(`pdf:downloads:${id}`));
}

function isSafePdfFilename(filename: string): boolean {
  return path.basename(filename) === filename && filename.endsWith('.pdf');
}

export async function getPublicPdfFile(filename: string): Promise<Buffer | null> {
  if (!isSafePdfFilename(filename)) return null;

  try {
    return await readFile(path.join(process.cwd(), 'public', 'pdfs', filename));
  } catch {
    return null;
  }
}
