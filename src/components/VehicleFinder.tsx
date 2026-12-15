'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useLanguage } from './LanguageProvider';
import { useSelectedVehicle } from './SelectedVehicleProvider';
import { localizedPath } from '@/lib/localization';
import { vehicleOptions } from '@/lib/vehicleFinder';
import { generations } from '@/data/generations';
import UiIcon from './UiIcon';

export default function VehicleFinder() {
  const { locale } = useLanguage();
  const es = locale === 'es-MX';
  const href = (path: string) => localizedPath(path, locale);
  const { vehicle, selectVehicle, browsing, accountVehicle } = useSelectedVehicle();
  const [editing, setEditing] = useState(false);
  const [year, setYear] = useState('');
  const [choice, setChoice] = useState('');
  const currentYear = new Date().getFullYear();
  const options = vehicleOptions(Number(year));
  const gen = generations.find((item) => item.id === vehicle?.generation);
  const field = 'min-h-12 w-full rounded-md border border-vw-line bg-vw-cream px-3 text-base text-vw-dark focus:border-vw-gold disabled:text-vw-muted';
  return (
    <section aria-label={es ? 'Tu Volkswagen' : 'Your Volkswagen'} className="rounded-xl border border-vw-line bg-vw-paper p-4 shadow-[0_6px_24px_#18272d0a] sm:p-5 lg:px-7">
      {vehicle && gen && !editing ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <UiIcon name="garage" className="size-8 text-vw-blue" />
          <div className="flex-1" role="status">
            <h2 className="text-xl font-bold text-vw-blue">{vehicle.year} {vehicle.model} · {gen.name}</h2>
            <p className="text-sm text-vw-muted">{browsing ? (es ? 'En este navegador' : 'On this browser') : (es ? 'Mi garaje' : 'My garage')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-vw-link-blue">
            <Link className="py-3 hover:underline" href={href('/generation/' + gen.slug)}>{es ? 'Ficha técnica' : 'Specs'}</Link>
            <Link className="py-3 hover:underline" href={href('/library?vehicle=1')}>{es ? 'Manuales' : 'Manuals'}</Link>
            <Link className="py-3 hover:underline" href={href('/guides?generation=' + gen.id)}>{es ? 'Guías' : 'DIY guides'}</Link>
            <button className="btn-secondary" onClick={() => { setYear(String(vehicle.year ?? '')); setChoice(''); setEditing(true); }}>{es ? 'Cambiar' : 'Change'}</button>
            {browsing && <button className="py-3 hover:underline" onClick={() => selectVehicle(null)}>
              {accountVehicle ? (es ? 'Usar mi VW' : 'Use my garage') : (es ? 'Quitar' : 'Clear')}
            </button>}
          </div>
        </div>
      ) : (
        <form className="grid items-center gap-3 md:grid-cols-[1fr_1.5fr_auto] lg:gap-6" onSubmit={(event) => {
          event.preventDefault();
          const match = options[Number(choice)];
          if (match && choice) {
            selectVehicle({ generation: match.generation, model: match.model, year: Number(year) });
            setEditing(false);
            setChoice('');
            setYear('');
          }
        }}>
          <div className="flex items-center gap-4">
            <UiIcon name="vehicle" className="size-9 shrink-0 text-vw-blue"/>
            <div><h2 className="text-xl font-bold text-vw-blue lg:text-2xl">{es ? 'Encuentra tu VW' : 'Find your VW'}</h2>
              <p className="text-sm text-vw-muted">{es ? 'Explora por año y generación.' : 'Browse by year and generation.'}</p>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(5.7rem,1fr)_minmax(0,2fr)] gap-2 sm:gap-3">
            <select aria-label={es ? 'Año' : 'Year'} className={field} value={year} required onChange={(event) => { setYear(event.target.value); setChoice(''); }}>
              <option value="">{es ? 'Año' : 'Year'}</option>
              {Array.from({ length: currentYear - 1938 + 1 }, (_, i) => <option key={i}>{currentYear - i}</option>)}
            </select>
            <select aria-label={es ? 'Modelo y generación' : 'Model and generation'} className={field} value={choice} required disabled={!year} onChange={(event) => setChoice(event.target.value)}>
              <option value="">{es ? 'Modelo' : 'Model'}</option>
              {options.map(({ name, model }, index) => <option value={index} key={name + model}>{model} · {name}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn-primary flex min-h-12 flex-1 items-center justify-center gap-3 lg:px-8">{es ? 'Ver recursos' : 'Find my VW'}<UiIcon name="right" className="size-4" /></button>
            {editing && <button type="button" className="text-sm underline" onClick={() => setEditing(false)}>{es ? 'Cancelar' : 'Cancel'}</button>}
          </div>
        </form>
      )}
    </section>
  );
}
