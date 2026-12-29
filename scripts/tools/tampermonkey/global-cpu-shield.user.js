// ==UserScript==
// @name         Global CPU Shield (AI Chat & Web Throttler)
// @namespace    local.cpu-shield
// @version      1.0.0
// @description  Low-overhead global throttler for SSE streams, React MessageChannel, rAF, observers, timers, scroll, hover events, Web Animations, and expensive CSS.
// @match        *://*/*
// @run-at       document-start
// @sandbox      raw
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  if (!W || W.__cpuShieldLoaded) return;
  const doc = W.document;
  if (!doc) return;
  // Skip pure XML/SVG/JSON documents
  if (W.HTMLDocument && !(doc instanceof W.HTMLDocument)) return;
  W.__cpuShieldLoaded = true;

  const isTop = W === W.top;
  const host = (W.location && W.location.hostname) || '';

  // -------------------- Storage & Profiles --------------------
  const K_MODE = 'cpuShield_mode';
  const K_STREAM = 'cpuShield_stream';
  const K_DISABLED = 'cpuShield_disabled';

  const gmGet = typeof GM_getValue === 'function' ? GM_getValue : (_, d) => d;
  const gmSet = typeof GM_setValue === 'function' ? GM_setValue : () => {};
  const gmReg = typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : null;
  const gmUnreg = typeof GM_unregisterMenuCommand === 'function' ? GM_unregisterMenuCommand : null;

  const PROFILES = {
    eco: {
      label: 'Eco (~12 fps / gentle)',
      rafMs: 80,
      moMs: 80,
      roMs: 120,
      ioMs: 120,
      intervalMin: 100,
      timeoutMin: 50,
      timeoutBurst: 10,
      eventMs: 80,
      moveMs: 60,
      scrollMs: 100,
      msgMs: 40,
      msgBurst: 8,
      streamMs: 0,
      idleMin: 500,
    },
    heavy: {
      label: 'Heavy (~5 fps / AI default)',
      rafMs: 200,
      moMs: 200,
      roMs: 250,
      ioMs: 250,
      intervalMin: 250,
      timeoutMin: 150,
      timeoutBurst: 6,
      eventMs: 200,
      moveMs: 120,
      scrollMs: 250,
      msgMs: 140,
      msgBurst: 4,
      streamMs: 180,
      idleMin: 1500,
    },
    extreme: {
      label: 'Extreme (~2 fps / survival)',
      rafMs: 450,
      moMs: 450,
      roMs: 500,
      ioMs: 500,
      intervalMin: 500,
      timeoutMin: 350,
      timeoutBurst: 3,
      eventMs: 350,
      moveMs: 220,
      scrollMs: 450,
      msgMs: 280,
      msgBurst: 2,
      streamMs: 350,
      idleMin: 3000,
    },
  };

  function getDisabledList() {
    const raw = gmGet(K_DISABLED, []);
    return Array.isArray(raw) ? raw : [];
  }

  let menuIds = [];
  let mode = gmGet(K_MODE, 'heavy');
  if (!PROFILES[mode]) mode = 'heavy';
  let streamEnabled = gmGet(K_STREAM, true) !== false;

  // Disabled-site early exit: literally zero patching overhead
  if (host && getDisabledList().includes(host)) {
    if (isTop && gmReg) {
      gmReg(`Resume CPU Shield on ${host} (reload)`, () => {
        const list = getDisabledList().filter((h) => h !== host);
        gmSet(K_DISABLED, list);
        W.location.reload();
      });
    }
    return;
  }

  // Active profile numeric params (updated live when switched)
  let active = true;
  let rafMs = 200;
  let moMs = 200;
  let roMs = 250;
  let ioMs = 250;
  let intervalMin = 250;
  let timeoutMin = 150;
  let timeoutBurst = 6;
  let eventMs = 200;
  let moveMs = 120;
  let scrollMs = 250;
  let msgMs = 140;
  let msgBurst = 4;
  let streamMs = 180;
  let idleMin = 1500;

  // -------------------- Save Native Functions --------------------
  const setTO = W.setTimeout.bind(W);
  const clearTO = W.clearTimeout.bind(W);
  const setIV = W.setInterval.bind(W);
  const reqAF = W.requestAnimationFrame.bind(W);
  const canAF = W.cancelAnimationFrame.bind(W);
  const now = (W.performance && typeof W.performance.now === 'function')
    ? W.performance.now.bind(W.performance)
    : Date.now;
  const reportErr = typeof W.reportError === 'function'
    ? W.reportError.bind(W)
    : (err) => setTO(() => { throw err; }, 0);
  const origAdd = W.EventTarget.prototype.addEventListener;
  const origRemove = W.EventTarget.prototype.removeEventListener;

  // -------------------- Lightweight Input Tracker --------------------
  let lastInputTs = -1e9;
  let lastTypingTs = -1e9;
  const markInput = () => { lastInputTs = now(); };
  const markTyping = () => { const t = now(); lastInputTs = t; lastTypingTs = t; };
  const PASSIVE_CAP = { capture: true, passive: true };
  origAdd.call(W, 'pointerdown', markInput, PASSIVE_CAP);
  origAdd.call(W, 'keydown', markTyping, PASSIVE_CAP);
  origAdd.call(W, 'input', markTyping, PASSIVE_CAP);
  origAdd.call(W, 'compositionupdate', markTyping, PASSIVE_CAP);
  origAdd.call(W, 'paste', markTyping, PASSIVE_CAP);

  // -------------------- 1. CSS Crusher + Shadow DOM --------------------
  // 0.01ms (not 0s) keeps animationend/transitionend firing so dialogs/menus never freeze.
  const CSS_BASE =
    '*,*::before,*::after{' +
    'animation-duration:0.01ms!important;' +
    'animation-delay:0s!important;' +
    'animation-iteration-count:1!important;' +
    'transition-duration:0.01ms!important;' +
    'transition-delay:0s!important;' +
    'scroll-behavior:auto!important;' +
    'backdrop-filter:none!important;' +
    '-webkit-backdrop-filter:none!important;' +
    'will-change:auto!important;' +
    '}';
  const CSS_EXTREME = CSS_BASE + '*{text-shadow:none!important;}';

  let sharedSheet = null;
  let fallbackStyle = null;

  function applyCss(cssText) {
    if (sharedSheet) {
      try {
        sharedSheet.replaceSync(cssText);
        return;
      } catch (_) {}
    }
    if (fallbackStyle) fallbackStyle.textContent = cssText;
  }

  function applyProfile(name) {
    const p = PROFILES[name] || PROFILES.heavy;
    mode = PROFILES[name] ? name : 'heavy';
    rafMs = p.rafMs;
    moMs = p.moMs;
    roMs = p.roMs;
    ioMs = p.ioMs;
    intervalMin = p.intervalMin;
    timeoutMin = p.timeoutMin;
    timeoutBurst = p.timeoutBurst;
    eventMs = p.eventMs;
    moveMs = p.moveMs;
    scrollMs = p.scrollMs;
    msgMs = p.msgMs;
    msgBurst = p.msgBurst;
    streamMs = p.streamMs;
    idleMin = p.idleMin;
    applyCss(mode === 'extreme' ? CSS_EXTREME : CSS_BASE);
  }

  applyProfile(mode);

  (function initCss() {
    const initialCss = mode === 'extreme' ? CSS_EXTREME : CSS_BASE;
    try {
      if (typeof W.CSSStyleSheet === 'function' && 'adoptedStyleSheets' in doc) {
        sharedSheet = new W.CSSStyleSheet();
        sharedSheet.replaceSync(initialCss);
        try {
          doc.adoptedStyleSheets.push(sharedSheet);
        } catch (_) {
          doc.adoptedStyleSheets = doc.adoptedStyleSheets.concat(sharedSheet);
        }
        // Re-attach once if page script replaced document.adoptedStyleSheets during boot
        origAdd.call(doc, 'DOMContentLoaded', () => {
          try {
            if (sharedSheet && !doc.adoptedStyleSheets.includes(sharedSheet)) {
              doc.adoptedStyleSheets.push(sharedSheet);
            }
          } catch (_) {}
        }, { once: true });
        return;
      }
    } catch (_) {
      sharedSheet = null;
    }
    const inject = () => {
      if (fallbackStyle || !doc.documentElement) return;
      fallbackStyle = doc.createElement('style');
      fallbackStyle.textContent = mode === 'extreme' ? CSS_EXTREME : CSS_BASE;
      doc.documentElement.appendChild(fallbackStyle);
    };
    if (doc.documentElement) inject();
    else origAdd.call(doc, 'DOMContentLoaded', inject, { once: true });
  })();

  const origAttachShadow = W.Element && W.Element.prototype.attachShadow;
  if (origAttachShadow) {
    W.Element.prototype.attachShadow = function attachShadow(init) {
      const root = origAttachShadow.call(this, init);
      if (sharedSheet && root && root.adoptedStyleSheets) {
        try {
          root.adoptedStyleSheets.push(sharedSheet);
        } catch (_) {
          try {
            root.adoptedStyleSheets = root.adoptedStyleSheets.concat(sharedSheet);
          } catch (__) {}
        }
      }
      return root;
    };
  }

  // -------------------- 2. Spoof prefers-reduced-motion / transparency --------------------
  if (W.MediaQueryList && W.MediaQueryList.prototype) {
    const mqlDesc = Object.getOwnPropertyDescriptor(W.MediaQueryList.prototype, 'matches');
    const mediaDesc = Object.getOwnPropertyDescriptor(W.MediaQueryList.prototype, 'media');
    if (mqlDesc && mqlDesc.get && mqlDesc.configurable && mediaDesc && mediaDesc.get) {
      const origMatchesGet = mqlDesc.get;
      const origMediaGet = mediaDesc.get;
      Object.defineProperty(W.MediaQueryList.prototype, 'matches', {
        configurable: true,
        enumerable: mqlDesc.enumerable,
        get() {
          if (active) {
            const media = origMediaGet.call(this);
            if (media && media.indexOf('prefers-reduced-') !== -1 && media.indexOf('not ') === -1) {
              if (media.indexOf('no-preference') !== -1) return false;
              if (media.indexOf('reduce') !== -1) return true;
            }
          }
          return origMatchesGet.call(this);
        },
      });
    }
  }

  // -------------------- 3. Kill Web Animations API (Framer Motion, etc.) --------------------
  const origAnimate = W.Element && W.Element.prototype.animate;
  if (origAnimate) {
    W.Element.prototype.animate = function animate(keyframes, options) {
      if (!active) return origAnimate.call(this, keyframes, options);
      if (options == null) {
        options = { duration: 0, delay: 0, endDelay: 0, iterations: 1 };
      } else if (typeof options === 'number') {
        options = 0;
      } else if (typeof options === 'object') {
        options = Object.assign({}, options, { duration: 0, delay: 0, endDelay: 0, iterations: 1 });
      }
      return origAnimate.call(this, keyframes, options);
    };
  }

  // -------------------- 4. Kill Smooth Scroll + Coalesce Auto-Scroll --------------------
  const scrollTimers = new WeakMap();
  function patchScrollMethod(proto, name, coalesce) {
    const orig = proto && proto[name];
    if (typeof orig !== 'function') return;
    proto[name] = function () {
      if (!active) return orig.apply(this, arguments);
      let args = arguments;
      if (args.length === 1 && args[0] && typeof args[0] === 'object' && args[0].behavior === 'smooth') {
        args = [Object.assign({}, args[0], { behavior: 'instant' })];
      }
      if (!coalesce || scrollMs <= 0 || now() - lastInputTs < 350) {
        return orig.apply(this, args);
      }
      const self = this;
      let recMap = scrollTimers.get(self);
      if (!recMap) {
        recMap = Object.create(null);
        scrollTimers.set(self, recMap);
      }
      let rec = recMap[name];
      if (!rec) {
        rec = { timer: 0, args: null, last: -1e9 };
        recMap[name] = rec;
      }
      const t = now();
      const rem = scrollMs - (t - rec.last);
      if (rem <= 0) {
        if (rec.timer) { clearTO(rec.timer); rec.timer = 0; rec.args = null; }
        rec.last = t;
        return orig.apply(self, args);
      }
      rec.args = args;
      if (!rec.timer) {
        rec.timer = setTO(() => {
          rec.timer = 0;
          const a = rec.args;
          rec.args = null;
          if (!a) return;
          rec.last = now();
          try { orig.apply(self, a); } catch (_) {}
        }, rem);
      }
    };
  }

  if (W.Element && W.Element.prototype) {
    patchScrollMethod(W.Element.prototype, 'scrollIntoView', true);
    patchScrollMethod(W.Element.prototype, 'scrollTo', true);
    patchScrollMethod(W.Element.prototype, 'scroll', true);
    patchScrollMethod(W.Element.prototype, 'scrollBy', false);
  }
  patchScrollMethod(W, 'scrollTo', true);
  patchScrollMethod(W, 'scroll', true);
  patchScrollMethod(W, 'scrollBy', false);

  // -------------------- 5. Single-Queue requestAnimationFrame Limiter --------------------
  let rafMap = new Map();
  let nextRafId = 1000000000;
  let rafScheduled = false;
  let lastRafTs = 0;

  const runRafBatch = () => {
    rafScheduled = false;
    if (rafMap.size === 0) return;
    const batch = rafMap;
    rafMap = new Map();
    const ts = now();
    lastRafTs = ts;
    batch.forEach((cb) => {
      try { cb(ts); } catch (e) { reportErr(e); }
    });
  };

  W.requestAnimationFrame = function requestAnimationFrame(cb) {
    if (typeof cb !== 'function' || !active || rafMs <= 0) return reqAF(cb);
    const id = ++nextRafId;
    rafMap.set(id, cb);
    if (!rafScheduled) {
      rafScheduled = true;
      const wait = rafMs - (now() - lastRafTs);
      if (wait <= 4) {
        reqAF(runRafBatch);
      } else {
        setTO(() => {
          if (rafMap.size === 0) {
            rafScheduled = false;
            return;
          }
          // Delegate to native rAF so Chromium suspends hidden/background tabs
          reqAF(runRafBatch);
        }, wait);
      }
    }
    return id;
  };

  W.cancelAnimationFrame = function cancelAnimationFrame(id) {
    if (!rafMap.delete(id)) canAF(id);
  };

  // -------------------- 6. Timer & Idle Callback Throttling --------------------
  let toWinStart = 0;
  let toCount = 0;

  W.setInterval = function setInterval(fn, delay) {
    let d = +delay;
    if (!(d > 0)) d = 0;
    if (active && intervalMin > 0 && d < intervalMin) d = intervalMin;
    if (arguments.length <= 2) return setIV(fn, d);
    const args = Array.prototype.slice.call(arguments);
    args[1] = d;
    return setIV.apply(null, args);
  };

  W.setTimeout = function setTimeout(fn, delay) {
    let d = +delay;
    if (!(d > 0)) d = 0;
    if (active && timeoutMin > 0 && d < timeoutMin) {
      const t = now();
      if (t - toWinStart > 200) {
        toWinStart = t;
        toCount = 0;
      }
      if (++toCount > timeoutBurst) d = timeoutMin;
    }
    if (arguments.length <= 2) return setTO(fn, d);
    const args = Array.prototype.slice.call(arguments);
    args[1] = d;
    return setTO.apply(null, args);
  };

  if (typeof W.requestIdleCallback === 'function') {
    const callRIC = W.requestIdleCallback.bind(W);
    W.requestIdleCallback = function requestIdleCallback(cb, options) {
      if (active && idleMin > 0 && options && typeof options === 'object') {
        const t = +options.timeout;
        if (t >= 0 && t < idleMin) {
          return callRIC(cb, { timeout: idleMin });
        }
      }
      return callRIC(cb, options);
    };
  }

  // -------------------- 7. MutationObserver Coalescer (contenteditable-safe) --------------------
  const OrigMO = W.MutationObserver;
  if (typeof OrigMO === 'function') {
    const moMap = new WeakMap();
    const origDisconnect = OrigMO.prototype.disconnect;
    const origTakeRecords = OrigMO.prototype.takeRecords;
    const MAX_MO_QUEUE = 4000;

    const moFlush = (obs, state) => {
      state.timer = 0;
      if (state.queue.length === 0) return;
      const batch = state.queue;
      state.queue = [];
      try { state.cb.call(obs, batch, obs); } catch (e) { reportErr(e); }
    };

    const WrappedMO = function MutationObserver(cb) {
      if (typeof cb !== 'function') return new OrigMO(cb);
      let state;
      const obs = new OrigMO((records, self) => {
        if (!active || moMs <= 0 || records.length === 0) {
          try { cb.call(self, records, self); } catch (e) { reportErr(e); }
          return;
        }
        // Keep typing/IME intact in ProseMirror/Lexical/contenteditable composers
        let ae;
        if (now() - lastTypingTs < 400 && (ae = doc.activeElement) && ae.isContentEditable) {
          const t = records[0].target;
          if (t && (ae.contains(t) || (t.contains && t.contains(ae)))) {
            if (state.timer) { clearTO(state.timer); state.timer = 0; }
            const batch = state.queue.length > 0 ? state.queue.concat(records) : records;
            state.queue = [];
            try { cb.call(self, batch, self); } catch (e) { reportErr(e); }
            return;
          }
        }
        const q = state.queue;
        for (let i = 0; i < records.length; i++) q.push(records[i]);
        if (q.length >= MAX_MO_QUEUE) {
          if (state.timer) clearTO(state.timer);
          moFlush(self, state);
        } else if (!state.timer) {
          state.timer = setTO(() => moFlush(self, state), moMs);
        }
      });
      state = { cb, queue: [], timer: 0 };
      moMap.set(obs, state);
      return obs;
    };
    WrappedMO.prototype = OrigMO.prototype;

    OrigMO.prototype.disconnect = function disconnect() {
      const state = moMap.get(this);
      if (state) {
        if (state.timer) { clearTO(state.timer); state.timer = 0; }
        state.queue.length = 0;
      }
      return origDisconnect.call(this);
    };

    OrigMO.prototype.takeRecords = function takeRecords() {
      const fresh = origTakeRecords.call(this);
      const state = moMap.get(this);
      if (!state) return fresh;
      if (state.timer) { clearTO(state.timer); state.timer = 0; }
      if (state.queue.length === 0) return fresh;
      const out = fresh.length > 0 ? state.queue.concat(fresh) : state.queue;
      state.queue = [];
      return out;
    };

    W.MutationObserver = WrappedMO;
  }

  // -------------------- 8. ResizeObserver & IntersectionObserver Deduplication --------------------
  const OrigRO = W.ResizeObserver;
  if (typeof OrigRO === 'function') {
    const roMap = new WeakMap();
    const origDisconnect = OrigRO.prototype.disconnect;
    const origUnobserve = OrigRO.prototype.unobserve;

    const roFlush = (obs, state) => {
      state.timer = 0;
      if (state.pending.size === 0) return;
      const batch = Array.from(state.pending.values());
      state.pending.clear();
      try { state.cb.call(obs, batch, obs); } catch (e) { reportErr(e); }
    };

    const WrappedRO = function ResizeObserver(cb) {
      if (typeof cb !== 'function') return new OrigRO(cb);
      let state;
      const obs = new OrigRO((entries, self) => {
        if (!active || roMs <= 0 || entries.length === 0) {
          try { cb.call(self, entries, self); } catch (e) { reportErr(e); }
          return;
        }
        const p = state.pending;
        for (let i = 0; i < entries.length; i++) p.set(entries[i].target, entries[i]);
        if (!state.timer) {
          state.timer = setTO(() => roFlush(self, state), roMs);
        }
      });
      state = { cb, pending: new Map(), timer: 0 };
      roMap.set(obs, state);
      return obs;
    };
    WrappedRO.prototype = OrigRO.prototype;

    OrigRO.prototype.disconnect = function disconnect() {
      const state = roMap.get(this);
      if (state) {
        if (state.timer) { clearTO(state.timer); state.timer = 0; }
        state.pending.clear();
      }
      return origDisconnect.call(this);
    };

    OrigRO.prototype.unobserve = function unobserve(target) {
      const state = roMap.get(this);
      if (state) state.pending.delete(target);
      return origUnobserve.call(this, target);
    };

    W.ResizeObserver = WrappedRO;
  }

  const OrigIO = W.IntersectionObserver;
  if (typeof OrigIO === 'function') {
    const ioMap = new WeakMap();
    const origDisconnect = OrigIO.prototype.disconnect;
    const origUnobserve = OrigIO.prototype.unobserve;
    const origTakeRecords = OrigIO.prototype.takeRecords;

    const ioFlush = (obs, state) => {
      state.timer = 0;
      if (state.pending.size === 0) return;
      const batch = Array.from(state.pending.values());
      state.pending.clear();
      try { state.cb.call(obs, batch, obs); } catch (e) { reportErr(e); }
    };

    const WrappedIO = function IntersectionObserver(cb, options) {
      if (typeof cb !== 'function') return new OrigIO(cb, options);
      let state;
      const obs = new OrigIO((entries, self) => {
        if (!active || ioMs <= 0 || entries.length === 0) {
          try { cb.call(self, entries, self); } catch (e) { reportErr(e); }
          return;
        }
        const p = state.pending;
        for (let i = 0; i < entries.length; i++) p.set(entries[i].target, entries[i]);
        if (!state.timer) {
          state.timer = setTO(() => ioFlush(self, state), ioMs);
        }
      }, options);
      state = { cb, pending: new Map(), timer: 0 };
      ioMap.set(obs, state);
      return obs;
    };
    WrappedIO.prototype = OrigIO.prototype;

    OrigIO.prototype.disconnect = function disconnect() {
      const state = ioMap.get(this);
      if (state) {
        if (state.timer) { clearTO(state.timer); state.timer = 0; }
        state.pending.clear();
      }
      return origDisconnect.call(this);
    };

    OrigIO.prototype.unobserve = function unobserve(target) {
      const state = ioMap.get(this);
      if (state) state.pending.delete(target);
      return origUnobserve.call(this, target);
    };

    if (origTakeRecords) {
      OrigIO.prototype.takeRecords = function takeRecords() {
        const fresh = origTakeRecords.call(this);
        const state = ioMap.get(this);
        if (!state) return fresh;
        if (state.timer) { clearTO(state.timer); state.timer = 0; }
        if (state.pending.size === 0) return fresh;
        const out = Array.from(state.pending.values());
        state.pending.clear();
        for (let i = 0; i < fresh.length; i++) out.push(fresh[i]);
        return out;
      };
    }

    W.IntersectionObserver = WrappedIO;
  }

  // -------------------- 9. Event Listener Throttler (scroll/resize/hover-move) --------------------
  const evStore = new WeakMap();
  function evKind(type) {
    if (type === 'scroll' || type === 'resize') return 1;
    if (type === 'mousemove' || type === 'pointermove') return 2;
    return 0;
  }

  W.EventTarget.prototype.addEventListener = function addEventListener(type, listener, options) {
    const kind = evKind(type);
    if (kind === 0 || !listener) {
      return origAdd.call(this, type, listener, options);
    }
    const isFn = typeof listener === 'function';
    if (!isFn && !(typeof listener === 'object' && typeof listener.handleEvent === 'function')) {
      return origAdd.call(this, type, listener, options);
    }
    const isObj = options && typeof options === 'object';
    if (isObj && options.once) {
      return origAdd.call(this, type, listener, options);
    }
    const capture = typeof options === 'boolean' ? options : !!(isObj && options.capture);
    const key = type + (capture ? '1' : '0');

    let byKey = evStore.get(this);
    if (!byKey) {
      byKey = new Map();
      evStore.set(this, byKey);
    }
    let byFn = byKey.get(key);
    if (!byFn) {
      byFn = new WeakMap();
      byKey.set(key, byFn);
    }
    let entry = byFn.get(listener);
    if (!entry) {
      let last = -1e9;
      let timer = 0;
      let lastEv = null;
      let lastCtx = null;
      const signal = isObj ? options.signal : null;
      const isMove = kind === 2;
      const invoke = (ctx, ev) => {
        if (isFn) listener.call(ctx, ev);
        else listener.handleEvent(ev);
      };
      const runTrailing = () => {
        timer = 0;
        const ev = lastEv;
        const ctx = lastCtx;
        lastEv = null;
        lastCtx = null;
        if (!ev || (signal && signal.aborted)) return;
        last = now();
        try { invoke(ctx, ev); } catch (e) { reportErr(e); }
      };
      const wrapped = function (ev) {
        const ms = isMove ? moveMs : eventMs;
        // Bypass throttling during active drags/selections (ev.buttons !== 0)
        if (!active || ms <= 0 || (isMove && ev.buttons !== 0)) {
          if (timer) { clearTO(timer); timer = 0; lastEv = lastCtx = null; }
          last = now();
          return invoke(this, ev);
        }
        const t = now();
        const rem = ms - (t - last);
        if (rem <= 0) {
          if (timer) { clearTO(timer); timer = 0; lastEv = lastCtx = null; }
          last = t;
          return invoke(this, ev);
        }
        lastEv = ev;
        lastCtx = this;
        if (!timer) timer = setTO(runTrailing, rem);
      };
      entry = {
        wrapped,
        cancel() {
          if (timer) { clearTO(timer); timer = 0; lastEv = lastCtx = null; }
        },
      };
      byFn.set(listener, entry);
    }
    return origAdd.call(this, type, entry.wrapped, options);
  };

  W.EventTarget.prototype.removeEventListener = function removeEventListener(type, listener, options) {
    if (listener && evKind(type) !== 0) {
      const byKey = evStore.get(this);
      if (byKey) {
        const capture = typeof options === 'boolean' ? options : !!(options && options.capture);
        const byFn = byKey.get(type + (capture ? '1' : '0'));
        if (byFn) {
          const entry = byFn.get(listener);
          if (entry) {
            entry.cancel();
            byFn.delete(listener);
            return origRemove.call(this, type, entry.wrapped, options);
          }
        }
      }
    }
    return origRemove.call(this, type, listener, options);
  };

  // -------------------- 10. MessageChannel Scheduler Throttle (React 18/19) --------------------
  const OrigMC = W.MessageChannel;
  const OrigMP = W.MessagePort;
  if (OrigMC && OrigMP && OrigMP.prototype.postMessage) {
    const mcPorts = new WeakSet();
    const dataPorts = new WeakSet();
    const origPost = OrigMP.prototype.postMessage;
    let msgWinStart = 0;
    let msgCount = 0;

    const WrappedMC = function MessageChannel() {
      const ch = new OrigMC();
      mcPorts.add(ch.port1);
      mcPorts.add(ch.port2);
      return ch;
    };
    WrappedMC.prototype = OrigMC.prototype;
    W.MessageChannel = WrappedMC;

    OrigMP.prototype.postMessage = function postMessage(message) {
      if (active && msgMs > 0 && mcPorts.has(this) && !dataPorts.has(this)) {
        if (arguments.length === 1 && (message === null || message === undefined)) {
          const t = now();
          const win = msgMs * 2 > 200 ? msgMs * 2 : 200;
          if (t - msgWinStart > win) {
            msgWinStart = t;
            msgCount = 0;
          }
          if (++msgCount > msgBurst) {
            const port = this;
            const val = message;
            setTO(() => {
              try { origPost.call(port, val); } catch (_) {}
            }, msgMs);
            return;
          }
        } else {
          // Real data/transfer port -> permanently bypass throttling
          dataPorts.add(this);
        }
      }
      return origPost.apply(this, arguments);
    };
  }

  // -------------------- 11. SSE / Fetch ReadableStream Chunk Coalescer --------------------
  const ReaderCtor = W.ReadableStreamDefaultReader;
  if (ReaderCtor && ReaderCtor.prototype && typeof ReaderCtor.prototype.read === 'function') {
    const origRead = ReaderCtor.prototype.read;
    const origCancel = ReaderCtor.prototype.cancel;
    const origReleaseLock = ReaderCtor.prototype.releaseLock;
    const readerMap = new WeakMap();
    const STREAM_FLUSH_BYTES = 65536; // Flush immediately on big downloads/media

    const clearStreamTimer = (st) => {
      if (st.timer) { clearTO(st.timer); st.timer = 0; }
    };

    const resolveDoneWaiters = (st) => {
      while (st.waiters.length > 0) {
        const w = st.waiters.shift();
        w.resolve({ done: true, value: undefined });
      }
    };

    const rejectWaiters = (st, err) => {
      st.hasError = false;
      st.pendingError = undefined;
      while (st.waiters.length > 0) {
        const w = st.waiters.shift();
        w.reject(err);
      }
    };

    const mergeChunks = (st) => {
      const len = st.chunks.length;
      let val;
      if (len === 1) {
        val = st.chunks[0]; // zero-copy fast path
      } else if (st.mode === 'bin') {
        const out = new W.Uint8Array(st.bytes);
        let off = 0;
        for (let i = 0; i < len; i++) {
          const c = st.chunks[i];
          out.set(c, off);
          off += c.byteLength;
        }
        val = out;
      } else {
        val = st.chunks.join('');
      }
      st.chunks.length = 0;
      st.bytes = 0;
      st.mode = '';
      return val;
    };

    const flushStream = (st) => {
      clearStreamTimer(st);
      if (st.waiters.length === 0) return;
      if (st.chunks.length > 0) {
        const w = st.waiters.shift();
        w.resolve({ done: false, value: mergeChunks(st) });
      }
      if (st.waiters.length > 0) {
        if (st.hasNext) {
          const v = st.nextChunk;
          st.hasNext = false;
          st.nextChunk = undefined;
          const w = st.waiters.shift();
          w.resolve({ done: false, value: v });
        } else if (st.pendingDone) {
          resolveDoneWaiters(st);
        } else if (st.hasError) {
          rejectWaiters(st, st.pendingError);
        }
      }
    };

    const pump = (reader, st) => {
      if (st.pumping || st.waiters.length === 0 || st.cancelled) return;
      if (st.pendingDone || st.hasError || st.hasNext) return;
      st.pumping = true;
      if (!st.inflight) {
        try {
          st.inflight = origRead.call(reader);
        } catch (err) {
          st.pumping = false;
          st.hasError = true;
          st.pendingError = err;
          flushStream(st);
          return;
        }
      }
      st.inflight.then(
        (res) => {
          st.inflight = null;
          st.pumping = false;
          if (st.cancelled) return;
          if (res.done) {
            st.pendingDone = true;
            if (st.chunks.length > 0) {
              flushStream(st);
            } else {
              clearStreamTimer(st);
              resolveDoneWaiters(st);
            }
            return;
          }
          const v = res.value;
          if (v instanceof W.Uint8Array) {
            if (st.mode === 'str') {
              st.hasNext = true;
              st.nextChunk = v;
              flushStream(st);
              return;
            }
            st.mode = 'bin';
            st.chunks.push(v);
            st.bytes += v.byteLength;
          } else if (typeof v === 'string') {
            if (st.mode === 'bin') {
              st.hasNext = true;
              st.nextChunk = v;
              flushStream(st);
              return;
            }
            st.mode = 'str';
            st.chunks.push(v);
            st.bytes += v.length;
          } else {
            if (st.chunks.length === 0) {
              clearStreamTimer(st);
              const w = st.waiters.shift();
              if (w) w.resolve(res);
              if (st.waiters.length > 0) pump(reader, st);
            } else {
              st.hasNext = true;
              st.nextChunk = v;
              flushStream(st);
            }
            return;
          }
          if (!active || !streamEnabled || streamMs <= 0 || st.bytes >= STREAM_FLUSH_BYTES) {
            flushStream(st);
            return;
          }
          if (st.waiters.length > 0) {
            if (!st.timer) {
              st.timer = setTO(() => flushStream(st), streamMs);
            }
            pump(reader, st);
          }
        },
        (err) => {
          st.inflight = null;
          st.pumping = false;
          if (st.cancelled) return;
          st.hasError = true;
          st.pendingError = err;
          if (st.chunks.length > 0) {
            flushStream(st);
          } else {
            clearStreamTimer(st);
            rejectWaiters(st, err);
          }
        }
      );
    };

    ReaderCtor.prototype.read = function read() {
      if (!(this instanceof ReaderCtor)) return origRead.call(this);
      let st = readerMap.get(this);
      if (!st) {
        if (!active || !streamEnabled || streamMs <= 0) {
          return origRead.call(this);
        }
        st = {
          chunks: [],
          bytes: 0,
          mode: '',
          timer: 0,
          waiters: [],
          inflight: null,
          pumping: false,
          pendingDone: false,
          hasError: false,
          pendingError: undefined,
          hasNext: false,
          nextChunk: undefined,
          cancelled: false,
        };
        readerMap.set(this, st);
      }

      if (st.chunks.length === 0) {
        if (st.hasNext) {
          const v = st.nextChunk;
          st.hasNext = false;
          st.nextChunk = undefined;
          return Promise.resolve({ done: false, value: v });
        }
        if (st.pendingDone) {
          return Promise.resolve({ done: true, value: undefined });
        }
        if (st.hasError) {
          const err = st.pendingError;
          st.hasError = false;
          st.pendingError = undefined;
          return Promise.reject(err);
        }
      }

      return new Promise((resolve, reject) => {
        st.waiters.push({ resolve, reject });
        if (st.chunks.length > 0) {
          if (
            st.pendingDone ||
            st.hasError ||
            st.bytes >= STREAM_FLUSH_BYTES ||
            !active ||
            !streamEnabled ||
            streamMs <= 0
          ) {
            flushStream(st);
          } else {
            if (!st.timer) st.timer = setTO(() => flushStream(st), streamMs);
            pump(this, st);
          }
        } else {
          pump(this, st);
        }
      });
    };

    if (origCancel) {
      ReaderCtor.prototype.cancel = function cancel() {
        const st = readerMap.get(this);
        if (st) {
          st.cancelled = true;
          clearStreamTimer(st);
          st.chunks.length = 0;
          st.bytes = 0;
          st.mode = '';
          st.hasNext = false;
          st.nextChunk = undefined;
          resolveDoneWaiters(st);
        }
        return origCancel.apply(this, arguments);
      };
    }

    if (origReleaseLock) {
      ReaderCtor.prototype.releaseLock = function releaseLock() {
        const st = readerMap.get(this);
        if (st) {
          clearStreamTimer(st);
          readerMap.delete(this);
        }
        return origReleaseLock.call(this);
      };
    }
  }

  // -------------------- 12. Tampermonkey Menu Controls --------------------
  function rebuildMenu() {
    if (!isTop || !gmReg) return;
    if (gmUnreg) {
      for (let i = 0; i < menuIds.length; i++) {
        try { gmUnreg(menuIds[i]); } catch (_) {}
      }
    }
    menuIds = [];
    for (const key of ['eco', 'heavy', 'extreme']) {
      const prefix = mode === key ? '✓ ' : '   ';
      menuIds.push(gmReg(`${prefix}Mode: ${PROFILES[key].label}`, () => {
        gmSet(K_MODE, key);
        applyProfile(key);
        rebuildMenu();
      }));
    }
    menuIds.push(gmReg(`${streamEnabled ? '✓' : '✗'} SSE Stream Batching: ${streamEnabled ? 'ON' : 'OFF'}`, () => {
      streamEnabled = !streamEnabled;
      gmSet(K_STREAM, streamEnabled);
      rebuildMenu();
    }));
    if (host) {
      menuIds.push(gmReg(`Pause CPU Shield on ${host} (reload)`, () => {
        const list = getDisabledList();
        if (!list.includes(host)) {
          list.push(host);
          gmSet(K_DISABLED, list);
        }
        W.location.reload();
      }));
    }
  }

  rebuildMenu();
})();