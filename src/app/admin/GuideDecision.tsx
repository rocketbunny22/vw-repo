import { useState } from 'react';
import type { DiyGuide } from '@/types';

export interface GuideDecisionPayload {
  guideId: string;
  revision: number;
  note: string;
  rightsChecked: boolean;
  applicabilityChecked: boolean;
  safetyChecked: boolean;
}

export default function GuideDecision({ guide, busy, onAction }: {
  guide: DiyGuide;
  busy: boolean;
  onAction: (action: string, payload: GuideDecisionPayload) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [rightsChecked, setRightsChecked] = useState(false);
  const [applicabilityChecked, setApplicabilityChecked] = useState(false);
  const [safetyChecked, setSafetyChecked] = useState(false);
  const current = guide.approved ? 'approved' : guide.review?.status ?? 'submitted';
  const submitted = current === 'submitted';
  const canPublish = guide.review?.rights && rightsChecked && applicabilityChecked && safetyChecked;
  const revision = guide.review?.revision ?? 0;
  const rights = guide.review?.rights;
  const decisions = guide.review?.decisions ?? [];
  const ready = Boolean(note.trim()) && !busy;

  function decide(action: string) {
    void onAction(action, { guideId: guide.id, revision, note, rightsChecked, applicabilityChecked, safetyChecked });
  }

  return (
    <div className="max-w-2xl space-y-3 text-left text-sm text-vw-dark [overflow-wrap:anywhere]">
      {decisions.length > 0 && (
        <details>
          <summary className="cursor-pointer text-vw-blue">Review history</summary>
          <ol className="space-y-2 py-2">
            {decisions.map((decision) => (
              <li key={decision.revision}>
                <p>Revision {decision.revision} · {decision.status.replace('_', ' ')} · {decision.reviewedAt}</p>
                <p>{decision.note}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {submitted && (
        <>
          <p className="font-semibold">Revision {revision} · {guide.timeEstimate}</p>
          <p>Tools — {guide.tools?.join(', ') || 'None listed'}</p>
          <p>Parts — {guide.parts?.join(', ') || 'None listed'}</p>
          <pre className="max-h-96 overflow-auto rounded-lg bg-vw-cream p-4 font-sans whitespace-pre-wrap" tabIndex={0}>{guide.content}</pre>
          {rights ? (
            <fieldset className="space-y-2">
              <legend className="font-bold">Checks required to publish</legend>
              <p>Author declaration · {rights.basis} · {rights.attestedAt}</p>
              {rights.evidence && <p>Permission reference — {rights.evidence}</p>}
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={rightsChecked} onChange={(event) => setRightsChecked(event.target.checked)} />
                I verified publication rights, attribution and source material.
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={applicabilityChecked} onChange={(event) => setApplicabilityChecked(event.target.checked)} />
                I verified vehicle applicability, supporting evidence and limitations.
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={safetyChecked} onChange={(event) => setSafetyChecked(event.target.checked)} />
                A qualified reviewer checked safety and specifications. This guide contains no unsafe bypass instructions.
              </label>
            </fieldset>
          ) : (
            <p className="text-vw-red">Rights are unconfirmed. Request changes so the author can attest.</p>
          )}
        </>
      )}
      {(submitted || current === 'approved' || current === 'taken_down') && (
        <>
          <label className="block">
            {submitted
              ? 'Record evidence for approval, or explain your decision to the author. Only approval notes stay internal.'
              : 'Reason for the author'}
            <textarea className="mt-2 block w-full min-w-48 rounded-md border border-vw-line p-2" maxLength={600} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            {submitted && (
              <button type="button" className="btn-primary disabled:opacity-50" onClick={() => decide('approveGuide')} disabled={!ready || !canPublish}>Approve and publish</button>
            )}
            {(submitted || current === 'taken_down') && (
              <button type="button" className="btn-secondary disabled:opacity-50" onClick={() => decide('requestGuideChanges')} disabled={!ready}>Request changes</button>
            )}
            {submitted && (
              <button type="button" className="px-3 py-2 text-vw-red disabled:opacity-50" onClick={() => decide('rejectGuide')} disabled={!ready}>Decline</button>
            )}
            {current === 'approved' && (
              <button type="button" className="px-3 py-2 text-vw-red disabled:opacity-50" onClick={() => decide('deleteGuide')} disabled={!ready}>Take down</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
