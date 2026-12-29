import { DiyGuide } from '@/types';
import { mutateJsonValue, runRedis } from '@/lib/redis';

let published: { version: number; records: DiyGuide[]; expires: number } | undefined;

async function publishedGuides(): Promise<DiyGuide[]> {
  const cached = published;
  if (cached && cached.expires > Date.now()) {
    const version = await runRedis(redis => redis.get<number>('user_guides:version'));
    if (Number(version ?? 0) === cached.version) return cached.records;
  }
  const [version, rows] = await runRedis(redis => redis.evalRo<[], [number, DiyGuide[]]>(`
    local raw = redis.call('GET', KEYS[1]) or '[]'
    local rows = {}
    for _, guide in ipairs(cjson.decode(raw)) do
      if guide.approved == true then
        guide.review = nil
        table.insert(rows, cjson.encode(guide))
      end
    end
    return {redis.call('GET', KEYS[2]) or '0', rows}
  `, ['user_guides', 'user_guides:version'], []));
  const records = rows.filter(row => row.approved === true).map(row => ({
    ...row,
    tools: Array.isArray(row.tools) ? row.tools : [],
    parts: Array.isArray(row.parts) ? row.parts : [],
  }));
  published = { version: Number(version), records, expires: Date.now() + 300_000 };
  return records;
}

export async function getUserGuides(options: { publishedOnly?: boolean } = {}): Promise<DiyGuide[]> {
  if (options.publishedOnly) return publishedGuides();
  const guides = await runRedis((redis) => redis.get<DiyGuide[]>('user_guides'));
  return Array.isArray(guides) ? guides : [];
}

export async function mutateUserGuides(updater: (guides: DiyGuide[]) => DiyGuide[]): Promise<DiyGuide[]> {
  return mutateJsonValue('user_guides', () => [], updater);
}

// The editor needs its own progress list and, when resuming, one private body.
// Avoid transferring unrelated drafts or internal reviewer evidence.
export async function getContributions(ownerId: string, id: string | null) {
  const rows = await runRedis(redis => redis.evalRo<string[], DiyGuide[]>(`
    local rows = {}
    for _, guide in ipairs(cjson.decode(redis.call('GET', KEYS[1]) or '[]')) do
      if guide.authorId == ARGV[1] and (ARGV[2] == '' or guide.id == ARGV[2]) then
        local review = guide.review
        if review then
          review.rights = nil
          local last = review.decisions and review.decisions[#review.decisions]
          review.decisions = nil
          if last and last.status ~= 'approved' then
            review.decisions = {{status=last.status, note=last.note}}
          end
        end
        if ARGV[2] == '' then
          guide.content = nil
          guide.tools = nil
          guide.parts = nil
        end
        table.insert(rows, cjson.encode(guide))
      end
    end
    return rows
  `, ['user_guides'], [ownerId, id ?? '']));
  return rows.filter(row => row.authorId === ownerId).map(row => ({
    ...row,
    tools: Array.isArray(row.tools) ? row.tools : [],
    parts: Array.isArray(row.parts) ? row.parts : [],
  }));
}
