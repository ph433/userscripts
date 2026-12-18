// ==UserScript==
// @name         Gemini Scroll Position Saver
// @namespace    https://gemini.google.com/userscripts/scroll-position-saver
// @version      1.0.1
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

  function onScroll() {
    if (restore || !id || currentId() !== id || (!dragging && performance.now() > manualUntil)) return;
    const point = measure(scroller);
    if (!point) return;
    manualUntil = performance.now() + 300;
    pending = { chat: id, point };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, DEBOUNCE);
  }

  function cancelRestore() {
    clearTimeout(retryTimer);
    restore = null;
  }

  function beginRestore(point, fromMark = false) {
    cancelRestore();
    manualUntil = 0;
    if (!valid(point)) return;
    restore = { point, fromMark, started: 0, holdUntil: 0, nudged: -1 };
    tick();
  }

  // Retry only for a bounded interval. Never compete with intentional scrolling.
  function tick() {
    clearTimeout(retryTimer);
    const state = restore;
    const el = scroller;
    if (!state || !el?.isConnected || currentId() !== id) return;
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
      if (now >= state.holdUntil || age > 9000) {
        cancelRestore();
        if (state.fromMark) {
          const point = measure(el);
          if (point) {
            pending = { chat: id, point };
            flush();
          }
        }
        return;
      }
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
    return doc && doc.scrollHeight > doc.clientHeight && document.querySelector(MESSAGE) ? doc : null;
  }

  const resize = new ResizeObserver(() => {
    if (!scroller?.clientHeight) scheduleSearch();
    else if (restore) tick();
  });

  function bind(el) {
    const target = node => node === document.scrollingElement ? document : node;
    target(scroller)?.removeEventListener('scroll', onScroll);
    resize.disconnect();
    scroller = el;
    marker = el?.querySelector(MESSAGE);
    if (!el) return;
    target(el).addEventListener('scroll', onScroll, { passive: true });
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
    if (previousMarker?.isConnected && performance.now() < waitUntil) {
      scheduleSearch();
      return;
    }
    previousMarker = null;
    const el = findScroller();
    if (el !== scroller) {
      flush();
      bind(null);
      if (!restore) beginRestore(read(POSITIONS)[id]);
      bind(el);
    } else if (restore && el) tick();
  }

  function scheduleSearch() {
    if (id && !searchTimer) searchTimer = setTimeout(search, 80);
  }

  function navigate() {
    const next = currentId();
    if (next === id) return;
    flush();
    cancelRestore();
    previousMarker = next && marker;
    waitUntil = performance.now() + 2200;
    bind(null);
    clearTimeout(searchTimer);
    searchTimer = null;
    dragging = false;
    manualUntil = 0;
    id = next;
    ui?.close();
    if (ui) ui.host.hidden = !id;
    if (!id) return;
    beginRestore(read(POSITIONS)[id]);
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
    if (!id || !scroller || currentId() !== id) return;
    cancelRestore();
    manualUntil = performance.now() + 850;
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
    new MutationObserver(() => {
      if (id !== currentId()) navigate();
      else if (!scroller?.isConnected || restore) scheduleSearch();
    }).observe(document.body, { childList: true, subtree: true });
    // Fallback for isolated worlds, delayed layout and initially hidden lists.
    setInterval(() => {
      if (currentId() !== id) navigate();
      else if (id && !document.hidden && (!scroller?.clientHeight ||
        scroller.scrollHeight <= scroller.clientHeight)) scheduleSearch();
    }, 1000);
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
      if (!panel.hidden) return close();
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      render();
      input.focus();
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
    const list = make('div', panel);
    const status = make('p', panel);
    status.setAttribute('role', 'status');
    function close(focus = false) {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      input.value = '';
      if (focus) toggle.focus();
    }
    function update(fn) {
      const data = read(BOOKMARKS);
      const items = data[id]?.items || [];
      const error = fn(items);
      if (error) return void (status.textContent = error);
      if (items.length) data[id] = { items, updatedAt: Date.now() };
      else delete data[id];
      if (!store(BOOKMARKS, data)) return void (status.textContent = 'Không thể lưu thay đổi.');
      input.value = '';
      render();
    }
    function render() {
      list.replaceChildren();
      const items = read(BOOKMARKS)[id]?.items || [];
      for (const p of items) {
        const row = make('div', list, '', 'row');
        const name = p.name || 'Vị trí đã lưu';
        const jump = button(row, '', 'Đến ' + name, () => {
          flush();
          beginRestore(p, true);
          close();
        }, 'jump');
        make('span', jump, name);
        make('small', jump, Math.round(p.scrollRatio * 100) + '%');
        button(row, '×', 'Xóa ' + name, () => update(all => {
          const index = all.findIndex(x => x.updatedAt === p.updatedAt);
          if (index >= 0) all.splice(index, 1);
        }), 'remove');
      }
      status.textContent = items.length ? items.length + '/' + MAX_MARKS + ' dấu trong cuộc trò chuyện này' :
        'Cuộn đến đoạn cần nhớ rồi chọn Lưu.';
    }
    form.onsubmit = e => {
      e.preventDefault();
      const point = scroller && measure(scroller);
      if (!point) return void (status.textContent = 'Chưa tìm thấy vùng cuộn.');
      update(items => {
        if (items.length >= MAX_MARKS) return 'Hãy xóa một dấu trước khi lưu thêm.';
        const name = input.value.trim() || 'Vị trí ' + new Date().toLocaleTimeString('vi-VN');
        items.unshift({ ...point, name });
      });
    };
    root.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') close(true);
    });
    close();
    document.body.append(host);
    return { host, close };
  }

  cleanupOldData();
  if (SHOW_BOOKMARKS) ui = addBookmarks();
  listen();
  navigate();
})();

