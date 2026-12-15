'use client';

import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';

const headings = {
  library: ['The PDF library is temporarily unavailable', 'La biblioteca de PDF no está disponible por el momento'],
  manual: ['This manual is temporarily unavailable', 'Este manual no está disponible por el momento'],
  guide: ['This guide is temporarily unavailable', 'Esta guía no está disponible por el momento'],
};

export default function CatalogUnavailable({ resource }: { resource: keyof typeof headings }) {
  const spanish = useLanguage().locale === 'es-MX';

  return (
    <section className="mx-auto max-w-2xl px-4 py-16 text-center">
      <h1 className="text-3xl font-bold text-vw-blue">{headings[resource][spanish ? 1 : 0]}</h1>
      <p className="mt-4 text-vw-muted">
        {spanish ? 'Puedes consultar otras guías mientras tanto.' : 'You can still browse other repair guides.'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-4">
        <button className="btn-primary" type="button" onClick={() => window.location.reload()}>
          {spanish ? 'Volver a intentar' : 'Try again'}
        </button>
        <Link className="btn-secondary" href={spanish ? '/es-mx/guias' : '/guides'}>
          {spanish ? 'Ver guías' : 'Browse guides'}
        </Link>
      </div>
    </section>
  );
}
