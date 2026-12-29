'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { useSelectedVehicle } from '@/components/SelectedVehicleProvider';
import VehicleFinder from '@/components/VehicleFinder';
import GuestGarage from './GuestGarage';
import { diyGuides } from '@/data/diyGuides';
import { generations } from '@/data/generations';
import { useLanguage } from '@/components/LanguageProvider';
import { localizedPath, systemNamesEs } from '@/lib/localization';
import { pdfViewUrl } from '@/lib/pdfUrls';
import {
  MaintenanceChecklist,
  PublicGuideSummary,
  PublicPdfSummary,
  UserChecklists,
} from '@/types';

interface User {
  id: string;
  username: string;
  email: string;
  role: string;
}

interface BookmarkPayload {
  pdfs?: PublicPdfSummary[];
  guides?: PublicGuideSummary[];
}

interface OnboardingPayload {
  onboarding?: {
    hasSeenWelcome?: boolean;
  };
}

const emptyProgress: UserChecklists = {
  completedItemIdsByChecklist: {},
};

const welcomeActions = [
  {
    title: 'Add your VW',
    description: 'Save your generation, model, year, and engine details for better recommendations.',
    href: '/profile',
  },
  {
    title: 'Search everything',
    description: 'Find manuals, searchable PDF text, DIY guides, systems, and models from one place.',
    href: '/search',
  },
  {
    title: 'Save references',
    description: 'Bookmark PDFs and guides so your repair queue stays easy to find.',
    href: '/bookmarks',
  },
  {
    title: 'Start a checklist',
    description: 'Track baseline inspections and first-weekend maintenance tasks from this dashboard.',
    href: '#maintenance-checklists',
  },
  {
    title: 'Contribute',
    description: 'Upload a PDF or submit a DIY guide when you have something useful to share.',
    href: '/submit-guide',
  },
];

function getCompletedCount(checklist: MaintenanceChecklist, progress: UserChecklists) {
  const completed = progress.completedItemIdsByChecklist[checklist.id] || [];
  return checklist.items.filter((item) => completed.includes(item.id)).length;
}

function getPercent(checklist: MaintenanceChecklist, progress: UserChecklists) {
  if (checklist.items.length === 0) return 0;
  return Math.round((getCompletedCount(checklist, progress) / checklist.items.length) * 100);
}

function getSystemName(systemId: string) {
  for (const generation of generations) {
    const system = generation.systems.find((item) => item.slug === systemId || item.id === systemId);
    if (system) return system.name;
  }

  return systemId;
}

export default function MyVwPage() {
  const { user, loading, serviceUnavailable } = useAuth();
  const { locale } = useLanguage();
  if (loading) return <p role="status" className="p-8 text-center">{locale === 'es-MX' ? 'Cargando…' : 'Loading garage…'}</p>;
  if (serviceUnavailable) return (
    <>
      <p role="status" className="bg-vw-steel px-4 py-3 text-center text-sm">
        {locale === 'es-MX' ? 'Tu cuenta no está disponible por el momento. Puedes explorar como visitante.' : 'Account data is temporarily unavailable. You can still browse as a guest.'}
      </p>
      <GuestGarage />
    </>
  );
  return user ? <AccountGarage key={user.id} user={user} /> : <GuestGarage />;
}

function AccountGarage({ user }: { user: User }) {
  const { accountVehicle: vehicle, browsing } = useSelectedVehicle();
  const { locale } = useLanguage();
  const localizedSystemName = (systemId: string) => locale === 'es-MX'
    ? systemNamesEs[systemId] || getSystemName(systemId)
    : getSystemName(systemId);
  const [savedPdfs, setSavedPdfs] = useState<PublicPdfSummary[]>([]);
  const [savedGuides, setSavedGuides] = useState<PublicGuideSummary[]>([]);
  const [pdfs, setPdfs] = useState<PublicPdfSummary[]>([]);
  const [checklists, setChecklists] = useState<MaintenanceChecklist[]>([]);
  const [progress, setProgress] = useState<UserChecklists>(emptyProgress);
  const [showWelcome, setShowWelcome] = useState(false);
  const [dismissingWelcome, setDismissingWelcome] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingItem, setUpdatingItem] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let isActive = true;

    async function loadDashboard() {
      try {
        const [bookmarkResponse, checklistResponse, pdfResponse, onboardingResponse] = await Promise.all([
          fetch('/api/user/bookmarks'),
          fetch('/api/user/checklists'),
          fetch('/api/pdfs?view=metadata'),
          fetch('/api/user/onboarding'),
        ]);

        if (!isActive) return;

        if (!bookmarkResponse.ok || !checklistResponse.ok) {
          setError('Account data is temporarily unavailable. Please retry shortly.');
          return;
        }
        const bookmarkData: BookmarkPayload = await bookmarkResponse.json();
        const checklistData = await checklistResponse.json();
        const pdfData = pdfResponse.ok ? await pdfResponse.json() : {};
        const onboardingData: OnboardingPayload = onboardingResponse.ok ? await onboardingResponse.json() : {};
        const welcomeRequested = typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('welcome') === '1'
          : false;

        setSavedPdfs(bookmarkData.pdfs || []);
        setSavedGuides(bookmarkData.guides || []);
        setChecklists(checklistData.checklists || []);
        setProgress(checklistData.progress || emptyProgress);
        setPdfs(pdfData.pdfs || []);
        setShowWelcome(welcomeRequested || onboardingData.onboarding?.hasSeenWelcome === false);
      } catch {
        if (isActive) {
          setError('Account data is temporarily unavailable. Please retry shortly.');
          setSavedPdfs([]);
          setSavedGuides([]);
          setChecklists([]);
          setProgress(emptyProgress);
        }
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    }

    void loadDashboard();

    return () => {
      isActive = false;
    };
  }, []);

  const vehicleGeneration = useMemo(() => (
    vehicle ? generations.find((generation) => generation.id === vehicle.generation) || null : null
  ), [vehicle]);

  const recommendedSystems = vehicleGeneration?.systems || generations[0]?.systems || [];

  const recommendedGuides = useMemo(() => {
    const generationGuides = vehicle
      ? diyGuides.filter((guide) => guide.generation === vehicle.generation)
      : diyGuides.filter((guide) => guide.featured);

    return generationGuides.slice(0, 3);
  }, [vehicle]);

  const recommendedPdfs = useMemo(() => {
    const generationPdfs = vehicle
      ? pdfs.filter((pdf) => pdf.generation === vehicle.generation)
      : pdfs;

    return generationPdfs.slice(0, 3);
  }, [pdfs, vehicle]);

  const sortedChecklists = useMemo(() => (
    [...checklists].sort((a, b) => getPercent(b, progress) - getPercent(a, progress))
  ), [checklists, progress]);

  const overallCompleted = sortedChecklists.reduce((total, checklist) => total + getCompletedCount(checklist, progress), 0);
  const overallItems = sortedChecklists.reduce((total, checklist) => total + checklist.items.length, 0);
  const overallPercent = overallItems > 0 ? Math.round((overallCompleted / overallItems) * 100) : 0;

  async function toggleChecklistItem(checklistId: string, itemId: string, completed: boolean) {
    setSaveFailed(false);
    setUpdatingItem(true);

    const previousProgress = progress;
    const currentIds = progress.completedItemIdsByChecklist[checklistId] || [];
    const nextProgress: UserChecklists = {
      ...progress,
      completedItemIdsByChecklist: {
        ...progress.completedItemIdsByChecklist,
        [checklistId]: completed
          ? [...new Set([...currentIds, itemId])]
          : currentIds.filter((id) => id !== itemId),
      },
    };

    setProgress(nextProgress);

    try {
      const response = await fetch('/api/user/checklists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checklistId, itemId, completed }),
      });

      if (!response.ok) {
        throw new Error('Failed to update checklist');
      }

      const data = await response.json();
      setProgress(data.progress || nextProgress);
    } catch {
      setProgress(previousProgress);
      setSaveFailed(true);
    } finally {
      setUpdatingItem(false);
    }
  }

  async function dismissWelcome() {
    setDismissingWelcome(true);
    setShowWelcome(false);

    try {
      await fetch('/api/user/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hasSeenWelcome: true }),
      });
    } catch {
      // The panel is non-critical; keep it dismissed for this page view.
    } finally {
      setDismissingWelcome(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col">
        <section className="border-b border-white/10 bg-vw-dark py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h1 className="text-4xl font-bold text-white">My VW</h1>
          </div>
        </section>
        <section className="flex-1 bg-vw-surface py-6 sm:py-8">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="text-vw-muted">Loading dashboard...</p>
          </div>
        </section>
      </div>
    );
  }

  if (error) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-6" role="status">
        <h1 className="text-3xl font-bold text-vw-blue">My VW is temporarily unavailable</h1>
        <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-6 text-amber-900">{error}</p>
      </section>
    );
  }

  return (
    <div className="flex flex-col">
      <section className="border-b border-white/10 bg-vw-dark py-6 sm:py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.22em] text-vw-gold-light">{locale === 'es-MX' ? 'Mi garaje' : 'My garage'}</p>
              <h1 className="text-4xl font-bold text-white mb-3">
                {vehicle?.nickname ? vehicle.nickname : user?.username}
              </h1>
              <p className="text-lg text-white/70">
                {vehicle && vehicleGeneration
                  ? `${vehicleGeneration.name} ${vehicle.model}${vehicle.year ? ` - ${vehicle.year}` : ''}`
                  : 'Set up your garage to personalize the dashboard.'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <a href="#maintenance-checklists" className="rounded-xl border border-white/15 bg-white/8 px-1 py-3 hover:bg-white/15 sm:px-5">
                <p className="text-2xl font-bold text-white">{overallPercent}%</p>
                <p className="text-xs text-white/65">Checklist</p>
              </a>
              <Link href={localizedPath('/bookmarks', locale)} className="rounded-xl border border-white/15 bg-white/8 px-1 py-3 hover:bg-white/15 sm:px-5">
                <p className="text-2xl font-bold text-white">{savedPdfs.length + savedGuides.length}</p>
                <p className="text-xs text-white/65">Saved</p>
              </Link>
              <a href="#garage-systems" className="rounded-xl border border-white/15 bg-white/8 px-1 py-3 hover:bg-white/15 sm:px-5">
                <p className="text-2xl font-bold text-white">{recommendedSystems.length}</p>
                <p className="text-xs text-white/65">Systems</p>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="flex-1 bg-vw-surface py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {browsing && <div className="mb-5"><VehicleFinder /></div>}
          {showWelcome && (
            <div className="mb-8 overflow-hidden rounded-2xl border border-vw-line bg-vw-paper shadow-[0_16px_45px_rgba(70,52,35,0.08)]">
              <div className="bg-vw-blue px-6 py-5 text-white">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-sm font-medium text-vw-gold">Welcome to VW Repo</p>
                    <h2 className="mt-1 text-2xl font-bold">Start with the tools built around your car.</h2>
                    <p className="mt-2 max-w-3xl text-sm text-white/70">
                      Use this dashboard as your home base for garage details, saved references, recommended systems, and maintenance progress.
                    </p>
                  </div>
                  <button
                    onClick={dismissWelcome}
                    disabled={dismissingWelcome}
                    className="self-start rounded-md bg-vw-paper px-4 py-2 text-sm font-medium text-vw-blue hover:bg-vw-cream disabled:opacity-60"
                  >
                    Got it
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 md:divide-x md:divide-vw-line">
                {welcomeActions.map((action) => (
                  <Link key={action.title} href={action.href.startsWith('#') ? action.href : localizedPath(action.href, locale)} className="block p-5 transition-colors hover:bg-vw-cream">
                    <h3 className="font-bold text-vw-dark">{action.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-vw-muted">{action.description}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="overflow-hidden rounded-2xl border border-vw-line bg-vw-paper shadow-[0_12px_36px_rgba(70,52,35,0.07)]">
                <div className="border-b border-vw-line p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-bold text-vw-blue">Garage</h2>
                      <p className="mt-1 text-vw-muted">{locale === 'es-MX' ? 'Vehículo de tu cuenta' : 'Your account vehicle'}</p>
                    </div>
                    <Link href={localizedPath('/profile', locale)} className="btn-secondary shrink-0 px-4 py-2 text-sm">
                      {vehicle ? 'Edit Garage' : 'Add Car'}
                    </Link>
                  </div>
                </div>

                {vehicle && vehicleGeneration ? (
                  <div className="grid grid-cols-1 md:grid-cols-[220px_1fr]">
                    <div className="relative min-h-48 bg-vw-cream">
                      <Image
                        src={vehicleGeneration.image}
                        alt={vehicleGeneration.name}
                        fill
                        className="object-cover"
                        sizes="(min-width: 768px) 220px, 100vw"
                      />
                    </div>
                    <div className="p-6">
                      <h3 className="text-xl font-bold text-vw-dark">
                        {vehicle.nickname && `${vehicle.nickname} - `}{vehicleGeneration.name} {vehicle.model}
                      </h3>
                      <p className="mt-1 text-sm text-vw-muted">
                        {[vehicle.year, vehicle.engineCode, vehicle.color].filter(Boolean).join(' - ') || vehicleGeneration.years}
                      </p>
                      <p className="mt-4 text-vw-muted">{vehicleGeneration.description}</p>
                      <div className="flex flex-wrap gap-2 mt-5">
                        <Link href={localizedPath(`/generation/${vehicleGeneration.slug}`, locale)} className="btn-primary px-4 py-2 text-sm">
                          View Generation
                        </Link>
                        <Link href={localizedPath(`/library?generation=${vehicleGeneration.id}`, locale)} className="btn-secondary px-4 py-2 text-sm">
                          Matching PDFs
                        </Link>
                        <Link href={localizedPath(`/guides?generation=${vehicleGeneration.id}`, locale)} className="rounded-md border border-vw-line px-4 py-2 text-sm text-vw-dark hover:border-vw-gold hover:bg-vw-cream">
                          Matching Guides
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-6">
                    <p className="mb-4 text-vw-muted">Add a vehicle to turn this into a personalized VW workspace.</p>
                    <Link href={localizedPath('/profile', locale)} className="btn-primary inline-block">Set Up Garage</Link>
                  </div>
                )}
              </div>

              <div id="maintenance-checklists" className="rounded-xl border border-vw-line bg-vw-paper p-4 sm:p-6 shadow-[0_12px_36px_rgba(70,52,35,0.07)]">
                <div className="flex items-center justify-between gap-4 mb-5">
                  <div>
                    <h2 className="text-2xl font-bold text-vw-blue">Maintenance Checklists</h2>
                    <p className="mt-1 text-vw-muted">{overallCompleted} of {overallItems} tasks complete.</p>
                  </div>
                  <div className="w-28">
                    <div className="h-2 overflow-hidden rounded-full bg-vw-steel">
                      <div className="h-full bg-vw-gold" style={{ width: `${overallPercent}%` }} />
                    </div>
                    <p className="mt-1 text-right text-xs text-vw-muted">{overallPercent}%</p>
                  </div>
                </div>

                {saveFailed && <p role="alert" className="mb-4 text-vw-red">{locale === 'es-MX' ? 'No se guardó el cambio. Vuelve a intentarlo.' : 'Could not save that change. Please try again.'}</p>}
                <div className="space-y-5">
                  {sortedChecklists.map((checklist) => {
                    const completedIds = progress.completedItemIdsByChecklist[checklist.id] || [];
                    const checklistPercent = getPercent(checklist, progress);

                    return (
                      <details key={checklist.id} className="rounded-xl border border-vw-line bg-vw-cream/45 p-3 sm:p-5">
                        <summary className="group flex cursor-pointer flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-bold text-vw-dark"><span aria-hidden="true" className="inline-block group-open:rotate-90">▸</span> {checklist.title}</h3>
                              <span className="badge badge-gold">{checklist.difficulty}</span>
                              {checklist.system && <span className="badge badge-blue">{localizedSystemName(checklist.system)}</span>}
                            </div>
                            <p className="mt-1 text-sm text-vw-muted">{checklist.description}</p>
                          </div>
                          <div className="min-w-24 text-right">
                            <p className="text-sm font-semibold text-vw-blue">{checklistPercent}%</p>
                            <div className="mt-1 h-2 overflow-hidden rounded-full bg-vw-steel">
                              <div className="h-full bg-vw-blue" style={{ width: `${checklistPercent}%` }} />
                            </div>
                          </div>
                        </summary>

                        <div className="mt-4 space-y-3">
                          {checklist.items.map((item) => {
                            const completed = completedIds.includes(item.id);

                            return (
                              <label
                                key={item.id}
                                className={`flex items-start gap-3 rounded-md border p-3 transition-colors ${
                                  completed ? 'border-green-200 bg-green-50' : 'border-vw-line bg-vw-paper hover:border-vw-gold hover:bg-vw-cream'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={completed}
                                  disabled={updatingItem}
                                  onChange={(event) => toggleChecklistItem(checklist.id, item.id, event.target.checked)}
                                  className="mt-1 h-4 w-4 rounded border-vw-line text-vw-blue focus:ring-vw-blue"
                                />
                                <span className="flex-1">
                                  <span className="block font-medium text-vw-dark">{item.label}</span>
                                  <span className="mt-1 block text-sm text-vw-muted">{item.detail}</span>
                                  {item.href && (
                                    <Link
                                      href={localizedPath(item.href, locale)}
                                      onClick={(event) => event.stopPropagation()}
                                      className="inline-block text-sm text-vw-blue hover:underline mt-2"
                                    >
                                      Open reference
                                    </Link>
                                  )}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </details>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-vw-line bg-vw-paper p-4 sm:p-6 shadow-[0_12px_36px_rgba(70,52,35,0.07)]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-vw-blue">Saved Items</h2>
                  <Link href={localizedPath('/bookmarks', locale)} className="text-sm text-vw-blue hover:underline">View all</Link>
                </div>
                {savedPdfs.length === 0 && savedGuides.length === 0 ? (
                  <p className="text-sm text-vw-muted">Save PDFs and guides to build a quick repair queue.</p>
                ) : (
                  <div className="space-y-4">
                    {savedGuides.slice(0, 2).map((guide) => (
                      <Link key={guide.id} href={`/guides/${guide.slug}`} className="block border-b border-vw-line/70 pb-3 last:border-b-0">
                        <p className="font-medium text-vw-dark hover:text-vw-blue">{guide.title}</p>
                        <p className="mt-1 text-xs text-vw-muted">{guide.timeEstimate} - {localizedSystemName(guide.system)}</p>
                      </Link>
                    ))}
                    {savedPdfs.slice(0, 2).map((pdf) => (
                      <a key={pdf.id} href={pdfViewUrl(pdf)} target="_blank" rel="noreferrer" className="block border-b border-vw-line/70 pb-3 last:border-b-0">
                        <p className="font-medium text-vw-dark hover:text-vw-blue">{pdf.title}</p>
                        <p className="mt-1 text-xs text-vw-muted">{localizedSystemName(pdf.system)}</p>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-vw-line bg-vw-paper p-4 sm:p-6 shadow-[0_12px_36px_rgba(70,52,35,0.07)]">
                <h2 id="garage-systems" className="text-xl font-bold text-vw-blue mb-4">Recommended Systems</h2>
                <div className="space-y-3">
                  {recommendedSystems.map((system) => (
                    <Link
                      key={system.id}
                      href={localizedPath(`/systems/${system.slug}${vehicleGeneration ? `?gen=${vehicleGeneration.id}` : ''}`, locale)}
                      className="block rounded-lg border border-vw-line bg-vw-cream/45 p-3 transition-colors hover:border-vw-gold hover:bg-vw-cream"
                    >
                      <p className="font-medium text-vw-dark">{localizedSystemName(system.slug)}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-vw-muted">{system.description}</p>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-vw-line bg-vw-paper p-4 sm:p-6 shadow-[0_12px_36px_rgba(70,52,35,0.07)]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-vw-blue">Next Reads</h2>
                  <Link href={localizedPath('/guides', locale)} className="text-sm text-vw-blue hover:underline">Guides</Link>
                </div>
                <div className="space-y-3">
                  {recommendedGuides.map((guide) => (
                    <Link key={guide.id} href={`/guides/${guide.slug}`} className="block border-b border-vw-line/70 pb-3 last:border-b-0">
                      <p className="font-medium text-vw-dark hover:text-vw-blue">{guide.title}</p>
                      <p className="mt-1 text-xs text-vw-muted">{guide.difficulty} - {guide.timeEstimate}</p>
                    </Link>
                  ))}
                  {recommendedGuides.length === 0 && (
                    <p className="text-sm text-vw-muted">No guide recommendations yet.</p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-vw-line bg-vw-paper p-4 sm:p-6 shadow-[0_12px_36px_rgba(70,52,35,0.07)]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-vw-blue">Useful PDFs</h2>
                  <Link href={localizedPath('/library', locale)} className="text-sm text-vw-blue hover:underline">Library</Link>
                </div>
                <div className="space-y-3">
                  {recommendedPdfs.map((pdf) => (
                    <a key={pdf.id} href={pdfViewUrl(pdf)} target="_blank" rel="noreferrer" className="block border-b border-vw-line/70 pb-3 last:border-b-0">
                      <p className="font-medium text-vw-dark hover:text-vw-blue">{pdf.title}</p>
                      <p className="mt-1 text-xs text-vw-muted">{localizedSystemName(pdf.system)}</p>
                    </a>
                  ))}
                  {recommendedPdfs.length === 0 && (
                    <p className="text-sm text-vw-muted">Upload or save PDFs to populate this list.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
