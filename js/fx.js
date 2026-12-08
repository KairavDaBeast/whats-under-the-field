/* FX layer for the drawing set. Attaches to window.LF and the lf:* events from js/main.js; it never edits the page.
   1 Lenis smooth scroll (fine desktop) and LF.scrollTo glide    2 plot choreography on lf:chapter (once the sheet has slid in)
   3 drafting cursor (fine pointers)                              4 field callouts over the kickoff plan
   5 review stamps on final                                       7 redline marker (#btn-redline, R, Esc)
   9 sheet-index progress hairline
   10 3D model note. Sound cues are sent to js/sound.js (LFSound).
   Every part feature-detects its library and no-ops when it is missing, under LF.reduced, or when LF.shot is set. */
(function () {
  'use strict';
  var LF = window.LF;
  if (!LF) return;
  var NS = 'http://www.w3.org/2000/svg';
  var G = window.gsap || null;
  var doc = document, body = document.body, root = document.documentElement;
  var reduced = !!LF.reduced, shot = !!LF.shot;
  var EASE = 'expo.out';
  var ON = !!G && !reduced && !shot;                                   // choreography, stamps, sheet motion
  var FINE = !!window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  var DECOR = FINE && !reduced && !shot;                               // cursor, callouts, Lenis
  var HAS_SPLIT = false, HAS_DRAW = false;

  var $ = function (s, r) { return (r || doc).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var easeSine = function (t) { return 0.5 - Math.cos(Math.PI * t) / 2; };   // glides: even enough that the slides at both ends and the flight in the middle each get their time
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };              // settling on a point without a pause first
  var wide = function () { return innerWidth > 820; };
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function svgEl(tag, attrs) { var e = doc.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function sfx(name, o) { try { if (window.LFSound) window.LFSound.play(name, o); } catch (e) { /* sound is optional */ } }
  function drawerOpen() { var d = $('#pressbox'); return !!d && d.classList.contains('open'); }
  function keysOpen() { var k = $('#keys'); return !!k && !k.hidden; }
  function throttle(fn, ms) { var last = 0; return function () { var n = Date.now(); if (n - last >= ms) { last = n; fn(); } }; }
  function safe(fn) { try { fn(); } catch (e) { if (window.console) console.warn('fx:', e); } }

  // ---------- library setup and the one filter the review stamps use ----------
  if (ON) {
    try {
      var plugins = [];
      if (window.SplitText) plugins.push(window.SplitText);
      if (window.DrawSVGPlugin) plugins.push(window.DrawSVGPlugin);
      if (plugins.length) G.registerPlugin.apply(G, plugins);
      HAS_SPLIT = !!window.SplitText;
      HAS_DRAW = !!window.DrawSVGPlugin;
    } catch (e) { HAS_SPLIT = false; HAS_DRAW = false; }
    root.classList.add('fx-on');
    body.insertAdjacentHTML('beforeend', '<svg class="fx-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute">' +
      '<filter id="fx-ink" x="-4%" y="-8%" width="108%" height="116%" color-interpolation-filters="sRGB">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G"/></filter></svg>');
  }

  // ---------- 2. plot choreography: every touched node is restored to its static state at the end ----------
  var seq = 0, run = null, saved = new Map();
  function touch(e) { if (e && !saved.has(e)) saved.set(e, e.getAttribute('style')); return e; }
  function restoreAll() {
    saved.forEach(function (style, e) {
      if (G) { try { G.killTweensOf(e); G.set(e, { clearProps: 'transform,opacity,clipPath,visibility,strokeDasharray,strokeDashoffset,borderColor' }); } catch (x) { /* ignore */ } }
      if (style === null) e.removeAttribute('style'); else e.setAttribute('style', style);
    });
    saved.clear();
  }
  var lagOff = false;
  function finish() {
    if (run) {
      try { run.tl.kill(); } catch (e) { /* ignore */ }
      run.undo.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
      run = null;
    }
    // the choreography is timed in real seconds: no lag smoothing while it runs (slow frames would stretch it)
    if (lagOff && G && G.ticker) { G.ticker.lagSmoothing(500, 33); lagOff = false; }
    $$('.sheet.fx-drawing').forEach(function (s) { s.classList.remove('fx-drawing'); });
    restoreAll();
  }
  function cloud(tl, p, t0) {
    touch(p);
    if (HAS_DRAW) { tl.fromTo(p, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.8, ease: EASE }, t0); return; }
    var L = p.getTotalLength ? p.getTotalLength() : 600;
    tl.fromTo(p, { strokeDasharray: L + ' ' + L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 0.8, ease: EASE }, t0);
  }
  // review stamps press in turn; tally numerals count up (final only)
  function stampsAndTally(tl, sec, undo, base) {
    var stamps = $$('#rows .srow .stamp', sec), gap = Math.min(0.11, 0.88 / Math.max(1, stamps.length - 1));
    stamps.forEach(function (st, i) {
      var t0 = base + i * gap;
      touch(st);
      tl.fromTo(st, { scale: 1.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: EASE, clearProps: 'transform,opacity' }, t0);
      tl.call(function () { st.classList.add('fx-ink', 'fx-edge'); sfx('stamp', { volume: 0.8 }); }, null, t0 + 0.16);
      tl.call(function () { st.classList.remove('fx-ink'); }, null, t0 + 0.2);
      tl.call(function () { st.classList.remove('fx-edge'); }, null, t0 + 0.42);
      undo.push(function () { st.classList.remove('fx-ink', 'fx-edge'); });
    });
    $$('#tot b', sec).forEach(function (b) {
      var to = parseInt(b.textContent, 10);
      if (!(to >= 0)) return;
      var o = { v: 0 };
      undo.push(function () { b.textContent = String(to); });
      b.textContent = '0';
      tl.to(o, { v: to, duration: 0.9, ease: EASE, onUpdate: function () { b.textContent = String(Math.round(o.v)); } }, base);
    });
  }
  // the things on a sheet that come up one after another, in reading order
  function units(sheet, title) {
    var out = [];
    $$('.body > *', sheet).forEach(function (n) {
      if (n === title || n.matches('.eyebrow')) return;
      if (n.matches('.keynotes')) out = out.concat($$('li', n));
      else if (n.matches('.cols')) out = out.concat($$(':scope > div', n));
      else if (n.matches('.rtop')) out = out.concat($$('.rview', n));
      else if (n.matches('.rgrid')) out = out.concat($$('.rleft > *, .rhead, #rows .srow, .rhint', n));
      else out.push(n);
    });
    return out;
  }
  function build(id, sec) {
    // paused until the sheet has slid onto the table (stage mode) or is really on screen (phones)
    var tl = G.timeline({ paused: true }), undo = [];
    run = { tl: tl, undo: undo, born: performance.now(), gate: function () { return onScreen(sec) && (!LF.vis || LF.vis(id) > 0.5); } };
    if (G.ticker && G.ticker.lagSmoothing) { G.ticker.lagSmoothing(0); lagOff = true; }
    tl.eventCallback('onComplete', function () { if (run && run.tl === tl) finish(); });
    var sheet = $('.sheet', sec);
    var title = $('.sheet h2', sec) || $('.coverblock h1', sec) || $('.rfiblock h2', sec);
    if (title) {
      var split = null;
      if (HAS_SPLIT) { try { split = new window.SplitText(title, { type: 'words,chars', mask: 'chars' }); } catch (e) { split = null; } }
      if (split) {
        undo.push(function () { try { split.revert(); } catch (e) { /* ignore */ } });
        tl.from(split.chars, { yPercent: 110, duration: 0.7, ease: EASE, stagger: 0.022 }, 0.08);
      } else {
        touch(title);
        tl.fromTo(title, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.7, ease: EASE, clearProps: 'clipPath' }, 0.08);
      }
    }
    if (!sheet) return;
    tl.call(function () { sfx('paper'); }, null, 0.01);
    var eb = $('.eyebrow', sheet);
    if (eb) { touch(eb); tl.fromTo(eb, { opacity: 0, x: -14 }, { opacity: 1, x: 0, duration: 0.5, ease: EASE, clearProps: 'opacity,transform' }, 0); }
    var us = units(sheet, title), step = Math.min(0.07, 0.7 / Math.max(1, us.length));
    us.forEach(function (u, i) {
      touch(u);
      tl.fromTo(u, { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 0.65, ease: EASE, clearProps: 'opacity,transform' }, 0.3 + i * step);
    });
    var after = 0.45 + us.length * step;
    $$('.dim', sec).forEach(function (d, i) {
      touch(d);
      tl.fromTo(d, { '--fx-dim': 0 }, { '--fx-dim': 1, duration: 0.7, ease: EASE }, after + i * 0.05);
    });
    var paths = $$('.revcloud svg.cloud path', sec);
    if (paths.length) tl.call(function () { sfx('plot'); }, null, after);
    paths.forEach(function (p, i) { cloud(tl, p, after + i * 0.1); });
    $$('.revnote', sec).forEach(function (n, i) {
      touch(n);
      tl.fromTo(n, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: EASE, clearProps: 'opacity' }, after + 0.35 + i * 0.1);
    });
    // the sequence strip: each step lands in order, the current one last
    $$('.tb .rev li, .tb .no', sheet).forEach(function (c, i) {
      touch(c);
      tl.fromTo(c, { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.45, ease: EASE, clearProps: 'opacity,transform' }, 0.5 + i * 0.14);
    });
    if (id === 'final') stampsAndTally(tl, sec, undo, 0.55 + us.length * step * 0.5);
  }
  function onScreen(sec) {
    var s = $('.sheet', sec) || $('.coverblock, .rfiblock', sec);
    if (!s) return true;
    var r = s.getBoundingClientRect();
    if (r.top > innerHeight * 0.88 || r.bottom < 0) return false;
    return !(s.id === 'board' && parseFloat(s.style.opacity || '1') < 0.25);
  }
  function gateTick() {
    if (!run || !run.gate) return;
    if (run.gate()) { run.gate = null; run.tl.play(); }
    else if (performance.now() - run.born > 8000) finish();           // never leave a sheet waiting in its hidden state
  }
  function choreograph(id) {
    finish();
    var sec = doc.getElementById(id);
    if (!sec || !ON) return;
    var my = ++seq;
    requestAnimationFrame(function () {
      if (my !== seq || !ON) return;
      try { build(id, sec); } catch (e) { finish(); if (window.console) console.warn('fx choreography:', e); }
    });
  }

  // ---------- 1. Lenis smooth scroll and the LF.scrollTo glide ----------
  var lenis = null, glideId = 0, glideHold = 0;                        // glideHold: until then the main loop may not stop Lenis
  function initLenis() {
    if (!window.Lenis || !FINE || reduced || shot || !wide()) return;
    // inner scrollers scroll natively, but only while they really have something to scroll
    $$('.specbook .body').forEach(function (n) { n.setAttribute('data-lenis-prevent', ''); });
    try {
      lenis = new window.Lenis({ duration: 1.2, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }, smoothWheel: true, autoRaf: false,
        prevent: function (n) { return !!n.matches && n.matches('.sheet .body') && n.scrollHeight > n.clientHeight + 8; } });
    } catch (e) { lenis = null; }
  }
  function cancelGlide() { if (glideId) cancelAnimationFrame(glideId); glideId = 0; glideHold = 0; }
  function glideTo(y, dur, fn) {
    cancelGlide();
    var y0 = window.scrollY, t0 = performance.now();
    var step = function (now) {
      var p = clamp((now - t0) / dur, 0, 1);
      window.scrollTo(0, y0 + (y - y0) * (fn || easeSine)(p));
      glideId = p < 1 ? requestAnimationFrame(step) : 0;
    };
    glideId = requestAnimationFrame(step);
  }
  function scrollTo(y, instant, dur, ease) {
    dur = dur > 0 ? dur : 1.9;   // seconds
    var fn = typeof ease === 'function' ? ease : ease === 'out' ? easeOut : easeSine;
    if (instant || reduced) {
      cancelGlide();
      if (lenis) { try { lenis.scrollTo(y, { immediate: true, force: true }); return; } catch (e) { /* fall through */ } }
      window.scrollTo(0, y);
      return;
    }
    if (lenis) {
      try {
        // a glide that starts while the spec book or the redline has Lenis stopped: start it first, and keep the
        // main loop from toggling it for the length of the glide (lenis.start() resets a running scrollTo)
        if (lenisStopped) { lenis.start(); lenisStopped = false; }
        glideHold = performance.now() + dur * 1000 + 400;
        lenis.scrollTo(y, { duration: dur, easing: fn, force: true });
        return;
      } catch (e) { /* fall through */ }
    }
    glideTo(y, dur * 1000, fn);
  }
  window.addEventListener('wheel', cancelGlide, { passive: true });
  window.addEventListener('touchstart', cancelGlide, { passive: true });

  // ---------- 3. drafting cursor (fine pointers) ----------
  var cur = null, curChip = null, cx = -100, cy = -100, dirty = true, stale = false, lastT = null, chipText = '', hoverPanel = 0;
  var hasHover = false, sceneKind = '', sceneK = 0;
  var ACT = 'button, a[href], [role=button], .print, .srow, .stop, .hood, .cite, .index a, .tool, input[type=range], .fx-call';
  var FORM = 'input, textarea, select, option, label, [contenteditable]';
  var NATIVE = '.hud, .index, .timer, .coverblock, .sheet, .plates, .endnote, .specbook, .keys, .tb, .answer, .rtable, .sat-credit';
  function verbFor(a) {
    if (a.matches('.fx-call')) return 'OPEN A-10' + a.getAttribute('data-k');
    if (a.matches('.index a')) return 'GO';
    if (a.matches('.print')) return 'DEVELOP';
    if (a.matches('.srow')) return 'OPEN';
    if (a.matches('.stop, .hood')) return 'SHOW';
    if (a.matches('.cite')) return 'SPEC';
    if (a.matches('input[type=range]')) return 'DRAG';
    if (a.matches('.tool')) return 'PRESS';
    if (a.matches('a')) return 'GO';
    return 'OPEN';
  }
  function nearPanel(x, y) {
    var S = LF.scene;
    if (!S || typeof S.anchor !== 'function') return 0;
    for (var k = 1; k <= 5; k++) {
      var a = S.anchor('panel-' + k);
      if (a.visible && Math.hypot(a.x - x, a.y - y) < 60) return k;
    }
    return 0;
  }
  // returns [mode, verb]: 'native' keeps the real cursor, 'bare' shows the crosshair, 'act' shows ring + verb
  function classify(t, x, y) {
    hoverPanel = 0;
    if (drawerOpen() || keysOpen()) return ['native', ''];
    if (!t || t.nodeType !== 1) return ['bare', ''];
    if (t.matches('input[type=range]')) return ['tag', 'DRAG'];
    if (t.closest(FORM)) return ['native', ''];
    var a = t.closest(ACT);
    if (a) return a.matches('.fx-call') ? ['act', verbFor(a)] : ['native', ''];
    if (rl.on && !t.closest(NATIVE)) return ['act', 'PEN'];
    if (t.closest(NATIVE)) return ['native', ''];
    if (t === root || t === body || t.tagName === 'CANVAS' || t.tagName === 'MAIN' || t.tagName === 'SECTION' || t.id === 'sat' || t.classList.contains('pin')) {
      var k = hasHover ? (sceneKind === 'panel' ? sceneK : 0) : nearPanel(x, y);
      if (k) { hoverPanel = k; return ['act', 'OPEN A-10' + k]; }
      if (sceneKind === 'scoreboard') return ['act', 'OPEN FINAL SCORE'];
      if (sceneKind === 'pressbox') return ['act', 'OPEN SOURCES'];
      return ['bare', ''];
    }
    return ['native', ''];
  }
  function applyCursor() {
    if (!cur || !dirty || cx < 0) return;                              // nothing is hidden before the pointer has moved
    dirty = false;
    if (stale) { stale = false; lastT = doc.elementFromPoint(cx, cy); }   // the page moved under a still pointer
    var c = classify(lastT, cx, cy), mode = c[0], show = mode !== 'native';
    cur.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0)';
    cur.classList.toggle('on', show);
    cur.classList.toggle('act', mode === 'act');
    cur.classList.toggle('tag', mode === 'tag');                       // label only: the native cursor stays
    root.classList.toggle('fx-cursor-hide', show && mode !== 'tag');
    var txt = c[1];
    if (hoverPanel && callWrap && callWrap.classList.contains('on')) txt = '';   // that panel's callout already names it
    if (txt !== chipText) { chipText = txt; curChip.textContent = txt; }
  }
  function buildCursor() {
    cur = el('div', 'fx-cur'); cur.setAttribute('aria-hidden', 'true');
    cur.innerHTML = '<span class="fx-cur-x"></span><span class="fx-cur-ring"></span><span class="fx-cur-chip"></span>';
    curChip = cur.querySelector('.fx-cur-chip');
    body.appendChild(cur);
    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      cx = e.clientX; cy = e.clientY; lastT = e.target; dirty = true;
    }, { passive: true });
    window.addEventListener('scroll', function () { stale = true; dirty = true; }, { passive: true });
    root.addEventListener('pointerleave', function () { cur.classList.remove('on'); root.classList.remove('fx-cursor-hide'); });
  }

  // ---------- 4. field callouts: A-101..A-105 over the kickoff plan, positioned from the 3D anchors ----------
  var calls = [], callWrap = null, callTag = 0;
  function buildCallouts() {
    callWrap = el('div', 'fx-callouts'); callWrap.setAttribute('aria-hidden', 'true');
    var lead = svgEl('svg', { 'class': 'fx-lead' });
    callWrap.appendChild(lead);
    for (var k = 1; k <= 5; k++) {
      var a = $('.index a[data-ch="panel-' + k + '"]');
      if (!a) continue;
      var no = a.getAttribute('data-no') || '', yrs = (a.querySelector('span') || {}).textContent || '';
      var title = ((a.querySelector('.tip') || {}).textContent || '').replace(/^\s*\d\s*·\s*/, '');
      var b = el('button', 'fx-call'); b.type = 'button'; b.tabIndex = -1; b.setAttribute('data-k', k);
      var bub = el('span', 'fx-bub');
      bub.appendChild(el('i', '', String(k))); bub.appendChild(el('i', '', no.slice(-3)));
      var tag = el('span', 'fx-tag');
      tag.appendChild(el('b', '', no)); tag.appendChild(el('span', 'fx-t', title)); tag.appendChild(el('small', '', yrs));
      b.appendChild(bub); b.appendChild(tag);
      b.addEventListener('click', (function (n) { return function () { sfx('door'); LF.go('panel-' + n); }; })(k));
      callWrap.appendChild(b);
      var line = svgEl('line', {}), dot = svgEl('circle', { r: 2.5 });
      lead.appendChild(line); lead.appendChild(dot);
      calls.push({ k: k, btn: b, tag: tag, line: line, dot: dot });
    }
    body.appendChild(callWrap);
  }
  function wantCallouts() {
    return !!callWrap && (LF.current === 'kickoff' || LF.current === 'legend') && wide() && !!LF.scene && typeof LF.scene.anchor === 'function' &&
      (!LF.vis || LF.vis(LF.current) > 0.98);
  }
  // free band between the kickoff sheet and its plates; bubbles never sit under either
  function placeCallouts() {
    var S = LF.scene, sec = doc.getElementById(LF.current), s = sec && $('.sheet', sec);
    if (!s) return false;
    var left = s.getBoundingClientRect().right + 16;
    var plate = $('.plates > *', sec);
    var right = (plate ? plate.getBoundingClientRect().left : innerWidth - 120) - 14;
    if (!callTag) callTag = Math.max.apply(null, calls.map(function (c) { return c.tag.offsetWidth; }).concat(0)) || 180;   // widest tag sets the column
    var need = 42 + 10 + callTag;
    if (right - left < need) return false;
    var list = calls.map(function (c) { var a = S.anchor('panel-' + c.k); return { c: c, ax: a.x, ay: a.y, vis: a.visible }; });
    // not yet: the camera has not rendered (anchors are NaN). Not here: on a narrower screen the bubbles
    // could not stand clear of the yard numerals they label (the numerals and the cursor chip still name the panels)
    var axMax = Math.max.apply(null, list.map(function (q) { return q.ax; }));
    if (list.some(function (q) { return !isFinite(q.ax) || !isFinite(q.ay); }) || right - need + 21 < axMax + 56) return false;
    list.sort(function (q, r) { return q.ay - r.ay; });
    var prev = -1e9;
    list.forEach(function (q) {
      var y = clamp(Math.max(q.ay, prev + 66), 48, innerHeight - 48);
      prev = y;
      var bx = clamp(q.ax + 120, left + 21, right - need + 21), c = q.c, d = q.vis ? '' : 'none';
      c.btn.style.transform = 'translate3d(' + (bx - 21) + 'px,' + (y - 21) + 'px,0)';
      c.line.setAttribute('x1', q.ax); c.line.setAttribute('y1', q.ay); c.line.setAttribute('x2', bx); c.line.setAttribute('y2', y);
      c.dot.setAttribute('cx', q.ax); c.dot.setAttribute('cy', q.ay);
      c.btn.style.display = d; c.line.style.display = d; c.dot.style.display = d;
      c.btn.classList.toggle('hot', (hoverPanel || (sceneKind === 'panel' ? sceneK : 0)) === c.k);
    });
    return true;
  }

  // ---------- 5/10. model note and 3D scene hooks ----------
  var note = null, noteDone = false, noteNoGL = false;
  function buildNote() {
    note = el('div', 'fx-note', 'PLOTTING 3D MODEL…'); note.setAttribute('aria-hidden', 'true');
    body.appendChild(note);
  }
  function noteOff() {
    if (!note || noteDone) return;
    noteDone = true; note.classList.add('done');
    setTimeout(function () { if (note) note.remove(); note = null; }, 700);
  }
  function noteTick() {
    if (!note || noteDone) return;
    if (LF.scene) { noteOff(); return; }
    if (!noteNoGL && body.classList.contains('no-webgl')) {
      noteNoGL = true; note.textContent = 'MODEL UNAVAILABLE · SHEETS STILL WORK';
      setTimeout(noteOff, 6000);                                       // said once, then out of the way of the sheets
    }
  }
  function sceneReady(api) {
    if (api && typeof api.onPick === 'function') api.onPick(function (kind) { if (kind === 'panel') sfx('door'); });
    if (api && typeof api.onHover === 'function') {
      hasHover = true;
      api.onHover(function (kind, k) { sceneKind = kind || ''; sceneK = kind === 'panel' ? (+k || 0) : 0; dirty = true; });
    }
    noteTick();
  }

  // ---------- 7. redline marker (presenter) ----------
  var rl = { on: false, cv: null, cx: null, strokes: [], cur: null, drawing: false, btn: null };
  function rlDraw() {
    var c = rl.cx;
    c.clearRect(0, 0, innerWidth, innerHeight);
    c.strokeStyle = '#ff8a73'; c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round';
    rl.strokes.forEach(function (s) {
      var p = s.pts;
      c.beginPath(); c.moveTo(p[0][0], p[0][1]);
      if (p.length === 1) c.lineTo(p[0][0] + 0.01, p[0][1]);
      for (var i = 1; i < p.length - 1; i++) {
        c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      }
      if (p.length > 1) c.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
      c.stroke();
    });
  }
  function rlSize() {
    if (!rl.cx) return;
    var d = Math.min(2, window.devicePixelRatio || 1);
    rl.cv.width = Math.round(innerWidth * d); rl.cv.height = Math.round(innerHeight * d);
    rl.cx.setTransform(d, 0, 0, d, 0, 0);
    rlDraw();
  }
  function rlSet(on) {
    if (!rl.cx) return;
    rl.on = !!on;
    rl.cv.classList.toggle('on', rl.on);
    if (rl.btn) rl.btn.setAttribute('aria-pressed', String(rl.on));
    root.classList.toggle('fx-pen', rl.on);
    dirty = true;
  }
  function rlClear(off) { rl.strokes = []; rl.cur = null; if (rl.cx) rlDraw(); if (off) rlSet(false); }
  function buildRedline() {
    rl.btn = $('#btn-redline');
    rl.cv = el('canvas', 'fx-redline'); rl.cv.setAttribute('aria-hidden', 'true');
    body.appendChild(rl.cv);
    rl.cx = rl.cv.getContext ? rl.cv.getContext('2d') : null;
    if (!rl.cx) { if (rl.btn) rl.btn.hidden = true; return; }
    rl.cv.addEventListener('pointerdown', function (e) {
      if (!rl.on) return;
      e.preventDefault();
      try { rl.cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      rl.cur = { pts: [[e.clientX, e.clientY]] }; rl.strokes.push(rl.cur); rl.drawing = true;
    });
    rl.cv.addEventListener('pointermove', function (e) {
      if (!rl.drawing || !rl.cur) return;
      var p = rl.cur.pts, q = p[p.length - 1];
      if (Math.hypot(e.clientX - q[0], e.clientY - q[1]) < 1.5) return;
      p.push([e.clientX, e.clientY]);
      rlDraw();
    });
    var up = function () { rl.drawing = false; rl.cur = null; };
    rl.cv.addEventListener('pointerup', up);
    rl.cv.addEventListener('pointercancel', up);
    if (rl.btn) rl.btn.addEventListener('click', function () { rlSet(!rl.on); });
    window.addEventListener('resize', rlSize);
    window.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'r' || e.key === 'R') rlSet(!rl.on);
      else if (e.key === 'Escape' && (rl.on || rl.strokes.length)) rlClear(true);
    });
    rlSize();
  }

  // ---------- 9. sheet-index progress hairline ----------
  var prog = null, progLast = -1;
  function buildProgress() {
    var ix = $('.index'); if (!ix) return;
    prog = el('div', 'fx-prog'); prog.setAttribute('aria-hidden', 'true');
    prog.appendChild(el('i'));
    ix.appendChild(prog);
  }
  function progressValue() {
    var ids = LF.ids, n = ids.length - 1;
    if (n < 1) return 0;
    var i = Math.max(0, ids.indexOf(LF.current)), y = window.scrollY;
    var a = LF.holdY(ids[i]), b = i < n ? LF.holdY(ids[i + 1]) : a;
    var f = b > a ? clamp((y - a) / (b - a), 0, 1) : (i < n ? 0 : 1);
    return clamp((i + f) / n, 0, 1);
  }
  function progTick() {
    if (!prog) return;
    var p = progressValue();
    if (Math.abs(p - progLast) > 0.001) { progLast = p; prog.style.setProperty('--p', p.toFixed(4)); }
  }

  // ---------- main loop: Lenis, cursor, callouts, progress, model note ----------
  var lenisStopped = false, lastBlocked = false, lenisClock = 0, lastFrame = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (lenis) {
      // feed Lenis a clamped clock so a slow frame cannot finish a glide in one step
      lenisClock += Math.min(50, lastFrame ? t - lastFrame : 16);
      lastFrame = t;
      try { lenis.raf(lenisClock); } catch (e) { /* ignore */ }
    }
    var blocked = drawerOpen() || keysOpen() || rl.on;
    if (blocked !== lastBlocked) { lastBlocked = blocked; dirty = true; }
    if (lenis && blocked !== lenisStopped && performance.now() > glideHold) {
      lenisStopped = blocked;
      try { if (blocked) lenis.stop(); else lenis.start(); } catch (e) { /* ignore */ }
    }
    gateTick();
    applyCursor();
    progTick();
    if (callWrap) callWrap.classList.toggle('on', !!(wantCallouts() && placeCallouts()));
    noteTick();
  }

  // ---------- events from js/main.js ----------
  var prevId = '';
  doc.addEventListener('lf:chapter', function (e) {
    var id = (e.detail && e.detail.id) || '';
    if (rl.cx && (rl.on || rl.strokes.length)) rlClear(true);
    if (prevId === 'top' && id === 'kickoff') sfx('crowd');
    prevId = id;
    if (ON) choreograph(id);
    dirty = true;
  });
  doc.addEventListener('lf:scene', function (e) { sceneReady(e.detail && e.detail.api); });

  // ---------- init ----------
  LF.scrollTo = scrollTo;
  if (FINE && !shot) safe(buildCallouts);                              // static labels: fine under reduced motion too
  if (DECOR) {
    safe(buildCursor);
    safe(initLenis);
  }
  safe(buildProgress);
  if (!shot) safe(buildNote);
  safe(buildRedline);
  var tsRange = $('#ts-range');
  if (tsRange) tsRange.addEventListener('input', throttle(function () { sfx('tick', { volume: 0.5 }); }, 90));
  $$('.timeslider .stop').forEach(function (b) { b.addEventListener('click', function () { sfx('tick', { volume: 0.7 }); }); });
  if (LF.scene) safe(function () { sceneReady(LF.scene); });
  requestAnimationFrame(loop);
})();
