import { createHash } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPdfBucket, PdfStorageError } from '@/lib/pdfR2';
import { getPdfFile, readApprovedFile, savePdfFile } from '@/data/pdfs';
import type { PdfDocument } from '@/types';

const { send, redis } = vi.hoisted(() => ({
  send: vi.fn(),
  redis: { get: vi.fn(), set: vi.fn() },
}));
vi.mock('@aws-sdk/client-s3', async importOriginal => ({
  ...await importOriginal<typeof import('@aws-sdk/client-s3')>(),
  S3Client: class {
    send = send;
  },
}));
vi.mock('@/lib/redis', () => ({
  runRedis: (operation: (client: typeof redis) => unknown) => operation(redis),
}));

const bytes = Buffer.from('%PDF-1.7\nfixture');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const body = { transformToByteArray: async () => Uint8Array.from(bytes) };
const filename = 'fixture.pdf';

describe('optional private PDF object storage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('PDF_STORAGE', 'r2');
    vi.stubEnv('R2_ACCOUNT_ID', 'a'.repeat(32));
    vi.stubEnv('R2_BUCKET', 'fixture-bucket');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'fixture');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'fixture');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('ties cached and newly read bytes to the reviewed upload digest', async () => {
    vi.stubEnv('PDF_STORAGE', 'redis');
    const record = { id: 'approved', approved: true, filename, provenance: { sha256 } } as PdfDocument;
    redis.get.mockResolvedValue(bytes.toString('base64'));
    expect(await readApprovedFile(record)).toEqual(bytes);
    expect(await readApprovedFile(record)).toEqual(bytes);
    expect(redis.get).toHaveBeenCalledTimes(1);
    expect(await readApprovedFile({ ...record, approved: undefined })).toBeNull();
    await expect(readApprovedFile({ ...record, provenance: { ...record.provenance!, sha256: 'a'.repeat(64) } }))
      .rejects.toThrow(PdfStorageError);
    expect(redis.get).toHaveBeenCalledTimes(2);
  });

  it('keeps Redis as the default and refuses invalid storage configuration', async () => {
    vi.stubEnv('PDF_STORAGE', undefined);
    await savePdfFile(filename, bytes);
    expect(redis.set).toHaveBeenCalledWith('pdf:' + filename, bytes.toString('base64'));
    vi.stubEnv('PDF_STORAGE', 'other');
    await expect(savePdfFile(filename, bytes)).rejects.toThrow(PdfStorageError);
    expect(redis.set).toHaveBeenCalledTimes(1);
    vi.stubEnv('R2_SECRET_ACCESS_KEY', '');
    expect(createPdfBucket).toThrow(PdfStorageError);
    expect(send).not.toHaveBeenCalled();
  });

  it('creates a private immutable object and verifies it before serving without Redis bytes', async () => {
    await savePdfFile(filename, bytes);
    const [put] = send.mock.calls[0];
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(put.input).toMatchObject({
      Bucket: 'fixture-bucket', Key: 'pdfs/' + filename,
      Body: bytes, Metadata: { sha256 }, IfNoneMatch: '*',
      CacheControl: 'private, no-store', ContentType: 'application/pdf',
    });
    send.mockResolvedValueOnce({ Body: body, Metadata: { sha256 } });
    expect(await getPdfFile(filename)).toEqual(bytes);
    const [get] = send.mock.calls[1];
    expect(get).toBeInstanceOf(GetObjectCommand);
    expect(get.input.Key).toEqual(put.input.Key);
    expect(redis.get).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('falls back to pre-existing Redis bytes only on an object miss', async () => {
    const failure = (name: string) => Object.assign(new Error('fixture'), { name });
    send.mockRejectedValueOnce(failure('NoSuchKey'));
    redis.get.mockResolvedValueOnce(bytes.toString('base64'));
    expect(await getPdfFile(filename)).toEqual(bytes);
    for (const name of ['NoSuchBucket', 'AccessDenied', 'TimeoutError']) {
      send.mockRejectedValueOnce(failure(name));
      await expect(getPdfFile(filename)).rejects.toThrow(PdfStorageError);
    }
    expect(redis.get).toHaveBeenCalledTimes(1);
  });

  it.each([
    { Body: body }, { Body: body, Metadata: { sha256: 'incorrect' } }, { Metadata: { sha256 } },
  ])('rejects missing or inconsistent object data without a fallback read', async response => {
    send.mockResolvedValueOnce(response);
    await expect(getPdfFile(filename)).rejects.toThrow(PdfStorageError);
    expect(redis.get).not.toHaveBeenCalled();
  });

  it('rejects unsafe paths before object operations and scopes removal to the PDF key', async () => {
    const bucket = createPdfBucket();
    await expect(bucket.read('../fixture.pdf')).rejects.toThrow(PdfStorageError);
    await expect(bucket.write('other/fixture.pdf', bytes)).rejects.toThrow(PdfStorageError);
    await expect(bucket.remove('fixture.html')).rejects.toThrow(PdfStorageError);
    expect(send).not.toHaveBeenCalled();
    await bucket.remove(filename);
    const [remove] = send.mock.calls[0];
    expect(remove).toBeInstanceOf(DeleteObjectCommand);
    expect(remove.input).toMatchObject({ Bucket: 'fixture-bucket', Key: 'pdfs/' + filename });
  });
});
