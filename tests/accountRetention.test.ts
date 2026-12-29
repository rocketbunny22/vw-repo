import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteUserAccount } from '@/lib/accountDeletion';
import { deletePdfDownloadCounter, deletePdfFile, mutatePdfs } from '@/data/pdfs';
import {
  retainCommentsAfterDeletion,
  retainFeedbackAfterDeletion,
  retainGuidesAfterDeletion,
  retainPdfsAfterDeletion,
} from '@/lib/accountRetention';
import type { Comment, DiyGuide, Feedback, PdfDocument } from '@/types';

const user = { id: 'user-1', username: 'owner', email: 'owner@example.test' };

vi.mock('@/data/pdfs', () => ({
  getAllPdfs: async () => [pdf('stale')],
  mutatePdfs: vi.fn(),
  deletePdfFile: vi.fn(),
  deletePdfDownloadCounter: vi.fn(),
}));
vi.mock('@/data/guides', () => ({ mutateUserGuides: vi.fn() }));
vi.mock('@/data/users', () => ({ mutateUsers: vi.fn() }));
vi.mock('@/data/moderation', () => ({ mutateComments: vi.fn(), mutateFeedback: vi.fn() }));
vi.mock('@/lib/redis', () => ({ runRedis: async () => [] }));

function pdf(id: string, changes: Partial<PdfDocument> = {}): PdfDocument {
  return {
    id, filename: id + '.pdf', originalName: 'manual.pdf', generation: 'mk4', system: 'engine',
    title: 'Manual', description: '', uploadedAt: '2026-01-01', uploadedBy: user.username, uploadedById: user.id,
    fileSize: 100, url: '/api/pdfs/' + id + '.pdf', downloads: 0, approved: false, ...changes,
  };
}

describe('account deletion retention', () => {
  it('anonymizes original credit while retaining third-party attribution', () => {
    const provenance = { rights: 'original' as const, credit: user.username, attestedAt: '2026-01-01', sha256: 'a'.repeat(64) };
    const licensed = { ...provenance, rights: 'permission' as const, credit: 'Archive', evidence: 'license reference' };
    const { records } = retainPdfsAfterDeletion([
      pdf('own', { approved: true, provenance }),
      pdf('licensed', { approved: true, provenance: licensed }),
    ], user);
    expect(records[0].provenance?.credit).toBe('Deleted user');
    expect(records[1].provenance).toEqual(licensed);
  });

  it('removes pending content, anonymizes retained public content, and is idempotent', () => {
    const guide = (approved: boolean): DiyGuide => ({
      id: `guide-${approved}`, title: 'Guide', slug: `guide-${approved}`, generation: 'mk4', system: 'engine',
      author: user.username, authorId: user.id, content: 'content', difficulty: 'easy', timeEstimate: '1 hour',
      tools: [], parts: [], createdAt: '2026-01-01', updatedAt: '2026-01-01', views: 0, featured: false, approved,
    });
    const comment: Comment = { id: 'comment', guideId: 'guide', authorId: user.id, authorName: user.username, content: 'Useful', createdAt: '2026-01-01' };
    const feedback: Feedback = { id: 'feedback', name: 'Owner', email: 'owner@example.com', category: 'general', message: 'Message', createdAt: '2026-01-01' };

    const guides = retainGuidesAfterDeletion([guide(true), guide(false)], user.id).records;
    const pdfs = retainPdfsAfterDeletion([pdf('public', { approved: true }), pdf('pending')], user).records;
    const comments = retainCommentsAfterDeletion([comment], user.id).records;
    const feedbackItems = retainFeedbackAfterDeletion([feedback], 'owner@example.com').records;

    expect(guides).toHaveLength(1);
    expect(guides[0].author).toBe('Deleted user');
    expect(pdfs).toHaveLength(1);
    expect(pdfs[0].uploadedById).toBeUndefined();
    expect(comments[0].authorId).toBe('deleted');
    expect(feedbackItems[0].email).toBe('');
    expect(retainGuidesAfterDeletion(guides, user.id).records).toEqual(guides);
    expect(retainPdfsAfterDeletion(pdfs, user).records).toEqual(pdfs);
  });
});

describe('PDF cleanup during account deletion', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it('prefers stable uploader IDs, with a username fallback for legacy records only', () => {
    const otherPending = pdf('pending', { uploadedById: 'someone-else' });
    const otherPublic = pdf('public', { uploadedById: 'someone-else', approved: true });
    const result = retainPdfsAfterDeletion([
      otherPending, otherPublic,
      pdf('old-name', { uploadedBy: 'previous-name' }),
      pdf('legacy-pending', { uploadedById: undefined }),
      pdf('legacy-public', { uploadedById: undefined, approved: undefined }),
    ], user);
    expect(result.removed).toBe(2);
    expect(result.anonymized).toBe(1);
    expect(result.records).toEqual([
      otherPending, otherPublic,
      expect.objectContaining({ id: 'legacy-public', uploadedBy: 'Deleted user' }),
    ]);
  });

  it('cleans up only the final committed removals and retains shared bytes after a CAS retry', async () => {
    vi.mocked(mutatePdfs).mockImplementationOnce(async update => {
      update([pdf('now-approved'), pdf('shared'), pdf('stale')]);
      const committed = update([
        pdf('now-approved', { approved: true }),
        pdf('shared'), pdf('other', { filename: 'shared.pdf', uploadedById: 'different-owner' }),
        pdf('first'), pdf('second', { filename: 'first.pdf' }),
      ]);
      expect(deletePdfFile).not.toHaveBeenCalled();
      expect(deletePdfDownloadCounter).not.toHaveBeenCalled();
      return committed;
    });
    const result = await deleteUserAccount(user, user.id);
    expect(result).toMatchObject({ removedPendingPdfs: 3, anonymizedPdfs: 1 });
    expect(vi.mocked(deletePdfFile).mock.calls).toEqual([['first.pdf']]);
    expect(vi.mocked(deletePdfDownloadCounter).mock.calls).toEqual([['shared'], ['first'], ['second']]);
  });

  it('keeps bytes and counters when the metadata commit is unconfirmed', async () => {
    vi.mocked(mutatePdfs).mockImplementationOnce(async update => {
      update([pdf('pending')]);
      throw new Error('Unconfirmed write');
    });
    await expect(deleteUserAccount(user, user.id)).rejects.toThrow('Unconfirmed write');
    expect(deletePdfFile).not.toHaveBeenCalled();
    expect(deletePdfDownloadCounter).not.toHaveBeenCalled();
  });
});
