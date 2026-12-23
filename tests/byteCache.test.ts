import { expect, it, vi } from 'vitest';
import { ByteCache } from '@/lib/byteCache';

it('bounds total payload size, refreshes recency and expires entries', () => {
  vi.useFakeTimers();
  try {
    const cache = new ByteCache<string>(5, 1000);
    cache.set('a', 'aa', 2);
    cache.set('b', 'bb', 2);
    expect(cache.get('a')).toBe('aa');
    cache.set('c', 'ccc', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('aa');
    cache.set('a', 'oversized', 9);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe('ccc');
    vi.advanceTimersByTime(1000);
    expect(cache.get('c')).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});
