import { getApprovedPdfs } from '@/data/publicCatalog';
import { toPublicPdfSummary } from '@/lib/publicSummaries';
import CatalogUnavailable from '@/components/CatalogUnavailable';
import LibraryClient from './LibraryClient';

export const dynamic = 'force-dynamic';

export default async function LibraryPage() {
  const pdfs = await getApprovedPdfs();
  if (pdfs === null) return <CatalogUnavailable resource="library" />;

  return <LibraryClient initialPdfs={pdfs.map(toPublicPdfSummary)} />;
}
