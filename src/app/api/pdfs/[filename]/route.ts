import { PdfStorageError } from '@/lib/pdfR2';
import { pdfStorageUnavailable } from '@/lib/pdfAccess';
import { NextRequest, NextResponse } from 'next/server';
import { getApprovedPdfByFilename, readApprovedFile, getPublicPdfFile, incrementPdfDownloads } from '@/data/pdfs';
import { consumeRateLimit, isRedisUnavailableError, redisUnavailableResponse } from '@/lib/redis';
import { requestClientIdentifier } from '@/lib/validation';
import { isSafePdfFilename } from '@/lib/pdfAccess';
import { pdfManualPath } from '@/lib/pdfUrls';
import { absoluteUrl } from '@/lib/seo';

export async function GET(request: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
  try {
    const rateLimit = await consumeRateLimit(
      `pdf-download:client:${requestClientIdentifier(request)}`,
      120,
      60 * 60,
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many PDF requests' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfter) } },
      );
    }

    const { filename } = await params;
    const { searchParams } = new URL(request.url);
    const view = searchParams.get('view');
    
    if (!filename || !isSafePdfFilename(filename)) {
      return NextResponse.json({ error: 'Invalid file' }, { status: 400 });
    }

    const pdf = await getApprovedPdfByFilename(filename);

    if (!pdf) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }

    const fileBuffer = await readApprovedFile(pdf);

    if (!fileBuffer) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }

    if (view !== 'true') {
      try {
        await incrementPdfDownloads(pdf.id);
      } catch {
        console.warn('PDF counter update unavailable');
      }
    }

    const disposition = view === 'true' ? 'inline' : 'attachment';
    const downloadName = filename.replaceAll('"', '');

    const body = Uint8Array.from(fileBuffer).buffer;

    return new NextResponse(body, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${disposition}; filename="${downloadName}"`,
        'Cache-Control': 'private, no-store',
        'Link': `<${absoluteUrl(pdfManualPath(pdf))}>; rel="canonical"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof PdfStorageError) return pdfStorageUnavailable();
    if (isRedisUnavailableError(error)) {
      const { filename } = await params;
      const legacyFile = await getPublicPdfFile(filename);
      if (!legacyFile) return redisUnavailableResponse();

      const body = Uint8Array.from(legacyFile).buffer;
      return new NextResponse(body, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${filename.replaceAll('"', '')}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    console.error('PDF not found:', error);
    return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
  }
}
