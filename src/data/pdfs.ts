import { PdfDocument } from '@/types';
import path from 'path';
import { readFile } from 'fs/promises';
import { mutateJsonValue, runRedis } from '@/lib/redis';
import { createHash } from 'node:crypto';

export async function getAllPdfs(options: { withDownloads?: boolean } = {}): Promise<PdfDocument[]> {
  const pdfs = await runRedis((redis) => redis.get<PdfDocument[]>('pdfs'));
  if (!Array.isArray(pdfs) || pdfs.length === 0) return [];
  if (options.withDownloads === false) return pdfs;

  const counters = await runRedis((redis) => redis.mget<Array<number | null>>(
    ...pdfs.map((pdf) => `pdf:downloads:${pdf.id}`),
  ));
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
  const filenames = [...new Set(pdfs
    .filter((pdf) => pdf.searchTextExtractedAt && !pdf.searchText)
    .map((pdf) => pdf.filename))];
  if (filenames.length === 0) return new Map();
  const values = await runRedis((redis) => redis.mget<Array<string | null>>(
    ...filenames.map((filename) => `pdf:search:${filename}`),
  ));
  return new Map(filenames.flatMap((filename, index) => (
    typeof values[index] === 'string' ? [[filename, values[index] as string]] : []
  )));
}

export async function mutatePdfs(updater: (pdfs: PdfDocument[]) => PdfDocument[]): Promise<PdfDocument[]> {
  return mutateJsonValue('pdfs', () => [], updater);
}

export async function savePdfFile(filename: string, buffer: Buffer): Promise<void> {
  await runRedis((redis) => redis.set(`pdf:${filename}`, buffer.toString('base64')));
}

export async function getPdfFile(filename: string): Promise<Buffer | null> {
  if (!isSafePdfFilename(filename)) return null;

  const pdfData = await runRedis((redis) => redis.get<string>(`pdf:${filename}`));
  if (pdfData) {
    return Buffer.from(pdfData, 'base64');
  }

  return getPublicPdfFile(filename);
}

export async function deletePdfFile(filename: string): Promise<void> {
  await runRedis((redis) => redis.del(`pdf:${filename}`, `pdf:search:${filename}`));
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
