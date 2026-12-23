import type { PdfDocument } from '@/types';
import { measurePdfRead } from '@/lib/pdfReadMetrics';
import { runRedis } from '@/lib/redis';

// Read version and data atomically. Strip legacy inline bodies inside Redis even
// on cold page loads. Only search and backfill need the pre-migration content.
const SNAPSHOT = `
local version = redis.call('GET', KEYS[2]) or '0'
local value = redis.call('GET', KEYS[1]) or '[]'
if ARGV[1] == 'metadata' and string.find(value, '"searchText"', 1, true) then
  local records = cjson.decode(value)
  for _, pdf in ipairs(records) do
    pdf.searchText = nil
    if type(pdf.models) == 'table' and #pdf.models == 0 then pdf.models = nil end
  end
  value = cjson.encode(records)
end
return {version, value}
`;

type Snapshot = { version: number; records: PdfDocument[]; expires: number };
const snapshots = new Map<string, Snapshot>();

export async function readPdfCatalog(includeText: boolean): Promise<PdfDocument[]> {
  const mode = includeText ? 'full' : 'metadata';
  const cached = snapshots.get(mode);
  if (cached && cached.expires > Date.now()) {
    // Never rely on a TTL alone for approval, deletion or author changes.
    const version = await runRedis(redis => redis.get<number>('pdfs:version'));
    measurePdfRead('version', version);
    if (Number(version ?? 0) === cached.version) return cached.records;
  }
  const [version, value] = await runRedis(redis =>
    redis.evalRo<string[], [number, PdfDocument[] | string]>(SNAPSHOT, ['pdfs', 'pdfs:version'], [mode])
  );
  measurePdfRead(mode, value);
  const records = typeof value === 'string' ? JSON.parse(value) as PdfDocument[] : value;
  if (!Array.isArray(records)) throw new Error('Invalid PDF catalog');
  snapshots.set(mode, { version: Number(version), records, expires: Date.now() + 300_000 });
  return records;
}

// Admin diagnostic only. STRLEN reports stored bytes without moving file content
// over the network. Pass every key explicitly and count shared files once.
export async function pdfBandwidthReport() {
  const records = await readPdfCatalog(false);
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
