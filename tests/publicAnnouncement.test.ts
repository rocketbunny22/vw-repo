import { expect, it, vi } from 'vitest';
import { clearSiteAnnouncement, getPublicAnnouncement, getSiteAnnouncement, setSiteAnnouncement } from '@/data/announcement';

const redis = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/redis', () => ({
  runRedis: (operation: (client: typeof redis) => unknown) => operation(redis),
}));

it('caches absent announcements, expires after a minute and refreshes after edits', async () => {
  vi.useFakeTimers();
  try {
    redis.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null);
    await expect(getPublicAnnouncement()).rejects.toThrow('offline');
    expect(await getPublicAnnouncement()).toBeNull();
    expect(await getPublicAnnouncement()).toBeNull();
    expect(redis.get).toHaveBeenCalledTimes(2);
    const live = await setSiteAnnouncement('New manuals');
    redis.get.mockResolvedValue(live);
    expect(await getPublicAnnouncement()).toEqual(live);
    redis.get.mockResolvedValue(null);
    expect(await getSiteAnnouncement()).toBeNull();
    expect(await getPublicAnnouncement()).toEqual(live);
    vi.advanceTimersByTime(60_000);
    expect(await getPublicAnnouncement()).toBeNull();
    await clearSiteAnnouncement();
    await getPublicAnnouncement();
    expect(redis.get).toHaveBeenCalledTimes(6);
  } finally {
    vi.useRealTimers();
  }
});
