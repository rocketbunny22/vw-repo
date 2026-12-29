import { recordWorkflow } from '@/lib/metrics';
import { PdfStorageError } from '@/lib/pdfR2';
import { pdfStorageUnavailable } from '@/lib/pdfAccess';
import { libraryPage } from '@/data/library';
import { libraryQuery } from '@/app/library/libraryCatalog';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { PdfDocument } from '@/types';
import { getAllPdfs, mutatePdfs, savePdfFile } from '@/data/pdfs';
import { toPublicPdfSummary } from '@/lib/publicSummaries';
import { authenticateRequest } from '@/lib/auth';
import { consumeRateLimits, isRedisUnavailableError, redisUnavailableResponse } from '@/lib/redis';
import { boundedString, hasPdfMagicBytes, INPUT_LIMITS, isValidGeneration, isValidSystem, requestClientIdentifier } from '@/lib/validation';
import { generations as generationsData } from '@/data/generations';
import { rejectUntrustedMutation } from '@/lib/requestSecurity';

const MAX_PDF_BYTES = 10 * 1024 * 1024;

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    if (params.get('view') === 'library') {
      const result = await libraryPage(libraryQuery(params));
      return result ? NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } }) : redisUnavailableResponse();
    }
    const metadata = params.get('view') === 'metadata';
    const pdfs = await getAllPdfs({ filter: pdf => pdf.approved !== false, withDownloads: !metadata });
    return NextResponse.json({
      pdfs: pdfs.map(toPublicPdfSummary),
    });
  } catch (error) {
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    console.error('PDF load error:', error);
    return NextResponse.json({ error: 'Failed to load PDFs' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const originError = rejectUntrustedMutation(request);
    if (originError) return originError;

    const auth = await authenticateRequest(request);

    if (!auth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const rateLimit = await consumeRateLimits([
      { key: `pdf-upload:user:${auth.user.id}`, limit: 8, windowSeconds: 60 * 60 },
      { key: `pdf-upload:client:${requestClientIdentifier(request)}`, limit: 24, windowSeconds: 60 * 60 },
    ]);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many uploads. Try again later.' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfter) } },
      );
    }

    const declaredLength = request.headers.get('content-length');
    const maxRequestBytes = MAX_PDF_BYTES + 1024 * 1024;
    if (
      declaredLength === null
      || !/^\d+$/.test(declaredLength)
      || Number(declaredLength) > maxRequestBytes
    ) {
      return NextResponse.json({ error: 'Request body is too large' }, { status: 413 });
    }

    const formData = await request.formData().catch(() => null);
    if (!formData || formData.getAll('file').length !== 1) {
      return NextResponse.json({ error: 'Submit one PDF' }, { status: 400 });
    }
    const file = formData.get('file') as File | null;
    const generationValues = formData.getAll('generation');
    const generations = [...new Set(generationValues.filter((value): value is string => typeof value === 'string'))];
    const model = formData.get('model') as string | null;
    const modelValues = formData.getAll('models');
    const models = [...new Set(modelValues.filter((value): value is string => typeof value === 'string'))];
    const system = boundedString(formData.get('system'), INPUT_LIMITS.name);
    const title = boundedString(formData.get('title'), INPUT_LIMITS.title);
    const description = boundedString(formData.get('description'), INPUT_LIMITS.description, false);

    if (
      !(file instanceof File)
      || generationValues.some((value) => typeof value !== 'string')
      || modelValues.some((value) => typeof value !== 'string')
      || generations.length === 0 || generations.length > 12 || !system || !title || description === null
    ) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (!generations.every(isValidGeneration) || !isValidSystem(system)) {
      return NextResponse.json({ error: 'Invalid generation or system' }, { status: 400 });
    }

    const selectedModels = models.map((value) => value.trim()).filter(Boolean);
    const allowedModels = new Set(
      generations.flatMap((generationId) => generationsData.find((item) => item.id === generationId)?.models || []),
    );
    const selectedModel = typeof model === 'string' && model.trim() ? model.trim() : undefined;
    if (
      selectedModels.length > INPUT_LIMITS.arrayItems
      || selectedModels.some((value) => !allowedModels.has(value))
      || (selectedModel && !allowedModels.has(selectedModel))
    ) {
      return NextResponse.json({ error: 'Invalid vehicle model selection' }, { status: 400 });
    }

    if (file.type !== 'application/pdf') {
      return NextResponse.json({ error: 'Only PDF files are allowed' }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_PDF_BYTES) {
      return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    if (!hasPdfMagicBytes(buffer) || !/%%EOF\s*$/.test(buffer.subarray(-1024).toString('latin1'))) {
      return NextResponse.json({ error: 'The uploaded file is not a valid PDF' }, { status: 400 });
    }

    const rights = formData.get('rights');
    const credit = boundedString(formData.get('credit'), 160);
    const evidence = boundedString(formData.get('evidence'), 500, false);
    if (!credit || (rights !== 'original' && rights !== 'permission')
      || (rights === 'permission' && (!evidence || evidence.length < 10))) {
      return NextResponse.json({ error: 'Document credit and publication rights are required' }, { status: 400 });
    }
    // Never parse a new upload on the request thread, even for administrators.
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const filename = `${crypto.randomUUID()}.pdf`;
    const now = new Date().toISOString();
    const created: PdfDocument[] = generations.map((generation) => ({
        id: crypto.randomUUID(),
        filename,
        originalName: file.name.slice(0, 255),
        generation,
        model: selectedModel || selectedModels[0],
        models: selectedModels.length > 0 ? selectedModels : undefined,
        system,
        title,
        description,
        provenance: { rights, credit, evidence: rights === 'permission' ? evidence || undefined : undefined, attestedAt: now, sha256 },
        uploadedAt: now,
        fileSize: buffer.length,
        url: `/api/pdfs/${filename}`,
        uploadedBy: auth.user.username,
        uploadedById: auth.user.id,
        downloads: 0,
        approved: false,
      }));

    await savePdfFile(filename, buffer);
    // A transport failure can follow a successful CAS. Leave uncertain writes
    // private for reconciliation instead of deleting a potentially referenced file.
    await mutatePdfs(pdfs => [...pdfs, ...created]);
    recordWorkflow('pdf_submitted');
    return NextResponse.json({ success: true, pdfs: created.map(toPublicPdfSummary) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof PdfStorageError) return pdfStorageUnavailable();
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    console.error('PDF upload error:', error);
    return NextResponse.json({ error: 'Failed to upload PDF' }, { status: 500 });
  }
}
