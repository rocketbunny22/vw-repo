#!/usr/bin/env python3
"""Move inline PDF search text to per-file Redis keys.

Dry-run by default. Apply mode needs UPSTASH_REDIS_REST_URL and
UPSTASH_REDIS_REST_TOKEN. It never reads or changes PDF file values.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any


SNAPSHOT_SCRIPT = """
local value = redis.call('GET', KEYS[1])
if not value then value = '__VW_REDIS_NULL__' end
local version = redis.call('GET', KEYS[2]) or '0'
return {value, version}
"""

CAS_SCRIPT = """
local currentVersion = tonumber(redis.call('GET', KEYS[2]) or '0')
if currentVersion ~= tonumber(ARGV[1]) then return 0 end
for i = 3, #KEYS do
  local value = redis.call('GET', KEYS[i])
  if not value or redis.sha1hex(value) ~= ARGV[i] then return 2 end
end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], currentVersion + 1)
return 1
"""


class MigrationError(Exception):
    pass


class RedisRest:
    def __init__(self, url: str, token: str):
        self.url = url.rstrip("/")
        self.token = token

    def command(self, *parts: Any) -> Any:
        body = json.dumps(parts, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            self.url,
            data=body,
            headers={
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                result = json.load(response)
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            raise MigrationError(f"Redis request failed ({type(error).__name__})") from None
        if not isinstance(result, dict) or "error" in result:
            raise MigrationError("Redis returned a command error")
        return result.get("result")


@dataclass
class Plan:
    texts: dict[str, str]
    conflicts: dict[str, str]
    removed_fields: int


def safe_filename(filename: Any) -> bool:
    return (
        isinstance(filename, str)
        and bool(filename)
        and filename.endswith(".pdf")
        and "/" not in filename
        and "\\" not in filename
        and filename not in (".", "..")
    )


def plan_migration(records: list[Any]) -> Plan:
    grouped: dict[str, set[str]] = defaultdict(set)
    conflicts: dict[str, str] = {}
    for record in records:
        if not isinstance(record, dict) or "searchText" not in record:
            continue
        filename = record.get("filename")
        if not safe_filename(filename):
            conflicts[str(filename)] = "invalid filename"
        elif not isinstance(record["searchText"], str):
            conflicts[filename] = "searchText is not a string"
        else:
            grouped[filename].add(record["searchText"])

    for filename, values in grouped.items():
        if len(values) > 1:
            conflicts[filename] = "records sharing this filename contain different text"

    texts = {
        filename: next(iter(values))
        for filename, values in grouped.items()
        if filename not in conflicts and values and next(iter(values))
    }
    removed_fields = 0
    for record in records:
        if not isinstance(record, dict):
            raise MigrationError("The pdfs collection contains a non-object record")
        if "searchText" in record and safe_filename(record.get("filename")) and record["filename"] not in conflicts:
            removed_fields += 1
    return Plan(texts, conflicts, removed_fields)


def snapshot(redis: RedisRest) -> tuple[list[Any], int]:
    result = redis.command("EVAL", SNAPSHOT_SCRIPT, 2, "pdfs", "pdfs:version")
    if not isinstance(result, list) or len(result) != 2:
        raise MigrationError("Redis returned an invalid PDF snapshot")
    raw, version = result
    if raw == "__VW_REDIS_NULL__":
        return [], int(version)
    try:
        records = json.loads(raw) if isinstance(raw, str) else raw
        if not isinstance(records, list):
            raise ValueError("not a list")
        return records, int(version)
    except (TypeError, ValueError):
        raise MigrationError("The pdfs collection is not a JSON array") from None


def verified_texts(redis: RedisRest, texts: dict[str, str]) -> tuple[dict[str, str], list[str]]:
    """Return verified raw JSON string values, keyed by filename."""
    verified: dict[str, str] = {}
    conflicts: list[str] = []
    for filename, text in texts.items():
        key = f"pdf:search:{filename}"
        encoded = json.dumps(text, ensure_ascii=False)
        current = redis.command("GET", key)
        if current is None:
            redis.command("SET", key, encoded, "NX")
            current = redis.command("GET", key)
        try:
            decoded = json.loads(current) if isinstance(current, str) else None
        except (TypeError, ValueError):
            decoded = None
        if isinstance(decoded, str) and decoded == text:
            verified[filename] = current
        else:
            conflicts.append(filename)
    return verified, conflicts


def apply_plan(redis: RedisRest, records: list[Any], version: int, plan: Plan) -> str:
    verified, key_conflicts = verified_texts(redis, plan.texts)
    for filename in key_conflicts:
        plan.conflicts[filename] = "existing search key has different text"
    # Records with empty text can be removed without creating a search key.
    migrated_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    updated = []
    for record in records:
        if "searchText" not in record or not safe_filename(record.get("filename")) or record["filename"] in plan.conflicts:
            updated.append(record)
            continue
        next_record = {key: value for key, value in record.items() if key != "searchText"}
        if record["searchText"] and not record.get("searchTextExtractedAt"):
            next_record["searchTextExtractedAt"] = migrated_at
        updated.append(next_record)
    if updated == records:
        return "nothing to change"

    filenames = sorted(verified)
    keys = ["pdfs", "pdfs:version", *(f"pdf:search:{name}" for name in filenames)]
    hashes = [hashlib.sha1(verified[name].encode("utf-8")).hexdigest() for name in filenames]
    result = redis.command(
        "EVAL",
        CAS_SCRIPT,
        len(keys),
        *keys,
        str(version),
        json.dumps(updated, ensure_ascii=False, separators=(",", ":")),
        *hashes,
    )
    if result == 0:
        return "retry"
    if result == 2:
        return "search key changed during migration"
    if result != 1:
        raise MigrationError("Redis returned an unexpected compare-and-set result")
    return f"removed {sum('searchText' in old and 'searchText' not in new for old, new in zip(records, updated))} inline fields"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write search keys and strip verified inline fields")
    parser.add_argument("--max-retries", type=int, default=5, help="CAS retries after concurrent catalog updates")
    args = parser.parse_args()
    if args.max_retries < 1:
        parser.error("--max-retries must be positive")
    url = os.environ.get("UPSTASH_REDIS_REST_URL")
    token = os.environ.get("UPSTASH_REDIS_REST_TOKEN")
    if not url or not token:
        parser.error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required")
    redis = RedisRest(url, token)

    for attempt in range(args.max_retries):
        records, version = snapshot(redis)
        plan = plan_migration(records)
        print(
            f"PDF records: {len(records)}; inline fields: {plan.removed_fields}; "
            f"unique nonempty texts: {len(plan.texts)}; skipped filenames: {len(plan.conflicts)}"
        )
        for filename, reason in sorted(plan.conflicts.items()):
            print(f"SKIP {filename}: {reason}")
        if not args.apply:
            print("Dry run: no Redis values changed. Pass --apply to migrate.")
            return 0
        if not plan.removed_fields:
            return 0
        outcome = apply_plan(redis, records, version, plan)
        if outcome == "retry":
            print(f"Catalog changed concurrently; retry {attempt + 1}/{args.max_retries}")
            continue
        print(outcome)
        return 0 if outcome != "search key changed during migration" else 1
    print("Catalog changed on every attempt; retry later", file=sys.stderr)
    return 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except MigrationError as error:
        print(f"Migration stopped: {error}", file=sys.stderr)
        raise SystemExit(1) from None
