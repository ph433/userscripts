// ==UserScript==
// @name         Gemini Scroll Position Saver
// @namespace    https://gemini.google.com/userscripts/scroll-position-saver
// @version      1.1.0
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
  const JUMP = 'gemini_scroll_pending_jump';
  const appPrefix = () => (location.pathname.match(/^\/(?:u\/\d+\/)?app(?=\/|$)/)?.[0] || '/app') + '/';
  const MAX_CHATS = 200;
  const MAX_MARKS = 20;
  const TTL = 30 * 86400000;
  const LIST = 'infinite-scroller, [data-test-id="chat-history"]';
  const MESSAGE = 'user-query, model-response, message-content, .conversation-container, [data-test-id="conversation-turn"]';
  const EXCLUDE = 'aside, nav, [role="navigation"], mat-sidenav, bard-sidenav, conversations-list, rich-textarea';
  const COMPOSER = 'rich-textarea, input-area-v2, .text-input-field, [data-test-id="input-area"], .ql-editor';
  const clamp = (x, max = 1) => Math.max(0, Math.min(x, max));
  const currentId = () => location.pathname.match(/(?:^|\/)app\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1] || '';
  let id = null;
  let scroller = null;
  let marker, previousMarker;
  const AppState = { phase: 'INIT', set(phase) { this.phase = phase; } };
  let pending, searchTimer, restore, ui;
  let manual = false;
  let dragging = false;
  let warned = false;

  function read(key) {
    try { return Object.assign(Object.create(null), typeof GM_getValue === 'function' ? GM_getValue(key, {}) : JSON.parse(localStorage.getItem(key) || '{}')); } catch { return Object.create(null); }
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
      if (typeof GM_setValue === 'function') GM_setValue(key, { ...data });
      else localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (error) {
      if (!warned) console.warn('[Gemini Scroll Saver] Không lưu được dữ liệu.', error);
      warned = true;
      return false;
    }
  }

  const StorageRepo = {
    getLastPosition: chat => read(POSITIONS)[chat],
    saveLastPosition(chat, point) { const data = read(POSITIONS); data[chat] = point; return store(POSITIONS, data); },
    getBookmarks: chat => read(BOOKMARKS)[chat]?.items || [],
    changeBookmarks(chat, change) {
      const data = read(BOOKMARKS), items = data[chat]?.items || [];
      const error = change(items);
      if (error) return error;
      if (items.length) data[chat] = {items, updatedAt: Date.now()};
      else delete data[chat];
      return store(BOOKMARKS, data) ? '' : 'Không thể lưu thay đổi.';
    },
    addBookmark(chat, bookmark) { return this.changeBookmarks(chat, items => { items.unshift(bookmark); }); },
    removeBookmark(chat, bookmarkId) { return this.changeBookmarks(chat, items => {
      const i = items.findIndex(p => (p.id ?? p.updatedAt) === bookmarkId);
      if (i >= 0) items.splice(i, 1);
    }); }
  };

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

  // Anchor a visible text block rather than relying on the total chat height.
  function blocks(el) {
    return [...el.querySelectorAll('p, li, pre, h1, h2, h3, h4, user-query, model-response')]
      .filter(n => n.closest(MESSAGE) && !n.closest(EXCLUDE) && n.getClientRects().length);
  }

  const blockText = n => n.textContent.trim().replace(/\s+/g, ' ').slice(0, 180);

  function captureAnchor(el) {
    const y = el.getBoundingClientRect().top + 24;
    const nodes = blocks(el);
    const n = nodes.find(n => {
      const r = n.getBoundingClientRect();
      return r.top <= y && r.bottom > y && blockText(n) &&
        !n.querySelector('p, li, pre, h1, h2, h3, h4');
    });
    if (!n) return null;
    const text = blockText(n);
    const matches = nodes.filter(x => x.tagName === n.tagName && blockText(x) === text);
    return { text, tag: n.tagName, occurrence: matches.indexOf(n),
      count: matches.length, offset: n.getBoundingClientRect().top - el.getBoundingClientRect().top };
  }

  function anchorTarget(el, anchor) {
    if (!anchor?.text) return null;
    const matches = blocks(el).filter(n => n.tagName === anchor.tag && blockText(n) === anchor.text);
    if (matches.length !== anchor.count) return null;
    const n = matches[anchor.occurrence];
    return n ? el.scrollTop + n.getBoundingClientRect().top -
      el.getBoundingClientRect().top - anchor.offset : null;
  }

  function discard() {
    pending = null;
  }

  function flush() {
    if (!pending) return;
    // The DOM may already show another conversation. Never re-read scrollTop here.
    const { chat, point } = pending;
    discard();
    StorageRepo.saveLastPosition(chat, point);
  }

  function onScrollEnd() { flush(); manual = false; }

  function onScroll() {
    if (!id || currentId() !== id) return;
    if (restore) {
      // Gemini can scroll without changing the DOM (e.g. jumping to the bottom).
      // A wheel, key or scrollbar interaction cancels restore before its scroll.
      if (!restore.frame) restore.frame = requestAnimationFrame(tick);
      return;
    }
    if (AppState.phase !== 'IDLE' || (!dragging && !manual)) return;
    const point = measure(scroller);
    if (!point) return;
    point.anchor = captureAnchor(scroller);
    pending = { chat: id, point };
    if (!('onscrollend' in scroller)) flush();
  }

  // Only a short-lived mark reference crosses the navigation, never the label.
  function requestedMark(chat) {
    try {
      const raw = sessionStorage.getItem(JUMP);
      if (!raw) return;
      sessionStorage.removeItem(JUMP);
      const ref = JSON.parse(raw);
      if (ref.chat === chat) {
        return StorageRepo.getBookmarks(chat).find(p => p.updatedAt === ref.time);
      }
    } catch { /* Normal position restoration still works without session storage. */ }
  }

  function cancelRestore() {
    if (restore?.frame) cancelAnimationFrame(restore.frame);
    if (restore?.fromMark && !restore.arrived) ui?.feedback();
    restore = null;
    AppState.set(scroller ? 'IDLE' : 'SWITCHING_CHAT');
  }

  function beginRestore(point, fromMark = false) {
    cancelRestore();
    manual = false;
    if (!valid(point)) return;
    AppState.set('RESTORING');
    restore = { point, fromMark, nudged: -1 };
    if (fromMark) ui?.feedback('waiting', 'Đang tìm vị trí…');
    tick();
  }

  function reportMissingMark(state, approximate = false) {
    if (!state?.fromMark) return;
    const status = approximate ? 'approx' : 'pending';
    if (state.missingStatus === status) return;
    state.missingStatus = status;
    ui?.feedback(status, approximate ? 'Đã cuộn gần dấu trang; chưa thấy đoạn chữ đã lưu' :
      'Chưa tìm thấy vị trí dấu trang');
  }

  // Bookmark jumps follow actual content/layout, not a network deadline.
  function tickMark(state, el) {
    if (state.frame) cancelAnimationFrame(state.frame);
    state.frame = null;
    const p = state.point;
    const range = el.scrollHeight - el.clientHeight;
    const anchor = anchorTarget(el, p.anchor);
    const resized = (p.width && Math.abs(el.clientWidth - p.width) > 8) ||
      (p.height && Math.abs(el.clientHeight - p.height) > 8);
    const hasRange = range > 0 &&
      (resized || (range + 0.5 >= p.scrollTop && (!p.range || range + 64 >= p.range)));
    const missing = p.anchor ? anchor === null : !hasRange;
    if (range <= 0 || missing) {
      state.arrived = false;
      state.stable = 0;
      AppState.set('RESTORING');
      if (state.fromMark && p.anchor && hasRange) {
        // The wording may have changed. Give a usable position without
        // claiming an exact match or replacing the saved anchor.
        const near = clamp(resized ? range * clamp(p.scrollRatio) : p.scrollTop, range);
        if (state.nearTarget !== near) {
          state.nearTarget = near;
          if (Math.abs(el.scrollTop - near) > 1) el.scrollTo({top: near, behavior: 'instant'});
        }
        reportMissingMark(state, Math.abs(el.scrollTop - near) <= 1);
        return;
      }
      state.nearTarget = null;
      reportMissingMark(state);
      if (range > 0 && state.nudged !== range) {
        state.nudged = range;
        el.scrollTo({top: el.scrollTop === 0 ? 1 : 0, behavior: 'instant'});
        if (el.scrollTop === 1) el.scrollTo({top: 0, behavior: 'instant'});
      }
      return;
    }
    if (state.missingStatus) {
      state.missingStatus = null;
      state.nearTarget = null;
      ui?.feedback('waiting', 'Đã tìm thấy đoạn chữ, đang cuộn…');
    }
    const target = clamp(anchor ?? (resized ? range * clamp(p.scrollRatio) : p.scrollTop), range);
    const actual = el.scrollTop;
    if (Math.abs(actual - target) > 1) {
      AppState.set('RESTORING');
      state.arrived = false;
      if (state.lastTarget === target && state.lastActual === actual) state.blocked = (state.blocked || 0) + 1;
      else state.blocked = 0;
      if (state.blocked >= 12) {
        cancelRestore();
        ui?.feedback('error', 'Không tới được dấu trang');
        return;
      }
      state.lastActual = actual;
      state.lastTarget = target;
      state.stable = 0;
      el.scrollTo({top: target, behavior: 'instant'});
    } else {
      state.blocked = 0;
      state.stable = state.lastTarget === target ? (state.stable || 0) + 1 : 1;
      state.lastTarget = target;
      if (state.stable >= 3 && !state.arrived) {
        state.arrived = true;
        AppState.set('IDLE');
        if (state.fromMark) ui?.feedback('done', 'Đã đến dấu trang');
        // Restoring the last position must not overwrite that saved position.
        if (state.fromMark) {
          const point = measure(el);
          if (point) {
            point.anchor = captureAnchor(el);
            pending = {chat: id, point};
            flush();
          }
        }
      }
    }
    // Continue correcting late layout changes until the user takes control.
    if (Math.abs(el.scrollTop - target) > 1 || state.stable < 3) state.frame = requestAnimationFrame(tick);
  }

  function tick() {
    if (restore && scroller?.isConnected && currentId() === id) tickMark(restore, scroller);
  }

  const DomLocatorStrategy = { selectors: [LIST, MESSAGE], findScroller, blocks };

  function findScroller() {
    // Prefer the message list. A sidebar or composer may also scroll.
    const main = document.querySelector('main, [role="main"], chat-window');
    for (const root of main ? [main, document] : [document]) {
      for (const selector of DomLocatorStrategy.selectors) {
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
    return doc && doc.scrollHeight > doc.clientHeight && document.querySelector(MESSAGE) ? doc : null;
  }

  const resize = new ResizeObserver(() => {
    if (!scroller?.clientHeight) scheduleSearch();
    else if (restore) tick();
  });

  function observeContent() {
    if (!scroller) return;
    for (const node of scroller.querySelectorAll(MESSAGE)) resize.observe(node);
    for (const node of scroller.children) resize.observe(node);
  }

  function bind(el) {
    const target = node => node === document.scrollingElement ? document : node;
    target(scroller)?.removeEventListener('scroll', onScroll);
    target(scroller)?.removeEventListener('scrollend', onScrollEnd);
    resize.disconnect();
    scroller = el;
    marker = el?.querySelector(MESSAGE);
    if (!el) return;
    target(el).addEventListener('scroll', onScroll, { passive: true });
    target(el).addEventListener('scrollend', onScrollEnd, { passive: true });
    resize.observe(el);
    observeContent();
    if (!restore) AppState.set('IDLE');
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
    if (previousMarker?.isConnected) {
      reportMissingMark(restore);
      return;
    }
    previousMarker = null;
    const el = DomLocatorStrategy.findScroller();
    if (!el) reportMissingMark(restore);
    if (el !== scroller) {
      flush();
      bind(null);
      if (!restore) beginRestore(StorageRepo.getLastPosition(id));
      bind(el);
    } else if (restore && el) { observeContent(); tick(); }
  }

  function scheduleSearch() {
    if (id && !searchTimer) searchTimer = requestAnimationFrame(search);
  }

  function navigate() {
    const next = currentId();
    if (next === id) return;
    flush();
    cancelRestore();
    previousMarker = next && marker;
    AppState.set('SWITCHING_CHAT');
    bind(null);
    cancelAnimationFrame(searchTimer);
    searchTimer = null;
    dragging = false;
    manual = false;
    id = next;
    ui?.close();
    ui?.feedback();
    const landing = /^\/(?:u\/\d+\/)?app\/?$/.test(location.pathname);
    if (ui) ui.host.hidden = !id && !(landing && Object.keys(read(BOOKMARKS)).length);
    if (!id) return;
    const mark = requestedMark(id);
    beginRestore(mark || StorageRepo.getLastPosition(id), Boolean(mark));
    scheduleSearch();
  }

  function sent() {
    navigate();
    if (!id) return;
    previousMarker = null;
    discard();
    cancelRestore();
    manual = false;
    dragging = false;
    const data = read(POSITIONS);
    if (Object.hasOwn(data, id)) {
      delete data[id];
      store(POSITIONS, data);
    }
    ui?.close();
  }

  function inputScroll() {
    if (!id || !scroller || currentId() !== id) return;
    cancelRestore();
    manual = true;
  }

  function inside(event) {
    return scroller && event.composedPath().includes(scroller) &&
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
      if (!inside(e)) return;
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
    window.addEventListener('load', scheduleSearch, true);
    new MutationObserver(() => {
      if (ui && !ui.host.isConnected) document.body.append(ui.host);
      if (id !== currentId()) navigate();
      else if (!scroller?.isConnected || restore) scheduleSearch();
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'aria-busy'] });

  }

  const DomAndRouteObserver = { start: listen };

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
      .toggle{position:relative;overflow:hidden}
      .toggle[data-state=waiting]::after{content:'';position:absolute;bottom:0;left:0;width:45%;height:4px;background:currentColor;animation:jump-loading 1s linear infinite}
      @keyframes jump-loading{from{transform:translateX(-100%)}to{transform:translateX(240%)}}
      .toggle[data-state=approx],.toggle[data-state=pending]{color:#916400}
      .toggle[data-state=done]{background:#14774f;color:white;border-color:#14774f}
      .toggle[data-state=error]{background:#b52d29;color:white;border-color:#b52d29}
      .toggle[data-state=done],.toggle[data-state=error]{animation:feedback-life 1.6s linear}
      @keyframes feedback-life{from{opacity:1}to{opacity:1}}
      @media(prefers-reduced-motion:no-preference){
        .toggle[data-state=done]{animation:pop .34s ease-out,feedback-life 1.6s linear}
        .toggle[data-state=done] path{stroke-dasharray:25;animation:check .32s ease-out}
        @keyframes pop{45%{transform:scale(1.18);box-shadow:0 0 0 6px #16a26926}}
        @keyframes check{from{stroke-dashoffset:25}to{stroke-dashoffset:0}}
      }
      .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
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
      small,p,.remove{color:var(--dim)}p{margin:10px 3px 4px;font-size:13px}
    `;
    const toggle = button(root, '', 'Dấu trang', () => {
      if (restore?.fromMark && !restore.arrived) { cancelRestore(); return; }
      if (!panel.hidden) return close();
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      showAll = true;
      render();
      if (id) input.focus();
      else allTab.focus();
    }, 'toggle');
    toggle.addEventListener('animationend', e => { if (e.animationName === 'feedback-life') feedback(); });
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
    function feedback(state = '', message = '') {
      toggle.dataset.state = state;
      toggle.title = message || 'Dấu trang';
      live.textContent = message;
      const glyph = {
        done: 'M4 12.5 9.5 18 20 6',
        waiting: 'M5 12h.1M12 12h.1M19 12h.1',
        approx: 'M4 12C6.7 8 9.3 8 12 12S17.3 16 20 12',
        pending: 'M12 5v9M12 19h.1',
        error: 'M12 5v9M12 19h.1',
      }[state];
      path.setAttribute('d', glyph || icon);
      path.setAttribute('fill', glyph ? 'none' : 'currentColor');
      path.setAttribute('stroke', glyph ? 'currentColor' : 'none');
      path.setAttribute('stroke-width', '3');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      if (['waiting', 'approx', 'pending'].includes(state)) toggle.title = message + ' (bấm để dừng dò)';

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
      const error = StorageRepo.changeBookmarks(chat, fn);
      if (error) return void (status.textContent = error);
      input.value = '';
      render();
      return true;
    }
    function jumpTo(chat, point) {
      flush();
      if (chat === currentId()) {
        close();
        beginRestore(point, true);
        return;
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(chat)) return;
      const prefix = /^\/(?:u\/\d+\/)?app\/$/.test(point.prefix) ? point.prefix : appPrefix();
      try {
        sessionStorage.setItem(JUMP, JSON.stringify({
          chat, time: point.updatedAt,
        }));
        close();
        feedback('waiting', 'Đang mở chat…');
        location.assign(prefix + chat);
      } catch {
        status.textContent = 'Không thể mở dấu trong chat khác trên tab này.';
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
          const jump = button(row, '', 'Đến ' + name, () => jumpTo(chat, p), 'jump');
          make('span', jump, name);
          make('small', jump, Math.round(p.scrollRatio * 100) + '%');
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
      const point = AppState.phase === 'IDLE' && scroller && measure(scroller);
      if (!point) return void (status.textContent = 'Chưa tìm thấy vùng cuộn.');
      const saved = update(id, items => {
        if (items.length >= MAX_MARKS) return 'Hãy xóa một dấu trước khi lưu thêm.';
        const name = input.value.trim() || 'Vị trí ' + new Date().toLocaleTimeString('vi-VN');
        items.unshift({ ...point, anchor: captureAnchor(scroller), name, prefix: appPrefix() });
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
  DomAndRouteObserver.start();
  navigate();
})();
