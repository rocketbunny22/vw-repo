'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { generations } from '@/data/generations';
import type { DiyGuide, PublicGuideSummary } from '@/types';
import type { guideProgress } from '@/lib/guideReview';
import { useAuth } from '@/components/AuthProvider';
import { useSelectedVehicle } from '@/components/SelectedVehicleProvider';
import MarkdownContent from '@/components/MarkdownContent';
import { useLanguage } from '@/components/LanguageProvider';
import { contributionContext, contributionPath } from '@/lib/contributions';

const systemsList = [
  { id: 'engine', name: 'Engine' },
  { id: 'suspension', name: 'Suspension' },
  { id: 'brakes', name: 'Brakes' },
  { id: 'electrical', name: 'Electrical' },
  { id: 'transmission', name: 'Transmission' },
  { id: 'body', name: 'Body & Interior' },
  { id: 'cooling', name: 'Cooling System' },
];

const difficulties = [
  { id: 'easy', name: 'Easy', description: 'Basic tools, no experience needed' },
  { id: 'moderate', name: 'Moderate', description: 'Some experience helpful' },
  { id: 'hard', name: 'Hard', description: 'Professional experience recommended' },
];

const guideChecklistItems = [
  { id: 'tested', label: 'I have personally done this repair or verified the steps from a reliable source.' },
  { id: 'safety', label: 'I included safety notes, torque specs, or warnings where they matter.' },
  { id: 'steps', label: 'I described the steps or observations and how I checked the outcome.' },
  { id: 'tools', label: 'The tool and parts lists are complete enough for someone to prepare.' },
];

type Progress = ReturnType<typeof guideProgress>;

const statusLabels = {
  draft: 'Draft',
  submitted: 'Awaiting review',
  needs_changes: 'Changes requested',
  rejected: 'Declined',
  approved: 'Published',
  taken_down: 'Withdrawn',
};

export default function SubmitGuidePage() {
  const { user, loading, serviceUnavailable } = useAuth();
  const { locale } = useLanguage();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user && !serviceUnavailable) {
      const context = contributionContext(new URLSearchParams(window.location.search));
      router.replace(contributionPath('guide', context, locale, 'login'));
    }
  }, [loading, user, serviceUnavailable, locale, router]);

  if (serviceUnavailable) return <p role="alert" className="p-6">Account data is temporarily unavailable. Please retry shortly.</p>;
  if (!user) return <p role="status" className="p-6">Checking authentication...</p>;
  return <GuideEditor key={user.id} username={user.username} />;
}

function GuideEditor({ username }: { username: string }) {
  const router = useRouter();
  const { locale } = useLanguage();
  const [loading, setLoading] = useState(true);
  
  const [title, setTitle] = useState('');
  const [generation, setGeneration] = useState('');
  const [system, setSystem] = useState('');
  const [content, setContent] = useState('');
  const [difficulty, setDifficulty] = useState('moderate');
  const [timeEstimate, setTimeEstimate] = useState('');
  const [tools, setTools] = useState('');
  const [parts, setParts] = useState('');
  const [existingGuides, setExistingGuides] = useState<PublicGuideSummary[]>([]);
  const [guideChecklist, setGuideChecklist] = useState<Record<string, boolean>>({});
  
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { vehicle } = useSelectedVehicle();
  const [submissions, setSubmissions] = useState<Progress[]>([]);
  const [editing, setEditing] = useState<Progress>();
  const [rightsBasis, setRightsBasis] = useState('');
  const [rightsEvidence, setRightsEvidence] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const context = contributionContext(new URLSearchParams(window.location.search));
      try {
        const response = await fetch('/api/guides?mine=true', { signal: controller.signal, cache: 'no-store' });
        if (response.status === 401) {
          router.replace(contributionPath('guide', context, locale, 'login'));
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        setGeneration(context.generation ?? '');
        setSystem(context.system ?? '');
        setExistingGuides(data.guides);
        setSubmissions(data.submissions);
      } catch {
        if (!controller.signal.aborted) {
          setMessage({ type: 'error', text: 'Could not load your saved work. Refresh to try again.' });
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [locale, router]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function openEditor(guide?: DiyGuide, progress?: Progress) {
    setEditing(progress);
    setTitle(guide?.title ?? '');
    setGeneration(guide?.generation ?? '');
    setSystem(guide?.system ?? '');
    setContent(guide?.content ?? '');
    setDifficulty(guide?.difficulty || 'moderate');
    setTimeEstimate(guide?.timeEstimate ?? '');
    setTools(guide?.tools?.join('\n') ?? '');
    setParts(guide?.parts?.join('\n') ?? '');
    setGuideChecklist({});
    setRightsBasis('');
    setRightsEvidence('');
    setRightsConfirmed(false);
    setPreview(false);
    setDirty(false);
    setMessage(null);
  }

  async function resume(id?: string) {
    if (dirty && !window.confirm('Discard your unsaved edits?')) return;
    if (!id) return openEditor();
    setSubmitting(true);
    try {
      const response = await fetch('/api/guides?mine=true&guideId=' + encodeURIComponent(id), { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json();
      openEditor(data.guide, data.progress);
    } catch {
      setMessage({ type: 'error', text: 'Could not resume this draft. Refresh to check its status.' });
    } finally {
      setSubmitting(false);
    }
  }

  function startStory(useVehicle: boolean) {
    const details = useVehicle && vehicle ? [vehicle.year, vehicle.model, vehicle.engineCode].filter(Boolean).join(' ') : '';
    if (useVehicle && vehicle) setGeneration(vehicle.generation);
    setContent([
      '## Model, year, engine and market', details,
      '## Symptoms and codes', '',
      '## Tests and evidence', '',
      '## Failed attempts', '',
      '## Fix and outcome', '',
      '## Hazards and limits', '',
      '## Sources and credit', '',
    ].join('\n'));
    setDirty(true);
    setMessage(null);
  }

  const toolsList = tools.split('\n').map((item) => item.trim()).filter(Boolean);
  const partsList = parts.split('\n').map((item) => item.trim()).filter(Boolean);
  const duplicateWarnings = existingGuides.filter((guide) => {
    const sameTitle = title.trim() && guide.title.toLowerCase() === title.trim().toLowerCase();
    const sameCategory = (!generation || guide.generation === generation) && (!system || guide.system === system);
    return sameTitle && sameCategory;
  });
  const checklistComplete = guideChecklistItems.every((item) => guideChecklist[item.id]);
  const contentTooShort = content.trim().length > 0 && content.trim().length < 200;

  async function save(draft: boolean) {
    if (!draft && (!title || !generation || !system || !content)) {
      setMessage({ type: 'error', text: 'Please fill in all required fields' });
      return;
    }

    if (!draft && content.trim().length < 200) {
      setMessage({ type: 'error', text: 'Please add more detail. Guides should be at least 200 characters.' });
      return;
    }

    if (!draft && !checklistComplete) {
      setMessage({ type: 'error', text: 'Please complete the guide quality checklist before submitting.' });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch('/api/guides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: draft ? 'saveDraft' : 'submit',
          guideId: editing?.id,
          revision: editing?.revision,
          ...(!draft ? { rightsBasis, rightsEvidence, rightsConfirmed } : {}),
          title,
          generation,
          system,
          content,
          difficulty,
          timeEstimate,
          tools: toolsList,
          parts: partsList,
        }),
      });

      const data = await response.json();

      if (data.success) {
        const progress: Progress = data.progress;
        setSubmissions((previous) => [progress, ...previous.filter((item) => item.id !== progress.id)]);
        if (draft) {
          setEditing(progress);
          setDirty(false);
          setMessage({ type: 'success', text: 'Private draft saved. Resume it here any time.' });
        } else {
          openEditor();
          setMessage({ type: 'success', text: 'Guide submitted for review. Check back here for feedback.' });
        }
      } else {
        setMessage({ type: 'error', text: data.error || 'Could not save the guide.' });
      }
    } catch {
      setMessage({ type: 'error', text: 'Could not confirm your save. Check your submissions before retrying.' });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col">
        <header className="border-b border-vw-gold/25 bg-[linear-gradient(135deg,var(--vw-blue),var(--vw-dark))] py-6 sm:py-9">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.22em] text-vw-gold-light">Community knowledge</p>
            <h1 className="text-3xl font-bold text-white sm:text-4xl">Submit DIY Guide</h1>
          </div>
        </header>
        <div className="flex-1 py-6 sm:py-9">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="rounded-xl border border-vw-line bg-vw-paper p-6 text-vw-muted shadow-sm" role="status">Loading your guides...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <header className="border-b border-vw-gold/25 bg-[linear-gradient(135deg,var(--vw-blue),var(--vw-dark))] py-6 sm:py-9">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.22em] text-vw-gold-light">Community knowledge</p>
          <h1 className="mb-3 text-3xl font-bold text-white sm:text-4xl">Submit DIY Guide</h1>
          <p className="max-w-2xl text-lg leading-relaxed text-vw-steel">
            Share your knowledge with the VW community.
          </p>
        </div>
      </header>

      <div className="flex-1 py-6 sm:py-9">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          {submissions.length > 0 && (
            <section className="mb-6 rounded-xl border border-vw-line bg-vw-paper p-5" aria-labelledby="your-guides">
              <h2 id="your-guides" className="text-lg font-bold text-vw-blue">Your guides</h2>
              <ul className="mt-2 max-h-72 divide-y divide-vw-line overflow-auto">
                {submissions.map((item) => (
                  <li key={item.id} className="py-3 text-sm [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{item.title || 'Untitled draft'}</span>
                      <span className="text-vw-muted">
                        {statusLabels[item.status]} · <time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleDateString(locale)}</time>
                      </span>
                      {(item.status === 'draft' || item.status === 'needs_changes') && (
                        <button type="button" className="btn-secondary" disabled={submitting || editing?.id === item.id} onClick={() => resume(item.id)}>
                          {editing?.id === item.id ? 'Editing' : 'Resume'}
                        </button>
                      )}
                    </div>
                    {item.feedback && <p className="mt-1 text-vw-blue">Reviewer feedback — {item.feedback}</p>}
                  </li>
                ))}
              </ul>
              {editing && <button type="button" className="mt-2 btn-secondary" disabled={submitting} onClick={() => resume()}>Start a new guide</button>}
            </section>
          )}

          <form onSubmit={(event) => { event.preventDefault(); void save(false); }} className="rounded-xl border border-vw-line bg-vw-paper p-5 shadow-[0_18px_45px_rgba(55,42,28,0.08)] sm:p-8">
            <aside className="mb-8 rounded-lg border border-vw-gold/35 bg-vw-gold/10 p-5">
              <h2 className="font-bold text-vw-blue">Before submitting</h2>
              <div className="mt-4 grid gap-4 text-sm leading-relaxed text-vw-muted md:grid-cols-2">
                <div>
                  <div className="font-semibold text-vw-dark">Required metadata</div>
                  <p>Title, generation, system, difficulty, and guide content are required.</p>
                </div>
                <div>
                  <div className="font-semibold text-vw-dark">Minimum detail</div>
                  <p>Write enough context for another owner to follow the repair safely.</p>
                </div>
                <div>
                  <div className="font-semibold text-vw-dark">Duplicate check</div>
                  <p>The form warns when a guide with the same title and category already exists.</p>
                </div>
                <div>
                  <div className="font-semibold text-vw-dark">After submission</div>
                  <p>A reviewer checks your guide before publication. Return here to see the decision and feedback.</p>
                </div>
              </div>
            </aside>

            <fieldset disabled={submitting} className="min-w-0 space-y-6" onChange={() => {
              setDirty(true);
              setMessage(null);
            }}>
              <legend className="sr-only">Guide editor</legend>
              <div>
                <label htmlFor="guide-title" className="mb-2 block text-sm font-semibold text-vw-dark">
                  Title *
                </label>
                <input
                  type="text"
                  maxLength={160}
                  id="guide-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Mk1 GTI Carburetor Rebuild Guide"
                  className="w-full rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark placeholder:text-vw-muted/70 focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                  required
                />
                <p className="mt-2 text-sm text-vw-muted">
                  Use a specific title with generation, model, system, and task when possible.
                </p>
              </div>

              {duplicateWarnings.length > 0 && (
                <div className="rounded-md border border-vw-gold/45 bg-vw-gold/10 p-4">
                  <h3 className="font-semibold text-vw-dark">Possible duplicate</h3>
                  <p className="mt-1 text-sm text-vw-muted">
                    A similar approved guide already exists. Make sure your submission adds something useful.
                  </p>
                  <ul className="mt-3 space-y-1 text-sm text-vw-dark">
                    {duplicateWarnings.slice(0, 3).map((guide) => (
                      <li key={guide.id}>{guide.title}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="guide-generation" className="mb-2 block text-sm font-semibold text-vw-dark">
                    Generation *
                  </label>
                  <select
                    id="guide-generation"
                    value={generation}
                    onChange={(e) => setGeneration(e.target.value)}
                    className="w-full rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                    required
                  >
                    <option value="">Select Generation</option>
                    {generations.map((gen) => (
                      <option key={gen.id} value={gen.id}>
                        {gen.name} ({gen.years})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="guide-system" className="mb-2 block text-sm font-semibold text-vw-dark">
                    System *
                  </label>
                  <select
                    id="guide-system"
                    value={system}
                    onChange={(e) => setSystem(e.target.value)}
                    className="w-full rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                    required
                  >
                    <option value="">Select System</option>
                    {systemsList.map((sys) => (
                      <option key={sys.id} value={sys.id}>
                        {sys.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="guide-difficulty" className="mb-2 block text-sm font-semibold text-vw-dark">
                    Difficulty *
                  </label>
                  <select
                    id="guide-difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="w-full rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                    required
                  >
                    {difficulties.map((diff) => (
                      <option key={diff.id} value={diff.id}>
                        {diff.name} - {diff.description}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="guide-timeEstimate" className="mb-2 block text-sm font-semibold text-vw-dark">
                    Time Estimate
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    id="guide-timeEstimate"
                    value={timeEstimate}
                    onChange={(e) => setTimeEstimate(e.target.value)}
                    placeholder="e.g., 2-3 hours"
                    className="w-full rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark placeholder:text-vw-muted/70 focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                  />
                  <p className="mt-2 text-sm text-vw-muted">
                    Include hands-on time, not shipping or parts-ordering time.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="guide-content" className="mb-2 block text-sm font-semibold text-vw-dark">
                  Content * (Markdown supported)
                </label>
                {!content && (
                  <div className="mb-3 space-y-2 text-sm text-vw-muted">
                    <p>Write a full guide or start a short repair story. Leave out VINs, names and private details.</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="btn-secondary" onClick={() => startStory(false)}>Use repair story template</button>
                      {vehicle && (
                        <button type="button" className="btn-secondary" onClick={() => startStory(true)}>
                          Include {[vehicle.year, vehicle.model, vehicle.engineCode].filter(Boolean).join(' ')} in story
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <textarea
                  maxLength={40000}
                  id="guide-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={`# Introduction

Write your guide here...

## Tools Needed
- List tools needed

## Steps

### Step 1
1. First step
2. Second step

### Step 2
1. First step`}
                  rows={15}
                  className="w-full resize-y rounded-md border border-vw-line bg-vw-cream px-4 py-3 font-mono text-sm text-vw-dark placeholder:text-vw-muted/70 focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                  required
                />
                <p className="mt-2 text-sm text-vw-muted">
                  Use Markdown formatting for headings, lists, and bold text. Include symptoms, prep, steps, checks, and final verification.
                </p>
                {contentTooShort && (
                  <p className="mt-1 text-sm text-vw-red">
                    Add more detail before submitting. Current length: {content.trim().length}/200 characters.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="guide-tools" className="mb-2 block text-sm font-semibold text-vw-dark">
                  Tool List (one per line)
                </label>
                <textarea
                  id="guide-tools"
                  value={tools}
                  onChange={(e) => setTools(e.target.value)}
                  placeholder="Socket set
Torque wrench
Jack and jack stands"
                  rows={4}
                  className="w-full resize-y rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark placeholder:text-vw-muted/70 focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                />
                <p className="mt-2 text-sm text-vw-muted">
                  {toolsList.length} listed. Include specialty tools and safety equipment.
                </p>
              </div>

              <div>
                <label htmlFor="guide-parts" className="mb-2 block text-sm font-semibold text-vw-dark">
                  Parts List (one per line)
                </label>
                <textarea
                  id="guide-parts"
                  value={parts}
                  onChange={(e) => setParts(e.target.value)}
                  placeholder="Brake pads
Brake fluid
Brake lines"
                  rows={4}
                  className="w-full resize-y rounded-md border border-vw-line bg-vw-cream px-4 py-3 text-vw-dark placeholder:text-vw-muted/70 focus:border-vw-gold focus:ring-2 focus:ring-vw-gold/20"
                />
                <p className="mt-2 text-sm text-vw-muted">
                  {partsList.length} listed. Include fluids, seals, fasteners, and one-time-use hardware when relevant.
                </p>
              </div>
            </fieldset>
            <fieldset className="mt-6 min-w-0 space-y-6" disabled={submitting}>
              <legend className="sr-only">Preview and submit</legend>
              <button type="button" className="btn-secondary" aria-expanded={preview} onClick={() => setPreview(!preview)}>
                {preview ? 'Close preview' : 'Preview guide'}
              </button>
              {preview && (
                <article className="space-y-3 rounded-lg border border-vw-line p-4 [overflow-wrap:anywhere]">
                  <h2 className="text-xl font-bold text-vw-blue">{title || 'Untitled draft'}</h2>
                  <p>{[generation, system, difficulty, timeEstimate].filter(Boolean).join(' · ')} · By {username}</p>
                  {toolsList.length > 0 && <p>Tools — {toolsList.join(', ')}</p>}
                  {partsList.length > 0 && <p>Parts — {partsList.join(', ')}</p>}
                  <MarkdownContent content={content} />
                </article>
              )}

              <fieldset className="space-y-3 rounded-lg border border-vw-line p-5 text-sm">
                <legend className="font-bold text-vw-blue">Publication rights</legend>
                <label className="block">
                  Choose your basis for publication
                  <select className="mt-2 w-full rounded-md border border-vw-line bg-vw-cream p-3" required value={rightsBasis} onChange={(event) => {
                    setRightsBasis(event.target.value);
                    setRightsConfirmed(false);
                  }}>
                    <option value="">Select one</option>
                    <option value="original">My own original work</option>
                    <option value="permission">I have permission or a license</option>
                  </select>
                </label>
                {rightsBasis === 'permission' && (
                  <label className="block">
                    Give a license or permission reference for review, without personal information. Include public credit in the guide.
                    <textarea className="mt-2 block w-full rounded-md border border-vw-line p-3" required minLength={10} maxLength={500} value={rightsEvidence} onChange={(event) => setRightsEvidence(event.target.value)} />
                  </label>
                )}
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1" required checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} />
                  <span>I have the right to share this work and agree to publication under my username, {username}.</span>
                </label>
              </fieldset>

              <fieldset className="rounded-lg border border-vw-line bg-vw-cream p-5">
                <legend className="font-bold text-vw-blue">Good guide checklist</legend>
                <div className="mt-3 space-y-3">
                  {guideChecklistItems.map((item) => (
                    <label key={item.id} className="flex items-start gap-3 rounded-md px-2 py-1 text-sm leading-relaxed text-vw-dark hover:bg-vw-gold/10">
                      <input
                        type="checkbox"
                        checked={Boolean(guideChecklist[item.id])}
                        onChange={(e) => setGuideChecklist({
                          ...guideChecklist,
                          [item.id]: e.target.checked,
                        })}
                        className="mt-1"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <p className="text-sm text-vw-muted">
                {guideChecklistItems.filter((item) => guideChecklist[item.id]).length} of {guideChecklistItems.length} checks complete.
                Drafts save guide text and details only. Confirm rights and the checklist each time you submit.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" className="btn-secondary disabled:opacity-50" disabled={!dirty || (!title.trim() && !content.trim())} onClick={() => save(true)}>
                  Save private draft
                </button>
                <button
                  type="submit"
                  disabled={!checklistComplete || contentTooShort || !rightsConfirmed}
                  className="btn-primary py-3 text-lg disabled:opacity-50"
                >
                  Submit Guide
                </button>
              </div>
            </fieldset>
            {message && (
              <div className={`mt-6 rounded-md border p-4 ${
                message.type === 'success' ? 'border-[#55745d]/30 bg-[#55745d]/10 text-[#3f6549]' : 'border-vw-red/25 bg-vw-red/10 text-vw-red'
              }`} role={message.type === 'error' ? 'alert' : 'status'}>
                {message.text}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
