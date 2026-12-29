import type { DiyGuide, GuideReview, GuideStatus, User } from '@/types';
import { boundedString, boundedStringArray, INPUT_LIMITS, isValidGeneration, isValidSystem } from '@/lib/validation';

type GuideActor = Pick<User, 'id' | 'role' | 'username'>;
type GuideInput = Record<string, unknown>;
const difficulties = new Set(['easy', 'moderate', 'hard']);

export class GuideWorkflowError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

// Redis wraps errors thrown by an optimistic updater. Only expose our own messages.
export function guideWorkflowError(error: unknown) {
  if (error instanceof GuideWorkflowError) return error;
  return error instanceof Error && error.cause instanceof GuideWorkflowError ? error.cause : null;
}

export function publicGuide(guide: DiyGuide): DiyGuide {
  const result = { ...guide };
  delete result.review;
  return result;
}

export function guideStatus(guide: DiyGuide): GuideStatus {
  return guide.approved === true ? 'approved' : guide.review?.status ?? 'submitted';
}

export function guideProgress(guide: DiyGuide) {
  const latest = guide.review?.decisions?.at(-1);
  return {
    id: guide.id,
    title: guide.title,
    updatedAt: guide.updatedAt,
    status: guideStatus(guide),
    revision: guide.review?.revision ?? 0,
    feedback: latest && latest.status !== 'approved' ? latest.note : undefined,
  };
}

export function isEditableGuide(guide: DiyGuide) {
  const status = guideStatus(guide);
  return status === 'draft' || status === 'needs_changes';
}

function verifyRevision(guide: DiyGuide, expected: unknown) {
  if (expected !== (guide.review?.revision ?? 0)) {
    throw new GuideWorkflowError('This guide changed. Refresh and check the latest version.', 409);
  }
}

function submissionRights(input: GuideInput, now: string): GuideReview['rights'] {
  const basis = input.rightsBasis;
  if ((basis !== 'original' && basis !== 'permission') || input.rightsConfirmed !== true) {
    throw new GuideWorkflowError('Confirm your right to publish this guide.');
  }
  if (basis === 'original') return { basis, attestedAt: now };

  const evidence = boundedString(input.rightsEvidence, 500);
  if (!evidence || evidence.length < 10) {
    throw new GuideWorkflowError('Provide a permission or license reference for the reviewer.');
  }
  return { basis, evidence, attestedAt: now };
}

// Validate before consuming a submission slot. Ownership, limits and the expected
// revision are checked again against the latest collection on every CAS attempt.
export function prepareGuide(input: GuideInput, author: GuideActor) {
  const draft = input.action === 'saveDraft';
  const title = boundedString(input.title, INPUT_LIMITS.title, !draft);
  const content = boundedString(input.content, INPUT_LIMITS.guideContent, !draft);
  const generation = boundedString(input.generation, INPUT_LIMITS.name, !draft);
  const system = boundedString(input.system, INPUT_LIMITS.name, !draft);
  const difficulty = boundedString(input.difficulty, 30, false);
  const timeEstimate = boundedString(input.timeEstimate, 80, false);
  const tools = boundedStringArray(input.tools ?? []);
  const parts = boundedStringArray(input.parts ?? []);
  if (
    title === null || content === null || (!title && !content) || (!draft && content.length < 200)
    || generation === null || (generation && !isValidGeneration(generation))
    || system === null || (system && !isValidSystem(system))
    || difficulty === null || (difficulty && !difficulties.has(difficulty))
    || timeEstimate === null || !tools || !parts
  ) {
    throw new GuideWorkflowError(draft
      ? 'Add a title or some text and check the field limits.'
      : 'Check the vehicle, title, lists and guide content (200 to 40,000 characters).');
  }

  const now = new Date().toISOString();
  const rights = draft ? undefined : submissionRights(input, now);
  const isNew = input.guideId === undefined;
  const id = isNew ? crypto.randomUUID() : boundedString(input.guideId, 100);
  if (!id) throw new GuideWorkflowError('Invalid guide ID.');
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'guide';

  return {
    id,
    update(guides: DiyGuide[]): DiyGuide[] {
      const previous = guides.find((guide) => guide.id === id);
      if (!isNew) {
        if (!previous || previous.authorId !== author.id) throw new GuideWorkflowError('Guide not found.', 404);
        verifyRevision(previous, input.revision);
        if (!isEditableGuide(previous)) throw new GuideWorkflowError('This guide is no longer editable.', 409);
      } else {
        if (previous) throw new GuideWorkflowError('Guide already exists.', 409);
      }
      if (draft && guides.filter(guide => guide.id !== id && guide.authorId === author.id && guideStatus(guide) === 'draft').length >= 5) {
        throw new GuideWorkflowError('You have five drafts. Resume one before starting another.', 409);
      }

      const next: DiyGuide = {
        id, title, generation, system, content, tools, parts,
        slug: previous?.slug || (draft ? '' : slug + '-' + id.slice(0, 8)),
        author: author.username,
        authorId: author.id,
        difficulty: difficulty || 'moderate',
        timeEstimate: timeEstimate || (draft ? '' : 'Not specified'),
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
        views: previous?.views ?? 0,
        featured: previous?.featured ?? false,
        approved: false,
        review: {
          status: draft ? 'draft' : 'submitted',
          revision: (previous?.review?.revision ?? 0) + 1,
          rights,
          decisions: previous?.review?.decisions ?? [],
        },
      };
      return previous ? guides.map((guide) => guide.id === id ? next : guide) : [...guides, next];
    },
  };
}

export function reviewGuide(guides: DiyGuide[], input: GuideInput, reviewer: GuideActor): DiyGuide[] {
  if (reviewer.role !== 'admin') throw new GuideWorkflowError('Admin access required.', 403);
  const guide = guides.find((item) => item.id === input.guideId);
  if (!guide || guideStatus(guide) === 'draft') throw new GuideWorkflowError('Guide not found.', 404);
  verifyRevision(guide, input.revision);

  const status = guideStatus(guide);
  const note = boundedString(input.note, 600);
  if (!note) throw new GuideWorkflowError('Add a review note or feedback for the author.');
  let decision: GuideReview['decisions'][number]['status'];
  switch (input.action) {
    case 'approveGuide':
      if (status !== 'submitted') throw new GuideWorkflowError('Only submitted guides can be published.', 409);
      if (!guide.authorId || guide.authorId === reviewer.id) {
        throw new GuideWorkflowError('A different reviewer and an identified author are required.', 403);
      }
      if (!guide.review?.rights?.attestedAt
        || !(guide.review.rights.basis === 'original'
          || (guide.review.rights.basis === 'permission' && guide.review.rights.evidence?.trim()))
        || input.rightsChecked !== true || input.applicabilityChecked !== true || input.safetyChecked !== true) {
        throw new GuideWorkflowError('Confirm author rights, vehicle fit and qualified safety review before publication.');
      }
      decision = 'approved';
      break;
    case 'requestGuideChanges':
      if (status !== 'submitted' && status !== 'taken_down') {
        throw new GuideWorkflowError('Only submissions or withdrawn guides can be returned for edits.', 409);
      }
      decision = 'needs_changes';
      break;
    case 'rejectGuide':
      if (status !== 'submitted') throw new GuideWorkflowError('This submission was already reviewed.', 409);
      decision = 'rejected';
      break;
    case 'deleteGuide':
      if (status !== 'approved') throw new GuideWorkflowError('Only a published guide can be taken down.', 409);
      decision = 'taken_down';
      break;
    default:
      throw new GuideWorkflowError('Invalid review action.');
  }

  const now = new Date().toISOString();
  const revision = guide.review?.revision ?? 0;
  const review: GuideReview = {
    status: decision,
    revision: revision + 1,
    rights: guide.review?.rights,
    decisions: [
      ...(guide.review?.decisions ?? []).slice(-19),
      {
        status: decision, revision, reviewerId: reviewer.id, reviewedAt: now, note,
        rights: decision === 'approved' ? guide.review?.rights : undefined,
      },
    ],
  };
  return guides.map((item) => item.id === guide.id
    ? { ...guide, approved: decision === 'approved', updatedAt: now, review }
    : item);
}
