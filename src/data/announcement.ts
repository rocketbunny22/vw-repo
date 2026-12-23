import type { SiteAnnouncement } from '@/types';
import { runRedis } from '@/lib/redis';

const ANNOUNCEMENT_KEY = 'site:announcement';

let cached: { value: SiteAnnouncement | null; expires: number } | undefined;

export async function getPublicAnnouncement() {
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = await getSiteAnnouncement();
  cached = { value, expires: Date.now() + 60_000 };
  return value;
}

export async function getSiteAnnouncement(): Promise<SiteAnnouncement | null> {
  const value = await runRedis((redis) => redis.get<SiteAnnouncement>(ANNOUNCEMENT_KEY));
  return value && typeof value.message === 'string' && typeof value.updatedAt === 'string'
    ? value
    : null;
}

export async function setSiteAnnouncement(message: string): Promise<SiteAnnouncement> {
  const announcement = { message, updatedAt: new Date().toISOString() };
  await runRedis((redis) => redis.set(ANNOUNCEMENT_KEY, announcement));
  cached = undefined;
  return announcement;
}

export async function clearSiteAnnouncement(): Promise<void> {
  await runRedis((redis) => redis.del(ANNOUNCEMENT_KEY));
  cached = undefined;
}
