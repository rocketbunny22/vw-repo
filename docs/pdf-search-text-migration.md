# PDF search text Redis migration

PDF metadata lives in the versioned `pdfs` JSON key. Extracted text used to be repeated as `searchText` in every PDF metadata record, including records for different generations that share one filename. The application now stores that text once at `pdf:search:<filename>` and keeps `searchTextExtractedAt` in metadata.

## Rollout

1. Deploy application code that writes the separate search key for new uploads and backfills, reads that key for search, and falls back to inline `searchText` while migration is incomplete. Wait until older application instances have stopped writing `pdfs`.
2. With the deployment's `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in the environment, run a read-only preview:

   ```bash
   python3 scripts/migrate-pdf-search-text.py
   ```

3. Review the counts and any `SKIP` lines. Then run:

   ```bash
   python3 scripts/migrate-pdf-search-text.py --apply
   ```

4. Run the dry run again. `inline fields: 0` means the catalog no longer contains inline search text. Any skipped filenames need manual inspection before removing the application's inline fallback.

This is an opt-in production data migration. Running the script without `--apply` only reads `pdfs` and `pdfs:version`. It does not read PDF base64 file keys. No scheduled job invokes the script automatically.

The migration reads the existing catalog and temporarily stores copies of its text before the compact catalog write. Budget for that one-time bandwidth and temporary Redis storage. PDF base64 values remain in Redis and will still consume bandwidth when files are viewed.

## Safety and concurrency

- The script groups records by filename. It skips a filename if its records have different text, a non-string text value, or an unsafe filename. It never chooses one text value over another.
- In apply mode, each absent `pdf:search:<filename>` key is created with `SET NX` using a JSON-encoded string, matching the application's Redis client format. An existing key is never overwritten. The script reads back the raw value, decodes exactly one JSON layer, and requires an exact string match before removing the corresponding inline text. This also preserves search text that looks like a number or JSON value.
- The final update checks both `pdfs:version` and the search key hashes in one Lua operation. If another writer changes the catalog, the script re-reads and replans it. If a search key changes during migration, the catalog remains unchanged for that attempt.
- Search keys may be created before a concurrent catalog update forces a retry. They contain copied text and are safe to leave in place; rerunning the script reuses matching keys.
- The script retains existing `searchTextExtractedAt` values. For legacy records with nonempty inline text and no timestamp, it adds a migration timestamp so the application knows to load the separate key. PDF file values and download counters are unchanged. It does not delete keys.

After migration, rolling back to application code that reads only inline `searchText` will lose PDF body search until the application is redeployed. Keep the dual-read code available for rollback. A metadata backup before an older-version rollback is prudent. The per-file text keys remain available for restoring inline fields if needed.
