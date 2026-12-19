"""Browser tests with mocked GM storage and an offline Gemini SPA."""

import json
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
script = (HERE.parent / "gemini-scroll-saver.user.js").read_text(encoding="utf-8")
html = (HERE / "fixtures" / "gemini.html").read_text(encoding="utf-8")
P = "gemini_scroll_data"
B = "gemini_scroll_bookmarks"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page()
    page.set_default_timeout(3500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda r: r.fulfill(content_type="text/html", body=html))
    ev = page.evaluate
    wait = page.wait_for_timeout

    def boot(path=None):
        if path:
            page.goto("https://gemini.google.com" + path)
        else:
            page.reload()
        page.add_script_tag(content=script)
        wait(180)

    def read(k=P):
        return ev('get("' + k + '")')

    def point(y):
        return {"scrollTop": y, "scrollRatio": y / 4000, "updatedAt": ev("Date.now()")}

    def seed(obj):
        ev('(obj)=>localStorage.setItem("gemini_scroll_data",JSON.stringify(obj))', obj)

    def at(y):
        actual = ev("feed.scrollTop")
        assert abs(actual - y) < 2, (actual, y, errors)

    def move(y):
        ev(
            """y=>{feed.dispatchEvent(new WheelEvent('wheel',{deltaY:10,bubbles:true}));feed.scrollTo({top:y,behavior:'instant'})}""",
            y,
        )
        wait(50)

    def ok(s):
        assert not errors, errors
        print("PASS", s, flush=True)

    boot("/app")
    assert ev("document.querySelector('#gemini-scroll-saver').hidden")
    wait(520)
    assert not read()
    ok("No chat ID, no storage")
    ev("swap('/u/1/app/a_1-x?x=1')")
    wait(200)
    page.mouse.move(300, 220)
    page.mouse.wheel(0, -1500)
    wait(250)
    at(2500)
    assert not read()
    wait(400)
    assert read()["a_1-x"]["scrollRatio"] == 0.625
    ok("Account URL, real wheel, 500 ms debounce, sidebar ignored")
    boot()
    at(2500)
    for i in range(3):
        ev("bottomNow()")
        wait(310)
        at(2500)
    assert ev("writes") == 0
    ok("Reload, repeated automatic jumps, no feedback writes")
    move(1200)
    wait(650)
    at(1200)
    assert read()["a_1-x"]["scrollTop"] == 1200
    ok("Manual interruption during restore")
    move(1540)
    ev("swap('/app/b')")
    wait(180)
    assert read()["a_1-x"]["scrollTop"] == 1540
    move(3000)
    ev("history.back()")
    wait(380)
    at(1540)
    assert read()["b"]["scrollTop"] == 3000
    ev("swap('/app/b','replaceState')")
    wait(260)
    at(3000)
    ok("SPA pushState, popstate, replaceState and early flush")
    ev("mount('div')")
    wait(250)
    at(3000)
    ok("Container replacement, ancestor detection")
    move(1100)
    boot()
    at(1100)
    ok("F5 before debounce")
    ev("feed.style.height='800px'")
    wait(300)
    at(990)
    ok("Ratio after resize")
    editor = page.locator(".ql-editor")
    editor.fill("Câu hỏi")
    editor.press("Shift+Enter")
    assert "b" in read()
    editor.press("Enter")
    ev("bottomNow()")
    wait(650)
    at(3600)
    assert "b" not in read() and "a_1-x" in read()
    ok("Shift+Enter retained, Enter cleared only active chat")
    move(950)
    wait(550)
    page.get_by_label("Dấu trang", exact=True).click()
    page.locator("form input").fill("Ví dụ 1")
    page.locator("form button").click()
    page.locator(".toggle").click()
    move(1880)
    page.locator(".toggle").click()
    page.locator("form button").click()
    assert len(read(B)["b"]["items"]) == 2
    page.get_by_label("Đến Ví dụ 1").click()
    wait(250)
    at(950)
    page.locator("button span").filter(has_text="Gửi").click()
    wait(1700)
    at(3600)
    assert "b" not in read() and len(read(B)["b"]["items"]) == 2
    page.locator(".toggle").click()
    page.get_by_label("Xóa Ví dụ 1").click()
    assert len(read(B)["b"]["items"]) == 1
    ok("Multiple marks, jump, click Send, persistent marks and deletion")
    seed({"delay": point(2700)})
    boot("/app/delay")
    wait(850)
    at(2700)
    ok("Delayed render")
    seed({"lazy": point(3450)})
    ev("""()=>{history.pushState({},'', '/app/lazy');mount('div',1100);
        feed.addEventListener('scroll',()=>{if(feed.scrollTop===0)feed.firstChild.style.height='4400px'})}""")
    wait(720)
    at(3450)
    ok("Top-triggered lazy loading")
    base = point(100)
    data = {
        str(i): dict(base, updatedAt=base["updatedAt"] - i * 1000) for i in range(205)
    }
    data["expired"] = dict(point(5), updatedAt=1000)
    data["broken"] = None
    seed(data)
    boot("/app/benchmark")
    assert (
        len(read()) == 200
        and "expired" not in read()
        and "broken" not in read()
        and "199" in read()
        and "200" not in read()
    )
    ok("Storage cleanup and 200-entry limit")
    count = ev("writes")
    ev(
        """async()=>{for(let i=0;i<65;i++){feed.dispatchEvent(new WheelEvent('wheel',{deltaY:1,bubbles:true}));feed.scrollTo({top:50*i,behavior:'instant'});await new Promise(requestAnimationFrame)}}"""
    )
    wait(620)
    assert ev("writes") == count + 1 and read()["benchmark"]["scrollTop"] == 3200
    ok("65 animation frames, one storage write")
    seed({"reuse": point(2075)})
    ev("""()=>{history.pushState({},'', '/app/reuse');setTimeout(()=>{
        feed.replaceChildren(document.createElement('message-content'));bottomNow()
    },1750)}""")
    wait(2150)
    at(2075)
    ok("Slow SPA transition reusing a visible scroll container")
    seed({"short": point(3400)})
    ev("history.pushState({},'', '/app/short');mount('div',1400)")
    wait(6000)
    at(850)
    ok("Bounded wait and ratio fallback for shortened history")
    # Isolated execution world: the app cannot see the userscript's history wrapper.

    isolated = browser.new_page()
    isolated.route("**/*", lambda r: r.fulfill(content_type="text/html", body=html))
    isolated.goto("https://gemini.google.com/app/one")
    cdp = isolated.context.new_cdp_session(isolated)
    frame_id = cdp.send("Page.getFrameTree")["frameTree"]["frame"]["id"]
    ctx = cdp.send(
        "Page.createIsolatedWorld", {"frameId": frame_id, "worldName": "extension-test"}
    )["executionContextId"]
    init = """
      window.GM_getValue=k=>JSON.parse(localStorage.getItem(k)||'{}');
      window.GM_setValue=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
      window.GM_deleteValue=k=>localStorage.removeItem(k);
      window.GM_listValues=()=>Object.keys(localStorage);
    """
    result = cdp.send(
        "Runtime.evaluate", {"contextId": ctx, "expression": init + script}
    )
    assert "exceptionDetails" not in result, result
    isolated.wait_for_timeout(300)
    isolated.mouse.move(300, 200)
    isolated.mouse.wheel(0, -2000)
    isolated.wait_for_timeout(190)
    isolated.evaluate("swap('/app/two')")
    isolated.wait_for_timeout(230)
    isolated.evaluate("swap('/app/one')")
    isolated.wait_for_timeout(450)
    assert isolated.evaluate("feed.scrollTop") == 2000
    ok("Isolated world and navigation initiated by the page")

    def open_chat(name, path):
        page.locator(".toggle").click()
        with page.expect_navigation():
            page.get_by_label("Mở chat chứa dấu " + name, exact=True).click()
        assert page.url == "https://gemini.google.com" + path
        assert ev("sessionStorage.getItem('gemini_scroll_open_only')") == path.split("/")[-1]
        assert not ev("sessionStorage.getItem('gemini_scroll_pending_jump')")

    def check_arrival():
        # Synchronize with the scroller binding and catch even transient moves.
        y = ev("feed.scrollTop")
        ev("""() => {
            const listen = Element.prototype.addEventListener;
            const scroll = Element.prototype.scrollTo;
            window.moves = [];
            Element.prototype.addEventListener = function (type, ...args) {
                if (this.id === 'feed' && type === 'scroll') window.bound = this;
                return listen.call(this, type, ...args);
            };
            Element.prototype.scrollTo = function (...args) {
                if (this.id === 'feed') moves.push(args[0].top);
                return scroll.apply(this, args);
            };
        }""")
        page.add_script_tag(content=script)
        page.wait_for_function("window.bound === feed")
        at(y)
        assert ev("moves") == []
        assert not ev("sessionStorage.getItem('gemini_scroll_open_only')")
        assert not page.locator(".toggle").get_attribute("data-state")
        assert not page.locator("section").is_visible()

    def choose_here(name):
        page.locator(".toggle").click()
        page.get_by_label("Đến " + name, exact=True).click()

    # The destination has both an automatic position and a bookmark.
    # Selecting it in another chat must not start either kind of scroll.

    boot("/app/anchor")
    ev("""() => {
        feed.style.overflowAnchor = 'none';
        feed.firstChild.innerHTML = '<div style="height:1200px"></div><p style="height:600px;margin:0">unique paragraph</p>';
        feed.scrollTo({top:1325, behavior:'instant'});
    }""")
    page.locator(".toggle").click()
    page.locator("form input").fill("Cross chat")
    page.locator("form button").click()
    assert read(B)["anchor"]["items"][0]["anchor"]["offset"] == -125
    boot("/app/other")
    seed({"anchor": point(631)})
    open_chat("Cross chat", "/app/anchor")
    check_arrival()
    ev("mount('div'); moves.length = 0")
    page.wait_for_function("window.bound === feed")
    at(4000)
    assert ev("moves") == []
    assert read()["anchor"]["scrollTop"] == 631
    ok("Opening a different chat skips the bookmark and last position across remounts")
    choose_here("Cross chat")
    page.wait_for_function("feed.scrollTop === 0 && document.querySelector('#gemini-scroll-saver')?.shadowRoot.querySelector('.toggle').dataset.state === 'waiting'")
    assert read()["anchor"]["scrollTop"] == 631
    ev("""() => {
        feed.style.overflowAnchor = 'none';
        feed.firstChild.innerHTML = '<div style="height:1900px"></div><p style="height:600px;margin:0">unique paragraph</p>';
    }""")
    page.wait_for_function("feed.scrollTop === 2025")
    page.locator(".toggle[data-state=done]").wait_for()
    ev("feed.firstChild.firstChild.style.height='2400px'; bottomNow()")
    page.wait_for_function("feed.scrollTop === 2525")
    move(777)
    ev("feed.firstChild.firstChild.style.height='2600px'")
    ev("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    at(777)
    ok("Explicit destination click, partial history, late reflow, manual interruption")
    # All available history is already mounted. There is no next mutation at the top.
    boot("/app/away")
    seed({"anchor": point(902)})
    open_chat("Cross chat", "/app/anchor")
    ev("""() => {
        feed.style.overflowAnchor = 'none';
        feed.firstChild.innerHTML = '<p>Edited text at the oldest turn</p>';
        feed.scrollTo({top:0,behavior:'instant'});
        window.visits = [];
        feed.addEventListener('scroll', () => visits.push(feed.scrollTop));
    }""")
    check_arrival()
    choose_here("Cross chat")
    page.locator(".toggle[data-state=estimate]").wait_for()
    at(1325)
    assert read()["anchor"]["scrollTop"] == 902
    assert ev("visits.includes(0)")
    ev("""() => {
        feed.firstChild.innerHTML = '<div style="height:2100px"></div><p style="height:600px;margin:0">unique paragraph</p>';
    }""")
    page.locator(".toggle[data-state=done]").wait_for()
    at(2225)
    assert read()["anchor"]["scrollTop"] == 2225
    ok("Already at oldest turn: provisional jump, then exact anchor without a second click")
    # Two real top crossings. The platform only accepts a request if we scroll
    # out of its trigger area first, and reuses its DOM node between pages.
    boot("/app/away")
    seed({"anchor": point(502)})
    open_chat("Cross chat", "/app/anchor")
    ev("""() => {
        feed.style.overflowAnchor = 'none';
        feed.firstChild.textContent = 'Latest batch';
        feed.scrollTo({top:0, behavior:'instant'});
        let armed = false;
        window.loads = 0;
        window.leftDuringLoad = false;
        feed.addEventListener('scroll', () => {
            if (feed.querySelector('mat-spinner') || feed.getAttribute('aria-busy') === 'true') {
                if (feed.scrollTop > 0) leftDuringLoad = true;
                return;
            }
            if (feed.scrollTop >= feed.clientHeight / 2) armed = true;
            if (!armed || feed.scrollTop !== 0) return;
            armed = false;
            if (++loads === 1) {
                const spinner = document.createElement('mat-spinner');
                spinner.style.cssText = 'display:block;position:absolute;width:16px;height:16px';
                feed.prepend(spinner);
            } else feed.setAttribute('aria-busy','true');
        });
    }""")
    check_arrival()
    assert ev("loads") == 0
    choose_here("Cross chat")
    page.wait_for_function("loads === 1 && feed.querySelector('mat-spinner')")
    page.locator('.toggle[title*="Đang tải tin nhắn"]').wait_for()
    at(0)
    assert read()["anchor"]["scrollTop"] == 502
    ev("""() => {
        feed.querySelector('message-content').textContent = 'Middle batch';
        feed.querySelector('mat-spinner').remove();
    }""")
    page.wait_for_function("loads === 2 && feed.getAttribute('aria-busy') === 'true'")
    page.locator('.toggle[title*="Đang tải tin nhắn"]').wait_for()
    ev("""() => {
        feed.firstChild.innerHTML = '<div style="height:1700px"></div><p style="height:600px;margin:0">unique paragraph</p>';
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }""")
    at(0)
    assert not ev("leftDuringLoad")
    assert read()["anchor"]["scrollTop"] == 502
    ev("feed.removeAttribute('aria-busy')")
    page.locator(".toggle[data-state=done]").wait_for()
    at(1825)
    assert ev("loads") == 2
    assert read()["anchor"]["scrollTop"] == 1825
    ok("Only the local click loads older batches and waits for spinner and busy states")
    # Legacy mark: Gemini snaps back to bottom before the lazy loader is ready.
    old = dict(point(3100), name="Legacy", range=4000, width=ev("feed.clientWidth"), height=400)
    ev("p => GM_setValue('gemini_scroll_bookmarks', {legacy:{items:[p],updatedAt:p.updatedAt}})", old)
    open_chat("Legacy", "/app/legacy")
    ev("""() => {
        mount('div', 1400);
        window.hits = 0;
        feed.addEventListener('scroll', () => {
            if (feed.scrollTop !== 0) return;
            if (++hits === 1) bottomNow();
            else if (hits === 2) feed.firstChild.style.height = '4400px';
        });
    }""")
    check_arrival()
    assert ev("hits") == 0
    choose_here("Legacy")
    page.wait_for_function("hits >= 2 && feed.scrollTop === 3100")
    page.locator(".toggle[data-state=done]").wait_for()
    first = ev("feed.scrollTop")
    move(600)
    page.locator(".toggle").click()
    page.get_by_label("Đến Legacy", exact=True).click()
    page.locator(".toggle[data-state=done]").wait_for()
    at(first)
    ok("Legacy bookmarks scroll only after an explicit local selection")
    ev("""() => {
        sessionStorage.setItem('gemini_scroll_open_only', 'legacy');
        swap('/app/middle');
        swap('/app/legacy');
        moves.length = 0;
    }""")
    page.wait_for_function("window.bound === feed")
    at(4000)
    assert ev("moves") == []
    assert not ev("sessionStorage.getItem('gemini_scroll_open_only')")
    boot()
    at(first)
    ok("Skip survives an intermediate SPA route, but a normal reload restores reading")
    # With no scroll range, a click must not leave a pending jump for later.
    boot("/u/2/app/away")
    ev("""p => {
        const marks = get('gemini_scroll_bookmarks');
        marks.legacy.items.push({...p, name:'Other bookmark'});
        GM_setValue('gemini_scroll_bookmarks', marks);
    }""", point(1340))
    open_chat("Other bookmark", "/u/2/app/legacy")
    ev("mount('div', 240)")
    page.add_script_tag(content=script)
    choose_here("Legacy")
    assert "chưa có vùng cuộn" in page.locator("section p").inner_text()
    assert not page.locator(".toggle").get_attribute("data-state")
    ev("feed.firstChild.style.height='4400px'")
    ev("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    at(0)
    page.get_by_label("Đến Legacy", exact=True).click()
    page.locator(".toggle[data-state=done]").wait_for()
    at(3100)
    ok("Preserve account path, ignore unscrollable click and allow a different local bookmark")
    # Even a one-pixel reduction in document height used to block legacy marks.
    for height, expected in [(4399, 3100), (1400, 775)]:
        boot("/app/away")
        seed({"legacy": point(451)})
        open_chat("Legacy", "/app/legacy")
        ev("""h => {
            mount('div', h);
            feed.firstChild.textContent = 'Oldest available message';
            window.visits = [];
            feed.addEventListener('scroll', () => visits.push(feed.scrollTop));
        }""", height)
        check_arrival()
        choose_here("Legacy")
        page.locator(".toggle[data-state=estimate]").wait_for()
        at(expected)
        assert ev("visits.includes(0)")
        assert read()["legacy"]["scrollTop"] == 451
        ev("feed.firstChild.classList.add('unrelated-change')")
        ev("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        at(expected)
        assert ev("visits.filter(y => y === 0).length") == 1
    ok("Shorter history uses reachable pixels or ratio without looping at top")
    move(320)
    ev("feed.firstChild.style.height='4400px'")
    ev("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    at(320)
    ok("Manual input releases approximate bookmark before late content")
    page.locator(".toggle[data-state=error]").wait_for()
    assert "Hãy tự cuộn lên" in page.locator(".notice").inner_text()
    page.locator(".toggle").click()
    assert not page.locator(".notice").count()
    # An explicit end of history cancels immediately. No subsequent data can
    # resurrect the old jump, even when the requested coordinates become valid.
    ev("feed.firstChild.style.height='1400px'; feed.dataset.hasMore='false'")
    page.get_by_label("Đến Legacy", exact=True).click()
    page.locator(".toggle[data-state=error]").wait_for()
    assert "Không tìm thấy" in page.locator(".notice").inner_text()
    ev("feed.firstChild.style.height='4400px'; delete feed.dataset.hasMore")
    ev("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    at(320)
    ok("Visible manual-scroll notice on interruption or explicit end of history")

    # Simulate the userscript manager's storage across unrelated origins.
    web = browser.new_page()
    web.set_default_timeout(4000)
    web.on("pageerror", lambda e: errors.append(str(e)))
    pages = "scroll_page_bookmarks"
    article = "https://reader.example/book?p=3#reading"
    nested = "http://pane.example/chapter"
    chat_url = "https://gemini.google.com/app/webtest"
    db = {P: {"webtest": point(610)}, B: {"webtest": {
        "updatedAt": old["updatedAt"], "items": [dict(old, name="Gemini mark")]}}}

    def save_db(msg):
        if msg.text.startswith("TEST-DB:"):
            db.clear()
            db.update(json.loads(msg.text[8:]))

    web.on("console", save_db)
    body = """<!doctype html><meta charset="utf-8"><title>Reader</title>
        <style>*{margin:0}#above{height:900px}p{height:400px}#rest{height:2200px}</style>
        <main><div id="above"></div><p id="target">Chapter three</p><div id="rest"></div></main>"""
    web.route("**/*", lambda route: route.fulfill(content_type="text/html",
        body=html if route.request.url.startswith("https://gemini.google.com/") else body))
    w = web.evaluate
    toggle = web.locator(".toggle")
    def install():
        w("""data => {
          if (!window.mount) {
            const attach = Element.prototype.attachShadow;
            Element.prototype.attachShadow = function () {return attach.call(this,{mode:'open'})};
          }
          const sync = () => console.log('TEST-DB:' + JSON.stringify(data));
          window.GM_getValue = (k, d) => structuredClone(data[k] ?? d);
          window.GM_setValue = (k, v) => {data[k] = structuredClone(v); sync()};
          window.GM_deleteValue = k => {delete data[k]; sync()};
        }""", db)
        web.add_script_tag(content=script)

    def save_web(name):
        toggle.click()
        web.locator("form input").fill(name)
        web.locator("form button").click()
        web.locator(".local .action[data-state=ready]").first.wait_for()
        toggle.click()

    web.goto(article)
    install()
    w("window.scrollTo(0,1018)")
    save_web("Chapter")
    assert db[pages][article]["items"][0]["anchor"]["offset"] == -118
    assert list(db[P]) == ["webtest"]
    w("window.scrollTo(0,0)")
    toggle.click()
    assert "Trang này" in web.locator(".group.local").inner_text()
    assert "Chat khác" in web.locator(".group:not(.local)").inner_text()
    web.get_by_label("Trang này", exact=True).click()
    assert web.locator(".jump").count() == 1
    web.locator("form input").fill("Keep editing")
    w("document.querySelector('main').setAttribute('aria-busy','true')")
    web.locator(".action[data-state=loading]").wait_for()
    w("document.querySelector('main').removeAttribute('aria-busy'); target.textContent='Partial'")
    web.locator(".action[data-state=missing]").wait_for()
    web.get_by_label("Đến Chapter", exact=True).click()
    assert w("scrollY") == 0
    w("above.style.height='1200px'; target.textContent='Chapter three'")
    web.locator(".action[data-state=ready]").wait_for()
    assert web.locator("form input").input_value() == "Keep editing"
    web.get_by_label("Đến Chapter", exact=True).click()
    web.wait_for_function("scrollY === 1318")
    ok("Web page anchor, live readiness, filter, retained input and offset after reflow")

    w("history.pushState({}, '', '/book?p=4#reading')")
    toggle.click()
    assert not web.locator(".group.local").count()
    assert "Mở trang" in web.get_by_label("Mở trang chứa dấu Chapter", exact=True).inner_text()
    toggle.click()
    w("history.replaceState({}, '', '/book?p=3#other')")
    toggle.click()
    assert not web.locator(".group.local").count()
    ok("Distinct URL queries and fragments never act as the current page")
    web.goto(nested)
    w("document.querySelector('main').style.cssText='height:360px;overflow:auto'")
    install()
    w("document.querySelector('main').scrollTop=990")
    save_web("Nested")
    w("document.querySelector('main').scrollTop=0")
    toggle.click()
    web.get_by_label("Đến Nested", exact=True).click()
    web.wait_for_function("document.querySelector('main').scrollTop === 990")
    assert w("scrollY") == 0
    toggle.click()
    with web.expect_navigation():
        web.get_by_label("Mở trang chứa dấu Chapter", exact=True).click()
    assert web.url == article
    install()
    toggle.click()
    assert w("scrollY") == 0
    web.get_by_label("Đến Chapter", exact=True).click()
    web.wait_for_function("scrollY === 1018")
    ok("HTTP reading pane to HTTPS page: URL only, then explicit local jump")

    toggle.click()
    with web.expect_navigation():
        web.get_by_label("Mở chat chứa dấu Gemini mark", exact=True).click()
    assert web.url == chat_url
    install()
    toggle.click()
    web.locator(".local .action[data-state=ready]").wait_for()
    assert "Chat này" in web.locator(".group.local").inner_text()
    assert w("feed.scrollTop") == 4000
    assert db[P]["webtest"]["scrollTop"] == 610 and "gemini_scroll_from_web" not in db
    w("feed.setAttribute('aria-busy','true')")
    web.locator(".action[data-state=loading]").wait_for()
    w("feed.removeAttribute('aria-busy'); feed.firstChild.style.height='1400px'")
    web.locator(".action[data-state=short]").wait_for()
    w("feed.firstChild.style.height='4400px'")
    web.locator(".action[data-state=ready]").wait_for()
    web.get_by_label("Đến Gemini mark", exact=True).click()
    web.wait_for_function("feed.scrollTop === 3100")
    web.locator(".toggle[data-state=done]").wait_for()
    toggle.click()
    web.get_by_label("Xóa Nested", exact=True).click()
    assert nested not in db[pages] and article in db[pages] and "webtest" in db[B]
    ok("External URL to Gemini skips auto-restore, tracks readiness and keeps old marks")

    web.goto("https://short.example/")
    w("document.querySelector('main').replaceChildren()")
    install()
    w("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    assert not toggle.is_visible()
    w("document.querySelector('main').style.height='2600px'")
    toggle.wait_for()
    w("document.querySelector('main').style.height='120px'")
    toggle.wait_for(state="hidden")
    assert "https://short.example/" not in db[pages]
    ok("Hide on short pages and re-evaluate when the document grows or shrinks")
    browser.close()
