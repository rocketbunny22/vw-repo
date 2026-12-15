'use client';

import { useEffect, useRef, useState } from 'react';
import MarkdownContent from '@/components/MarkdownContent';
import type { GuideStep } from './guideSteps';

interface ReaderProps {
  progressKey: string;
  intro: string;
  steps: GuideStep[];
  tools: string[];
  parts: string[];
  spanish?: boolean;
}

function ScreenLock({ spanish }: { spanish: boolean }) {
  const lock = useRef<WakeLockSentinel | null>(null);
  const [status, setStatus] = useState<'off' | 'pending' | 'on' | 'unavailable'>('off');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      void lock.current?.release();
    };
  }, []);

  async function toggle() {
    if (lock.current) {
      await lock.current.release();
      return;
    }
    setStatus('pending');
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!active.current) {
        await sentinel.release();
        return;
      }
      lock.current = sentinel;
      setStatus('on');
      sentinel.addEventListener('release', () => {
        lock.current = null;
        if (active.current) setStatus('off');
      }, { once: true });
    } catch {
      setStatus('unavailable');
    }
  }

  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null;
  return (
    <button type="button" onClick={toggle} aria-pressed={status === 'on'} disabled={status === 'pending'}
      className="min-h-11 rounded-md border border-vw-line px-3 text-sm font-semibold aria-pressed:bg-vw-blue aria-pressed:text-white">
      {status === 'unavailable' ? (spanish ? 'Pantalla activa no disponible' : 'Screen lock unavailable')
        : status === 'on' ? (spanish ? '✓ Pantalla activa' : '✓ Screen awake')
        : (spanish ? 'Mantener pantalla activa' : 'Keep screen awake')}
    </button>
  );
}

function SupplyList({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="flex-1 rounded-lg border border-vw-line bg-vw-paper px-4">
      <details className="group print:hidden">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-vw-blue">
          {label} ({items.length}) <span aria-hidden="true" className="text-xl transition-transform group-open:rotate-45">+</span>
        </summary>
        <ul className="mb-4 list-disc space-y-1 pl-5 marker:text-vw-gold">
          {items.map((item, i) => <li key={i}>{item}</li>)}
        </ul>
      </details>
      <p className="hidden print:block"><strong>{label}</strong> · {items.join(', ')}</p>
    </div>
  );
}

export default function GuideReader({ progressKey, intro, steps, tools, parts, spanish = false }: ReaderProps) {
  const [workshop, setWorkshop] = useState(false);
  const [current, setCurrent] = useState(0);
  const [completed, setCompleted] = useState<string[]>([]);
  const [canSave, setCanSave] = useState(true);
  const panel = useRef<HTMLDivElement>(null);
  const total = steps.reduce((sum, step) => sum + Math.max(1, step.tasks.length), 0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(progressKey) || 'null');
        if (Array.isArray(saved?.completed)) {
          const valid = new Set(steps.flatMap((step, i) =>
            Array.from({ length: Math.max(1, step.tasks.length) }, (_, j) => `${i}-${j}`)
          ));
          setCompleted([...valid].filter((id) => saved.completed.includes(id)));
          if (Number.isInteger(saved.current) && saved.current >= 0 && saved.current < steps.length) {
            setCurrent(saved.current);
          }
        }
      } catch {
        setCanSave(false);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [progressKey, steps]);

  function save(items: string[], position: number) {
    setCurrent(position);
    setCompleted(items);
    try {
      localStorage.setItem(progressKey, JSON.stringify({ completed: items, current: position }));
      setCanSave(true);
    } catch {
      setCanSave(false);
    }
  }

  function jump(position: number) {
    save(completed, position);
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'start' });
    });
  }

  return (
    <article className="text-vw-dark [overflow-wrap:anywhere]">
      {intro && <div className="text-lg [&_.prose_h2]:mt-4 [&_.prose_h2]:text-xl"><MarkdownContent content={intro} /></div>}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SupplyList label={spanish ? 'Herramientas' : 'Tools'} items={tools} />
        <SupplyList label={spanish ? 'Refacciones' : 'Parts'} items={parts} />
      </div>

      <div className="overflow-hidden rounded-xl border border-vw-line bg-vw-paper print:overflow-visible print:border-none">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vw-line bg-vw-cream px-4 py-3 sm:px-6 print:hidden">
          <button type="button" className="btn-primary min-h-11" aria-pressed={workshop} onClick={() => setWorkshop(!workshop)}>
            {workshop ? (spanish ? 'Ver todos los pasos' : 'Show all steps') : (spanish ? 'Modo taller' : 'Workshop mode')}
          </button>
          {workshop && <ScreenLock spanish={spanish} />}
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 px-2 font-semibold text-vw-link-blue hover:underline">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
              <path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM16 12h2" />
            </svg>
            {spanish ? 'Imprimir' : 'Print'}
          </button>
        </div>

        <div ref={panel} tabIndex={-1} className="focus:outline-none">
          <div className="px-4 pt-4 sm:px-6 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-vw-muted">
              <span role="status">
                {completed.length} / {total} {spanish ? 'tareas completadas' : 'tasks complete'}
              </span>
              {workshop && steps.length > 1 && (
                <select className="min-h-11 rounded-md border border-vw-line bg-vw-paper px-2 text-base text-vw-blue"
                  aria-label={spanish ? 'Ir al paso' : 'Go to step'} value={current} onChange={(e) => jump(Number(e.target.value))}>
                  {steps.map((_, i) => (
                    <option key={i} value={i}>{spanish ? 'Paso' : 'Step'} {i + 1} {spanish ? 'de' : 'of'} {steps.length}</option>
                  ))}
                </select>
              )}
            </div>
            <progress max={total} value={completed.length} aria-label={spanish ? 'Progreso' : 'Progress'}
              className="my-2 block h-1.5 w-full overflow-hidden rounded-full accent-vw-gold [&::-webkit-progress-bar]:bg-vw-steel [&::-webkit-progress-value]:bg-vw-gold" />
          </div>

          {steps.map((step, index) => {
            const check = (task: string, i: number) => {
              const id = `${index}-${i}`;
              const done = completed.includes(id);
              return (
                <li key={id} className="flex items-start gap-3 rounded-md hover:bg-vw-cream">
                  <input id={`task-${id}`} type="checkbox" checked={done} className="mt-3 size-6 shrink-0 cursor-pointer accent-vw-blue"
                    onChange={() => save(done ? completed.filter((item) => item !== id) : [...completed, id], index)} />
                  <div className="flex-1">
                    {task && /[\[`*]/.test(task) ? (
                      <div className="py-2.5 [&_p]:mb-0">
                        <label className="sr-only" htmlFor={`task-${id}`}>{task}</label>
                        <MarkdownContent content={task} />
                      </div>
                    ) : (
                      <label className="block min-h-12 cursor-pointer py-2.5" htmlFor={`task-${id}`}>
                        {task || (spanish ? 'Marcar paso como completado' : 'Mark step complete')}
                      </label>
                    )}
                  </div>
                </li>
              );
            };
            return (
              <section key={index} className={`border-b border-vw-line px-4 py-5 sm:px-6 print:block print:break-inside-avoid ${workshop && index !== current ? 'hidden' : ''} ${workshop ? 'text-xl print:text-base' : 'text-base sm:text-lg'}`}>
                <h2 className="mb-3 flex items-center gap-3 text-2xl font-bold text-vw-blue sm:text-3xl">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-vw-blue font-sans text-base text-white print:text-black">{index + 1}</span>
                  {step.title || (spanish ? 'Procedimiento' : 'Procedure')}
                </h2>
                {step.tasks.length > 0 && <ol className="divide-y divide-vw-line/50">{step.tasks.map(check)}</ol>}
                {step.notes && <MarkdownContent content={step.notes} />}
                {!step.tasks.length && <ul>{check('', 0)}</ul>}
              </section>
            );
          })}
        </div>

        <div className="px-4 py-3 sm:px-6 print:hidden">
          {workshop && steps.length > 1 && (
            <div className="mb-3 flex justify-between gap-2">
              <button type="button" className="btn-secondary min-h-12 disabled:opacity-45" disabled={current === 0}
                onClick={() => jump(current - 1)}>← {spanish ? 'Anterior' : 'Previous'}</button>
              {current < steps.length - 1
                ? <button type="button" className="btn-primary min-h-12" onClick={() => jump(current + 1)}>{spanish ? 'Siguiente' : 'Next step'} →</button>
                : <button type="button" className="btn-primary min-h-12" onClick={() => setWorkshop(false)}>{spanish ? 'Ver todos' : 'Review all'}</button>}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-vw-muted">
            <p>{canSave ? (spanish ? 'Progreso guardado en este dispositivo.' : 'Progress saves on this device.')
              : (spanish ? 'No se pudo guardar el progreso.' : 'Progress could not be saved.')}</p>
            {completed.length > 0 && (
              <button type="button" className="min-h-11 font-semibold text-vw-link-blue underline" onClick={() => {
                if (window.confirm(spanish ? '¿Borrar el progreso de esta guía?' : 'Clear progress for this guide?')) save([], 0);
              }}>{spanish ? 'Reiniciar' : 'Reset progress'}</button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
