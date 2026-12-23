import type { Metadata } from "next";
import { headers } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { SelectedVehicleProvider } from "@/components/SelectedVehicleProvider";
import Navbar from "@/components/Navbar";
import AnnouncementBar from "@/components/AnnouncementBar";
import Footer from "@/components/Footer";
import { getPublicAnnouncement } from "@/data/announcement";
import { isRedisUnavailableError } from "@/lib/redis";
import { LanguageProvider } from "@/components/LanguageProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { Analytics } from '@vercel/analytics/next';
import {
  absoluteUrl,
  defaultDescription,
  jsonLd,
  organizationJsonLd,
  siteName,
  siteUrl,
  websiteJsonLd,
} from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteName,
  title: {
    default: "VW Repo | Volkswagen Repair Manuals, DIY Guides & Technical Specs",
    template: `%s | ${siteName}`,
  },
  description: defaultDescription,
  authors: [{ name: siteName, url: siteUrl }],
  creator: siteName,
  publisher: siteName,
  alternates: {
    canonical: absoluteUrl('/'),
    languages: {
      'en-US': absoluteUrl('/'),
      'es-MX': absoluteUrl('/es-mx'),
      'x-default': absoluteUrl('/'),
    },
  },
  openGraph: {
    title: "VW Repo | Volkswagen Repair Manuals, DIY Guides & Technical Specs",
    description: defaultDescription,
    url: siteUrl,
    siteName,
    images: [
      {
        url: absoluteUrl('/images/mk1.jpg'),
        width: 1200,
        height: 630,
        alt: "Classic Volkswagen technical resource on VW Repo",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "VW Repo | Volkswagen Repair Manuals, DIY Guides & Technical Specs",
    description: defaultDescription,
    images: [absoluteUrl('/images/mk1.jpg')],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [requestHeaders, announcement] = await Promise.all([
    headers(),
    getPublicAnnouncement().catch((error: unknown) => {
      if (!isRedisUnavailableError(error)) console.error('Announcement load error:', error);
      return null;
    }),
  ]);
  const locale = requestHeaders.get('x-vw-locale') === 'es-MX' ? 'es-MX' : 'en';
  const localizedWebsiteJsonLd = locale === 'es-MX'
    ? {
        ...websiteJsonLd,
        inLanguage: 'es-MX',
        description: 'Manuales, guías de reparación y datos técnicos para entusiastas de Volkswagen en México.',
        potentialAction: {
          ...websiteJsonLd.potentialAction,
          target: `${absoluteUrl('/es-mx/buscar')}?q={search_term_string}`,
        },
      }
    : { ...websiteJsonLd, inLanguage: 'en-US' };

  return (
    <html lang={locale} className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(localizedWebsiteJsonLd) }}
        />
        <LanguageProvider initialLocale={locale}>
          <AuthProvider>
            <SelectedVehicleProvider>
              <Navbar />
              <AnnouncementBar announcement={announcement} locale={locale} />
              <main id="main" className="flex-grow">
                {children}
              </main>
              <Footer />
            </SelectedVehicleProvider>
          </AuthProvider>
        </LanguageProvider>
        {requestHeaders.get('x-vw-has-token') !== '1' && (
          <>
            <Script id="google-tag-init">{`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
            `}</Script>
            <Script async src="https://www.googletagmanager.com/gtm.js?id=GTM-K2PZVSJT" />
          </>
        )}
        <Analytics />
      </body>
    </html>
  );
}
