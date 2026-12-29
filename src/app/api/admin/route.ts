import { recordWorkflow } from '@/lib/metrics';
import { canPublishPdf, withdrawFile } from '@/lib/pdfReview';
import { PdfStorageError } from '@/lib/pdfR2';
import { pdfStorageUnavailable } from '@/lib/pdfAccess';
import { pdfBandwidthReport } from '@/data/pdfCatalog';
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { getAllPdfs, mutatePdfs, deletePdfDownloadCounter, deletePdfFile } from '@/data/pdfs';
import { getUserGuides, mutateUserGuides } from '@/data/guides';
import { guideStatus, guideWorkflowError, reviewGuide } from '@/lib/guideReview';
import { getUsers, mutateUsers } from '@/data/users';
import { getComments, getFeedback, mutateComments, mutateFeedback } from '@/data/moderation';
import { backfillPdfSearchText } from '@/lib/pdfBackfill';
import { authenticateAdminRequest, incrementSessionVersion } from '@/lib/auth';
import { isRedisUnavailableError, redisUnavailableResponse } from '@/lib/redis';
import { PdfDocument, User } from '@/types';
import { deleteUserAccount } from '@/lib/accountDeletion';
import { boundedString, INPUT_LIMITS, isValidGeneration, isValidSystem, readJsonObject } from '@/lib/validation';
import { rejectUntrustedMutation } from '@/lib/requestSecurity';
import { clearSiteAnnouncement, getSiteAnnouncement, setSiteAnnouncement } from '@/data/announcement';
import { normalizeAnnouncementMessage } from '@/lib/announcement';

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

class PdfReviewError extends Error {
  constructor(readonly status: 404 | 409) {
    super(status === 404 ? 'PDF not found' : 'A current, independently reviewed PDF with verified rights and a trusted clean scan is required');
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateAdminRequest(request);

    if (!auth) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    if (request.nextUrl.searchParams.get('report') === 'pdf-bandwidth') {
      return NextResponse.json(await pdfBandwidthReport(), { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const [users, pdfs, allGuides, comments, feedback, announcement] = await Promise.all([
      getUsers(),
      getAllPdfs({ withDownloads: false, includePending: true }),
      getUserGuides(),
      getComments(),
      getFeedback(),
      getSiteAnnouncement(),
    ]);

    const usersWithoutPassword = users.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      role: u.role,
      createdAt: u.createdAt,
      lastLogin: u.lastLogin,
    }));

    const guides = allGuides.filter((guide) => guideStatus(guide) !== 'draft');
    const moderation = {
      pendingPdfs: pdfs.filter((pdf) => pdf.approved === false),
      pendingGuides: guides.filter((guide) => guideStatus(guide) === 'submitted'),
      feedback: feedback.filter((item) => item.moderationStatus !== 'reviewed').reverse(),
      comments: comments
        .filter((comment) => comment.reported || comment.moderationStatus === 'pending')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    };

    return NextResponse.json(
      { users: usersWithoutPassword, pdfs, guides, moderation, announcement },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    console.error('Admin load error:', error);
    return NextResponse.json({ error: 'Failed to load admin data' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const originError = rejectUntrustedMutation(request);
    if (originError) return originError;

    const auth = await authenticateAdminRequest(request);

    if (!auth) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const rawBody = await readJsonObject(request);
    if (!rawBody) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    const body = rawBody as {
      action?: string;
      userId?: string;
      pdfId?: string;
      role?: User['role'];
      title?: string;
      description?: string;
      generation?: string;
      system?: string;
      model?: string;
      force?: boolean;
      guideId?: string;
      feedbackId?: string;
      commentId?: string;
      message?: unknown;
    };
    const { action, userId, pdfId, role, force } = body;

    if (!boundedString(action, 50)) {
      return NextResponse.json({ error: 'Valid action is required' }, { status: 400 });
    }

    if (action === 'setAnnouncement') {
      const message = normalizeAnnouncementMessage(body.message);
      if (!message) {
        return NextResponse.json({ error: 'Announcement must be between 1 and 280 characters' }, { status: 400 });
      }
      const announcement = await setSiteAnnouncement(message);
      return NextResponse.json({ success: true, announcement });
    }

    if (action === 'clearAnnouncement') {
      await clearSiteAnnouncement();
      return NextResponse.json({ success: true, announcement: null });
    }

    if (action === 'deleteUser') {
      const target = (await getUsers()).find((user) => user.id === userId);

      if (!target) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      if (target.role === 'admin') {
        return NextResponse.json({ error: 'Cannot delete admin' }, { status: 400 });
      }
      await deleteUserAccount(target, auth.user.id);
      return NextResponse.json({ success: true });
    }

    if (action === 'changeRole') {
      if (role !== 'user' && role !== 'admin') {
        return NextResponse.json({ error: 'Valid role is required' }, { status: 400 });
      }

      let found = false;
      await mutateUsers((users) => users.map((user) => {
        if (user.id !== userId) return user;
        found = true;
        const updated = { ...user, role };
        incrementSessionVersion(updated);
        return updated;
      }));
      if (!found) return NextResponse.json({ error: 'User not found' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (action === 'deletePdf') {
      let removed: PdfDocument | undefined;
      const retained = await mutatePdfs(pdfs => {
        removed = pdfs.find(pdf => pdf.id === pdfId);
        return pdfs.filter(pdf => pdf.id !== pdfId);
      });
      if (!removed) return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
      if (!retained.some(pdf => pdf.filename === removed?.filename)) await deletePdfFile(removed.filename);
      await deletePdfDownloadCounter(removed.id);
      return NextResponse.json({ success: true });
    }

    if (action === 'approvePdf' || action === 'withdrawPdf') {
      const now = new Date().toISOString();
      const updated = await mutatePdfs(pdfs => {
        const target = pdfs.find(pdf => pdf.id === pdfId);
        if (!target) throw new PdfReviewError(404);
        if (action === 'withdrawPdf') {
          return withdrawFile(pdfs, target.filename, auth.user.username, now);
        }
        if (!canPublishPdf(target, auth.user.id) || rawBody.rightsChecked !== true
          || rawBody.safetyChecked !== true || rawBody.applicabilityChecked !== true
          || rawBody.pdfRevision !== (target.reviewedAt ?? target.uploadedAt)) throw new PdfReviewError(409);
        return pdfs.map(pdf => pdf.id === pdfId
          ? { ...pdf, approved: true, reviewedAt: now, reviewedBy: auth.user.username }
          : pdf);
      });
      return NextResponse.json({ success: true, pdf: updated.find(pdf => pdf.id === pdfId) },
        { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (action === 'updatePdf') {
      const { title, description, generation, system, model } = body;
      const validTitle = title === undefined ? undefined : boundedString(title, INPUT_LIMITS.title);
      const validDescription = description === undefined ? undefined : boundedString(description, INPUT_LIMITS.description, false);
      const validModel = model === undefined ? undefined : boundedString(model, INPUT_LIMITS.name, false);
      if (
        (title !== undefined && validTitle === null)
        || (description !== undefined && validDescription === null)
        || (generation !== undefined && !isValidGeneration(generation))
        || (system !== undefined && !isValidSystem(system))
        || (model !== undefined && validModel === null)
      ) {
        return NextResponse.json({ error: 'Invalid PDF metadata' }, { status: 400 });
      }
      let updatedPdf: PdfDocument | undefined;
      await mutatePdfs((pdfs) => pdfs.map((pdf) => {
        if (pdf.id !== pdfId) return pdf;
        const nextPdf: PdfDocument = {
          ...pdf,
          reviewedAt: new Date().toISOString(),
          reviewedBy: auth.user.username,
          ...(typeof validTitle === 'string' ? { title: validTitle } : {}),
          ...(typeof validDescription === 'string' ? { description: validDescription } : {}),
          ...(generation !== undefined ? { generation } : {}),
          ...(system !== undefined ? { system } : {}),
          ...(typeof validModel === 'string' ? { model: validModel || undefined } : {}),
        };
        updatedPdf = nextPdf;
        return nextPdf;
      }));

      if (!updatedPdf) {
        return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, pdf: updatedPdf });
    }

    if (action === 'testEmail') {
      if (!resend) {
        return NextResponse.json({ error: 'Resend not configured. Please set RESEND_API_KEY env var.' }, { status: 400 });
      }

      const adminEmail = process.env.ADMIN_EMAIL;
      if (!adminEmail) {
        return NextResponse.json({ error: 'ADMIN_EMAIL not set. Please set ADMIN_EMAIL env var.' }, { status: 400 });
      }

      try {
        const result = await resend.emails.send({
          from: 'VW Repo <vwrepo@groundedcyber.com>',
          to: adminEmail,
          subject: 'Test Email - VW Repo',
          html: '<h1>Test</h1><p>If you see this, Resend is working.</p>',
        });
        console.log('Resend result:', result);
        return NextResponse.json({ success: true, result });
      } catch (err) {
        console.error('Resend error:', err);
        return NextResponse.json({ error: 'Failed to send email', details: String(err) }, { status: 500 });
      }
    }

    if (action === 'backfillPdfText') {
      const result = await backfillPdfSearchText({ force: Boolean(force) });
      return NextResponse.json({ success: true, result });
    }

    if (action === 'approveGuide' || action === 'requestGuideChanges' || action === 'rejectGuide' || action === 'deleteGuide') {
      const updated = await mutateUserGuides((guides) => reviewGuide(guides, rawBody, auth.user));
      if (action === 'approveGuide') recordWorkflow('guide_published');
      if (action === 'deleteGuide') recordWorkflow('guide_withdrawn');
      return NextResponse.json({
        success: true,
        guide: updated.find((guide) => guide.id === body.guideId),
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (action === 'reviewFeedback' || action === 'deleteFeedback') {
      let found = false;
      await mutateFeedback((feedback) => feedback.flatMap((item) => {
        if (item.id !== body.feedbackId) return [item];
        found = true;
        if (action === 'deleteFeedback') return [];
        return [{
          ...item,
          moderationStatus: 'reviewed',
          reviewedAt: new Date().toISOString(),
          reviewedBy: auth.user.username,
        }];
      }));

      if (!found) {
        return NextResponse.json({ error: 'Feedback not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'reviewComment' || action === 'deleteComment') {
      let found = false;
      await mutateComments((comments) => comments.flatMap((comment) => {
        if (comment.id !== body.commentId) return [comment];
        found = true;
        return action === 'deleteComment'
          ? []
          : [{ ...comment, reported: false, moderationStatus: 'reviewed' }];
      }));

      if (!found) {
        return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    const reviewError = error instanceof PdfReviewError ? error : error instanceof Error ? error.cause : null;
    if (reviewError instanceof PdfReviewError) {
      return NextResponse.json({ error: reviewError.message }, { status: reviewError.status });
    }
    const issue = guideWorkflowError(error);
    if (issue) return NextResponse.json({ error: issue.message }, { status: issue.status });
    if (error instanceof PdfStorageError) return pdfStorageUnavailable();
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    console.error('Admin error:', error);
    return NextResponse.json({ error: 'Operation failed' }, { status: 500 });
  }
}
