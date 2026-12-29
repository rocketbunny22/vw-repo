# Contribution and review policy

## Community guides

Use `/submit-guide` to describe a repair in your own words. The optional story template covers the vehicle, symptoms, tests, unsuccessful attempts, outcome, limitations and sources. Include the engine and market when known. Omit VINs, personal details, private messages and access tokens. The optional vehicle button copies only the displayed model, year, engine code and selected generation. Review them before submitting.

Save drafts explicitly. The editor keeps the preview in the browser and writes to the account only on save or submission. Saving does not retain checked declarations. Submissions require a fresh declaration of original work or a permission or license reference, plus consent to credit the username. Include public attribution in the article where required. If redistribution rights are uncertain, cite a legitimate public source in original writing and omit the disputed material. The app does not fetch submitted links.

### Decisions and access

| State | Who can act | Next step |
| --- | --- | --- |
| Draft | Author only | Save or submit. The dashboard cannot read or approve a draft. |
| Submitted | Administrator | Inspect the entire submission. Return it for edits, decline with feedback, or approve and publish. |
| Changes requested | Author | Read the review note, revise privately and submit again. |
| Declined | Administrator can see decision history | Content remains private. |
| Published | Administrator | Take down with a reason if a correction or rights review is needed. |
| Withdrawn | Administrator | Keep private, or return for edits under the original ID and slug. |

The contributor sees status and author-facing feedback in **Your guides**. An administrator other than the author must verify the rights, vehicle fit, evidence and safety of each submitted revision. Document the basis for approval, including the qualified review reference, in the internal note. Other decision notes go to the contributor. Administrators must hold submissions when evidence is missing or qualifications cannot be confirmed. Software records attestations. Human reviewers establish whether evidence and qualifications are genuine.

Check the full text and lists, including links, copied passages, supported year ranges, sources for specifications, safety limitations and relevant local requirements. Escalate brakes, steering, suspension, lifting, airbags, fuel, high voltage, structural work and emissions topics for qualified review. Decline bypass instructions or unsafe tests. Never fill gaps with generated specifications or procedures.

### Corrections and takedowns

Use `/feedback` with the resource URL, concern and supporting references. Triage safety and rights reports first in the admin feedback queue. For a community guide, use **Guides → Take down** with the reason for the author. Confirm disappearance from the detail route, search, lists, saved items and sitemap before closing a report. When appropriate, request changes on the withdrawn record. Verify the corrected revision from scratch before republication. Published text cannot be overwritten directly. Changes to built-in guides require owner-approved source edits. No content has been cleared for promotion by these checks.

### Storage and release boundaries

- The private `review` field lives inside each versioned `user_guides` record. Only the published version has `approved: true`. Approval retains the current declaration in the decision history. Up to 20 decisions per guide record the exact prior revision, administrator ID, time and note. The history excludes earlier article text.
- Author reads require the current session at `GET /api/guides?mine=true`. Adding `guideId` returns only the signed-in author's editable record. Both dashboards use private, non-cacheable responses. Public summaries and article projections omit review data.
- `saveDraft` and `submit` accept a guide ID and revision when editing. Stale updates fail with 409. New drafts are limited to five per account, with 20 saves per account and 80 per client per hour. Submissions retain the prior limits of five per account and 20 per client per day. Each write uses the existing collection CAS. Avoid per-keystroke saves.
- Existing approved records remain available. Legacy submissions without declarations require changes before approval. The existing [account deletion policy](account-deletion.md) removes unpublished records, including their review history, and anonymizes approved authors. Keep private contact details out of notes and permission references. Obtain owner review of retention, terms and privacy before live use.
- Do not mix old and new admin writers. Earlier code can approve drafts without review. Drain writes before a rollback and retain the new approval guards and projection rules. No migration or data cleanup is required to exercise this workflow locally.
- Run `npm test -- tests/guideReview.test.ts tests/guidePreview.test.ts tests/accountRetention.test.ts` for an in-memory lifecycle, two-user isolation, stale edits, rights and review gates, Markdown safety, withdrawal and deletion. All content in these tests is simulated.

## Existing guide review queue

Source inspection of `src/data/diyGuides.ts` shows six built-in guides with hard-coded bylines, dates, view counts and time estimates. Their provenance and accuracy require owner confirmation. Verify English and Spanish content together. Use these questions to prioritize editorial checks.

| Slug | Verify before promotion |
| --- | --- |
| `mk3-vr6-timing-belt` | Engine-specific terminology, timing system and claimed interval |
| `mk1-golf-suspension-lowering` | Safety of the listed suspension modifications and lifting steps, plus a mixed-script text fragment |
| `mk2-gti-brake-upgrade` | Component compatibility, supporting sources and safety review |
| `type1-beetle-floor-pan-replacement` | Structural and welding guidance, limitations and sources |
| `mk1-gti-carburetor-rebuild` | Exact fuel system, applicable engine and market, fuel safety |
| `mk4-gti-18t-turbo-replacement` | Engine and turbo fitment, supporting equipment and procedures |

## PDF intake and withdrawal

- Sign in and submit one PDF at a time. The handler requires a declared request size up to 11 MiB, a nonempty file up to 10 MiB, PDF MIME, header and trailing EOF marker, valid taxonomy, credit, and original authorship or a permission reference. Limits are eight per account and 24 per client each hour. Keep private contact information out of the title, original filename, attribution, evidence and document itself.
- All new submissions, including administrator uploads, get an opaque filename and private pending metadata. The server records SHA-256. It does not parse or index quarantined uploads. Signature checks alone do not establish safety. There is no image upload, EXIF processor, URL importer or automatic external scan.
- **Publication is blocked until a trusted scanning workflow exists.** The future isolated worker must verify the exact bytes, bound processing resources, inspect active content and metadata, and write a clean receipt with the same digest and a traceable reference via a versioned update. The uploader and admin HTTP forms cannot supply that receipt. Never manufacture receipts for existing pending records.
- A different administrator must then confirm rights, applicability and safety for the current revision. Record original attribution or third-party terms and verify that publication, credit, retention and removal are compatible. Provide a credited public reference in original writing when redistribution is unclear. Get owner authorization before any real publication. Confirm analysis, detail, preview and download all refer to the same digest.
- Use **Withdraw** to hide every listing for the same physical file and preserve bytes for review. Verify the API, HTML, search, saved resources and sitemap. Deletion can remove unshared bytes. Keep disputed material private while deciding retention. The two legacy public assets also need explicit source and deployment review because their static URLs bypass database moderation.
- An account deletion removes unpublished uploads and anonymizes original contributor credit on retained material. Independent licensed attribution and rights references stay with the record. Review licensing, free text, filenames, reviewer records and retention policy with the owner before rollout.
