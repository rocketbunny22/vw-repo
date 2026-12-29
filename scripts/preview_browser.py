"""Optional browser journey. Called from preview-fixture.py on its temporary datastore."""
import json
import re
import subprocess

from playwright.sync_api import sync_playwright, expect

HOST = "http://127.0.0.1:3290"


def check_browser(db):
    password = "Fixture-only-12345"
    hashed = subprocess.check_output(
        ["node", "-e", "process.stdout.write(require('bcryptjs').hashSync(process.argv[1], 4))", password],
        text=True,
    )
    accounts = [dict(id=name, username=name, email=name + "@example.test", passwordHash=hashed,
                     role="admin" if name == "reviewer" else "user", createdAt="2026-01-02",
                     lastLogin="2026-01-02") for name in ["author", "reviewer"]]
    accounts[0].update(vehiclePublic=False, vehicle=dict(generation="mk4", model="FixturePrivateModel", year=2002))
    db.set("users", json.dumps(accounts))
    db.incr("users:version")
    errors = []
    with sync_playwright() as engine:
        browser = engine.chromium.launch()

        def visit(account=None):
            context = browser.new_context(viewport={"width": 390, "height": 844}, base_url=HOST)
            context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(HOST + "/")
                          else route.abort())
            page = context.new_page()
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.set_default_timeout(7000)
            if account:
                result = page.request.post(HOST + "/api/auth", headers={"origin": HOST}, data={
                    "action": "login", "email": account + "@example.test", "password": password,
                })
                assert result.status == 200, ("login", result.status)
            return page

        visitor = visit()
        for path in ["/", "/es-mx", "/guides", "/generation/mk4", "/systems/engine?gen=mk4", "/library"]:
            response = visitor.goto(path)
            assert response.status == 200, path
            assert visitor.locator('link[rel="canonical"]').count() == 1, path
            assert visitor.evaluate("document.documentElement.scrollWidth <= innerWidth"), path
        expect(visitor.get_by_role("heading", name="Fixture manual 0", exact=True)).to_be_visible()
        visitor.get_by_role("button", name="Next", exact=True).click()
        expect(visitor.get_by_text("2 / 5", exact=True)).to_be_visible()
        visitor.get_by_label("Search manuals").fill("mk4 fixture")
        expect(visitor.get_by_text("55 manuals", exact=True)).to_be_visible()
        visitor.goto("/search?q=P0301&gen=mk4&type=pdf")
        visitor.get_by_role("link", name="Fixture manual 107").click()
        expect(visitor).to_have_url(HOST + "/manuals/sample-107/fixture-manual-107")
        visitor.goto("/es-mx/buscar?q=P0301&gen=mk4&type=pdf")
        expect(visitor.get_by_text("Fixture manual 107", exact=True)).to_be_visible()
        visitor.goto("/search?q=P0301&gen=mk1")
        expect(visitor.get_by_text("No matches found", exact=True)).to_be_visible()
        print("Mobile route, library, lookup and locale checks passed", flush=True)

        author = visit("author")
        author.goto("/my-vw")
        assert "FixturePrivateModel" in author.request.get(HOST + "/api/user/vehicle").text()
        for url in ["/users/author", "/es-mx/usuarios/author"]:
            assert visitor.goto(url).status == 200
            assert "FixturePrivateModel" not in visitor.content()
        author.goto("/submit-guide")
        author.locator("#guide-title").fill("Fixtureword private contribution")
        author.locator("#guide-generation").select_option("mk4")
        author.locator("#guide-system").select_option("engine")
        author.get_by_text("Use repair story template").click()
        expect(author.locator("#guide-content")).to_have_value(re.compile("Symptoms and codes"))
        content = "Only a local editorial test fixture with no repair procedure. " * 5
        author.locator("#guide-content").fill(content)
        author.get_by_text("Preview guide", exact=True).click()
        expect(author.locator("article")).to_contain_text("local editorial")
        author.get_by_text("Save private draft", exact=True).click()
        expect(author.get_by_text("Private draft saved.", exact=False)).to_be_visible()
        author.reload()
        author.get_by_text("Resume", exact=True).click()
        expect(author.locator("#guide-content")).to_have_value(content.strip())
        author.get_by_label("Choose your basis for publication").select_option("original")
        for checkbox in author.locator('main form input[type="checkbox"]').all():
            checkbox.check()
        author.get_by_role("button", name="Submit Guide", exact=True).click()
        expect(author.get_by_text("Guide submitted for review.", exact=False)).to_be_visible()
        assert "Fixtureword" not in visitor.request.get(HOST + "/api/guides").text()
        reviewer = visit("reviewer")
        assert "FixturePrivateModel" not in reviewer.request.get(HOST + "/api/user/vehicle").text()
        report = reviewer.request.get(HOST + "/api/admin?report=pdf-bandwidth").json()
        assert report["records"] == report["files"] == 120 and report["inlineRecords"] == 3
        assert report["fileBytes"] > 0 and report["textBytes"] > 0
        print("Fixture storage", report, flush=True)
        reviewer.goto("/admin")
        reviewer.get_by_label("Record evidence for approval", exact=False).fill("Fixture decision only")
        for checkbox in reviewer.get_by_role("group", name="Checks required to publish").get_by_role("checkbox").all():
            checkbox.check()
        reviewer.get_by_role("button", name="Approve and publish").click()
        expect(reviewer.get_by_text("No guides are waiting", exact=False)).to_be_visible()
        result = visitor.request.get(HOST + "/api/search?q=fixtureword&type=guide").json()["results"]
        assert len(result) == 1
        path = result[0]["url"]
        guide_id = result[0]["id"]
        thread = HOST + "/api/comments?guideId=" + guide_id
        comment = author.request.post(HOST + "/api/comments", headers={"origin": HOST}, data={
            "guideId": guide_id, "content": "Local fixture comment",
        }).json()["comment"]
        comments = reviewer.request.get(thread).json()["comments"]
        assert len(comments) == 1 and comments[0]["canReport"] and "authorId" not in comments[0]
        assert not author.request.get(thread).json()["comments"][0]["canReport"]
        reported = reviewer.request.post(HOST + "/api/comments", headers={"origin": HOST}, data={
            "action": "report", "commentId": comment["id"],
        })
        assert reported.status == 200
        assert "reported" not in visitor.request.get(thread).json()["comments"][0]
        assert path in visitor.request.get(HOST + "/sitemap.xml").text()
        visitor.goto(path)
        expect(visitor.get_by_text("Report a correction or request removal")).to_be_visible()
        assert "Fixture decision only" not in visitor.content()
        visitor.get_by_text("Report a correction or request removal").click()
        expect(visitor.locator("#feedback-category")).to_have_value("content")
        visitor.locator("#feedback-message").fill("Fixture correction request")
        visitor.locator('main form button[type="submit"]').click()
        expect(visitor.get_by_text("Thank You!")).to_be_visible()
        queue = reviewer.request.get(HOST + "/api/admin").json()["moderation"]
        assert any(item["message"].startswith(path + "\n") for item in queue["feedback"])
        assert [item["id"] for item in queue["comments"]] == [comment["id"]]
        reviewer.get_by_role("button", name="Guides (1)", exact=True).click()
        reviewer.get_by_label("Reason for the author").fill("Fixture withdrawal")
        reviewer.get_by_role("button", name="Take down", exact=True).click()
        expect(reviewer.get_by_role("button", name="Take down", exact=True)).to_have_count(0)
        assert path not in visitor.request.get(HOST + "/sitemap.xml").text()
        assert not visitor.request.get(HOST + "/api/search?q=fixtureword&type=guide").json()["results"]
        assert visitor.request.get(HOST + path).status == 404
        assert visitor.request.get(thread).status == 404
        print("Draft, preview, resume, submit, independent review, publication, report, correction and withdrawal passed", flush=True)
        upload = author.request.post(HOST + "/api/pdfs", headers={"origin": HOST}, multipart={
            "file": {"name": "local.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.7\nfixture\n%%EOF"},
            "generation": "mk4", "system": "engine", "rights": "original", "credit": "Local fixture",
            "title": "Quarantinedfixture",
        })
        assert upload.status == 200, upload.status
        pdf = upload.json()["pdfs"][0]
        assert visitor.request.get(HOST + pdf["url"]).status == 404
        assert "Quarantinedfixture" not in visitor.request.get(HOST + "/api/pdfs").text()
        version = db.get("pdfs:version")
        blocked = reviewer.request.post(HOST + "/api/admin", headers={"origin": HOST}, data={
            "action": "approvePdf", "pdfId": pdf["id"], "pdfRevision": pdf["uploadedAt"],
            "rightsChecked": True, "safetyChecked": True, "applicabilityChecked": True,
        })
        assert blocked.status == 409 and db.get("pdfs:version") == version
        assert not errors, errors
        print("Garage isolation, PDF quarantine and unscanned approval refusal passed", flush=True)
        browser.close()
