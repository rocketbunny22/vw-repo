"""Local-only Upstash REST fixture for an already-built app. Never reads provider settings."""
import argparse
import base64
import collections
import contextlib
import http.server
import json
import os
import pathlib
import statistics
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request

import redis

HOST = "http://127.0.0.1:3290"
TOKEN = "local-fixture"
totals = collections.Counter()
outage = False
counter_outage = False
command_outage = False


def encoded(value):
    if isinstance(value, bytes):
        return base64.b64encode(value).decode()
    if isinstance(value, list):
        return [encoded(item) for item in value]
    return value


class Bridge(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def execute(self, parts):
        command, *args = parts
        if outage or (counter_outage and command.upper() == "MGET"):
            return {"error": "ERR bandwidth quota exceeded"}
        if command_outage and command.upper() == "EVAL_RO":
            return {"error": "ERR unknown command"}
        # Redis 6 in redislite has EVAL but no EVAL_RO. The database is disposable.
        if command.upper() == "EVAL_RO" and self.server.compat:
            command = "EVAL"
        try:
            result = self.server.db.execute_command(command, *args)
            totals["commands"] += 1
            return {"result": encoded(result)}
        except redis.ResponseError as exc:
            print("Redis fixture error", str(exc)[:140])
            return {"error": "fixture command failed"}

    def do_POST(self):
        if self.headers.get("Authorization") != "Bearer " + TOKEN:
            self.send_error(403)
            return
        size = int(self.headers["Content-Length"])
        body = json.loads(self.rfile.read(size))
        batch = self.path == "/pipeline"
        result = [self.execute(cmd) for cmd in body] if batch else self.execute(body)
        data = json.dumps(result, separators=(",", ":")).encode()
        totals.update(requests=1, sent=size, received=len(data))
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def seed(db):
    records = []
    for i in range(120):
        file = f"sample-{i}.pdf"
        record = dict(id=f"sample-{i}", filename=file, originalName=file, title=f"Fixture manual {i}",
                      url=f"/api/pdfs/{file}", fileSize=22, generation="mk4" if i % 2 else "mk1",
                      uploadedAt="2026-01-02", system="engine", approved=i < 110, downloads=0,
                      description="Fixture only", searchTextExtractedAt="2026-01-02")
        text = "neutral text " * 3000 + (" P0301" if i == 107 else "")
        if i < 3:
            record["searchText"] = text + " legacyonly"
        else:
            db.set("pdf:search:" + file, json.dumps(text))
        records.append(record)
        db.set(f"pdf:downloads:sample-{i}", i)
    db.set("pdf:sample-0.pdf", base64.b64encode(b"%PDF-1.4\n%fixture\n%%EOF"))
    db.set("pdfs", json.dumps(records))
    db.incr("pdfs:version")
    return records


def get(path):
    try:
        with urllib.request.urlopen(HOST + path, timeout=20) as result:
            return result.status, result.read().decode(errors="replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode(errors="replace")


def measure(paths):
    totals.clear()
    elapsed = []
    for path in paths:
        start = time.monotonic()
        status, body = get(path)
        elapsed.append((time.monotonic() - start) * 1000)
        assert status == 200 and "temporarily unavailable" not in body, (path, status)
        if path.startswith("/api/search"):
            assert any(row["id"] == "sample-107" for row in json.loads(body)["results"])
        if path.startswith("/guides"):
            assert "Synthetic guide 1" in body and "Synthetic guide 22" not in body
    print(paths[0], len(paths), dict(totals), "p50/p95 ms", round(statistics.median(elapsed), 1),
          round(sorted(elapsed)[int(.95 * (len(paths) - 1))], 1), flush=True)
    return totals["sent"] + totals["received"]


def check(db, baseline):
    global outage, counter_outage, command_outage
    records = seed(db)
    measure(["/library"])
    library_bytes = measure(["/library", "/library?generation=mk4", "/library?system=engine", "/library?sort=title"] * 25)
    search = "/api/search?type=pdf&q=P0301&gen=mk4"
    search_bytes = measure([search])
    measure([search] * 10)
    guides = [dict(id=f"guide-{i}", slug=f"guide-{i}", title=f"Synthetic guide {i}", generation="mk4",
                   system="engine", author="Fixture", content="Fixture only. " * 200, difficulty="easy",
                   timeEstimate="1 hour", tools=[], parts=[], approved=i < 20, views=0, featured=False,
                   createdAt="2026-01-02", updatedAt="2026-01-02") for i in range(25)]
    db.set("user_guides", json.dumps(guides))
    db.incr("user_guides:version")
    measure(["/guides"])
    guide_bytes = measure(["/guides", "/guides?generation=mk4"] * 50)
    if not baseline:
        # Combined REST body sizes on the same fixture before this sprint.
        assert library_bytes <= 403700 * .30, "Warm library budget exceeded"
        assert guide_bytes <= 10417400 * .30, "Warm guides budget exceeded"
        assert search_bytes <= 3020750 * .30, "Cold code search budget exceeded"
    db.set("user_guides", "[]")
    db.incr("user_guides:version")
    assert any(row["id"] == "sample-0" for row in json.loads(get("/api/search?type=pdf&q=legacyonly")[1])["results"])
    if not baseline:
        page = json.loads(get("/api/pdfs?view=library&generation=mk4&page=2")[1])
        assert page["page"] == 2 and page["total"] == 55 and len(page["pdfs"]) == 24
        assert all(pdf["generation"] == "mk4" and "searchText" not in pdf for pdf in page["pdfs"])
        assert get("/es-mx/biblioteca")[0] == 200
        assert "sample-107" in get("/sitemap.xml")[1]
        counter_outage = True
        popular = "/api/pdfs?view=library&sort=downloads"
        fallback = json.loads(get(popular)[1])
        assert fallback["countsAvailable"] is False and len(fallback["pdfs"]) == 24
        counter_outage = False
        assert json.loads(get(popular)[1])["pdfs"][0]["id"] == "sample-109"
        print("Counter failure and recovery OK", flush=True)
        command_outage = True
        assert get("/library")[0] == 503
        command_outage = False
        extra = [dict(records[3], id=f"extra-{i}", filename=f"extra-{i}.pdf") for i in range(20)]
        db.set("pdfs", json.dumps(records + extra))
        db.incr("pdfs:version")
        db.set("pdf:search:extra-19.pdf", json.dumps("Últimoprueba"))
        page_one = json.loads(get("/api/search?type=pdf&q=ultimoprueba")[1])
        assert page_one["moreFiles"] and not page_one["results"]
        page_two = json.loads(get("/api/search?type=pdf&q=ultimoprueba&window=2")[1])
        assert not page_two["moreFiles"] and page_two["results"][0]["id"] == "extra-19"
        db.set("pdfs", json.dumps(records))
        db.incr("pdfs:version")
        print("Unsupported command, search continuation and accent normalization OK", flush=True)
    assert get("/api/pdfs/sample-0.pdf?view=true")[0] == 200
    assert get("/api/pdfs/sample-1.pdf")[0] == 404
    assert get("/api/pdfs/sample-115.pdf")[0] == 404
    records[0]["approved"] = records[107]["approved"] = False
    db.set("pdfs", json.dumps(records))
    db.incr("pdfs:version")
    assert get("/api/pdfs/sample-0.pdf?view=true")[0] == 404
    assert "sample-107" not in get(search)[1]
    if not baseline:
        assert "sample-107" not in get("/sitemap.xml")[1]
    assert "sample-0.pdf" not in get("/library")[1]
    db.set("pdfs", "[]")
    db.incr("pdfs:version")
    assert "No manuals found" in get("/library")[1]
    outage = True
    status, body = get("/library")
    print("outage", status, "API", get("/api/pdfs")[0], flush=True)
    assert status == (200 if baseline else 503) and "temporarily unavailable" in body
    assert get("/api/pdfs")[0] == 503
    if not baseline:
        assert get("/es-mx/biblioteca")[0] == 503
    outage = False
    seed(db)
    assert "Fixture manual" in get("/library")[1]
    print("Recovery OK", flush=True)


@contextlib.contextmanager
def process(*command, **options):
    proc = subprocess.Popen(command, **options)
    try:
        yield proc
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true")
    parser.add_argument("--browser", action="store_true")
    parser.add_argument("--baseline", action="store_true")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder, contextlib.ExitStack() as stack:
        socket = str(pathlib.Path(folder) / "redis.sock")
        stack.enter_context(process("redis-server", "--port", "0", "--unixsocket", socket,
                                    "--dir", folder, "--save", "", "--loglevel", "warning"))
        db = redis.Redis(unix_socket_path=socket)
        for _ in range(100):
            if os.path.exists(socket):
                break
            time.sleep(.05)
        server = stack.enter_context(http.server.ThreadingHTTPServer(("127.0.0.1", 3289), Bridge))
        server.db = db
        server.compat = int(db.info("server")["redis_version"].split(".")[0]) < 7
        threading.Thread(target=server.serve_forever, daemon=True).start()
        env = dict(os.environ, UPSTASH_REDIS_REST_URL="http://127.0.0.1:3289",
                   UPSTASH_REDIS_REST_TOKEN=TOKEN, RESEND_API_KEY="", PDF_STORAGE="redis",
                   SESSION_SECRET="local-fixture-session-with-at-least-32-characters",
                   RESET_TOKEN_SECRET="local-fixture-reset-with-at-least-32-characters",
                   NEXT_PUBLIC_SITE_URL=HOST, NEXT_TELEMETRY_DISABLED="1")
        app = stack.enter_context(process("node", "node_modules/next/dist/bin/next", "start",
                                          "-H", "127.0.0.1", "-p", "3290", env=env))
        for _ in range(200):
            assert app.poll() is None, "App stopped"
            try:
                if get("/robots.txt")[0] == 200:
                    break
            except urllib.error.URLError:
                time.sleep(.05)
        if options.serve:
            seed(db)
            print("Fixture ready", HOST, flush=True)
            app.wait()
        else:
            check(db, options.baseline)
            if options.browser:
                from preview_browser import check_browser
                check_browser(db)


if __name__ == "__main__":
    main()
