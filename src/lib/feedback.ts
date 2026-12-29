import { localizedPath, type SiteLocale } from './localization';

export function correctionPath(resource: string, locale: SiteLocale = 'en') {
  return `${localizedPath('/feedback', locale)}?${new URLSearchParams({ resource })}`;
}

// Only carry a public resource path into the report, never a query string,
// arbitrary link, user profile or account URL.
export function correctionResource(value: string | null) {
  if (!value || value.length > 300) return null;
  return /^\/(?:(?:guides|es-mx\/guias)\/[a-z0-9_-]+|manuals\/[a-z0-9_-]+\/[a-z0-9-]+)$/i.test(value)
    ? value
    : null;
}
