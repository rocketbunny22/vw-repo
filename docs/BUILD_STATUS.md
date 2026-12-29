# VWRepo build status · 2026-12-29

Implementation based on f27d6d0907d15362ee9289af505dd175f3e29c86, including the existing optional R2 adapter. Redis remains the default. The owner authorized pushing the integrated changes. Deployment and production data changes remain separate decisions.

**Resume here.** The commit introducing this file contains the integrated candidate. Use `git log -1 --diff-filter=A -- docs/BUILD_STATUS.md` to identify it. The three sprint worktrees for contributions, discovery and verification are earlier snapshots. Their changes were reviewed and integrated by file. Do not reapply them.

Read [checkpoint 5](#checkpoint-5--release-candidate), [backlog](BACKLOG.md) and [release checklist](RELEASE_CHECKLIST.md) before continuing. Earlier checkpoints describe progress at the time.

## Checkpoint 1 · inventory and baseline

Read both roadmap files in full, AGENTS.md and the storage and deletion guides. See [BASELINE](BASELINE.md). An anonymous GET to the public library returned 200 with the outage message. Provider logs, quota, account plan, migration state and deployed SHA are unknown. The next task is to reproduce against disposable Redis, measure healthy vs outage behavior, then limit catalog, counter, search and session transfers. Parallel local branches sprint/contributions, sprint/seo and sprint/verification are isolated with the same R2 baseline. Integrate scoped diffs only.

Owner approval needed for provider diagnostics, production data work, deployment, publication, new tracking, outreach or spending. Keep this release private.

## Checkpoint 2 · isolated baseline and first fixes

scripts/preview-fixture.py reproduced HTTP 200 on outage, API 503 and recovery. The baseline handled 100 warm library GETs with 403,700 combined Redis REST body bytes. A cold generation-filtered code search transferred 3,020,750 bytes. The fixture uses Redis 6.2 EVAL for EVAL_RO. No live load tests.
Updated package.json and package-lock.json to Next and eslint-config-next 16.4.6 plus patched transitive dependencies. Node 22 npm ci and npm audit --omit=dev passed with zero vulnerabilities. Updated src/lib/{redis,auth,pdfR2}.ts, src/data/{users,pdfs,guides,publicCatalog}.ts, bookmark callers and src/app/api/user/*, PDF download cache headers and .github/workflows/ci.yml. New tests in tests/{pdfDownload,pdfStorage,pdfUploadBoundary,privateRoutes}.test.ts pass. npm test 93/93, npx tsc --noEmit passed. Next up are library pagination, outage handling, search and upload quarantine.

## Checkpoint 3 · library, guides and discovery

Integrated scoped changes from sprint/contributions and sprint/seo into the uncommitted main worktree. Source paths are listed below. First integrated Node 22 build passed. The fixture verified 503 on quota, recovery, empty library, post-removal download and search invisibility, preview, and missing files. Warm read bodies totaled 9,020 bytes across 100 library requests. After adding search continuation, diagnostic lookup tests and SEO coverage, 124 tests passed with tsc. Independent review found ID ownership, post-CAS cleanup, draft quota and comment visibility issues. Fixes are in progress with final validation pending.

- Library and storage in src/app/library/*, src/app/api/pdfs/route.ts, src/data/{library,publicCatalog,pdfs,guides}.ts, src/proxy.ts and scripts/preview-fixture.py.
- Contributions in src/types/index.ts, src/lib/{guideReview,accountDeletion,accountRetention}.ts, src/app/{submit-guide,admin}/page.tsx, src/app/admin/GuideDecision.tsx, src/app/api/{guides,admin,comments}/route.ts and src/components/MarkdownContent.tsx. See docs/CONTENT_POLICY.md.
- Discovery in src/app/{robots,sitemap}.ts, src/lib/{seo,feedback,relatedGuides,resourceSearch,diagnosticLookup}.ts, src/app/api/search/route.ts, src/app/search/page.tsx and EN/ES detail, feedback, profile and listing pages. See docs/SEO_AUDIT.md.

## Checkpoint 4 · integrated preview and review

Integrated the independent verification tests and CI changes. Resolved stable-ID ownership, cleanup only after acknowledged writes, draft limits and unpublished comment isolation. Added private PDF quarantine, digest-bound storage reads and moderated withdrawal in src/lib/{pdfAccess,pdfBackfill,pdfReview}.ts, src/app/{admin,upload}/page.tsx and src/app/api/{admin,pdfs,pdfs/[filename]}/route.ts. The uncommitted R2 adapter remains optional. No trusted scan writer is installed. New files cannot be approved in its absence.

Separated the public snapshot from admin and maintenance reads in src/data/pdfCatalog.ts. Added src/data/pdfCounts.ts, refined src/data/{users,guides,pdfs}.ts and added filtered metrics in src/lib/metrics.ts, src/components/PublicAnalytics.tsx, src/app/layout.tsx and successful workflow handlers. Retained the shared metadata version check. Tests in tests/{accountRetention,diagnosticLookup,discovery,googleTag,guidePreview,guideReview,pdfReview,pdfSearchStorage,pdfStorage,resourceSearch,seo}.test.ts complement the route tests in checkpoint 2.

Node 22 checks passed at 127, 131 and 133 tests. Integrated lint, type generation, TypeScript, build and scripts/preview_browser.py passed at 133 tests, including two accounts, hidden vehicle, correction, withdrawal and blocked PDF approval. Counter-only failure recovered without losing listings. Next verify a command-specific outage, compare the guide workload and finish the release documents. Still local and uncommitted.

## Checkpoint 5 · release candidate

The primary worktree includes the final scoped read changes for signed-in users, sign-in, reset lookup, public profiles, guide comments and PDF extraction. The HTML library check now exercises EVAL_RO before streaming. Added tests/accountLookup.test.ts and tests/pdfExtraction.test.ts alongside the existing merge tests. No source-controlled data migration, service switch, branch merge, remote push, production credential action or release.

### Verification

- Node 22.24.0 and npm 10.9.11. Clean install succeeded. `npm audit --omit=dev` reported zero known production dependency vulnerabilities. `npm test` passed 137/137 tests in 31 files. `npm run lint`, `npx next typegen`, `npx tsc --noEmit` and `git diff --check` passed.
- The integrated production build with runtime Redis configuration absent passed locally. CI uses synthetic secrets and runs the fixture after the build. Hosted GitHub Actions has not run in this session. See [release checklist](RELEASE_CHECKLIST.md) for exact environment, commands, browser setup and a local demo.
- The measured baseline and candidate used the same disposable Redis 6.2.14 bridge. Warm library reads fell from 403,700 to 13,220 combined REST body bytes for 100 interactions. Warm guide reads fell from 10,417,400 to 5,000 bytes per 100. Cold scoped PDF lookup fell from 3,020,750 to 110,402 bytes. Warm lookup remained 3,152 bytes per ten. The candidate also passed on native Redis 7.2.17. See [cost and cache](COST_AND_CACHE.md) for tradeoffs and the 70% regression budgets.
- The last local CI-style run rebuilt 87 static pages and passed the Redis 7 and mobile Chromium suite, including reporter permissions, admin visibility of reports, and 404 for the thread after guide withdrawal. No dedicated provider or hosted CI session was used.
- The local library returned 503 on simulated quota and command failures, recovered, and retained usable results during counter failure. HTML can still have a 200 error after a successful probe if a later operation fails. The error is marked noindex. No production result is inferred.

### Resume order and approval gates

1. Follow the [incident runbook](INCIDENT_RUNBOOK.md). The public outage was observed, but the deployed SHA, failing command, plan and cause remain unknown. Obtain owner authorization for redacted provider and deployment inspection, a hosted preview, backup validation and any release. The local simulator does not reproduce Upstash network performance, billing or command limits.
2. Review [content policy](CONTENT_POLICY.md), [threat model](THREAT_MODEL.md) and [SEO audit](SEO_AUDIT.md) before promotion. No trusted scanner writes receipts. All new PDF submissions, including admin uploads, stay quarantined. The two static legacy assets remain accessible separately. Hold the existing editorial and rights questions for the owner. Verify analytics settings across client navigation. No real emails, external tracking verification, paid resources, publication or outreach.
3. The [RoadScan contract](ROADSCAN.md) and VW Repo lookup tests are available independently. No change was made to the native project. Keep that work separate pending approval. For further local work, rehearse interrupted account deletion and test larger mixed-language catalogs. The user-supplied plan, build prompt, verification report and marketing directory remain outside this commit.

### File inventory relative to the starting worktree

- `src/app/api/` — `admin/route.ts`, `auth/route.ts`, `comments/route.ts`, `feedback/route.ts`, `guides/route.ts`, `pdfs/[filename]/route.ts`, `pdfs/route.ts`, `search/route.ts`, `user/bookmarks/route.ts`, `user/checklists/route.ts`, `user/onboarding/route.ts`, `user/vehicle/route.ts`
- `src/app/es-mx/` — `buscar/page.tsx`, `comentarios/page.tsx`, `guias/[slug]/page.tsx`, `guias/page.tsx`, `sistemas/[slug]/page.tsx`, `usuarios/[username]/page.tsx`
- `src/app/` — `admin/GuideDecision.tsx`, `admin/page.tsx`, `feedback/layout.tsx`, `feedback/page.tsx`, `generation/[slug]/page.tsx`, `guides/GuideHeader.tsx`, `guides/GuidesClient.tsx`, `guides/[slug]/page.tsx`, `guides/page.tsx`, `layout.tsx`, `library/LibraryClient.tsx`, `library/LibraryManual.tsx`, `library/libraryCatalog.ts`, `library/page.tsx`, `manuals/[id]/[slug]/page.tsx`, `my-vw/page.tsx`, `robots.ts`, `search/layout.tsx`, `search/page.tsx`, `sitemap.ts`, `submit-guide/page.tsx`, `systems/[slug]/page.tsx`, `upload/page.tsx`, `users/[username]/page.tsx`
- `src/components/` — `BookmarkButton.tsx`, `MarkdownContent.tsx`, `PublicAnalytics.tsx`
- `src/data/` — `diyGuides.es-MX.ts`, `guides.ts`, `library.ts`, `moderation.ts`, `pdfCatalog.ts`, `pdfCounts.ts`, `pdfs.ts`, `publicCatalog.ts`, `users.ts`
- `src/lib/` — `accountDeletion.ts`, `accountRetention.ts`, `auth.ts`, `diagnosticLookup.ts`, `feedback.ts`, `guideReview.ts`, `metrics.ts`, `pdfAccess.ts`, `pdfBackfill.ts`, `pdfR2.ts`, `pdfReview.ts`, `redis.ts`, `relatedGuides.ts`, `resourceSearch.ts`, `seo.ts`
- `src/` — `proxy.ts`, `types/index.ts`
- `tests/` — `accountLookup.test.ts`, `accountRetention.test.ts`, `diagnosticLookup.test.ts`, `discovery.test.ts`, `googleTag.test.ts`, `guidePreview.test.ts`, `guideReview.test.ts`, `pdfDownload.test.ts`, `pdfExtraction.test.ts`, `pdfReview.test.ts`, `pdfSearchStorage.test.ts`, `pdfStorage.test.ts`, `pdfUploadBoundary.test.ts`, `privateRoutes.test.ts`, `resourceSearch.test.ts`, `seo.test.ts`
- `docs/` — `ARCHITECTURE.md`, `BACKLOG.md`, `BASELINE.md`, `BUILD_STATUS.md`, `CONTENT_POLICY.md`, `COST_AND_CACHE.md`, `INCIDENT_RUNBOOK.md`, `RELEASE_CHECKLIST.md`, `ROADSCAN.md`, `SEO_AUDIT.md`, `THREAT_MODEL.md`, `pdf-bandwidth.md`
- `scripts/` — `preview-fixture.py`, `preview_browser.py`
- `./` — `.github/workflows/ci.yml`, `README.md`, `package-lock.json`, `package.json`
