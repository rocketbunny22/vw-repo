import type { SiteAnnouncement } from '@/types';
import { runRedis } from '@/lib/redis';

const ANNOUNCEMENT_KEY = 'site:announcement';

export async function getSiteAnnouncement(): Promise<SiteAnnouncement | null> {
  const value = await runRedis((redis) => redis.get<SiteAnnouncement>(ANNOUNCEMENT_KEY));
  return value && typeof value.message === 'string' && typeof value.updatedAt === 'string'
    ? value
    : null;
}

export async function setSiteAnnouncement(message: string): Promise<SiteAnnouncement> {
  const announcement = { message, updatedAt: new Date().toISOString() };
  await runRedis((redis) => redis.set(ANNOUNCEMENT_KEY, announcement));
  return announcement;
}

export async function clearSiteAnnouncement(): Promise<void> {
  await runRedis((redis) => redis.del(ANNOUNCEMENT_KEY));
}
