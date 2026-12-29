# Baseline · 2026-12-29

Local main and origin/main pointed to f27d6d0907d15362ee9289af505dd175f3e29c86. The working tree already included an optional private R2 adapter, S3 dependency and changes to auth, admin and PDF handlers, data and access helpers. The plan, build prompt, verification report and marketing directory were untracked. None identifies the deployed revision. No provider console or production database access was used.

## Observed paths

| Route group | Working implementation and issue to verify |
|---|---|
| /, /generation/[slug], /systems/[slug]?gen=, /es-mx | Static taxonomy and starter articles plus mutable resources, shared auth and language providers |
| /library, /es-mx/biblioteca | Dynamic server read, client filters all summaries, 24 visible at first. Anonymous GET to https://www.vwrepo.com/library returned 200 with temporary-unavailability copy. Old crawls show a different UI. |
| /manuals/[id]/[slug], /api/pdfs/[filename] | Approved record lookup, preview/download limit, Redis bytes or optional R2, two legacy static files, independent counter |
| /search, /api/search | Local suggestions, explicit query, type, generation and locale, all fitting unique PDF texts in groups of eight, up to 80 returned |
| /guides, /guides/[slug], /submit-guide, /upload, /feedback, /admin | Six built-in guides, community submissions and review, admin upload bypass, no draft or provenance workflow at baseline |
| /my-vw, /profile, /bookmarks, /users/[username], /api/user/* | Cookie and current user lookup, garage, onboarding, checklists, public profiles. Auth transfers all users. Bookmark GET hydrates both full catalogs. |
| /api/auth, /api/admin, /api/comments, /api/feedback, /api/guides, /api/pdfs | Origin guards, bcrypt, signed session and live role/version, limits, optional Resend, admin bandwidth report |
| /sitemap.xml, /robots.txt | Dynamic sitemap reads users, guides and PDFs. GTM and Vercel Analytics in layout. No scheduled migration in project. |

The library call chain was publicCatalog → getAllPdfs → readPdfCatalog → optional MGET for every download counter. Either Redis failure became null and the page rendered CatalogUnavailable with HTTP 200. Configuration, quota, command compatibility and connectivity remain distinct hypotheses. No evidence identifies the failing production call.

## Initial checks

Isolated copy of tracked files plus the existing R2 edits, fixture secrets and loopback Redis URL. Clean npm ci installed 432 packages. Node 22.24.0 and npm 10.9.11 ran npm test (69/69 in 20 files), npx tsc --noEmit and npm run build --webpack via the build script (87 static pages). The sandbox initially interrupted the TypeScript subprocess. The same build passed with child processes permitted. git diff --check passed. npm run lint failed on three React hook naming errors for useR2. npm audit --omit=dev found one critical, two high and one moderate dependency issue involving Next 16.3.4, sharp, source-map-js and semver. React 19.2.4, Tailwind 4, TypeScript 5, Vitest 4, @upstash/redis 1.38.x, PDF.js, pdf-parse and native canvas remain in use.
