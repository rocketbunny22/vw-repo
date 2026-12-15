'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { generations } from '@/data/generations';
import UiIcon, { type IconName } from '@/components/UiIcon';
import { useLanguage } from '@/components/LanguageProvider';
import { localizedPath, navigationLabels } from '@/lib/localization';
import { useAuth } from '@/components/AuthProvider';
import LanguageToggle from './LanguageToggle';

type Menu = 'cars' | 'account' | 'contribute' | 'mobile';

export default function Navbar() {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const labels = navigationLabels[locale];
  const href = (path: string) => localizedPath(path, locale);
  const { user, serviceUnavailable, logout } = useAuth();
  const [menu, setMenu] = useState<Menu | null>(null);
  const header = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const manuals = es ? 'Manuales' : 'Manuals';
  const garage = es ? 'Mi garaje' : 'My garage';
  const cars = es ? 'Modelos' : 'Browse cars';
  const contribute = es ? 'Colaborar' : 'Contribute';
  const tabs: [string, string, IconName][] = [
    ['/', labels.home, 'home'], ['/search', labels.search, 'search'], ['/library', manuals, 'guide'],
    ['/bookmarks', es ? 'Guardados' : 'Saved', 'bookmark'], ['/my-vw', es ? 'Garaje' : 'Garage', 'garage'],
  ];
  const active = (path: string) => pathname === href(path) || (path === '/library' && pathname.startsWith('/manuals/'));

  useEffect(() => {
    if (!menu) return;
    function closeOutside(event: Event) {
      if (!header.current?.contains(event.target as Node)) setMenu(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      header.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
      setMenu(null);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  const link = (path: string, label: string, icon?: IconName) => (
    <Link href={href(path)} aria-current={active(path) ? 'page' : undefined} className="site-nav__link" onClick={() => setMenu(null)}>
      {icon && <UiIcon name={icon} />}{label}
    </Link>
  );
  const generationLinks = generations.map((gen) => (
    <Link key={gen.id} href={href('/generation/' + gen.slug)} onClick={() => setMenu(null)}
      className="rounded-md px-3 py-2 hover:bg-vw-steel">
      <span className="block font-bold">{gen.name}</span>
      <span className="text-xs font-normal text-vw-muted">{gen.years.replace('Present', es ? 'actualidad' : 'present')}</span>
    </Link>
  ));
  const contributions = <>{link('/submit-guide', labels.submitGuide, 'guide')}{link('/upload', labels.upload, 'pdf')}</>;
  const account = user ? <>
    {link('/profile', labels.profile, 'user')}
    {link('/bookmarks', labels.saved, 'bookmark')}
    {user.role === 'admin' && link('/admin', labels.admin)}
    <button className="site-nav__link" onClick={async () => {
      setMenu(null);
      await logout();
      window.location.assign(href('/'));
    }}>{labels.signOut}</button>
  </> : serviceUnavailable
    ? <span className="px-2 text-xs" role="status">{es ? 'Cuentas sin conexión' : 'Accounts offline'}</span>
    : link('/login', labels.signIn, 'user');

  function dropdown(id: Menu, label: string, children: React.ReactNode) {
    const mobile = id === 'mobile';
    return (
      <div className={mobile ? 'lg:hidden' : 'relative'}>
        <button className="site-nav__link" aria-label={label} aria-expanded={menu === id}
          onClick={() => setMenu(menu === id ? null : id)}>
          {!mobile && <span className="max-w-28 truncate">{label}</span>}
          <UiIcon name={mobile ? menu === id ? 'close' : 'menu' : 'down'} className={mobile ? 'size-6' : 'size-4'} />
        </button>
        {menu === id && (
          <div className={`site-nav__panel ${mobile ? 'inset-x-0' : id === 'cars' ? 'left-0 grid w-96 grid-cols-2' : 'right-0 w-52'}`}>
            {children}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-[80] focus:bg-white focus:p-3">
        {es ? 'Ir al contenido' : 'Skip to content'}
      </a>
      <header ref={header} className="site-nav sticky top-0 z-50 bg-vw-dark text-vw-cream">
        <nav aria-label={es ? 'Principal' : 'Main'} className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 text-sm font-semibold sm:px-6 lg:px-8">
          <Link href={href('/')} aria-label="VW Repo" onClick={() => setMenu(null)} className="site-nav__logo">VW<span>REPO</span></Link>
          <div className="ml-4 hidden items-center gap-1 lg:flex">
            {dropdown('cars', cars, generationLinks)}
            {link('/library', manuals)}
            {link('/guides', labels.guides)}
            {dropdown('contribute', contribute, contributions)}
          </div>
          <div className="ml-auto hidden items-center gap-1 lg:flex">
            <Link className="site-nav__link" href={href('/search')} aria-label={labels.search} onClick={() => setMenu(null)}><UiIcon name="search" /></Link>
            {link('/my-vw', garage, 'garage')}
            <div className="ml-1 border-l border-white/20 pl-2">{user ? dropdown('account', user.username, account) : account}</div>
          </div>
          <div className="ml-auto flex items-center lg:hidden">
            {link('/guides', labels.guides)}
            {dropdown('mobile', es ? 'Menú' : 'Menu', <>
              {link('/guides', labels.guides, 'guide')}
              <details><summary className="site-nav__link">{cars}<UiIcon name="down" /></summary>
                <div className="grid grid-cols-2">{generationLinks}</div>
              </details>
              {contributions}
              <div className="mt-1 border-t border-vw-line pt-1">{account}</div>
              <LanguageToggle onChange={() => setMenu(null)} className="m-2" variant="settings" />
            </>)}
          </div>
        </nav>
      </header>
      <nav aria-label={es ? 'Accesos rápidos' : 'Shortcuts'} className="mobile-tabs fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-vw-line bg-vw-paper lg:hidden">
        {tabs.map(([path, label, icon]) => (
          <Link key={path} href={href(path)} aria-current={active(path) ? 'page' : undefined}
            className="flex h-16 flex-col items-center justify-center gap-1 border-t-2 border-transparent text-[11px] font-semibold text-vw-muted aria-[current=page]:border-vw-gold aria-[current=page]:text-vw-blue">
            <UiIcon name={icon} className="size-[21px]"/>{label}
          </Link>
        ))}
      </nav>
    </>
  );
}
