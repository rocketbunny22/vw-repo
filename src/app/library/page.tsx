import { getApprovedPdfs } from '@/data/publicCatalog';
import CatalogUnavailable from '@/components/CatalogUnavailable';
import { toPublicPdfSummary } from '@/lib/publicSummaries';
import LibraryClient from './LibraryClient';

export const dynamic = 'force-dynamic';

type LibrarySearchParams = {
  generation?: string;
  system?: string;
  model?: string;
};

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<LibrarySearchParams>;
}) {
  const params = await searchParams;
  const pdfs = await getApprovedPdfs();
  if (pdfs === null) return <CatalogUnavailable resource="library" />;

  return (
    <LibraryClient
      initialPdfs={pdfs.map(toPublicPdfSummary)}
      initialGeneration={params.generation || 'all'}
      initialSystem={params.system || 'all'}
      initialModel={params.model || 'all'}
    />
  );
}
