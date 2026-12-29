import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import nextConfig from '../next.config';
import { proxy } from '@/proxy';

vi.mock('server-only', () => ({}));

describe('Google Tag Manager', () => {
  it.each([
    ['/', '0'],
    ['/es-mx', '0'],
    ['/reset-password?token=example', '1'],
    ['/es-mx/restablecer-contrasena?token=example', '1'],
  ])('flags token-bearing requests for the layout on %s', async (path, expected) => {
    const response = await proxy(new NextRequest(new URL(path, 'https://www.vwrepo.com')));
    expect(response.headers.get('x-middleware-request-x-vw-has-token')).toBe(expected);
  });

  it('permits the container without allowing arbitrary Google scripts', async () => {
    const rules = await nextConfig.headers?.();
    const csp = rules?.find(rule => rule.source === '/:path*')?.headers
      .find(header => header.key === 'Content-Security-Policy')?.value;
    const scripts = csp?.split('; ').find(rule => rule.startsWith('script-src '));
    expect(scripts).toContain('https://www.googletagmanager.com');
    expect(scripts).not.toContain('https://*.google.com');
    expect(csp?.split('; ').find(rule => rule.startsWith('connect-src ')))
      .toContain('https://*.google-analytics.com');
  });
});

it('allows public analytics without query strings, tokens or private paths', async () => {
  const { publicPageEvent } = await import('@/lib/metrics');
  const page = (path: string) => publicPageEvent({ type: 'pageview', url: 'https://www.vwrepo.com' + path });
  expect(page('/search?q=private#other')?.url).toBe('https://www.vwrepo.com/search');
  expect(page('/es-mx/buscar?q=private')?.url).toBe('https://www.vwrepo.com/es-mx/buscar');
  for (const path of ['/search?q=private', '/?token=secret', '/users/test', '/admin', '/submit-guide', '/es-mx/mi-vw']) {
    if (!path.startsWith('/search')) expect(page(path)).toBeNull();
    const response = await proxy(new NextRequest('https://www.vwrepo.com' + path));
    expect(response.headers.get('x-middleware-request-x-vw-public-tag')).toBe('0');
  }
});
