import type { Metadata } from 'next';
import SearchPage from '@/app/search/page';
import { createMetadata } from '@/lib/seo';

export const metadata: Metadata = createMetadata({
  title: 'Buscar en VW Repo',
  description: 'Busca manuales, guías, generaciones, sistemas y modelos Volkswagen.',
  robots: { index: false, follow: true },
  includeLanguageAlternates: false,
  path: '/es-mx/buscar',
  locale: 'es-MX',
});

export default function SpanishSearchPage() {
  return <SearchPage />;
}
