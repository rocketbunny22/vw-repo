import type { PdfDocument } from '@/types';
import { measurePdfRead } from '@/lib/pdfReadMetrics';
import { RedisUnavailableError, runRedis } from '@/lib/redis';

// Only public metadata is retained between requests. Admin review and
// backfill get separate, uncached snapshots of the authoritative collection.
const SNAPSHOT = `
local version = redis.call('GET', KEYS[2]) or '0'
local value = redis.call('GET', KEYS[1]) or '[]'
if ARGV[1] ~= 'full' then
  if not string.find(value, '^%s*%[') then return redis.error_reply('Invalid PDF catalog') end
  local visible = {}
  for _, pdf in ipairs(cjson.decode(value)) do
    if ARGV[1] == 'admin' or pdf.approved == true or (pdf.approved == nil and pdf.provenance == nil) then
      if ARGV[1] == 'metadata' then
        pdf.provenance = nil
        pdf.reviewedBy = nil
        if type(pdf.searchText) == 'string' and #pdf.searchText > 0 then
          pdf.inlineVersion = version
        end
      end
      pdf.searchText = nil
      if type(pdf.models) == 'table' and #pdf.models == 0 then pdf.models = nil end
      table.insert(visible, pdf)
    end
  end
  value = #visible == 0 and '[]' or cjson.encode(visible)
end
return {version, value}
`;

type Snapshot = { version: number; records: PdfDocument[]; expires: number };
let snapshot: Snapshot | undefined;
let filling: Promise<PdfDocument[]> | undefined;

export async function readPdfCatalog(includeText: boolean, admin = false): Promise<PdfDocument[]> {
  if (includeText || admin) return loadSnapshot(includeText ? 'full' : 'admin');
  // A concurrent caller may join a cold fill only after checking its version.
  if (filling) await filling;
  const cached = snapshot;
  if (cached && cached.expires > Date.now()) {
    const version = await runRedis(redis => redis.get<number>('pdfs:version'));
    measurePdfRead('version', version);
    if (Number(version ?? 0) === cached.version) return cached.records;
  }
  if (filling) return readPdfCatalog(false);
  filling = loadSnapshot('metadata');
  try {
    return await filling;
  } finally {
    filling = undefined;
  }
}

async function loadSnapshot(mode: 'metadata' | 'admin' | 'full') {
  const [version, value] = await runRedis(redis =>
    redis.evalRo<string[], [number, PdfDocument[] | string]>(SNAPSHOT, ['pdfs', 'pdfs:version'], [mode])
  );
  measurePdfRead(mode === 'full' ? 'full' : 'metadata', value);
  let records: PdfDocument[];
  try {
    records = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Number.isSafeInteger(Number(version)) || !Array.isArray(records)
      || records.some(pdf => !pdf || typeof pdf.id !== 'string' || typeof pdf.filename !== 'string'
        || typeof pdf.title !== 'string' || (pdf.models != null && !Array.isArray(pdf.models))
        || (pdf.approved !== undefined && typeof pdf.approved !== 'boolean'))) {
      throw new Error();
    }
  } catch {
    throw new RedisUnavailableError('Invalid PDF catalog');
  }
  if (mode === 'metadata') snapshot = { version: Number(version), records, expires: Date.now() + 300_000 };
  return records;
}

// Admin diagnostic only. STRLEN reports stored bytes without moving file content
// over the network. Pass every key explicitly and count shared files once.
export async function pdfBandwidthReport() {
  const records = await readPdfCatalog(false, true);
  const files = [...new Set(records.map(pdf => pdf.filename))];
  const [catalogBytes, inlineRecords, fileBytes, textBytes] = await runRedis(redis =>
    redis.evalRo<[], [number, number, number, number]>(`
      local raw = redis.call('GET', KEYS[1]) or '[]'
      local inline, bodies, files = 0, 0, 0
      for _, pdf in ipairs(cjson.decode(raw)) do
        if type(pdf.searchText) == 'string' and #pdf.searchText > 0 then inline = inline + 1 end
      end
      for i = 2, #KEYS, 2 do
        files = files + redis.call('STRLEN', KEYS[i])
        bodies = bodies + redis.call('STRLEN', KEYS[i + 1])
      end
      return {#raw, inline, files, bodies}
    `, ['pdfs', ...files.flatMap(name => [`pdf:${name}`, `pdf:search:${name}`])], [])
  );
  return {
    records: records.length, files: files.length, catalogBytes, inlineRecords, fileBytes, textBytes,
    metadataBytes: Buffer.byteLength(JSON.stringify(records)),
  };
}
