import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/pdfs/route';
import { extractPdfText } from '@/lib/pdfText';
import { mutatePdfs, savePdfFile, savePdfSearchText } from '@/data/pdfs';

const { auth, limit } = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn() }));
vi.mock('@/lib/auth', () => ({ authenticateRequest: auth }));
vi.mock('@/lib/redis', () => ({
  consumeRateLimits: limit,
  isRedisUnavailableError: () => false,
}));
vi.mock('@/data/pdfs', () => ({
  mutatePdfs: vi.fn(), savePdfFile: vi.fn(), savePdfSearchText: vi.fn(),
}));
vi.mock('@/lib/pdfText', () => ({ extractPdfText: vi.fn() }));

async function upload(type = 'application/pdf', content = '%PDF-1.7\nfixture') {
  const form = new FormData();
  form.append('file', new File([content], 'fixture.pdf', { type }));
  form.append('generation', 'mk4');
  form.append('system', 'engine');
  form.append('title', 'Fixture');
  form.append('rights', 'original');
  form.append('credit', 'Test author');
  const request = new NextRequest('http://localhost/api/pdfs', {
    method: 'POST', headers: { origin: 'http://localhost' }, body: form,
  });
  request.headers.set('content-length', String((await request.clone().arrayBuffer()).byteLength));
  return request;
}

async function expectRejected(request: NextRequest, status: number) {
  const response = await POST(request);
  expect(response.status).toBe(status);
  expect(extractPdfText).not.toHaveBeenCalled();
  expect(savePdfFile).not.toHaveBeenCalled();
  expect(savePdfSearchText).not.toHaveBeenCalled();
  expect(mutatePdfs).not.toHaveBeenCalled();
}

describe('PDF submission boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.mockResolvedValue({ user: { id: 'fixture', username: 'fixture', role: 'user' } });
    limit.mockResolvedValue({ allowed: true });
  });

  it('rejects missing and foreign origins before authentication', async () => {
    const missing = await upload();
    missing.headers.delete('origin');
    await expectRejected(missing, 403);
    const foreign = await upload();
    foreign.headers.set('origin', 'https://other.example');
    await expectRejected(foreign, 403);
    expect(auth).not.toHaveBeenCalled();
  });

  it('rejects anonymous and throttled uploads before multipart parsing', async () => {
    auth.mockResolvedValueOnce(null);
    const anonymous = await upload();
    const parseAnonymous = vi.spyOn(anonymous, 'formData');
    await expectRejected(anonymous, 401);
    expect(parseAnonymous).not.toHaveBeenCalled();
    limit.mockResolvedValueOnce({ allowed: false, retryAfter: 60 });
    const throttled = await upload();
    const parseThrottled = vi.spyOn(throttled, 'formData');
    await expectRejected(throttled, 429);
    expect(parseThrottled).not.toHaveBeenCalled();
  });

  it.each([null, 'invalid', String(12 * 1024 * 1024)])('rejects unbounded body size %s before parsing', async length => {
    const request = await upload();
    if (length === null) request.headers.delete('content-length');
    else request.headers.set('content-length', length);
    const parse = vi.spyOn(request, 'formData');
    await expectRejected(request, 413);
    expect(parse).not.toHaveBeenCalled();
  });

  it('rejects files over 10 MiB even when multipart overhead fits the request limit', async () => {
    const content = '%PDF-1.7\n' + 'x'.repeat(10 * 1024 * 1024);
    const request = await upload('application/pdf', content);
    await expectRejected(request, 400);
  });

  it('rejects the wrong MIME type and misleading file signatures before extraction', async () => {
    await expectRejected(await upload('text/plain'), 400);
    await expectRejected(await upload('application/pdf', '<html>fixture</html>'), 400);
  });
});

it('quarantines even administrator uploads and ignores client-supplied review fields', async () => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ user: { id: 'fixture', username: 'admin', role: 'admin' } });
  limit.mockResolvedValue({ allowed: true });
  vi.mocked(mutatePdfs).mockImplementation(async update => update([]));
  const request = await upload('application/pdf', '%PDF-1.7\nfixture\n%%EOF');
  const form = await request.clone().formData();
  form.append('approved', 'true');
  form.append('scan', 'clean');
  vi.spyOn(request, 'formData').mockResolvedValue(form);
  const result = await POST(request);
  expect(result.status).toBe(200);
  expect(extractPdfText).not.toHaveBeenCalled();
  expect(savePdfSearchText).not.toHaveBeenCalled();
  const [stored] = vi.mocked(mutatePdfs).mock.calls[0][0]([]);
  expect(stored.approved).toBe(false);
  expect(stored.provenance?.scan).toBeUndefined();
  expect(stored.provenance?.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(await result.text()).not.toContain('provenance');
});

it('requires rights evidence and a PDF terminator before saving an object', async () => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ user: { id: 'fixture', username: 'tester', role: 'user' } });
  limit.mockResolvedValue({ allowed: true });
  await expectRejected(await upload(), 400);
  const request = await upload('application/pdf', '%PDF-1.7\nfixture\n%%EOF');
  const form = await request.clone().formData();
  form.set('rights', 'permission');
  vi.spyOn(request, 'formData').mockResolvedValue(form);
  await expectRejected(request, 400);
});
