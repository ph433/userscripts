"""Run a disposable local server, then check the interactive installation page."""

import shutil
import subprocess
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

PROJECT = Path(__file__).resolve().parents[1]
DIST = PROJECT.parents[1] / "dist" / PROJECT.name
SCRIPT = PROJECT / f"{PROJECT.name}.user.js"


def check_page(url):
    try:
        urlopen(url + "/.git/config", timeout=5)
    except HTTPError as exc:
        assert exc.code == 404
    else:
        raise AssertionError("Unexpected access outside the demo")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        context = browser.new_context(permissions=["clipboard-read", "clipboard-write"])
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(5000)
        page.goto(url)
        for width, height in [(375, 820), (1380, 885)]:
            page.set_viewport_size({"width": width, "height": height})
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        frame = page.frames[-1]
        feed = frame.locator("infinite-scroller")
        feed.hover()
        page.mouse.wheel(0, 420)
        frame.get_by_text("Đã lưu · Thử tải lại").wait_for()
        top = feed.evaluate("el=>el.scrollTop")
        assert top > 100
        frame.locator("#bien").click()
        assert feed.evaluate("el=>el.scrollTop") == 0
        frame.locator("#vutru").click()
        frame.get_by_text("Đã khôi phục vị trí").wait_for()
        assert feed.evaluate("el=>el.scrollTop") == top
        with page.expect_event("framenavigated", predicate=lambda f: f == frame):
            frame.locator("#reload").click()
        frame.get_by_text("Đã khôi phục vị trí").wait_for()
        assert feed.evaluate("el=>el.scrollTop") == top
        page.locator("[data-copy]").first.click()
        page.get_by_text("Đã sao chép mã.", exact=False).first.wait_for()
        expected = SCRIPT.read_text(encoding="utf-8")
        assert page.evaluate("navigator.clipboard.readText()") == expected
        page.locator("#view").click()
        assert page.locator("pre").text_content() == expected
        page.keyboard.press("Escape")
        links = page.locator("a[download]").all()
        assert len(links) == 2
        for link in links:
            with page.expect_download() as event:
                link.click()
            download = event.value
            assert (
                download.path().read_bytes()
                == (DIST / download.suggested_filename).read_bytes()
            )
        assert not errors, errors
        browser.close()
        print("PASS demo, reload, clipboard, downloads and responsive layout")


with subprocess.Popen(
    [sys.executable, str(PROJECT / "demo" / "serve.py"), "--port", "0"],
    stdout=subprocess.PIPE,
    text=True,
    encoding="utf-8",
) as server:
    try:
        for line in server.stdout:
            if line.startswith("http://"):
                check_page(line.strip())
                break
        else:
            raise RuntimeError("Demo did not start")
    finally:
        server.terminate()
