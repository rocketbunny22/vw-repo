import type { Metadata } from 'next';
import UserProfilePage from '@/app/users/[username]/page';
import { createMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;

  return createMetadata({
    title: `Perfil de ${username}`,
    description: `Perfil público de ${username} en VW Repo con guías, documentos y datos de Volkswagen aprobados.`,
    path: `/es-mx/usuarios/${encodeURIComponent(username)}`,
    locale: 'es-MX',
    robots: { index: false, follow: true },
    includeLanguageAlternates: false,
  });
}

export default function SpanishUserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  return <UserProfilePage params={params} />;
}
