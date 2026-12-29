import type { BeforeSendEvent } from '@vercel/analytics/next';

const publicPath = /^\/(?:es-mx(?:\/|$))?(?:(?:guides|guias|generation|generaciones|systems|sistemas|manuals)(?:\/|$)|(?:search|buscar|library|biblioteca)$|$)/;

export function publicPageEvent(event: BeforeSendEvent): BeforeSendEvent | null {
  try {
    const url = new URL(event.url);
    if (url.searchParams.has('token') || !publicPath.test(url.pathname)) return null;
    return { type: event.type, url: url.origin + url.pathname };
  } catch {
    return null;
  }
}

type WorkflowEvent = 'search_matches' | 'search_no_results' | 'search_incomplete'
  | 'draft_created' | 'guide_submitted' | 'guide_published' | 'guide_withdrawn'
  | 'pdf_submitted' | 'correction_received' | 'resource_saved';

// Only successful server-side outcomes, with no IDs, paths, or free text.
export function recordWorkflow(event: WorkflowEvent) {
  if (process.env.WORKFLOW_METRICS === '1') console.info('vw-workflow', { event });
}
