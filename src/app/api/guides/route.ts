import { recordWorkflow } from '@/lib/metrics';
import { NextRequest, NextResponse } from 'next/server';
import { getContributions, getUserGuides, mutateUserGuides } from '@/data/guides';
import { toPublicGuideSummary } from '@/lib/publicSummaries';
import { authenticateRequest } from '@/lib/auth';
import { consumeRateLimits, isRedisUnavailableError, redisUnavailableResponse } from '@/lib/redis';
import { readJsonObject, requestClientIdentifier } from '@/lib/validation';
import { rejectUntrustedMutation } from '@/lib/requestSecurity';
import { guideProgress, guideStatus, guideWorkflowError, isEditableGuide, prepareGuide, publicGuide, reviewGuide } from '@/lib/guideReview';

const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const generation = searchParams.get('generation');
    const system = searchParams.get('system');
    const mine = searchParams.get('mine') === 'true';
    const showAll = searchParams.get('all') === 'true';
    const auth = mine || showAll ? await authenticateRequest(request) : null;
    if (mine && !auth) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

    const owned = mine && auth ? await getContributions(auth.user.id, searchParams.get('guideId')) : [];
    if (mine && searchParams.has('guideId')) {
      const guide = owned.find((item) => item.id === searchParams.get('guideId') && isEditableGuide(item));
      return guide
        ? NextResponse.json({ guide: publicGuide(guide), progress: guideProgress(guide) }, { headers: privateHeaders })
        : NextResponse.json({ error: 'Guide not found' }, { status: 404, headers: privateHeaders });
    }

    const { diyGuides } = await import('@/data/diyGuides');
    const includeUnapproved = !mine && showAll && auth?.user.role === 'admin';
    const userGuides = await getUserGuides({ publishedOnly: !includeUnapproved });
    const allGuides = [
      ...diyGuides,
      ...userGuides.filter((guide) => includeUnapproved ? guideStatus(guide) !== 'draft' : guide.approved === true),
    ];
    const filtered = allGuides.filter((guide) => {
      if (generation && generation !== 'all' && guide.generation !== generation) return false;
      if (system && system !== 'all' && guide.system !== system) return false;
      return true;
    });

    return NextResponse.json({
      guides: includeUnapproved ? filtered : filtered.map(toPublicGuideSummary),
      ...(mine ? { submissions: owned.map(guideProgress).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) } : {}),
    }, { headers: privateHeaders });
  } catch (error) {
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    return NextResponse.json({ error: 'Failed to load guides' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const originError = rejectUntrustedMutation(request);
    if (originError) return originError;

    const auth = await authenticateRequest(request);
    if (!auth) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

    const body = await readJsonObject(request, 96 * 1024);
    if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    const { action } = body;

    if (action === 'submit' || action === 'saveDraft') {
      const { id, update } = prepareGuide(body, auth.user);
      const draft = action === 'saveDraft';
      const key = draft ? 'guide-draft' : 'guide-submit';
      const windowSeconds = draft ? 3600 : 86400;
      const rateLimit = await consumeRateLimits([
        { key: `${key}:user:${auth.user.id}`, limit: draft ? 20 : 5, windowSeconds },
        { key: `${key}:client:${requestClientIdentifier(request)}`, limit: draft ? 80 : 20, windowSeconds },
      ]);
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: draft ? 'Too many draft saves' : 'Too many guide submissions' },
          { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfter) } },
        );
      }

      const saved = (await mutateUserGuides(update)).find((guide) => guide.id === id);
      if (!saved) throw new Error('Guide not saved');
      if (!draft) recordWorkflow('guide_submitted');
      else if (!body.guideId) recordWorkflow('draft_created');
      return NextResponse.json({
        success: true, guide: toPublicGuideSummary(saved), progress: guideProgress(saved),
      }, { headers: privateHeaders });
    }

    // Legacy moderation actions must use the same checks as the dashboard.
    if (action === 'approve' || action === 'delete') {
      if (auth.user.role !== 'admin') return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
      const decision = { ...body, action: action === 'approve' ? 'approveGuide' : 'deleteGuide' };
      await mutateUserGuides((guides) => reviewGuide(guides, decision, auth.user));
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    const issue = guideWorkflowError(error);
    if (issue) return NextResponse.json({ error: issue.message }, { status: issue.status });
    if (isRedisUnavailableError(error)) return redisUnavailableResponse();
    return NextResponse.json({ error: 'Failed to process guide' }, { status: 500 });
  }
}
