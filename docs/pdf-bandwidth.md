# Reducing PDF traffic to Upstash

No database rewrite or new service is required. Keep the existing versioned writers deployed. Every metadata change, including moderation and deletion, must advance `pdfs:version` atomically. Avoid direct edits to the catalog and never reset its version independently.

See [fixture measurements and budgets](COST_AND_CACHE.md) and the [incident runbook](INCIDENT_RUNBOOK.md).

## Owner-authorized diagnostics

Open Admin → Tools → Check PDF storage. This optional authenticated read counts unique file names, records with inline text, stored catalog bytes and the sizes of referenced PDF and text keys. Shared filenames count once. It reads metadata but uses STRLEN for bodies. It cannot see orphaned keys or measure monthly usage. A positive inline count means the old format is present. Review the [migration procedure](pdf-search-text-migration.md) before attempting any write. Zero inline records alone does not verify that all PDFs have searchable text.

For a short diagnostic window, set `PDF_READ_METRICS=1` on the server. Filter runtime logs for `pdf-redis-read` and group by operation. Turn this off after sampling. The bytes represent application payloads, measured directly for Base64 strings and reserialized for parsed JSON. They exclude request bytes, encoding and network overhead. The logs contain no queries, filenames or content. Large responses require extra serialization while this option is enabled.

- **metadata** — compact catalog for browsing, including a cold instance. Legacy inline text stays in Redis.
- **full** — uncached maintenance snapshot including inline text. Normal search requests individual legacy records instead.
- **version** — tiny freshness check required before reusing the approved PDF snapshot.
- **search** — separate body values read in batches on cache misses.
- **file** — file reads, including maintenance or the first preview on a server.
- **counters** — list download counts.

The measurements exclude other activity such as users, guides, announcements, individual manual metadata, rate limits and writes. Compare Upstash's total daily bandwidth and request counts over comparable days before and after deployment. Track download and search counts alongside traffic. An exhausted plan can still return 503 until the provider restores access.

## What is cached

The shared approved PDF metadata snapshot lives for up to five minutes per server instance. Pending, administrative and maintenance reads bypass it. Version reads fail closed on a Redis outage. Each server reuses searchable text for up to 15 minutes by filename and extraction timestamp (32 MiB estimated payload budget). Changing search terms can reuse the same text. This still scans the matching documents in memory. Approved files use a separate 24 MiB buffer budget and ten-minute lifetime. Each request checks rate limits and approval before reading bytes. Uploads must continue to use unique, immutable file names. Download counting remains active. Public announcements can lag up to a minute on another instance. Admin announcement reads remain fresh.

Cold starts, separate server instances, evictions and infrequent traffic reduce hits. If file reads dominate, consider a private object store after checking costs, access and backups. If search reads dominate across cold starts, prioritize a persistent search index. No files or search keys are moved by this release.
