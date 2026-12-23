import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const pathname = request.nextUrl.pathname;
  // Keep password-reset URLs out of Google Tag Manager on initial page load.
  requestHeaders.set('x-vw-has-token', request.nextUrl.searchParams.has('token') ? '1' : '0');
  requestHeaders.set('x-vw-locale', pathname === '/es-mx' || pathname.startsWith('/es-mx/') ? 'es-MX' : 'en');

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest).*)'],
};
