import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as comments, POST as comment } from '@/app/api/comments/route';
import { GET, POST } from '@/app/api/guides/route';
import { GET as adminGet, POST as adminPost } from '@/app/api/admin/route';
import { prepareGuide, publicGuide } from '@/lib/guideReview';
import { retainGuidesAfterDeletion } from '@/lib/accountRetention';
import type { DiyGuide, User } from '@/types';

type Actor = Pick<User, 'id' | 'role' | 'username'>;
const owner: Actor = { id: 'author-id', username: 'Author', role: 'user' };
const other: Actor = { id: 'other-id', username: 'Other', role: 'user' };
const reviewer: Actor = { id: 'reviewer-id', username: 'Reviewer', role: 'admin' };
let actor: Actor | null;
let guides: DiyGuide[];
let allowed: boolean;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth', () => ({
  authenticateRequest: () => actor ? { user: actor } : null,
  authenticateAdminRequest: () => actor?.role === 'admin' ? { user: actor } : null,
}));
vi.mock('@/data/guides', () => ({
  getUserGuides: () => guides,
  getContributions: (id: string) => guides.filter(guide => guide.authorId === id),
  mutateUserGuides: async (update: (items: DiyGuide[]) => DiyGuide[]) => {
    try {
      guides = update(guides);
      return guides;
    } catch (cause) {
      throw new Error('Storage wrapper', { cause });
    }
  },
}));
vi.mock('@/data/users', () => ({ getUsers: () => [] }));
vi.mock('@/data/pdfs', () => ({ getAllPdfs: () => [] }));
vi.mock('@/data/announcement', () => ({ getSiteAnnouncement: () => null }));
vi.mock('@/data/moderation', () => ({ getComments: () => [], getFeedback: () => [] }));
vi.mock('@/lib/redis', () => ({
  consumeRateLimits: () => ({ allowed, retryAfter: 42 }),
  isRedisUnavailableError: () => false,
}));

const origin = 'https://www.vwrepo.com';
const list = (query = '') => GET(new NextRequest(origin + '/api/guides' + query));
function post(body: Record<string, unknown>, admin = false, requestOrigin = origin) {
  const endpoint = admin ? '/api/admin' : '/api/guides';
  return (admin ? adminPost : POST)(new NextRequest(origin + endpoint, {
    method: 'POST', headers: { origin: requestOrigin }, body: JSON.stringify(body),
  }));
}

const submission = {
  action: 'submit', title: 'Simulated contribution', generation: 'mk4', system: 'brakes',
  content: 'Local test fixture only. '.repeat(10),
  rightsBasis: 'permission', rightsEvidence: 'Private evidence reference', rightsConfirmed: true,
};
const decision = {
  action: 'approveGuide', rightsChecked: true, safetyChecked: true, applicabilityChecked: true,
  note: 'Internal review evidence',
};

describe('guide lifecycle', () => {
  beforeEach(() => {
    actor = owner;
    guides = [];
    allowed = true;
  });

  it('keeps drafts private even in the admin queue and rejects changes by another owner', async () => {
    const response = await post({ action: 'saveDraft', title: 'Private title', approved: true, authorId: other.id });
    expect(response.status).toBe(200);
    const { progress } = await response.json();
    const guideId = progress.id;
    const url = '?mine=true&guideId=' + guideId;
    expect(guides[0]).toMatchObject({ approved: false, authorId: owner.id, review: { status: 'draft' } });
    expect((await list(url)).headers.get('cache-control')).toBe('private, no-store');
    expect(await (await list()).text()).not.toContain('Private title');
    actor = other;
    expect((await list(url)).status).toBe(404);
    expect((await post({ ...submission, guideId, revision: 1 })).status).toBe(404);
    expect(await (await list('?mine=true')).text()).not.toContain('Private title');
    actor = reviewer;
    expect(await (await list('?all=true')).text()).not.toContain('Private title');
    const queue = await adminGet(new NextRequest(origin + '/api/admin'));
    expect(queue.headers.get('cache-control')).toBe('private, no-store');
    expect(await queue.text()).not.toContain('Private title');
    expect((await post({ ...decision, guideId, revision: 1 }, true)).status).toBe(404);
    expect(guides[0].approved).toBe(false);
    actor = null;
    expect((await list(url)).status).toBe(401);
    expect((await post(submission)).status).toBe(401);
  });

  it('binds feedback and publication to an exact revision, then takes down without deleting the audit', async () => {
    const { progress } = await (await post({ action: 'saveDraft', title: 'Draft' })).json();
    const guideId = progress.id;
    const submit = { ...submission, guideId, revision: 1 };
    expect((await post(submit)).status).toBe(200);
    expect((await post(submit)).status).toBe(409);
    expect((await post({ ...decision, action: 'approve', guideId, revision: 2 })).status).toBe(403);
    expect((await post({ ...decision, guideId, revision: 2 }, true)).status).toBe(403);
    const slug = guides[0].slug;
    actor = reviewer;
    const review = { ...decision, guideId, revision: 2 };
    for (const check of ['rightsChecked', 'safetyChecked', 'applicabilityChecked']) {
      expect((await post({ ...review, [check]: false }, true)).status).toBe(400);
    }
    expect((await post({ ...review, note: '', action: 'approve' })).status).toBe(400);
    expect((await post({ ...review, action: 'requestGuideChanges', note: 'Please add source' }, true)).status).toBe(200);
    actor = owner;
    const changes = await (await list('?mine=true&guideId=' + guideId)).json();
    expect(changes.progress).toMatchObject({ feedback: 'Please add source', revision: 3, status: 'needs_changes' });
    expect(changes.guide.review).toBeUndefined();
    expect((await post({ ...submit, revision: 3, title: 'Revised test' })).status).toBe(200);
    expect(guides[0].slug).toBe(slug);
    expect(await (await list()).text()).not.toContain('Revised test');
    actor = reviewer;
    expect((await post(review, true)).status).toBe(409);
    expect((await post({ ...review, revision: 4 }, true)).status).toBe(200);
    expect(publicGuide(guides[0])).not.toHaveProperty('review');
    const published = await (await list()).text();
    expect(published).toContain('Revised test');
    expect(published).not.toMatch(/Private evidence|Internal review|Please add source/);
    expect(await (await list('?mine=true')).text()).not.toContain('Internal review');
    actor = owner;
    expect((await post({ ...submit, revision: 5 })).status).toBe(409);
    expect(await (await list('?mine=true')).text()).not.toContain('Internal review');
    actor = reviewer;
    expect((await post({ ...review, revision: 5, action: 'deleteGuide', note: 'Rights dispute' }, true)).status).toBe(200);
    expect(await (await list()).text()).not.toContain('Revised test');
    expect((await comments(new NextRequest(origin + '/api/comments?guideId=' + guideId))).status).toBe(404);
    const add = new NextRequest(origin + '/api/comments', {
      method: 'POST', headers: { origin }, body: JSON.stringify({ guideId, content: 'Fixture' }),
    });
    expect((await comment(add)).status).toBe(404);
    expect(guides[0].review?.decisions.map((item) => item.status)).toEqual(['needs_changes', 'approved', 'taken_down']);
    expect((await post({ ...review, revision: 6, action: 'requestGuideChanges', note: 'Correct attribution' }, true)).status).toBe(200);
    actor = owner;
    expect((await post({ ...submit, revision: 7, rightsBasis: 'original' })).status).toBe(200);
    expect(guides[0].review?.decisions[1].rights?.evidence).toBe(submission.rightsEvidence);
    expect(guides[0].review?.rights?.basis).toBe('original');
    expect(guides[0].slug).toBe(slug);
    expect(guides[0].approved).toBe(false);
  });

  it('retains a declined guide privately with feedback and locks further edits', async () => {
    await post(submission);
    const guideId = guides[0].id;
    actor = reviewer;
    const review = { action: 'rejectGuide', guideId, revision: 1, note: 'Missing evidence' };
    expect((await post(review, true)).status).toBe(200);
    actor = owner;
    expect((await (await list('?mine=true')).json()).submissions).toEqual([
      expect.objectContaining({ status: 'rejected', feedback: review.note, revision: 2 }),
    ]);
    expect(await (await list()).text()).not.toContain(submission.title);
    expect((await post({ ...submission, guideId, revision: 2 })).status).toBe(409);
  });

  it('requires rights evidence, independent review, origin, and available quota', async () => {
    expect((await post(submission, false, 'https://other.example')).status).toBe(403);
    expect((await post({ ...submission, rightsEvidence: '' })).status).toBe(400);
    expect((await post({ ...submission, rightsConfirmed: false })).status).toBe(400);
    expect((await post({ ...submission, rightsBasis: 'unknown' })).status).toBe(400);
    allowed = false;
    expect((await post(submission)).headers.get('retry-after')).toBe('42');
    expect((await post({ ...submission, action: 'saveDraft' })).status).toBe(429);
    expect(guides).toHaveLength(0);
    allowed = true;
    actor = reviewer;
    await post({ ...submission, rightsBasis: 'original' });
    expect((await post({ ...decision, guideId: guides[0].id, revision: 1 }, true)).status).toBe(403);
    expect(guides[0].approved).toBe(false);
  });

  it('keeps legacy submissions private until rights are supplied and allows existing approved content to be withdrawn', async () => {
    await post(submission);
    const legacy = publicGuide(guides[0]);
    guides = [legacy];
    actor = reviewer;
    const review = { ...decision, guideId: legacy.id, revision: 0 };
    expect((await post(review, true)).status).toBe(400);
    guides = [{ ...legacy, approved: true }];
    expect(await (await list()).text()).toContain(submission.title);
    expect((await post({ ...review, action: 'deleteGuide' }, true)).status).toBe(200);
    expect(await (await list()).text()).not.toContain(submission.title);
  });

  it('checks the refreshed collection on CAS retry and removes open drafts during account deletion', async () => {
    for (let i = 0; i < 5; i++) await post({ action: 'saveDraft', title: 'Draft ' + i });
    expect((await post({ action: 'saveDraft', title: 'Sixth' })).status).toBe(409);
    const prepared = prepareGuide({ ...submission, guideId: guides[0].id, revision: 1 }, owner);
    expect(prepared.update(guides)[0].review?.status).toBe('submitted');
    const updated = retainGuidesAfterDeletion(guides, owner.id);
    expect(updated.removed).toBe(5);
    expect(() => prepared.update(updated.records)).toThrow('Guide not found');
  });
});
