# Redis cost and cache evidence

29 December 2026. The actual Upstash plan, quota reset, historical usage, command support, price and cause of the live outage are unverified. These figures are a reproducible local comparison. No billing or provider savings are inferred.

## Controlled comparison

Node 22.24.0, npm 10.9.11, production builds of the starting worktree including its pre-existing R2 changes and the integrated candidate, one process each. The loopback REST bridge records command count, HTTP POSTs, request and response body bytes at the SDK boundary, including base64 and JSON. Headers, TLS, compression, HTML and provider accounting are outside this measurement. Redis 6.2.14 runs EVAL in place of EVAL_RO on disposable data. A second full candidate run on native Redis 7.2.17 passed with the same route byte totals and command counts. Confirm provider [read-only script support](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval_ro) before rollout.

| Workload | Commands / POSTs before → after | Bytes sent before → after | Bytes received before → after | Total byte reduction | Local p50 / p95 ms before → after |
|---|---|---|---|---|---|
| Library first GET | 3 / 2 → 4 / 3 | 3,657 → 1,658 | 51,058 → 46,229 | 12.48% | 133.6 / 133.6 → 157.6 / 157.6 |
| Library 100 warm GETs | 200 / 200 → 201 / 201 | 316,400 → 9,322 | 87,300 → 3,898 | 96.73% | 13.0 / 19.4 → 12.4 / 17.8 |
| PDF code search first GET | 9 / 9 → 10 / 10 | 2,267 → 6,087 | 3,018,483 → 104,315 | 96.35% | 71.3 / 71.3 → 56.0 / 56.0 |
| Identical search 10 warm GETs | 20 / 20 → 20 / 20 | 2,770 → 2,770 | 382 → 382 | 0% | 22.5 / 23.4 → 7.9 / 9.2 |
| Guide list first GET | 1 / 1 → 1 / 1 | 23 → 370 | 104,151 → 82,523 | 20.43% | 16.8 / 16.8 → 25.3 / 25.3 |
| Guide list 100 warm GETs | 100 / 100 → 100 / 100 | 2,300 → 3,100 | 10,415,100 → 1,900 | 99.95% | 9.6 / 13.1 → 8.5 / 12.7 |

All 213 healthy measured GETs passed on each build. First reads are single observations, so p50 and p95 coincide. The app was ready and the metadata cache had already been filled before the first search. This is a cold text lookup. Cold library and guide latency increased on this run. Timing varies locally and cannot establish remote latency. The last Redis 7 run after the thread projection change recorded warm p50 / p95 of 15.9 / 22.6 ms for library, 9.7 / 13.6 ms for guides and 7.6 / 8.6 ms for code search. The extra HTML command checks the same command family as the catalog before streaming. The search exchanges a slightly larger script for fewer returned bodies and still consumes Redis CPU.

The library alternated default, generation=mk4, system=engine and sort=title 25 times. Search used `/api/search?type=pdf&q=P0301&gen=mk4`, matching only the body of record 107. Guides alternated default and generation=mk4 50 times with 20 published and five private synthetic entries. Admin diagnostics counted 120 records, 120 distinct filenames, 110 approved records by fixture design, three inline bodies, 157,467 raw catalog bytes, 37,261 serialized admin metadata bytes, 32 file bytes stored as base64 for a single sample and 4,563,240 separate text bytes. The remaining filenames deliberately have no binary. No production records were inspected.

Warm library reads retained the public snapshot 100/100 times with version checks. Only one of those reads fetched uncached counts. Warm guide reads needed only a version GET 100/100 times. All 10 repeated code searches avoided body transfers. These are request-level observations inferred from the fixture commands. Real hits depend on worker reuse, catalog changes and query distribution. The fixture asserts at least 70% lower combined bytes for warm library, warm guides and the first code query. Common words, small catalogs, Unicode and low cache reuse can yield much smaller reductions.

## Bounds and invalidation

| Data | Local limit | Freshness and fallback |
|---|---|---|
| Public PDFs and guides | One projected snapshot each per process, five minutes | Verify the collection version on every reuse. Admin and full backfill reads bypass public snapshots. On error return unavailable. Cold reads still scale with the catalog. |
| Download deltas | 128 KiB, 60 seconds, up to 1,024 entries | MGET in batches of 64. Ordinary browsing requests the visible 24. Popularity sorting needs all matches. On library counter failure show newest without counts. |
| Separate PDF texts | 32 MiB, 15 minutes | Key by filename and extraction timestamp. Fetch at most eight distinct files per batch. For more than 16 groups and at most eight terms, a Lua substring check skips definite ASCII misses. Unicode and escaped Unicode take the full path. |
| Proven text misses | 256 KiB, five minutes | Bind a query digest, filename and extraction timestamp. Missing keys and failures are never remembered as matches or misses. |
| Legacy inline text | 8 MiB, five minutes | Key by version and record ID. Fetch up to eight IDs at a time. Different inline texts for one filename remain distinct. |
| Approved file buffers | 24 MiB, ten minutes | Live approval, limits, record ID and matching digest before reuse. Immutable filenames. No shared browser caching. |

Byte caches each cap at 1,024 entries. Redis REST commands time out after eight seconds with automatic replays disabled. CAS conflicts retry separately. Limits include 60 searches per client per minute, 120 PDF file requests per client per hour and the [upload and guide limits](CONTENT_POLICY.md). Search scans up to 128 distinct files per window and returns 80 results per page. A window still requires CPU and potentially several sequential calls. See [bandwidth diagnostics](pdf-bandwidth.md).

## Operations and measurement

Proposed internal triggers pending confirmation of the actual plan. At 50% consumed or a projected period total over 70%, compare per-route bytes, cold starts, file traffic, builds and bots. At 70% pause optional backfill and promotion. At 85% escalate to the owner, limit optional work and prepare maintenance for costly paths. On quota errors or two consecutive availability failures follow the [runbook](INCIDENT_RUNBOOK.md) immediately. No automatic upgrade. Forecast bytes by summing requests per route × measured mean bytes for each workload, plus scheduled and build usage. Use the provider's units and billing period. At 1,000 identical warm library reads per day for 30 days the fixture arithmetic is 121.11 MB before and 3.966 MB after. No traffic forecast or dollar estimate is available.

Server outcome logging defaults off. After owner review, a short `WORKFLOW_METRICS=1` window yields fixed event names only. Count initial successful searches with matches or confirmed empty results, excluding incomplete scans from the denominator. Report incomplete separately. Count persisted draft creation, submission, publication, withdrawal, PDF submission, content feedback receipt and resource saves. A save or publication count is an action, not a unique person. Use bounded sampling windows and turn logging off afterward.

For a weekly editorial report, count distinct submissions first decided within that cohort, fraction approved, median time to first decision and accepted originals separately. Count a resolved correction only after the result is checked. Distinguish direct submissions from saved drafts when measuring a 30-day draft completion cohort. These require consented aggregate review of timestamps. Simple event counts cannot reconstruct cohorts or resolution.

Define a qualified visit as one human session with a deliberate successful resource open, save, correction or contribution, excluding bots, prefetches, tests and retries. Use provider bytes for the same period divided by qualified visits or approved distinct uploads, with overhead disclosed. A returning visitor needs a consented observation in a subsequent session within 30 days. These denominators and repeat rates are currently unmeasured. Do not add identifiers to infer them. Existing Vercel page events are filtered by route and stripped of queries. Initial GTM loading is restricted. Review the live container and client navigation before claiming end-to-end privacy or enabling new measurement.
