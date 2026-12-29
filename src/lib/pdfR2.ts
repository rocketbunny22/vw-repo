import { createHash } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export class PdfStorageError extends Error {
  constructor() {
    super('PDF object storage unavailable');
  }
}

export function isR2Enabled() {
  const mode = process.env.PDF_STORAGE || 'redis';
  if (mode !== 'redis' && mode !== 'r2') throw new PdfStorageError();
  return mode === 'r2';
}

export function createPdfBucket() {
  const account = process.env.R2_ACCOUNT_ID;
  const bucket = process.env.R2_BUCKET;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !bucket || !accessKeyId || !secretAccessKey) {
    throw new PdfStorageError();
  }
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 2,
  });

  function location(filename: string) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.pdf$/.test(filename) || filename.includes('..')) {
      throw new PdfStorageError();
    }
    return { Bucket: bucket, Key: 'pdfs/' + filename };
  }

  return {
    async read(filename: string): Promise<Buffer | null> {
      try {
        const response = await client.send(new GetObjectCommand(location(filename)));
        if (!response.Body) throw new PdfStorageError();
        const bytes = Buffer.from(await response.Body.transformToByteArray());
        const checksum = response.Metadata?.sha256;
        if (!checksum || createHash('sha256').update(bytes).digest('hex') !== checksum) {
          throw new PdfStorageError();
        }
        return bytes;
      } catch (error) {
        // A missing bucket, invalid credentials or outage must not trigger a
        // potentially expensive Redis file read.
        if (error instanceof Error && error.name === 'NoSuchKey') return null;
        throw new PdfStorageError();
      }
    },
    async write(filename: string, bytes: Buffer) {
      try {
        await client.send(new PutObjectCommand({
          ...location(filename),
          Body: bytes,
          ContentType: 'application/pdf',
          CacheControl: 'private, no-store',
          IfNoneMatch: '*',
          Metadata: { sha256: createHash('sha256').update(bytes).digest('hex') },
        }));
      } catch {
        throw new PdfStorageError();
      }
    },
    async remove(filename: string) {
      try {
        await client.send(new DeleteObjectCommand(location(filename)));
      } catch {
        throw new PdfStorageError();
      }
    },
  };
}

let bucket: ReturnType<typeof createPdfBucket> | undefined;
export function pdfBucket() {
  return bucket ??= createPdfBucket();
}
