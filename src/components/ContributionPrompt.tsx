'use client';

import Link from 'next/link';
import { useAuth } from './AuthProvider';
import { useLanguage } from './LanguageProvider';
import UiIcon from './UiIcon';
import { contributionPath, type Contribution } from '@/lib/contributions';
import { generations } from '@/data/generations';
import { systemName, systemNames } from '@/lib/resourceSearch';

export default function ContributionPrompt({ generation, system, primary = 'pdf' }: {
  generation?: string;
  system?: string;
  primary?: Contribution;
}) {
  const { locale } = useLanguage();
  const { user, loading, serviceUnavailable } = useAuth();
  const es = locale === 'es-MX';
  const gen = generations.find((item) => item.id === generation);
  const category = system && Object.hasOwn(systemNames, system) ? system : undefined;
  const subject = [gen?.name, category && systemName(category, locale)].filter(Boolean).join(' · ');
  const actions: Contribution[] = primary === 'pdf' ? ['pdf', 'guide'] : ['guide', 'pdf'];
  if (serviceUnavailable) return null;

  return (
    <aside className="my-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-vw-line border-l-4 border-l-vw-gold bg-vw-paper p-5 sm:p-6 print:hidden">
      <div className="min-w-0 flex-1 basis-80">
        {subject && <p className="mb-1 text-xs font-bold tracking-wide text-vw-link-blue">{subject}</p>}
        <h2 className="text-2xl font-bold text-vw-blue">
          {es ? '¿Qué te funcionó?' : 'Help the next VW owner'}
        </h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-vw-muted">
          {es ? 'Comparte un diagrama, una hoja de servicio o los pasos de tu reparación. Tu nombre de usuario aparecerá en la publicación.'
            : 'Share a wiring diagram, a service sheet or the steps that fixed your VW. You’ll get credit under your username when it’s published.'}
        </p>
      </div>
      <div>
        <div className="flex flex-wrap gap-2 text-sm">
          {actions.map((kind) => (
            <Link key={kind}
              href={contributionPath(kind, { generation: gen?.id, system: category }, locale, !loading && !user ? 'login' : undefined)}
              className={`inline-flex min-h-11 items-center gap-2 ${primary === kind ? 'btn-primary' : 'btn-secondary'}`}>
              <UiIcon name={kind} className="size-4" />
              {kind === 'pdf' ? es ? 'Subir PDF' : 'Upload a PDF' : es ? 'Escribir guía' : 'Write a guide'}
            </Link>
          ))}
        </div>
        {!loading && !user && <p className="mt-2 text-xs text-vw-muted">
          {es ? 'Inicia sesión o crea una cuenta para contribuir.' : 'Sign in or create an account to contribute.'}
        </p>}
      </div>
    </aside>
  );
}
