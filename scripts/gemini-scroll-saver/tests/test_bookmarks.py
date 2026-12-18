"""Navigate real document loads on the offline fixture, with storage retained."""

import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

here = Path(__file__).resolve().parent
script = (here.parent / "gemini-scroll-saver.user.js").read_text(encoding="utf-8")
fixture = (here / "fixtures" / "gemini.html").read_text(encoding="utf-8")
base = "https://gemini.google.com"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page()
    page.set_default_timeout(4500)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route(
        "**/*", lambda route: route.fulfill(content_type="text/html", body=fixture)
    )
    page.add_init_script(
        "window.addEventListener('DOMContentLoaded',()=>{" + script + "\n})"
    )
    toggle = page.locator(".toggle")

    def add(name, y):
        page.wait_for_timeout(250)
        page.evaluate("y=>feed.scrollTo({top:y,behavior:'instant'})", y)
        toggle.click()
        page.locator("form input").fill(name)
        page.locator("form button").click()
        expect(toggle).to_have_attribute("data-state", "done")
        toggle.click()

    page.goto(base + "/u/2/app/alpha")
    add("Chương một", 1300)
    add("Chương hai", 2600)
    page.evaluate("""()=>{
      const data=get("gemini_scroll_bookmarks");
      delete data.alpha.items[0].prefix;
      localStorage.setItem("gemini_scroll_bookmarks",JSON.stringify(data));
      swap("/u/2/app/beta");
      document.getElementById("gemini-scroll-saver").remove();
    }""")
    expect(toggle).to_be_visible()
    expect(toggle).to_have_attribute("data-state", "")
    add("Ví dụ B", 500)
    toggle.click()
    expect(page.locator(".jump")).to_have_count(3)
    page.get_by_role("button", name="Chat này").click()
    expect(page.locator(".jump")).to_have_count(1)
    page.get_by_role("button", name="Tất cả").click()
    expect(page.locator(".jump")).to_have_count(3)
    print("PASS All chats, current filter, legacy marks and remounted control")
    page.get_by_label("Đến Chương một").click()
    page.wait_for_url(base + "/u/2/app/alpha")
    expect(toggle).to_have_attribute("data-state", "done")
    assert page.evaluate("feed.scrollTop") == 1300
    assert page.evaluate("sessionStorage.getItem('gemini_scroll_pending_jump')") is None
    expect(toggle).to_have_attribute("data-state", "")
    print(
        "PASS Cross-chat jump with account path, one-shot navigation and temporary tick"
    )
    toggle.click()
    page.get_by_label("Xóa Ví dụ B").click()
    assert list(page.evaluate("get('gemini_scroll_bookmarks')")) == ["alpha"]
    expect(page.locator(".jump")).to_have_count(2)
    page.get_by_label("Đến Chương hai").click()
    expect(toggle).to_have_attribute("data-state", "done")
    assert page.evaluate("feed.scrollTop") == 2600
    page.goto(base + "/u/2/app")
    toggle.click()
    expect(page.locator("form")).to_be_hidden()
    page.get_by_label("Đến Chương hai").click()
    page.wait_for_url(base + "/u/2/app/alpha")
    expect(toggle).to_have_attribute("data-state", "done")
    assert page.evaluate("feed.scrollTop") == 2600
    print("PASS Delete only the selected chat's mark, same-page jump and landing page")
    page.evaluate("feed.scrollTo=()=>{}")
    toggle.click()
    page.get_by_label("Đến Chương một").click()
    expect(toggle).to_have_attribute("data-state", "waiting")
    expect(toggle).to_have_attribute("data-state", "error")
    assert page.evaluate("feed.scrollTop") == 2600
    assert not errors, errors
    print("PASS Blocked scroll does not report success")
    # Real text anchors must survive a delayed insertion above the saved paragraph.
    page.unroute("**/*")
    anchored_fixture = fixture.replace("else mount()", """else {
      mount();
      if(location.pathname.endsWith('/anchor')) {
        feed.style.overflowAnchor="none";
        const msg=feed.querySelector('message-content');
        msg.innerHTML='<div id="spacer" style="height:1000px"></div><p style="margin:0;height:180px">Unique saved paragraph</p>';
        window.expandAnchor = () => { document.getElementById('spacer').style.height='1700px'; };
        if (sessionStorage.getItem('hide-anchor')) msg.querySelector('p').textContent = 'Placeholder paragraph';
        window.showAnchor = () => {
          msg.querySelector('p').textContent = 'Unique saved paragraph';
          expandAnchor();
        };
      }
    }""")
    page.route("**/*", lambda route: route.fulfill(content_type="text/html", body=anchored_fixture))
    page.goto(base + "/u/2/app/anchor")
    add("Anchor", 1050)
    assert page.evaluate("get('gemini_scroll_bookmarks').anchor.items[0].anchor.text") == "Unique saved paragraph"
    page.goto(base + "/u/2/app/beta")
    toggle.click()
    page.get_by_label("Đến Anchor").click()
    page.wait_for_url(base + "/u/2/app/anchor")
    expect(toggle).to_have_attribute("data-state", "done", timeout=8000)
    assert abs(page.evaluate("feed.scrollTop") - 1050) <= 1
    page.evaluate("expandAnchor()")
    page.wait_for_function("Math.abs(feed.scrollTop - 1750) <= 1")
    assert not errors, errors
    print("PASS Cross-chat text anchor survives delayed layout shift")
    page.evaluate("sessionStorage.setItem('hide-anchor','1')")
    page.goto(base + "/u/2/app/beta")
    toggle.click()
    page.get_by_label("Đến Anchor").click()
    page.wait_for_url(base + "/u/2/app/anchor")
    expect(toggle).to_have_attribute("data-state", "approx")
    page.wait_for_function("Math.abs(feed.scrollTop - 1050) <= 1")
    assert page.evaluate("get('gemini_scroll_bookmarks').anchor.items[0].anchor.text") == "Unique saved paragraph"
    page.evaluate("showAnchor()")
    page.wait_for_function("Math.abs(feed.scrollTop - 1750) <= 1")
    expect(toggle).to_have_attribute("data-state", "done")
    assert not errors, errors
    print("PASS Missing anchor stops showing a spinner; late anchor restores exactly")
    browser.close()
