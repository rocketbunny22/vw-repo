# Release checklist

**Local candidate verified. Hold external release.** See [build status](BUILD_STATUS.md), [architecture](ARCHITECTURE.md), [cost evidence](COST_AND_CACHE.md) and the [incident runbook](INCIDENT_RUNBOOK.md).

## Reproduce locally

Use a clean checkout containing the integrated changes, Node 22, npm, Python 3.11 and an isolated shell. Leave production environment files and credentials out. Run from the project root. The two ports below must be free. All values in this example are disposable.

```bash
export NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3290
export SESSION_SECRET=local-fixture-session-with-at-least-32-characters
export RESET_TOKEN_SECRET=local-fixture-reset-with-at-least-32-characters
export UPSTASH_REDIS_REST_URL=http://127.0.0.1:3289
export UPSTASH_REDIS_REST_TOKEN=local-fixture
export PDF_STORAGE=redis RESEND_API_KEY=''
npm ci
npm audit --omit=dev
npm test
npm run lint
npx next typegen && npx tsc --noEmit
npm run build
git diff --check
```

The integration suite requires redis-server and Python redis. CI runs it with Chromium after the build. For local HTTP-only checks, omit Playwright and the browser flag. With a Redis 7+ server binary on PATH, skip redislite and the PATH export below for native EVAL_RO. The full preview passed both on 6.2.14 in compatibility mode and on native Redis 7.2.17. To reproduce the Linux fixture with the bundled Redis 6 binary and optional browser, use a temporary virtual environment.

```bash
python3.11 -m venv /tmp/vw-preview
source /tmp/vw-preview/bin/activate
python -m pip install redis==8.2.1 redislite==6.2.912183 playwright==1.66.1
export PATH="$(python -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')/redislite/bin:$PATH"
python -m playwright install chromium
python -B scripts/preview-fixture.py --browser
```

Without `--browser`, only the Redis and HTTP checks run. `--serve` instead starts a temporary demo on http://127.0.0.1:3290 with synthetic PDF metadata and a single short file placeholder. It does not create accounts. Stop with Ctrl+C. The fixture starts Redis on a private Unix socket, adapts the SDK REST protocol on loopback port 3289, and removes temporary data at exit. Run on a trusted local machine. The placeholder exercises delivery only, not visual PDF rendering. Never expose the server or forward these ports publicly.

For comparison, run the same fixture script with `--baseline` from a separate built starting snapshot. The script expects the original 200 outage response in that mode. No baseline-specific flag is needed for the candidate. No live load tests.

## Local evidence from 29 December

- [x] Node 22 installation, production audit, 137 Vitest tests across 31 files, lint, route types, TypeScript, build with 87 static pages and tracked whitespace checks. CI now uses synthetic secrets, omits production Redis credentials, guards tracked environment filenames and checks types.
- [x] Warm library and guide budgets plus cold body search budget. Empty catalog, disallowed command, quota, counter-only failure, missing and private files, removal after cache warmup, Unicode continuation and recovery.
- [x] Mobile Chromium at 390 × 844 tested both languages, single canonicals and overflow on selected routes, pagination and filters, body-only result to manual, honest no-match, private vehicle, author and reviewer login, draft preview/save/resume, moderation, comment reporting, correction intake, withdrawal, sitemap, private upload and refused publication.
- [x] Independent review of local changes and follow-up checks for shared ownership, review isolation, quota enforcement, cleanup after committed writes and extraction eligibility. Simulated object storage checks. See [threat model](THREAT_MODEL.md).

## Required before release

- [ ] Confirm deployed revision, redacted provider failure evidence, billing period, thresholds and runtime limits with owner authorization. Verify actual read-only Lua, private object policy if used, request sizes, origins, forwarding headers and timeouts on a separate approved preview.
- [ ] Verify a recoverable backup and restore rehearsal. Confirm every writer advances versions and understands the new publication rules. Stop mixed writers during rollout or rollback. Resolve any historical orphaned bytes or shared-file inconsistencies only with explicit authority.
- [ ] Approve rights, attribution, retention, privacy and moderation process. Review the six starter guides, visible counts, conflicting translations and two static PDFs. New uploads stay private until a trusted isolated scanner, safe document inspection and reviewer workflow are approved and verified.
- [ ] Check analytics disclosure, client navigation with an already loaded tag container, browser requests and provider logging. Keep workflow diagnostics disabled by default. No new tracker, campaign or automated distribution.
- [ ] Verify the hosted preview, signed-in and signed-out journeys, accessibility, real approved preview/download, redirects, locale, sitemap and rendering. Verify GitHub Actions separately. The local browser blocked non-local page requests, so no real email, tracking or remote storage service was exercised.
- [ ] Obtain owner release approval. Only then roll out, repeat the minimal live checks in the runbook, compare provider data and record the actual revision and decision. Do not publish contributions, spend, migrate storage or begin outreach as part of this checklist.
