// ==UserScript==
// @name         Gemini Scroll Position Saver
// @namespace    https://gemini.google.com/userscripts/scroll-position-saver
// @version      1.1.7
// @updateURL    https://raw.githubusercontent.com/ph433/userscripts/main/scripts/gemini-scroll-saver/gemini-scroll-saver.user.js
// @downloadURL  https://raw.githubusercontent.com/ph433/userscripts/main/scripts/gemini-scroll-saver/gemini-scroll-saver.user.js
// @description  Tự lưu vị trí đọc và đánh dấu nhiều đoạn riêng cho từng cuộc trò chuyện Gemini.
// @match        https://gemini.google.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  const SHOW_BOOKMARKS = true;
  const POSITIONS = 'gemini_scroll_data';
  const BOOKMARKS = 'gemini_scroll_bookmarks';
  const OPEN_ONLY = 'gemini_scroll_open_only';
  const appPrefix = () => (location.pathname.match(/^\/(?:u\/\d+\/)?app(?=\/|$)/)?.[0] || '/app') + '/';
  const MAX_CHATS = 200;
  const MAX_MARKS = 20;
  const TTL = 30 * 86400000;
  const DEBOUNCE = 500;
  const HOLD = 1500;
  const LIST = 'infinite-scroller, [data-test-id="chat-history"]';
  const MESSAGE = 'user-query, model-response, message-content, .conversation-container, [data-test-id="conversation-turn"]';
  const EXCLUDE = 'aside, nav, [role="navigation"], mat-sidenav, bard-sidenav, conversations-list, rich-textarea';
  const COMPOSER = 'rich-textarea, input-area-v2, .text-input-field, [data-test-id="input-area"], .ql-editor';
  const clamp = (x, max = 1) => Math.max(0, Math.min(x, max));
  const currentId = () => location.pathname.match(/(?:^|\/)app\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1] || '';
  let id = null;
  let skipAutoRestore = false;
  let scroller = null;
  let marker, previousMarker, waitUntil;
  let pending, saveTimer, searchTimer, retryTimer, restore, ui;
  let manualUntil = 0;
  let dragging = false;
  let warned = false;

  function read(key) {
    return Object.assign(Object.create(null), GM_getValue(key, {}));
  }

  function valid(p) {
    return Number.isFinite(p?.scrollTop) && p.scrollTop >= 0 &&
      Number.isFinite(p.scrollRatio) && Number.isFinite(p.updatedAt);
  }

  function store(key, data) {
    const entries = Object.entries(data);
    if (entries.length > MAX_CHATS) {
      entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
      data = Object.fromEntries(entries.slice(0, MAX_CHATS));
    }
    try {
      if (entries.length) GM_setValue(key, { ...data });
      else GM_deleteValue(key);
      return true;
    } catch (error) {
      if (!warned) console.warn('[Gemini Scroll Saver] Không lưu được dữ liệu.', error);
      warned = true;
      return false;
    }
  }

  function cleanupOldData() {
    const cutoff = Date.now() - TTL;
    for (const key of [POSITIONS, BOOKMARKS]) {
      const data = read(key);
      let changed = Object.keys(data).length > MAX_CHATS;
      for (const [chat, value] of Object.entries(data)) {
        const keep = key === POSITIONS ? valid(value) && value.updatedAt >= cutoff :
          Array.isArray(value?.items) && value.items.length && value.items.every(valid);
        if (!keep) {
          delete data[chat];
          changed = true;
        }
      }
      if (changed) store(key, data);
    }
  }

  function measure(el) {
    const range = el.scrollHeight - el.clientHeight;
    if (range <= 0 || !el.clientHeight) return null;
    const scrollTop = clamp(el.scrollTop, range);
    return { scrollTop, scrollRatio: scrollTop / range, updatedAt: Date.now(),
      range, width: el.clientWidth, height: el.clientHeight };
  }

  // Store a fingerprint, never the message text. Prefer a paragraph inside long replies.
  const BLOCK = 'p, li, pre, h1, h2, h3, h4, blockquote, tr';
  function fingerprint(node) {
    const text = node.textContent.trim().replace(/\s+/g, ' ');
    if (!text) return '';
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return node.localName + ':' + text.length + ':' + (hash >>> 0);
  }

  function viewportTop(el) {
    return el === document.scrollingElement ? 0 : el.getBoundingClientRect().top + el.clientTop;
  }

  function candidates(el, blocks) {
    return [...el.querySelectorAll(blocks ? BLOCK : MESSAGE)].filter(node =>
      !node.closest(EXCLUDE) && (!blocks || node.closest(MESSAGE)) && node.getClientRects().length);
  }

  function captureAnchor(el) {
    const top = viewportTop(el);
    for (const blocks of [true, false]) {
      const nodes = candidates(el, blocks);
      let best, distance = Infinity;
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.bottom <= top || rect.top >= top + el.clientHeight) continue;
        const d = Math.max(0, rect.top - top);
        if (d <= distance && fingerprint(node)) {
          best = node;
          distance = d;
        }
      }
      if (!best) continue;
      const key = fingerprint(best);
      const after = nodes.slice(nodes.indexOf(best) + 1).filter(n => fingerprint(n) === key).length;
      return { blocks, key, after, offset: best.getBoundingClientRect().top - top };
    }
  }

  function locateAnchor(el, anchor) {
    let skip = anchor.after;
    for (const node of candidates(el, anchor.blocks).reverse()) {
      if (fingerprint(node) === anchor.key && !skip--) return node;
    }
  }

  function discard() {
    clearTimeout(saveTimer);
    pending = null;
  }

  function flush() {
    if (!pending) return;
    // The DOM may already show another conversation. Never re-read scrollTop here.
    const { chat, point } = pending;
    discard();
    const data = read(POSITIONS);
    data[chat] = point;
    store(POSITIONS, data);
  }

  function onScroll(event) {
    if (restore?.fromMark) {
      onHistoryScrollEnd(event);
      return scheduleSearch();
    }
    if (restore || !id || currentId() !== id || (!dragging && performance.now() > manualUntil)) return;
    const point = measure(scroller);
    if (!point) return;
    manualUntil = performance.now() + 300;
    pending = { chat: id, point };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, DEBOUNCE);
  }

  // Take the destination ID once. A transient SPA route must not consume it.
  function takeOpenOnly(chat) {
    try {
      if (sessionStorage.getItem(OPEN_ONLY) !== chat) return false;
      sessionStorage.removeItem(OPEN_ONLY);
      return true;
    } catch { return false; }
  }

  // The same visit may mount several scroll containers. Leave each one alone
  // until the user explicitly selects a bookmark in the destination chat.
  function restoreLastPosition() {
    if (!skipAutoRestore && !restore) beginRestore(read(POSITIONS)[id]);
  }

  function cancelRestore() {
    clearTimeout(retryTimer);
    if (restore?.fromMark && restore.result !== 'done') ui?.feedback();
    if (restore?.fromMark) {
      resize.disconnect();
      if (scroller) resize.observe(scroller);
    }
    restore = null;
  }

  function beginRestore(point, fromMark = false) {
    cancelRestore();
    manualUntil = 0;
    if (!valid(point)) return;
    restore = { point, fromMark, started: 0, holdUntil: 0, nudged: -1 };
    if (fromMark) ui?.feedback('waiting', 'Đang tìm vị trí…');
    if (fromMark) { stopSearch(); scheduleSearch(); }
    else tick();
  }

  // Only the history loader matters. Ignore progress bars in replies or the composer.
  const HISTORY_LOADER = 'mat-spinner, mat-progress-spinner, [role="progressbar"], ' +
    'loading-indicator, .loading-spinner, [data-test-id="loading-indicator"]';
  const NOT_FOUND = 'Không tìm thấy vị trí đã lưu. Hãy tự cuộn lên để tải thêm rồi chọn lại dấu.';

  function loadingHistory(el, first) {
    const list = first?.closest(LIST) || el;
    if ([el, list].some(n => n.matches('[aria-busy="true"], [data-loading="true"]'))) return true;
    for (const loader of el.querySelectorAll(HISTORY_LOADER)) {
      if (loader.closest(MESSAGE + ', ' + EXCLUDE + ', [hidden], [aria-hidden="true"]')) continue;
      if (first && !(loader.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (loader.getClientRects().length && getComputedStyle(loader).visibility !== 'hidden') return true;
    }
    return false;
  }

  function missBookmark() {
    cancelRestore();
    ui?.feedback('error', NOT_FOUND);
  }

  // Re-enter the loader's trigger area from outside it, including when Gemini
  // prepends messages without moving scrollTop. A one-pixel nudge may stay inside.
  function requestHistory(state, el, range, first) {
    const head = first && fingerprint(first.querySelector('user-query') || first);
    let probe = state.probe;
    if (!probe || probe.el !== el || probe.first !== first || probe.head !== head ||
        range > probe.range) {
      probe = state.probe = { el, first, head, range, phase: 'approach' };
      if (state.arrived) {
        state.arrived = false;
        state.result = 'waiting';
        ui?.feedback('waiting', 'Đang tìm vị trí…');
      }
      const approach = Math.min(range, el.clientHeight);
      if (el.scrollTop <= 0 || Math.abs(el.scrollTop - approach) > 1) {
        el.scrollTo({ top: approach, behavior: 'instant' });
        return true;
      }
    }
    if (probe.phase === 'settled') return false;
    if (el.scrollTop > 0) {
      probe.phase = 'ascending';
      el.scrollTo({ top: 0, behavior: 'instant' });
    }
    // Only the scroll event handler can finish this step. A resize or a change
    // to a CSS class can arrive before the page handles its own scroll event.
    return true;
  }

  function onHistoryScrollEnd(event) {
    const probe = restore?.probe;
    if (!probe || probe.el !== scroller || probe.phase === 'settled' || scroller.scrollTop > 0) return;
    if (event.type === 'scroll' && 'onscrollend' in event.currentTarget) return;
    probe.phase = 'settled';
    scheduleSearch();
  }

  // A jump remains anchored through late layout shifts until input, send or navigation.
  function alignBookmark(state, el) {
    const p = state.point;
    const range = el.scrollHeight - el.clientHeight;
    if (!el.clientHeight || range <= 0) return;
    const node = p.anchor && locateAnchor(el, p.anchor);
    const resized = p.width && (Math.abs(el.clientWidth - p.width) > 8 ||
      Math.abs(el.clientHeight - p.height) > 8);
    const savedHeight = (p.range || p.scrollTop) + (p.height || el.clientHeight);
    const missing = p.anchor ? !node : el.scrollHeight < savedHeight;
    const first = el.querySelector(MESSAGE);
    const loading = loadingHistory(el, first);
    if (loading && (missing || (state.probe && !state.arrived))) {
      if (!state.loading) {
        state.loading = true;
        state.arrived = false;
        state.result = 'waiting';
        ui?.feedback('waiting', 'Đang tải tin nhắn cũ…');
      }
      return;
    }
    state.loading = false;
    if (missing) {
      if (el.matches('[data-has-more="false"]') || first?.closest('[data-has-more="false"]')) {
        return missBookmark();
      }
      if (requestHistory(state, el, range, first)) return;
      // An empty placeholder has no reading position yet. Wait for real content.
      if (p.anchor && !el.textContent.trim() && !el.querySelector('img,video,canvas')) return;
    }

    // If history ends or a fingerprint changed, use the reachable coordinates
    // provisionally. Later mutations/resize/scroll can still resolve the anchor.
    const useRatio = resized || p.scrollTop > range;
    const raw = node ? el.scrollTop + node.getBoundingClientRect().top - viewportTop(el) - p.anchor.offset :
      useRatio ? range * clamp(p.scrollRatio) : p.scrollTop;
    const target = clamp(raw, range);
    // Once estimated, let the reader move freely. Only genuine new history or
    // a matching anchor should take control again.
    if (missing && state.result === 'estimate') return;
    if (Math.abs(el.scrollTop - target) > 1) {
      el.scrollTo({ top: target, behavior: 'instant' });
      return;
    }

    // A persistent busy flag must not block scrolling to already rendered text.
    const busy = loading || el.closest('[aria-busy="true"]') || node?.closest('[aria-busy="true"]') ||
      el.querySelector('infinite-scroller[aria-busy="true"], [data-test-id="chat-history"][aria-busy="true"]');
    const provisional = missing || Math.abs(raw - target) > 1 || busy;
    const result = provisional ? 'estimate' : 'done';
    if (state.result !== result) {
      state.result = result;
      state.arrived = true;
      ui?.feedback(result, provisional ? 'Vị trí tạm tính. Sẽ căn lại khi tải thêm nội dung.' :
        node ? 'Đã đến dấu trang' : 'Đã đến vị trí đã lưu');
    }
    if (!provisional) state.probe = null;
    if (!provisional && state.saved !== target) {
      state.saved = target;
      pending = { chat: id, point: measure(el) };
      flush();
    }
  }

  // Retry only for a bounded interval. Never compete with intentional scrolling.
  function tick() {
    clearTimeout(retryTimer);
    const state = restore;
    const el = scroller;
    if (!state || !el?.isConnected || currentId() !== id) return;
    if (state.fromMark) return alignBookmark(state, el);
    const now = performance.now();
    const p = state.point;
    const range = el.scrollHeight - el.clientHeight;
    if (range <= 0 || !el.clientHeight) return;
    if (!state.started) state.started = now;
    const age = now - state.started;
    const resized = p.width && (Math.abs(el.clientWidth - p.width) > 8 ||
      Math.abs(el.clientHeight - p.height) > 8);
    const missing = !resized &&
      (range + 0.5 < p.scrollTop || (p.range && range + 64 < p.range));
    const go = top => el.scrollTo({ top, behavior: 'instant' });

    if (missing && age < 5500) {
      // Lazy loaders may need a scroll event even when a list starts at 0.
      if (el.scrollTop <= 0 && state.nudged !== range) {
        state.nudged = range;
        go(1);
      } else if (el.scrollTop > 0) go(0);
      state.holdUntil = 0;
    } else {
      const target = resized || missing ? range * clamp(p.scrollRatio) : p.scrollTop;
      if (Math.abs(el.scrollTop - target) > 0.5) go(target);
      if (!state.holdUntil) state.holdUntil = now + HOLD;
      if (now >= state.holdUntil || age > 9000) return cancelRestore();
    }
    retryTimer = setTimeout(tick, 150);
  }

  function findScroller() {
    // Prefer the message list. A sidebar or composer may also scroll.
    const main = document.querySelector('main, [role="main"], chat-window');
    for (const root of main ? [main, document] : [document]) {
      for (const selector of [LIST, MESSAGE]) {
        const nodes = root.querySelectorAll(selector);
        for (let i = nodes.length - 1; i >= 0; i--) {
          const node = nodes[i];
          if (node.closest(EXCLUDE) || !node.getClientRects().length) continue;
          let el = selector === LIST ? node : node.parentElement;
          for (; el; el = el.parentElement) {
            if (el.clientHeight && el.scrollHeight > el.clientHeight &&
                /^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)) return el;
          }
          if (selector === MESSAGE) break;
        }
      }
    }
    const doc = document.scrollingElement;
    if (doc && doc.scrollHeight > doc.clientHeight) {
      const messages = (main || document).querySelectorAll(MESSAGE);
      if ([...messages].some(node => !node.closest(EXCLUDE) && node.getClientRects().length)) return doc;
    }
    return null;
  }

  const resize = new ResizeObserver(() => {
    if (!scroller?.clientHeight) scheduleSearch();
    else if (restore) scheduleSearch();
  });

  function bind(el) {
    const target = node => node === document.scrollingElement ? document : node;
    target(scroller)?.removeEventListener('scroll', onScroll);
    target(scroller)?.removeEventListener('scrollend', onHistoryScrollEnd);
    resize.disconnect();
    scroller = el;
    marker = el?.querySelector(MESSAGE);
    if (!el) return;
    target(el).addEventListener('scroll', onScroll, { passive: true });
    target(el).addEventListener('scrollend', onHistoryScrollEnd, { passive: true });
    resize.observe(el);
    if (restore) {
      restore.started = restore.holdUntil = 0;
      restore.nudged = -1;
      tick();
    }
  }

  function search() {
    searchTimer = null;
    if (currentId() !== id) return navigate();
    if (!id) return;
    // A router may change the URL seconds before replacing the old turns.
    if (!restore?.fromMark && previousMarker?.isConnected && performance.now() < waitUntil) {
      scheduleSearch();
      return;
    }
    previousMarker = null;
    const el = findScroller();
    if (!el) {
      for (const item of document.querySelectorAll(LIST + ", " + MESSAGE)) resize.observe(item);
    }
    if (restore?.fromMark && el === scroller && el) {
      // Observe the contents too. The viewport itself may never resize.
      for (const item of el.querySelectorAll(MESSAGE)) resize.observe(item);
    }
    if (el !== scroller) {
      flush();
      bind(null);
      restoreLastPosition();
      bind(el);
      if (restore?.fromMark && el) scheduleSearch();
    } else if (restore && el) tick();
  }

  let frameSearch = false;
  function stopSearch() {
    if (frameSearch) cancelAnimationFrame(searchTimer);
    else clearTimeout(searchTimer);
    searchTimer = null;
  }

  function scheduleSearch() {
    if (!id || searchTimer) return;
    frameSearch = !!restore?.fromMark;
    searchTimer = frameSearch ? requestAnimationFrame(search) : setTimeout(search, 80);
  }

  function navigate() {
    const next = currentId();
    if (next === id) return;
    flush();
    cancelRestore();
    previousMarker = next && marker;
    waitUntil = performance.now() + 2200;
    bind(null);
    stopSearch();
    searchTimer = null;
    dragging = false;
    manualUntil = 0;
    id = next;
    ui?.close();
    ui?.feedback();
    const landing = /^\/(?:u\/\d+\/)?app\/?$/.test(location.pathname);
    if (ui) ui.host.hidden = !id && !(landing && Object.keys(read(BOOKMARKS)).length);
    if (!id) return;
    skipAutoRestore = takeOpenOnly(id);
    restoreLastPosition();
    scheduleSearch();
  }

  function sent() {
    navigate();
    if (!id) return;
    previousMarker = null;
    discard();
    cancelRestore();
    manualUntil = 0;
    dragging = false;
    const data = read(POSITIONS);
    if (Object.hasOwn(data, id)) {
      delete data[id];
      store(POSITIONS, data);
    }
    ui?.close();
  }

  function inputScroll() {
    if (!id || (!scroller && !restore?.fromMark) || currentId() !== id) return;
    if (restore?.result === 'estimate') missBookmark();
    else cancelRestore();
    manualUntil = performance.now() + 850;
  }

  function inside(event) {
    return (scroller ? event.composedPath().includes(scroller) :
      restore?.fromMark && event.target.closest?.('main, [role="main"], chat-window')) &&
      !event.target.closest?.('textarea, [contenteditable="true"], [role="listbox"]');
  }

  function listen() {
    const passive = { capture: true, passive: true };
    for (const type of ['wheel', 'touchmove']) {
      window.addEventListener(type, e => {
        if (inside(e) && !e.ctrlKey && (type !== 'wheel' || e.deltaY)) inputScroll();
      }, passive);
    }
    window.addEventListener('pointerdown', e => {
      if (ui && !e.composedPath().includes(ui.host)) ui.close();
      if (!scroller || !inside(e)) return;
      const box = scroller.getBoundingClientRect();
      if (e.button === 1 || (e.target === scroller && (box.right - e.clientX < 22 || e.clientX - box.left < 22))) {
        dragging = true;
        inputScroll();
      }
    }, passive);
    for (const type of ['pointerup', 'pointercancel', 'blur']) {
      window.addEventListener(type, () => { dragging = false; }, true);
    }
    window.addEventListener('keydown', e => {
      if (e.target === ui?.host || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const input = e.target.closest?.('textarea, [contenteditable="true"], [contenteditable="plaintext-only"]');
      if (input) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey &&
            (input.closest(COMPOSER) || input.matches('textarea:not([aria-label*="search" i])')) &&
            !input.closest('aside, nav, [role="search"], [role="dialog"]') &&
            (input.value ?? input.textContent).trim()) sent();
        return;
      }
      if (e.target.closest?.('input, button, aside, nav, [role="dialog"], [role="navigation"]')) return;
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) inputScroll();
    }, true);
    window.addEventListener('click', e => {
      const btn = e.target.closest?.('button, [role="button"]');
      if (!btn || btn.matches(':disabled, [aria-disabled="true"]')) return;
      const label = btn.getAttribute('aria-label') || btn.title || '';
      if (/stop|cancel|dừng|hủy/i.test(label)) return;
      if (btn.closest('.send-button, [data-test-id="send-button"], [data-test-id="send-message-button"]') ||
          /^(send( message| prompt| query)?|gửi( tin nhắn| câu hỏi| yêu cầu| lời nhắc| câu lệnh)?)(?:\s*\(Enter\))?[.!]?$/i.test(label.trim())) sent();
    }, true);

    for (const method of ['pushState', 'replaceState']) {
      const original = history[method];
      try {
        history[method] = function (...args) {
          const result = Reflect.apply(original, this, args);
          navigate();
          return result;
        };
      } catch { /* Some extension worlds isolate history. Use URL checks below. */ }
    }
    window.addEventListener('popstate', navigate);
    window.navigation?.addEventListener('currententrychange', navigate);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    window.addEventListener('resize', scheduleSearch);
    new MutationObserver(() => {
      if (ui && !ui.host.isConnected) document.body.append(ui.host);
      if (id !== currentId()) navigate();
      else if (!scroller?.isConnected || restore) scheduleSearch();
    }).observe(document.body, { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['aria-busy', 'aria-hidden', 'data-loading',
        'data-has-more', 'hidden', 'style', 'class'] });
    document.addEventListener('load', () => {
      if (!scroller || restore?.fromMark) scheduleSearch();
    }, true);
    window.addEventListener('pageshow', scheduleSearch);
  }

  function addBookmarks() {
    const host = document.createElement('div');
    host.id = 'gemini-scroll-saver';
    const root = host.attachShadow({ mode: 'closed' });
    function make(type, parent, text = '', cls = '') {
      const el = document.createElement(type);
      el.className = cls;
      el.textContent = text;
      parent.append(el);
      return el;
    }
    function button(parent, text, label, click, cls) {
      const b = make('button', parent, text, cls);
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.onclick = click;
      return b;
    }
    const style = make('style', root);
    style.textContent = `
      :host{all:initial;position:fixed;right:19px;top:50%;transform:translateY(-50%);z-index:2147483600;
        font:14px/1.45 system-ui,sans-serif;--bg:#fff;--fg:#1b2538;--dim:#616d82;--line:#dce2ec;--soft:#edf3ff;--blue:#285fc8;color:var(--fg)}
      :host([hidden]),[hidden]{display:none!important}
      @media(prefers-color-scheme:dark){:host{--bg:#21242c;--fg:#f1f4fc;--dim:#adb8d0;--line:#424858;--soft:#303d53;--blue:#a4c7ff}}
      *{box-sizing:border-box}
      button,input{font:inherit;border:0;background:transparent;color:inherit;border-radius:9px;padding:7px 10px;min-width:0}
      button{cursor:pointer} button:hover{background:var(--soft);color:var(--blue)}
      :focus-visible{outline:2px solid var(--blue)}
      .toggle,section{background:var(--bg);border:1px solid var(--line);box-shadow:0 4px 18px #132d5817}
      .toggle{color:var(--blue);display:grid;place-items:center;width:38px;height:38px;padding:0;border-radius:50%}
      .toggle[data-state=done]{background:#14774f;color:white;border-color:#14774f}
      .toggle[data-state=error]{background:#b52d29;color:white;border-color:#b52d29}
      @media(prefers-reduced-motion:no-preference){
        .toggle[data-state=done]{animation:pop .34s ease-out}
        .toggle[data-state=done] path{stroke-dasharray:25;animation:check .32s ease-out}
        @keyframes pop{45%{transform:scale(1.18);box-shadow:0 0 0 6px #16a26926}}
        @keyframes check{from{stroke-dashoffset:25}to{stroke-dashoffset:0}}
      }
      .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      .notice{position:absolute;right:46px;top:50%;transform:translateY(-50%);width:min(270px,calc(100vw - 110px));
        padding:10px 12px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:12px;
        box-shadow:0 4px 18px #132d5817;font-size:14px;pointer-events:none}
      .filters{display:flex;gap:4px;margin:5px 0}
      .filters button{flex:auto;font-size:13px}
      .filters [aria-pressed=true]{background:var(--soft);color:var(--blue);font-weight:600}
      .group{margin:10px 0 2px 8px;color:var(--dim);font-size:12px;font-weight:600}
      .marks{max-height:42vh;overflow:auto;overscroll-behavior:contain}
      section{position:absolute;right:45px;top:50%;transform:translateY(-50%);width:min(302px,calc(100vw - 78px));max-height:85vh;overflow:auto;border-radius:18px;padding:14px}
      header,form,.row{display:flex;align-items:center;gap:6px}
      header{font-size:16px;font-weight:600;justify-content:space-between}
      form{margin:10px 0} input{border:1px solid var(--line);flex:1;color:var(--fg)}
      .add{background:#275fc8;color:white;font-weight:600}
      .jump{display:flex;gap:6px;flex:1;text-align:left;justify-content:space-between}
      .jump span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .jump small{white-space:nowrap}
      small,p,.remove{color:var(--dim)}p{margin:10px 3px 4px;font-size:13px}
    `;
    const toggle = button(root, '', 'Dấu trang', () => {
      if (toggle.dataset.state === 'error') feedback();
      if (restore?.fromMark && !restore.arrived) return cancelRestore();
      if (restore?.fromMark) {
        cancelRestore();
        feedback();
      }
      if (!panel.hidden) return close();
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      showAll = true;
      render();
      if (id) input.focus();
      else allTab.focus();
    }, 'toggle');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', 'M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16.5 5 21Z');
    path.setAttribute('fill', 'currentColor');
    svg.append(path);
    toggle.append(svg);
    const live = make('span', root, '', 'sr');
    live.setAttribute('role', 'status');
    const icon = path.getAttribute('d');
    let feedbackTimer;
    function feedback(state = '', message = '') {
      clearTimeout(feedbackTimer);
      toggle.dataset.state = state;
      toggle.title = message || 'Dấu trang';
      live.className = state === 'error' ? 'notice' : 'sr';
      live.textContent = message;
      const glyph = {
        done: 'M4 12.5 9.5 18 20 6',
        estimate: 'M4 9Q8 5 12 9T20 9M4 15Q8 11 12 15T20 15',
        waiting: 'M5 12h.1M12 12h.1M19 12h.1',
        error: 'M12 5v9M12 19h.1',
      }[state];
      path.setAttribute('d', glyph || icon);
      path.setAttribute('fill', glyph ? 'none' : 'currentColor');
      path.setAttribute('stroke', glyph ? 'currentColor' : 'none');
      path.setAttribute('stroke-width', '3');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      if (state === 'waiting') toggle.title = message + ' Bấm để dừng';
      else if (state === 'error') toggle.title = 'Đóng thông báo và mở dấu trang';
      else if (state === 'done') feedbackTimer = setTimeout(() => feedback(), 1600);
    }
    const panel = make('section', root);
    const head = make('header', panel, 'Dấu trang');
    button(head, '×', 'Đóng', () => close(true));
    const form = make('form', panel);
    const input = make('input', form);
    input.placeholder = 'Tên dấu (tùy chọn)';
    input.setAttribute('aria-label', input.placeholder);
    input.maxLength = 60;
    const add = make('button', form, 'Lưu', 'add');
    add.type = 'submit';
    let showAll = true;
    const filters = make('div', panel, '', 'filters');
    const allTab = button(filters, 'Tất cả', 'Tất cả', () => { showAll = true; render(); });
    const hereTab = button(filters, 'Chat này', 'Chat này', () => { showAll = false; render(); });
    const list = make('div', panel, '', 'marks');
    const status = make('p', panel);
    status.setAttribute('role', 'status');
    function close(focus = false) {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      input.value = '';
      if (focus) toggle.focus();
    }
    function update(chat, fn) {
      const data = read(BOOKMARKS);
      const items = data[chat]?.items || [];
      const error = fn(items);
      if (error) return void (status.textContent = error);
      if (items.length) data[chat] = { items, updatedAt: Date.now() };
      else delete data[chat];
      if (!store(BOOKMARKS, data)) return void (status.textContent = 'Không thể lưu thay đổi.');
      input.value = '';
      render();
      return true;
    }
    function jumpTo(chat, point) {
      if (id !== currentId()) return navigate();
      flush();
      if (chat === id) {
        if (!findScroller()) {
          status.textContent = 'Chat này chưa có vùng cuộn. Hãy chọn lại dấu khi có thể cuộn.';
          return;
        }
        close();
        beginRestore(point, true);
        return;
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(chat)) return;
      const prefix = /^\/(?:u\/\d+\/)?app\/$/.test(point.prefix) ? point.prefix : appPrefix();
      try {
        // Navigation only. No bookmark identity or position crosses the page load.
        sessionStorage.setItem(OPEN_ONLY, chat);
        location.assign(prefix + chat);
      } catch {
        try { sessionStorage.removeItem(OPEN_ONLY); } catch { /* Storage unavailable. */ }
        status.textContent = 'Không thể mở chat trong tab này.';
      }
    }
    function render() {
      list.replaceChildren();
      list.scrollTop = 0;
      form.hidden = !id;
      filters.hidden = !id;
      allTab.setAttribute('aria-pressed', String(showAll));
      hereTab.setAttribute('aria-pressed', String(!showAll));
      const data = read(BOOKMARKS);
      const groups = Object.entries(data)
        .filter(([chat]) => showAll || chat === id)
        .sort(([a, left], [b, right]) => Number(b === id) - Number(a === id) ||
          right.updatedAt - left.updatedAt);
      let total = 0;
      for (const [chat, { items }] of groups) {
        if (showAll) {
          const label = chat === id ? 'Chat này' : 'Chat · ' + chat.slice(-8);
          make('div', list, label, 'group');
        }
        total += items.length;
        for (const p of items) {
          const row = make('div', list, '', 'row');
          const name = p.name || 'Vị trí đã lưu';
          const here = chat === id;
          const label = here ? 'Đến ' + name : 'Mở chat chứa dấu ' + name;
          const jump = button(row, '', label, () => jumpTo(chat, p), 'jump');
          make('span', jump, name);
          make('small', jump, (here ? '' : 'Mở chat · ') + Math.round(p.scrollRatio * 100) + '%');
          button(row, '×', 'Xóa ' + name, () => update(chat, all => {
            const index = all.findIndex(x => x.updatedAt === p.updatedAt);
            if (index >= 0) all.splice(index, 1);
          }), 'remove');
        }
      }
      status.textContent = !total ? (id ? 'Cuộn đến đoạn cần nhớ rồi chọn Lưu.' : 'Chưa có dấu trang.') :
        showAll ? total + ' dấu trong ' + groups.length + ' cuộc trò chuyện' :
        total + '/' + MAX_MARKS + ' dấu trong cuộc trò chuyện này';
    }
    form.onsubmit = e => {
      e.preventDefault();
      const point = scroller && measure(scroller);
      if (!point) return void (status.textContent = 'Chưa tìm thấy vùng cuộn.');
      const saved = update(id, items => {
        if (items.length >= MAX_MARKS) return 'Hãy xóa một dấu trước khi lưu thêm.';
        const name = input.value.trim() || 'Vị trí ' + new Date().toLocaleTimeString('vi-VN');
        items.unshift({ ...point, name, prefix: appPrefix(), anchor: captureAnchor(scroller) });
      });
      if (saved) feedback('done', 'Đã lưu dấu trang');
    };
    root.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') close(true);
    });
    close();
    document.body.append(host);
    return { host, close, feedback };
  }

  cleanupOldData();
  if (SHOW_BOOKMARKS) ui = addBookmarks();
  listen();
  navigate();
})();
