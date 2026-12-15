import type { Metadata } from 'next';
import { createMetadata } from '@/lib/seo';
import WorkshopHome from '@/components/WorkshopHome';
import HomeResources from '@/components/HomeResources';

export const metadata: Metadata = createMetadata({
  title: 'Manuales, guías y especificaciones Volkswagen',
  description: 'Manuales de reparación, guías paso a paso, especificaciones técnicas y recursos PDF para modelos Volkswagen clásicos y modernos.',
  path: '/es-mx',
  image: '/images/all_gens.webp',
  locale: 'es-MX',
});

export default function SpanishHomePage() {
  return <WorkshopHome><HomeResources locale="es-MX" /></WorkshopHome>;
}
