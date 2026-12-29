# Library outage and rollback

## Detect and contain

1. Record UTC time, host, deployed revision if known, route, HTTP status, request ID and visible state. Avoid request bodies, query strings, cookies, file names and personal data. An HTTP 200 alone is insufficient. Inspect a single anonymous library view for real results, the empty state or temporary-unavailability text. Never run the fixture against production.
2. Stop promotion, optional backfill and repeated retries. Preserve version checks, rate limits and authorization. Do not flush Redis, replace unavailable collections with empty arrays, rotate secrets, change storage, run migrations or enable paid capacity.
3. With owner authorization, compare deployment scope and variable **names** against the expected configuration. Look up the matching redacted `redis-unavailable` event. Check the provider's usage period, quota, bandwidth, request totals and availability for the same interval. Confirm command and script support on a disposable configuration. Avoid full key scans or production exports.

| Observation | Action |
|---|---|
| Library HTML 503 and API 503 | Look for quota, credentials, missing configuration, timeout or command failure. Follow Retry-After. Keep approval-dependent data unavailable until checks succeed. |
| Healthy probe, unavailable page or API | Inspect the catalog operation separately. Script-specific limits, invalid snapshot shape or a failure after streaming starts can leave HTML at 200 with a noindex error. Client navigation also skips the HTML probe. |
| Counter warning only | Continue browsing. Counts are hidden and downloads sorting falls back to newest. Verify MGET returns after recovery. |
| Healthy empty catalog | Confirm the selected filters and version, then check approval state through authorized tools. Do not seed production. |
| Single file 404 or 503 | Check approved metadata and shared references. Absent, private and missing bytes can produce 404. For a storage or digest error, keep delivery closed until the approved original and provider state are verified. |
| 429 | Respect the rate limit and confirm trusted ingress configuration. Avoid automatic retry loops. |

## Recover and verify

- Once authorized and healthy, recheck a representative library page, one filter, manual HTML, one permission-cleared preview, search and sitemap. Verify private records remain absent. Check both locales and distinguish an empty library from an outage. Compare usage totals with [cost thresholds](COST_AND_CACHE.md). Record evidence and outstanding uncertainty.
- For interrupted uploads, verify the versioned result and all filename references before any cleanup. A timeout may follow a committed write. Keep ambiguous objects private. Do the same for account deletion across collections. See [account deletion](account-deletion.md).
- For a rights or safety report, withdraw the affected listing or guide through an authorized reviewer. Recheck every representation. A legacy static asset also needs an approved source and deployment change. Preserve the report and decision trail.

## Rollback under owner control

1. Capture the last compatible release and verify a restorable backup covering collections, version keys, search text, originals and counters. Rehearse with a disposable restore. No live restore has been tested in this sprint.
2. Drain writers and background operations. Preserve submissions created after the backup. Keep a maintenance response for affected paths if the previous release cannot enforce draft, scan and takedown rules.
3. Revert a scoped change or roll forward with a compatible patch. Never mix old writers or reset a version independently. The original baseline predates draft and PDF quarantine checks and is unsafe for accepting those writes. Do not switch away from R2 if any object exists only there.
4. Check versions, representative ownership and approval, library, file checksums, text parity, admin moderation, privileges, origin checks and withdrawal with approved fixtures. Resume writes only with owner approval after validation. Record timestamps, impact, revision, evidence and next review in [build status](BUILD_STATUS.md).

Related procedures include [collection rollout](redis-migration.md) and [search text migration](pdf-search-text-migration.md). Do not run an apply step as incident triage.
