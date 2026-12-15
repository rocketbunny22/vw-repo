'use client';

import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';
import { useSelectedVehicle } from '@/components/SelectedVehicleProvider';
import VehicleFinder from '@/components/VehicleFinder';
import { SystemArt } from '@/components/SystemArt';
import { generations } from '@/data/generations';
import { localizedPath, systemNamesEs } from '@/lib/localization';

export default function GuestGarage() {
  const { locale } = useLanguage();
  const { vehicle } = useSelectedVehicle();
  const es = locale === 'es-MX';
  const gen = generations.find((generation) => generation.id === vehicle?.generation);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="mb-5 text-4xl font-bold text-vw-blue">{es ? 'Mi garaje' : 'My garage'}</h1>
      <VehicleFinder />
      {gen && (
        <section className="mt-7">
          <h2 className="text-2xl font-bold text-vw-blue">{es ? 'Sistemas de ' : 'Systems for '}{gen.name}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {gen.systems.map((system) => (
              <Link key={system.id} href={localizedPath('/systems/' + system.slug + '?gen=' + gen.slug, locale)}
                className="group flex items-center gap-4 rounded-lg border border-vw-line bg-vw-paper p-4 font-bold text-vw-blue hover:border-vw-gold">
                <SystemArt slug={system.slug} />{es ? systemNamesEs[system.slug] : system.name}
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-vw-line py-6">
        <p className="max-w-xl text-vw-muted">{es ? 'Inicia sesión para guardar manuales y llevar el control de tus tareas de mantenimiento.' : 'Sign in to save manuals and track your maintenance checklists across devices.'}</p>
        <Link className="btn-primary" href={localizedPath('/login', locale)}>{es ? 'Iniciar sesión' : 'Sign in'}</Link>
      </section>
    </div>
  );
}
