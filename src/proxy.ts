import { publicPageEvent } from '@/lib/metrics';
import { runRedis, redisIncident } from '@/lib/redis';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const pathname = request.nextUrl.pathname;
  // Keep password-reset URLs out of Google Tag Manager on initial page load.
  requestHeaders.set('x-vw-has-token', request.nextUrl.searchParams.has('token') ? '1' : '0');
  const safePage = publicPageEvent({ type: 'pageview', url: request.url });
  requestHeaders.set('x-vw-public-tag', safePage && !request.nextUrl.search ? '1' : '0');
  requestHeaders.set('x-vw-locale', pathname === '/es-mx' || pathname.startsWith('/es-mx/') ? 'es-MX' : 'en');

  const library = pathname === '/library' || pathname === '/es-mx/biblioteca';
  if (library && !request.headers.has('rsc')) {
    // A streamed Server Component cannot set a 503 status. Probe only the small
    // version key using the same read-only command the catalog needs, so
    // command incompatibility is also caught before HTML starts.
    try {
      await runRedis(redis => redis.evalRo("return redis.call('GET', KEYS[1])", ['pdfs:version'], []));
    } catch (error) {
      const id = redisIncident('library-probe', error);
      const es = pathname.startsWith('/es-mx/');
      const title = es ? 'La biblioteca de PDF no está disponible por el momento' : 'The PDF library is temporarily unavailable';
      return new NextResponse(`<!doctype html><html lang="${es ? 'es-MX' : 'en'}"><head>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${title} | VW Repo</title></head><body><main>
        <h1>${title}</h1><p><a href="${pathname}">${es ? 'Volver a intentar' : 'Try again'}</a>
        · <a href="${es ? '/es-mx/guias' : '/guides'}">${es ? 'Ver guías' : 'Browse guides'}</a></p>
        </main></body></html>`, {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
          'Retry-After': '30', 'X-Robots-Tag': 'noindex', 'X-Request-Id': id },
      });
    }
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  if (library && request.nextUrl.search) response.headers.set('X-Robots-Tag', 'noindex, follow');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest).*)'],
};
