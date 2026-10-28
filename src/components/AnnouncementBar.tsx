import type { SiteAnnouncement } from '@/types';

export default function AnnouncementBar({
  announcement,
  locale = 'en',
}: {
  announcement: SiteAnnouncement | null;
  locale?: 'en' | 'es-MX';
}) {
  if (!announcement) return null;

  return (
    <aside aria-label={locale === 'es-MX' ? 'Aviso del sitio' : 'Site announcement'} className="border-b border-vw-gold/45 bg-[linear-gradient(110deg,var(--vw-blue),var(--vw-dark))] text-white">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-center gap-2 px-4 py-3 text-center sm:flex-row sm:gap-4 sm:px-6 lg:px-8">
        <span className="shrink-0 rounded-full border border-vw-gold-light/60 bg-vw-gold/15 px-3 py-1 text-[0.65rem] font-bold uppercase tracking-[0.18em] text-vw-gold-light">
          {locale === 'es-MX' ? 'Aviso' : 'Announcement'}
        </span>
        <p className="max-w-4xl text-sm font-medium leading-relaxed text-vw-cream sm:text-base">
          {announcement.message}
        </p>
      </div>
    </aside>
  );
}
