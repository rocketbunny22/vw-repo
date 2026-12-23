'use client';

import { useState } from 'react';
import type { pdfBandwidthReport } from '@/data/pdfCatalog';

function size(bytes: number) {
  return bytes >= 1_000_000 ? (bytes / 1_000_000).toFixed(2) + ' MB' : Math.ceil(bytes / 1000) + ' KB';
}

export default function PdfBandwidth() {
  const [report, setReport] = useState<Awaited<ReturnType<typeof pdfBandwidthReport>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function inspect() {
    setBusy(true);
    setError(false);
    setReport(undefined);
    try {
      const response = await fetch('/api/admin?report=pdf-bandwidth', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setReport(await response.json());
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-vw-line bg-vw-paper p-6">
      <h2 className="text-xl font-bold text-vw-blue">PDF bandwidth</h2>
      <p className="my-3 text-sm text-vw-muted">
        Check Redis data sizes without downloading the PDFs. For actual monthly usage, see the Upstash console.
      </p>
      <button type="button" className="btn-secondary" onClick={inspect} disabled={busy}>
        {busy ? 'Checking…' : 'Check PDF storage'}
      </button>
      {error && <p role="alert">Could not read PDF sizes. Check Redis availability.</p>}
      {report && (
        <div role="status" className="mt-4 space-y-3">
          <p>{report.records} records · {report.files} unique filenames</p>
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              ['Full catalog', report.catalogBytes],
              ['Browsing metadata (estimated)', report.metadataBytes],
              ['Separate search text', report.textBytes],
              ['Stored PDF data (Base64)', report.fileBytes],
            ].map(([label, bytes]) => (
              <div key={label} className="rounded-lg bg-vw-cream p-3">
                <dt className="text-sm text-vw-muted">{label}</dt>
                <dd className="text-xl font-bold">{size(Number(bytes))}</dd>
              </div>
            ))}
          </dl>
          <p>{report.inlineRecords
            ? `${report.inlineRecords} records still contain inline text. Review the search migration before running maintenance.`
            : 'No inline search text detected.'}</p>
          <p className="text-sm text-vw-muted">
            A cold search across all PDFs could read up to {size(report.catalogBytes + report.textBytes)} of catalog and text values, excluding protocol overhead. Warm searches reuse cached text.
          </p>
        </div>
      )}
    </section>
  );
}
