// Opt in for short diagnostic windows. Never log identifiers, queries or content.
export function measurePdfRead(
  operation: 'metadata' | 'full' | 'version' | 'counters' | 'search' | 'file',
  value: unknown,
) {
  if (process.env.PDF_READ_METRICS !== '1') return;
  const payload = typeof value === 'string' ? value : JSON.stringify(value);
  console.info('pdf-redis-read', { operation, bytes: Buffer.byteLength(payload ?? '') });
}
