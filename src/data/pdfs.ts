import { PdfDocument } from '@/types';
import path from 'path';
import { pdfBucket, isR2Enabled, PdfStorageError } from '@/lib/pdfR2';
import { measurePdfRead } from '@/lib/pdfReadMetrics';
import { addCounts } from './pdfCounts';
import { readPdfCatalog } from './pdfCatalog';
import { ByteCache } from '@/lib/byteCache';
import { readFile } from 'fs/promises';
import { mutateJsonValue, RedisUnavailableError, runRedis } from '@/lib/redis';
import { createHash } from 'node:crypto';

const texts = new ByteCache<{ stamp: string; text: string }>(32 * 1024 * 1024, 900_000);
const files = new ByteCache<{ id: string; digest?: string; buffer: Buffer }>(24 * 1024 * 1024, 600_000);

export async function getAllPdfs(options: {
  withDownloads?: boolean;
  withSearchText?: boolean;
  includePending?: boolean;
  downloadLimit?: number;
  filter?: (pdf: PdfDocument) => boolean;
} = {}): Promise<PdfDocument[]> {
  const catalog = await readPdfCatalog(options.withSearchText === true, options.includePending);
  const pdfs = options.filter ? catalog.filter(options.filter) : catalog;
  if (!pdfs.length || options.withDownloads === false) return pdfs;

  return addCounts(pdfs, options.downloadLimit);
}

const FIND_APPROVED_PDF_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value then return nil end
local pdfs = cjson.decode(value)
for _, pdf in ipairs(pdfs) do
  if pdf[ARGV[1]] == ARGV[2] and (pdf.approved == true or (pdf.approved == nil and pdf.provenance == nil)) then
    if type(pdf.models) == 'table' and #pdf.models == 0 then pdf.models = nil end
    if pdf.provenance then
      pdf.provenance.evidence = nil
      pdf.provenance.scan = nil
    end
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

// The metadata snapshot marks inline bodies with their collection version.
// Legacy rows sharing a filename may have different bodies, so select by ID.
type SearchRow = PdfDocument & { inlineVersion?: string | number };
const inline = new ByteCache<string>(8 * 1024 * 1024, 300_000);

export async function loadLegacyTexts(batch: SearchRow[]): Promise<PdfDocument[]> {
  const found = new Map<string, string>();
  const legacy = batch.filter(pdf => pdf.approved !== false && pdf.inlineVersion != null);
  if (!legacy.length) return batch;
  const version = String(legacy[0].inlineVersion);
  const missing = legacy.filter(pdf => {
    const text = inline.get(version + ':' + pdf.id);
    if (text) found.set(pdf.id, text);
    return !text;
  });
  for (let start = 0; start < missing.length; start += 8) {
    const ids = missing.slice(start, start + 8).map(pdf => pdf.id);
    const rows = await runRedis(redis => redis.evalRo<string[], Array<[string, string]> | null>(`
      if (redis.call('GET', KEYS[2]) or '0') ~= ARGV[1] then return nil end
      local wanted, result = {}, {}
      for i = 2, #ARGV do wanted[ARGV[i]] = true end
      for _, pdf in ipairs(cjson.decode(redis.call('GET', KEYS[1]) or '[]')) do
        if wanted[pdf.id] and pdf.approved ~= false and type(pdf.searchText) == 'string' then
          table.insert(result, {cjson.encode(pdf.id), cjson.encode(pdf.searchText)})
        end
      end
      return result
    `, ['pdfs', 'pdfs:version'], [version, ...ids]));
    if (!rows || rows.length !== ids.length) throw new RedisUnavailableError('PDF catalog changed');
    measurePdfRead('search', rows);
    for (const [id, text] of rows) {
      found.set(id, text);
      inline.set(version + ':' + id, text, text.length * 2);
    }
  }
  return batch.map(pdf => found.has(pdf.id) ? { ...pdf, searchText: found.get(pdf.id) } : pdf);
}

// Avoid transferring definite non-matches on large, cold searches. JSON
// escapes and non-ASCII bodies need the full JS Unicode normalization path.
// Terms are bound arguments, never Lua patterns. 0 means a proven miss,
// nil means no key. Only the former can be reused for this extraction stamp.
const CANDIDATES = String.raw`
  local results = {}
  for i, key in ipairs(KEYS) do
    local raw = redis.call('GET', key)
    local result = false
    if raw then
      result = 0
      if string.find(raw, '[\128-\255]') or string.find(raw, '\\u', 1, true) then
        result = raw
      else
        local lower = string.lower(raw)
        for _, term in ipairs(ARGV) do
          if string.find(lower, term, 1, true) then result = raw break end
        end
      end
    end
    results[i] = result
  end
  return results
`;
const nonMatches = new ByteCache<string>(256 * 1024, 300_000);

export async function getPdfSearchTexts(pdfs: PdfDocument[], terms?: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const missing = new Map<string, string>();
  const fingerprint = terms?.length ? createHash('sha256').update(terms.join(' ')).digest('hex') : null;
  const missKey = (filename: string) => fingerprint + ':' + filename;
  for (const pdf of pdfs) {
    if (pdf.approved === false || !pdf.searchTextExtractedAt || pdf.searchText) continue;
    const cached = texts.get(pdf.filename);
    if (cached?.stamp === pdf.searchTextExtractedAt) result.set(pdf.filename, cached.text);
    else if (!fingerprint || nonMatches.get(missKey(pdf.filename)) !== pdf.searchTextExtractedAt) {
      missing.set(pdf.filename, pdf.searchTextExtractedAt);
    }
  }
  if (!missing.size) return result;
  const filenames = [...missing.keys()];
  const keys = filenames.map(filename => 'pdf:search:' + filename);
  const values = fingerprint && terms
    ? await runRedis(redis => redis.evalRo<string[], Array<string | null | 0>>(CANDIDATES, keys, terms))
    : await runRedis(redis => redis.mget<Array<string | null>>(...keys));
  measurePdfRead('search', values);
  filenames.forEach((filename, index) => {
    const text = values[index];
    if (text === 0 && fingerprint) {
      const key = missKey(filename);
      nonMatches.set(key, missing.get(filename)!, key.length * 2 + 64);
    }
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
  if (isR2Enabled()) {
    await pdfBucket().write(filename, buffer);
  } else {
    await runRedis((redis) => redis.set(`pdf:${filename}`, buffer.toString('base64')));
  }
  files.delete(filename);
}

export async function getPdfFile(filename: string): Promise<Buffer | null> {
  if (!isSafePdfFilename(filename)) return null;

  if (isR2Enabled()) {
    const object = await pdfBucket().read(filename);
    if (object) return object;
  }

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
  if (pdf.approved === false || (pdf.provenance && pdf.approved !== true)) return null;
  const digest = pdf.provenance?.sha256;
  if (pdf.provenance && !digest) throw new PdfStorageError();
  const cached = files.get(pdf.filename);
  if (cached?.id === pdf.id && cached.digest === digest) return cached.buffer;
  const buffer = await getPdfFile(pdf.filename);
  if (buffer) {
    if (digest && createHash('sha256').update(buffer).digest('hex') !== digest) throw new PdfStorageError();
    files.set(pdf.filename, { id: pdf.id, digest, buffer }, buffer.length);
  }
  return buffer;
}

export async function deletePdfFile(filename: string): Promise<void> {
  if (isR2Enabled()) await pdfBucket().remove(filename);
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
