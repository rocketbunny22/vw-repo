'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { generations } from '@/data/generations';
import { localizedPath, systemNamesEs } from '@/lib/localization';
import { useLanguage } from './LanguageProvider';
import { useSelectedVehicle } from './SelectedVehicleProvider';
import ResourceSearch from './ResourceSearch';
import { SystemArt } from './SystemArt';
import UiIcon from './UiIcon';
import VehicleFinder from './VehicleFinder';

const systems = ['engine', 'brakes', 'electrical', 'suspension', 'transmission', 'body'];
const shortNames: Record<string, string> = {
  engine: 'Motor', brakes: 'Frenos', electrical: 'Eléctrico', body: 'Carrocería', cooling: 'Enfriamiento',
};
const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const sectionTitle = 'text-2xl font-bold text-vw-blue sm:text-3xl';

export default function WorkshopHome({ children }: { children: React.ReactNode }) {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const href = (path: string) => localizedPath(path, locale);
  const { vehicle } = useSelectedVehicle();
  const selected = generations.find((gen) => gen.id === vehicle?.generation);
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? generations : generations.filter((gen) => ['mk1', 'mk4', 'type1', 'type2'].includes(gen.id));
  const categories = selected ? selected.systems.map((system) => system.slug) : systems;
  return (
    <>
      <section className="workshop-hero relative bg-vw-dark text-white">
        <div className={container + ' relative grid items-center gap-5 pb-12 pt-7 sm:pb-16 sm:pt-10 md:grid-cols-[1.05fr_1fr] lg:gap-10 lg:pb-20 lg:pt-14'}>
          <div className="relative z-10 min-w-0">
            <p className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.2em] text-vw-gold-light">
              <span className="h-px w-8 bg-vw-gold" />{es ? 'Taller Volkswagen' : 'Volkswagen workshop'}
            </p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <h1 className="text-[clamp(2.1rem,4.2vw,3.6rem)] font-bold leading-[1.05] text-balance">
                {es ? '¿En qué estás trabajando?' : 'What are you working on?'}
              </h1>
              <Image src="/images/golf-drawing.svg" width={660} height={305} unoptimized alt=""
                className="hidden w-[39%] shrink-0 min-[375px]:block md:hidden" />
            </div>
            <p className="mt-3 text-[15px] leading-snug text-[#d5e1df] sm:text-base lg:text-lg">
              {es ? 'Manuales, guías y datos técnicos para tu VW.' : 'Manuals, DIY guides and specs for your VW.'}
            </p>
            <div className="mt-5"><ResourceSearch /></div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 text-sm">
              <span className="text-white/70">{es ? 'Prueba' : 'Try'}</span>
              {(es ? ['Frenos Mk1', 'Golf Mk4', 'Motor'] : ['Mk1 brakes', 'Mk4 Golf', 'Wiring']).map((term) => (
                <Link key={term} href={href('/search?q=' + encodeURIComponent(term))}
                  className="py-2 text-vw-gold-light underline decoration-vw-gold/50 underline-offset-4 hover:text-white">{term}</Link>
              ))}
            </div>
          </div>
          <Image src="/images/golf-drawing.svg" width={660} height={305} unoptimized alt=""
            className="hidden w-full md:block" />
        </div>
      </section>
      <div className={container}>
        <div className="relative -mt-6 sm:-mt-9"><VehicleFinder /></div>
        <section className="py-7 sm:py-9" aria-labelledby="systems-title">
          <h2 className={sectionTitle} id="systems-title">
            {selected ? (es ? 'Sistemas de ' : 'Systems for ') + selected.name : es ? 'Explora por sistema' : 'Browse by system'}
          </h2>
          <div className={categories.length < 3 ? "mt-4 flex gap-3" : "mt-4 grid grid-cols-3 gap-2 sm:flex sm:gap-3"}>
            {categories.map((slug) => (
              <Link key={slug} href={href('/systems/' + slug + (selected ? '?gen=' + selected.slug : ''))}
                className="group flex min-w-0 max-w-64 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-vw-line bg-vw-paper px-1 py-3 text-center text-xs font-semibold text-vw-blue transition-colors hover:border-vw-gold hover:bg-white sm:min-w-0 sm:py-4 lg:text-sm">
                <SystemArt slug={slug} />
                {es ? (shortNames[slug] || systemNamesEs[slug]) : slug === 'body' ? 'Body & trim' : slug.charAt(0).toUpperCase() + slug.slice(1)}
              </Link>
            ))}
          </div>
        </section>
        <section id="generations" className="border-t border-vw-line pb-8 pt-6 sm:pb-12 sm:pt-8">
          <div id="generaciones" className="mb-3 flex flex-wrap items-center justify-between gap-1">
            <h2 className={sectionTitle}>{es ? 'Generaciones' : 'Explore generations'}</h2>
            <button aria-expanded={expanded} aria-controls="generation-links" className="flex min-h-11 items-center gap-1 text-sm font-semibold text-vw-link-blue hover:underline"
              onClick={() => setExpanded(!expanded)}>
              {expanded ? es ? 'Ver menos' : 'Show less' : (es ? 'Ver las ' : 'View all ') + generations.length}
              <UiIcon name="down" className={expanded ? 'size-4 rotate-180' : 'size-4'} />
            </button>
          </div>
          <div id="generation-links" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
            {visible.map((gen) => (
              <Link key={gen.id} href={href('/generation/' + gen.slug)} className="group overflow-hidden rounded-lg border border-vw-line bg-vw-paper transition-colors hover:border-vw-gold">
                <div className="relative aspect-[2/1] overflow-hidden bg-vw-steel">
                  <Image src={gen.image} alt="" fill sizes="(min-width: 1024px) 300px, 50vw" className="object-cover transition-transform duration-300 group-hover:scale-105" />
                </div>
                <div className="flex items-center justify-between gap-1 p-3 sm:p-4">
                  <div>
                    <h3 className="font-bold text-vw-blue sm:text-lg">{gen.name}</h3>
                    <p className="text-sm text-vw-muted">{gen.years.replace('-', '–').replace('Present', es ? 'actualidad' : 'present')}</p>
                  </div>
                  <UiIcon name="right" className="hidden size-5 text-vw-link-blue sm:block"/>
                </div>
              </Link>
            ))}
          </div>
        </section>
        {children}
        <aside className="flex flex-wrap items-center justify-between gap-4 border-t border-vw-line py-7">
          <h2 className="text-xl font-bold text-vw-blue">{es ? 'Comparte lo que sabes' : 'Share your workshop knowledge'}</h2>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link className="btn-secondary" href={href('/upload')}>{es ? 'Subir PDF' : 'Upload a PDF'}</Link>
            <Link className="btn-secondary" href={href('/submit-guide')}>{es ? 'Enviar guía' : 'Submit a guide'}</Link>
          </div>
        </aside>
      </div>
    </>
  );
}
