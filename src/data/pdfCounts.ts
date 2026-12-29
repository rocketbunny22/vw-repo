import { ByteCache } from '@/lib/byteCache';
import { runRedis } from '@/lib/redis';
import { measurePdfRead } from '@/lib/pdfReadMetrics';

// Popularity is advisory. Never use this cache for membership or approval.
const counts = new ByteCache<number>(128 * 1024, 60_000);

export async function addCounts<T extends { id: string; downloads: number }>(pdfs: T[], limit = pdfs.length): Promise<T[]> {
  const fresh = new Map<string, number>();
  const missing = pdfs.slice(0, limit).filter(pdf => {
    const value = counts.get(pdf.id);
    if (value !== undefined) fresh.set(pdf.id, value);
    return value === undefined;
  });
  for (let i = 0; i < missing.length; i += 64) {
    const batch = missing.slice(i, i + 64);
    const values = await runRedis(redis => redis.mget<Array<number | null>>(
      ...batch.map(pdf => 'pdf:downloads:' + pdf.id),
    ));
    measurePdfRead('counters', values);
    batch.forEach(({ id }, index) => {
      const value = Number(values[index] || 0);
      counts.set(id, value, id.length * 2 + 8);
      fresh.set(id, value);
    });
  }
  return pdfs.map(pdf => ({
    ...pdf,
    downloads: (pdf.downloads || 0) + (fresh.get(pdf.id) ?? 0),
  }));
}
