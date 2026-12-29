import { beforeEach, it, expect, vi } from 'vitest';
import { findUserByEmail, findUserById } from '@/data/users';

const redis = vi.hoisted(() => ({ get: vi.fn(), evalRo: vi.fn() }));
vi.mock('@/lib/redis', () => ({
  runRedis: (operation: (client: typeof redis) => unknown) => operation(redis),
}));

beforeEach(() => vi.resetAllMocks());

it('projects a single account, rechecks the result and repairs Redis empty bookmark arrays', async () => {
  redis.evalRo.mockResolvedValue({ id: 'a', email: 'Test@example.test', bookmarks: { pdfIds: {}, guideIds: [] } });
  expect(await findUserByEmail('TEST@example.test')).toMatchObject({ id: 'a', bookmarks: { pdfIds: [], guideIds: [] } });
  expect(redis.evalRo).toHaveBeenCalledWith(expect.any(String), ['users'], ['email', 'test@example.test']);
  expect(await findUserById('b')).toBeNull();
  expect(await findUserByEmail('other@example.test')).toBeNull();
  expect(redis.get).not.toHaveBeenCalled();
});

it('preserves Unicode case folding for existing international email addresses', async () => {
  redis.get.mockResolvedValue([{ id: 'legacy', email: 'Á@example.test' }]);
  expect(await findUserByEmail('á@example.test')).toMatchObject({ id: 'legacy' });
  expect(redis.evalRo).not.toHaveBeenCalled();
});
