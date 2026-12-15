import { generations } from '@/data/generations';
import { systemNames } from '@/lib/resourceSearch';
import { localizedPath, type SiteLocale } from '@/lib/localization';

export type Contribution = 'pdf' | 'guide';
type Context = { generation?: string; system?: string };

export function contributionContext(params: Pick<URLSearchParams, 'get'>): Context {
  const generation = params.get('generation');
  const system = params.get('system');
  return {
    generation: generations.find((gen) => gen.id === generation)?.id,
    system: system && Object.hasOwn(systemNames, system) ? system : undefined,
  };
}

export function contributionPath(kind: Contribution, context: Context, locale: SiteLocale, account?: 'login' | 'signup') {
  const path = account ? '/' + account : kind === 'pdf' ? '/upload' : '/submit-guide';
  const params = new URLSearchParams();
  if (account) params.set('contribute', kind);
  if (context.generation) params.set('generation', context.generation);
  if (context.system) params.set('system', context.system);
  return localizedPath(path, locale) + (params.size ? '?' + params : '');
}

export function contributionIntent(params: Pick<URLSearchParams, 'get'>, locale: SiteLocale) {
  const kind = params.get('contribute');
  if (kind !== 'pdf' && kind !== 'guide') return null;
  const context = contributionContext(params);
  return {
    kind,
    destination: contributionPath(kind, context, locale),
    login: contributionPath(kind, context, locale, 'login'),
    signup: contributionPath(kind, context, locale, 'signup'),
  };
}
