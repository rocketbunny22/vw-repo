import { libraryPage } from '@/data/library';
import CatalogUnavailable from '@/components/CatalogUnavailable';
import { libraryQuery } from './libraryCatalog';
import LibraryClient from './LibraryClient';

export const dynamic = 'force-dynamic';

export default async function LibraryPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = libraryQuery({ get(key) {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? null;
  } });
  const initial = await libraryPage(query);
  if (!initial) return <><meta name="robots" content="noindex" /><CatalogUnavailable resource="library" /></>;

  return <LibraryClient initial={initial} initialQuery={query.toString()} />;
}
