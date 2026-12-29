# VW Repo threat model

Scope is the App Router checkout based on `f27d6d0`, including the optional R2 adapter. This is a review of the local design and test coverage. Provider permissions, deployed code, traffic, backups and incident cause remain unverified. Check [build status](BUILD_STATUS.md) for the integrated test results and remaining release gates.

## Trust boundaries

- Visitors control URL parameters, headers, multipart data and submitted text. A signed-in contributor can write only their own private records. The server resolves the session owner, current role and session version for every protected request. Administrator-only actions include moderation, bandwidth reports and backfill.
- Redis is authoritative for accounts, mutable metadata, approval state and version keys. The Next.js process may hold catalog snapshots and bounded file or search text caches. Cached data never grants permission to serve it.
- File bytes may come from Redis, the optional private R2 bucket or checked-in public assets. Assets under `public/pdfs` are accessible independently of the API. A database takedown alone cannot revoke those paths.
- Admin records, email delivery, application logs, build logs and analytics are separate disclosure surfaces. Do not send emails, read production records, or enable diagnostics on live infrastructure during fixture tests.

## Release checks

| Risk | Required behavior | Local evidence or follow-up |
| --- | --- | --- |
| Account crossover, role changes and session revocation | Ignore caller-supplied owner IDs. Reject revoked sessions and recheck the stored role before moderation or diagnostics. Verify explicit public vehicle consent in rendered profile HTML and metadata. | `tests/privateRoutes.test.ts` covers real signed cookies against simulated accounts, private garage and bookmark endpoints, admin report access and role changes. The isolated browser checked both profile locales with a private vehicle and confirmed a second account could not see it. Recheck the explicit public opt-in path on preview. |
| Cross-site mutations and oversized input | Require trusted origins before changing state. Enforce byte, type, signature and rate limits before expensive work. Confirm the deployment's body limits and trusted forwarding headers. | `tests/securityBoundaries.test.ts`, `tests/validation.test.ts` and `tests/pdfUploadBoundary.test.ts`. Hosting limits and ingress behavior require preview verification. |
| Publication of private or unsafe content | Keep drafts, revisions, reviews and pending objects out of public HTML, client payloads, search, bookmarks and sitemaps. Publish only the reviewed revision. Verify rights and applicability. Critical systems require qualified review. | Check both guide and admin mutation routes. Validate the full publish, request-changes and takedown sequence with separate author, visitor and reviewer sessions. Include EN and ES-MX pages. |
| Unsafe markup and links | Render text through React, limit supported Markdown links and escape embedded JSON-LD. Avoid server retrieval of submitted links. Verify preview, published page, admin and metadata output. | Review `src/components/MarkdownContent.tsx`, `src/lib/seo.ts` and the configured response headers. Repeat rendering checks after changes to the editor or link rules. |
| Malicious uploads and parser exhaustion | Quarantine new objects until an approved scan and rights review. Keep untrusted bytes away from parser, backfill, public preview and cache. A PDF signature or storage checksum alone cannot establish safety. | `tests/pdfUploadBoundary.test.ts` covers rejected inputs. A real scanner, isolation, timeout and memory controls need separate validation before enabling extraction of new submissions. |
| Stale permissions, object loss and storage fallback | Check approval and rate limits before reusing bytes. Use private, non-storable responses. An R2 object miss can use legacy storage. A bucket, authorization or checksum failure must fail closed. | `tests/pdfDownload.test.ts`, `tests/pdfStorage.test.ts` and `tests/pdfSearchStorage.test.ts` use simulated providers. Verify private bucket policy, version recovery and byte parity before enabling R2. |
| Cost exhaustion and storage outage | Bound searches, downloads and retries. Keep full bodies out of listings. Recheck versions before cache reuse and distinguish unavailable from empty. Reject unhealthy writes. | `tests/byteCache.test.ts`, `tests/publicCatalog.test.ts` and `tests/pdfSearchStorage.test.ts`. Compare fixture measurements with authorized provider usage separately. |
| Lost updates or unintentional deletion | All writers must use versioned CAS. Reconcile shared files, text, counters and owner data after interrupted operations. Preserve approved contributions with the documented anonymization rules. | `tests/optimisticMutation.test.ts` and `tests/accountRetention.test.ts` cover isolated operations. Rehearse interrupted multi-collection deletion and concurrent approval before rollout. |
| Secrets, personal information and analytics | Exclude reset URLs, query strings, identity, notes, private records and storage keys from analytics and error traces. Keep runtime credentials out of CI. | `tests/googleTag.test.ts` checks the token flag. Inspect actual browser requests, including client navigation and Vercel Analytics, before expanding collection. The CI file guard checks tracked environment filenames only. |

## Recovery decisions

1. On evidence of unauthorized access, stop the affected publication or delivery path. Preserve redacted timestamps, route, status and correlation ID. Recheck all public representations, including static paths and warm caches. Escalate any public asset removal to the owner.
2. If a metadata write times out after a file write, verify the authoritative outcome and every shared filename reference before cleanup. Collection CAS does not make storage and metadata changes atomic. Keep ambiguous objects private for reconciliation. Avoid automatic deletion on uncertain commit status.
3. For an outage, treat an unknown approval state as unavailable. Keep any checked-in legacy fallback limited to pre-existing public assets. Avoid broad invalidation, full datastore reads and automatic provider switching.
4. Obtain owner authorization for production inspection, restoration, migration, credential changes and deployment. Follow [Redis migration](redis-migration.md), [PDF text migration](pdf-search-text-migration.md) and [account deletion](account-deletion.md). Never allow older unversioned writers during rollback.

## Repeatable checks

Run in an isolated checkout with Node 22+, fixture-only session secrets and no production provider credentials.

```bash
npm test -- tests/privateRoutes.test.ts tests/pdfStorage.test.ts tests/pdfDownload.test.ts tests/pdfUploadBoundary.test.ts
npx next typegen && npx tsc --noEmit
npm run lint
```

The route tests call handlers directly using NextRequest and mock data access. They do not exercise a CDN, real browser cookie persistence, proxy behavior, live R2, production Redis or email delivery. Run the full suite and production build before a preview.
