# RoadScan public lookup contract

VW Repo side only. No RoadScan code, background integration, vehicle control, API key or new service. The paths below passed against the isolated production build. Deployment remains unverified.

1. Let the person select a single diagnostic code. Display the code, destination and optional generation before opening an external browser. Omit the generation unless explicitly selected. Cancel sends nothing.
2. Use the behavior of `diagnosticLookupPath` in `src/lib/diagnosticLookup.ts`. Limit input to 24 characters. Trim surrounding whitespace, allow a DTC prefix and one optional space or hyphen after the letter. Require P, B, C or U, then 0–3 and three hexadecimal digits. Uppercase the result. This validates shape only. Reject unknown formats and generations locally. Do not send unrecognized codes as free text.
3. Resolve the returned relative URL against the fixed origin `https://www.vwrepo.com` with URL encoding. The test case `DTC p-0301` with generation `mk4` yields `/search?q=P0301&gen=mk4`. Without a generation it yields `/search?q=P0301`. A browser may narrow results, for example `/search?q=P0301&gen=mk4&type=pdf`. Spanish UI equivalent for that filter is `/es-mx/buscar?q=P0301&gen=mk4&type=pdf`.
4. VW Repo renders approved resource matches, a continuation link for additional groups, an applicability mismatch, an empty state or a retry prompt. Code tokens must match in full. A match provides reading material and does not identify a failed part. A valid code may have no reviewed resources. The example is synthetic and makes no claim about available live content.

Send only q and optional gen from RoadScan. Never include VIN, raw scan, measurements, location, identity, engine details, notes, referral identifiers or tracking parameters. Browser history, server access logs and normal browser request metadata can still contain the URL. Avoid automatic opening, embedding or prefetched requests. Leave drafts, sharing and any expansion of context for a separate consent and privacy decision.

Tests live in `tests/diagnosticLookup.test.ts`, `tests/resourceSearch.test.ts` and `scripts/preview_browser.py`. The app's own browser calls `/api/search` with q, gen, type, locale, page and window. RoadScan needs only the public HTML route. Recheck the deployed page before enabling any native action.
