# VW Repo

VW Repo is a Next.js App Router application for Volkswagen repair manuals, technical PDFs, DIY guides, generation data, maintenance checklists, and user garage profiles.

Start with [build status](docs/BUILD_STATUS.md) for the current work and [release checklist](docs/RELEASE_CHECKLIST.md) for a local demo using disposable data. [Architecture](docs/ARCHITECTURE.md), [Redis measurements](docs/COST_AND_CACHE.md), [content review](docs/CONTENT_POLICY.md) and the [incident runbook](docs/INCIDENT_RUNBOOK.md) cover operations.

## Local development

Requirements: Node.js 22 or newer, npm, and an Upstash Redis database.

1. Copy `.env.example` to `.env.local` and set every required value.
2. Install dependencies with `npm ci`.
3. Start the app with `npm run dev`.
4. Open <http://localhost:3000>.

Do not rotate `SESSION_SECRET` or `RESET_TOKEN_SECRET` during a routine deployment. Rotation intentionally invalidates sessions or outstanding reset links. Both values must contain at least 32 characters.

## Verification

Run the same checks used by CI:

```bash
npm audit --omit=dev
npm test
npm run lint
npx next typegen && npx tsc --noEmit
npm run build
python -B scripts/preview-fixture.py --browser
```

The last check requires the [local Python, Chromium and Redis setup](docs/RELEASE_CHECKLIST.md). Build with the fixture origin and disposable settings before running it.

## Storage and deployment

Redis is authoritative for mutable records and is the default PDF byte store. Dependent APIs return a structured `503 REDIS_UNAVAILABLE` response during outages. Static Volkswagen taxonomy and starter guides remain in `src/data`. Legacy checked-in PDFs under `public/pdfs` remain readable during a Redis outage. New PDFs enter private quarantine. Approval requires an independently verified scan receipt. No scanner is configured by this change.

Before deploying the concurrency changes, read [docs/redis-migration.md](docs/redis-migration.md). Account deletion behavior is documented in [docs/account-deletion.md](docs/account-deletion.md).

Deploy migrations and application code in the documented order, run a smoke test against authentication, upload moderation, search, and PDF serving, and retain the previous deployment for rollback. Do not roll back to an older writer while the current deployment is accepting writes; older writers do not advance Redis version keys and can reintroduce lost updates.
