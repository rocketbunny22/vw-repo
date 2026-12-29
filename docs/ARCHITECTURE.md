# VW Repo architecture

Local candidate based on f27d6d0, Next.js 16.4.6 App Router, React 19.2.4, Tailwind 4, Node 22. The pages and API routes under `src/app` are authoritative. Dynamic pages resolve async route arguments. Preserve the native canvas external, worker tracing rules and local image allowlist in `next.config.ts`.

## Data flow

| Surface | Authoritative storage | Read and write boundaries |
|---|---|---|
| Taxonomy, starter articles and checklists | `src/data` and reviewed ES-MX resources | Built into the app. User state is separate. |
| Accounts, sessions, garage and saved IDs | Redis `users`, signed `vw_auth` cookie | Verify the live account, role and session version on every protected request. ID and ordinary email reads project one account. Older international addresses retain JS case folding. Profile reads select public fields and only an opted-in vehicle. The full collection remains in use for admin and optimistic writes including last-login updates. |
| Library and manuals | Redis `pdfs`, `pdfs:version`, `pdf:downloads:<id>` | Server-side filtering and 24 summaries per page. The HTML proxy checks the read-only command before streaming. Approval and current metadata are checked independently. The counter is advisory. |
| PDF storage | Redis `pdf:<filename>` by default, existing static originals under `public/pdfs` | File API validates limits, filename and approval before reading. New upload digests bind the reviewed record to the bytes. Optional private R2 adapter is dormant unless explicitly selected. |
| Search | Legacy inline text or `pdf:search:<filename>`, approved catalog, guides and static resources | Resolve inline text by record ID first, then keyed text by filename. Filter applicability before loading bodies. No external search service. |
| Guides | Redis `user_guides` and version | Public server snapshot includes approved work only. Author reads project progress and editable content. Review actions check the current revision. |
| Moderation | Redis `comments`, `feedback`, PDF and guide records | Admin session and origin checks on writes. Draft contents are omitted from the dashboard. Public responses omit review notes and permission evidence. Guide pages fetch only the requested published thread. Admin retains the full moderation queue. |
| Recovery and request controls | Expiring reset records and rate-limit keys | Keep both session and reset secrets stable. Never reuse private responses in a public cache. |

## Request paths

- `/library` and `/es-mx/biblioteca` share the server query and client controls. `GET /api/pdfs?view=library` handles later filter changes. Query fields are generation, model, system, vehicle, q, sort and page. The UI keeps the list/grid view separately. The original unpaged API remains for compatibility. `view=metadata` omits live counter queries.
- `/manuals/[id]/[slug]` is the HTML resource. `/api/pdfs/[filename]?view=true` previews an approved file. Omitting view counts the download when possible. Other than the existing static files, unknown approval cannot authorize delivery.
- `/search` and `/es-mx/buscar` call `/api/search`. The API returns up to 80 ranked results per page, scans up to 128 distinct PDF files per window and exposes moreResults and moreFiles. Ranking and totals apply within that window. Guide and generation results appear in window 1. See [RoadScan](ROADSCAN.md).
- `/submit-guide` uses `/api/guides`. `/upload` uses `/api/pdfs`. `/admin` uses `/api/admin`. Feedback links supply a bounded local resource path. See [content review](CONTENT_POLICY.md) and [threat model](THREAT_MODEL.md).
- `/sitemap.xml` combines static resources with healthy public projections. It no longer fetches accounts. Publishing and withdrawal affect the next version-checked request. Search, filters, drafts and private workflows are excluded from indexing. See [SEO audit](SEO_AUDIT.md).

## Consistency and rollback

Collection writes read a versioned snapshot, apply a side-effect-free update, then compare and set the JSON and increment the adjacent version atomically. Conflicts retry with fresh state. Do not manually advance versions or mix writer generations. Network failures after writes have ambiguous outcomes. Reconcile before retrying. No transaction covers file storage plus metadata or the whole account deletion sequence. Cleanup follows acknowledged removal and checks remaining references.

No storage migration is part of the candidate. The existing R2 adapter supports conditional writes and checksums, falls back to Redis on an object miss and stops on a provider error. Before considering it, confirm private policy, costs, backups, parity, deletion and recovery. For any storage change follow [Redis migration](redis-migration.md), [search text migration](pdf-search-text-migration.md), [account deletion](account-deletion.md) and the [incident runbook](INCIDENT_RUNBOOK.md).
