import type { Metadata } from 'next';
import { SiteLocale, toEnglishPath, toSpanishPath } from '@/lib/localization';

export const siteName = 'VW Repo';
export const defaultSiteUrl = 'https://www.vwrepo.com';
const configuredUrl = (process.env.NEXT_PUBLIC_SITE_URL || defaultSiteUrl).replace(/\/+$/, '');
export const siteUrl = /^https?:\/\/(?:www\.)?vwrepo\.com$/i.test(configuredUrl) ? defaultSiteUrl : configuredUrl;
export const defaultDescription =
  'Volkswagen repair manuals, DIY guides, technical specifications, maintenance checklists, and searchable PDF resources for air-cooled and water-cooled VW models.';

export function absoluteUrl(path = '/') {
  return new URL(path, `${siteUrl}/`).toString();
}

export function truncateDescription(value: string, maxLength = 155) {
  const normalized = value.replace(/\s+/g, ' ').trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

// Clear inherited landing-page metadata when a detail lookup fails.
export function missingResourceMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false },
    alternates: null,
    openGraph: null,
    twitter: null,
  };
}

export function guideFilterMetadata(
  params: Record<string, string | string[] | undefined>,
  path: '/guides' | '/es-mx/guias',
): Metadata {
  if (!['generation', 'system', 'difficulty'].some((key) => key in params)) return {};
  return {
    robots: { index: false, follow: true },
    alternates: { canonical: absoluteUrl(path) },
  };
}

export function createMetadata({
  title,
  description = defaultDescription,
  path = '/',
  image = '/images/mk1.jpg',
  robots,
  type = 'website',
  locale = 'en',
  includeLanguageAlternates = true,
}: {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  robots?: Metadata['robots'];
  type?: 'website' | 'article';
  locale?: SiteLocale;
  includeLanguageAlternates?: boolean;
}): Metadata {
  const url = absoluteUrl(path);
  const imageUrl = absoluteUrl(image);
  const englishPath = locale === 'es-MX' ? toEnglishPath(path) : path;
  const spanishPath = locale === 'es-MX' ? path : toSpanishPath(path);

  return {
    title: title ? { absolute: `${title} | ${siteName}` } : undefined,
    description,
    alternates: {
      canonical: url,
      languages: includeLanguageAlternates ? {
        'en-US': absoluteUrl(englishPath),
        'es-MX': absoluteUrl(spanishPath),
        'x-default': absoluteUrl(englishPath),
      } : undefined,
    },
    openGraph: {
      title: title ? `${title} | ${siteName}` : siteName,
      description,
      url,
      siteName,
      images: [
        {
          url: imageUrl,
          alt: title
            ? locale === 'es-MX' ? `${title} en ${siteName}` : `${title} on ${siteName}`
            : locale === 'es-MX' ? `Recursos Volkswagen en ${siteName}` : `${siteName} Volkswagen knowledge base`,
        },
      ],
      locale: locale === 'es-MX' ? 'es_MX' : 'en_US',
      alternateLocale: includeLanguageAlternates
        ? locale === 'es-MX' ? ['en_US'] : ['es_MX']
        : undefined,
      type,
    },
    twitter: {
      card: 'summary_large_image',
      title: title ? `${title} | ${siteName}` : siteName,
      description,
      images: [imageUrl],
    },
    robots,
  };
}

export function jsonLd(data: object) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: siteName,
  url: siteUrl,
  logo: absoluteUrl('/favicon.ico'),
};

export const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: siteName,
  url: siteUrl,
  description: defaultDescription,
  potentialAction: {
    '@type': 'SearchAction',
    target: `${absoluteUrl('/search')}?q={search_term_string}`,
    'query-input': 'required name=search_term_string',
  },
};
