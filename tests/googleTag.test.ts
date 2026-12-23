import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';
import { proxy } from '@/proxy';

describe('Google Tag Manager', () => {
  it.each([
    ['/', '0'],
    ['/es-mx', '0'],
    ['/reset-password?token=example', '1'],
    ['/es-mx/restablecer-contrasena?token=example', '1'],
  ])('flags token-bearing requests for the layout on %s', (path, expected) => {
    const response = proxy(new NextRequest(new URL(path, 'https://www.vwrepo.com')));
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
