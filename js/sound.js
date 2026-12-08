/* Sound for the drawing set. OFF by default. window.LFSound = { enabled, toggle(), play(name, opts) }.
   Each sound tries snd/<name>.mp3 first; if the file is missing it plays a quiet WebAudio substitute.
   Nothing plays until the viewer turns sound on (#btn-sound or the M key). */
(function () {
  'use strict';
  var KEY = 'lf-sound';
  var NAMES = ['stamp', 'paper', 'plot', 'door', 'tick', 'crowd'];
  var GAP = { tick: 60, paper: 450, plot: 300, door: 400, crowd: 3000 };   // ms: a fly-past of several sheets must not machine-gun
  // ponytail: no snd/ folder ships with the site, so every sound starts out "missing" and goes straight to the synth
  // (no file-not-found errors, no wait). If mp3 files are added to snd/ later, set this back to {}.
  var on = false, ctx = null, missing = { stamp: 1, paper: 1, plot: 1, door: 1, tick: 1, crowd: 1 }, last = {};
  try { on = localStorage.getItem(KEY) === '1'; } catch (e) { on = false; }

  function audioCtx() {
    if (ctx) return ctx;
    try { var C = window.AudioContext || window.webkitAudioContext; ctx = C ? new C() : null; } catch (e) { ctx = null; }
    return ctx;
  }
  // a short burst of filtered noise with a quick attack and decay
  function burst(c, t, dur, freq, q, type, peak, sweepTo) {
    var n = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.03, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(t); src.stop(t + dur + 0.02);
  }
  function tone(c, t, freq, dur, peak, sweepTo) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  var SYN = {
    stamp: function (c, t, v) { tone(c, t, 150, 0.14, 0.09 * v, 55); burst(c, t, 0.05, 1600, 0.8, 'bandpass', 0.05 * v); },
    paper: function (c, t, v) { burst(c, t, 0.42, 2600, 0.6, 'highpass', 0.04 * v, 1400); },
    plot: function (c, t, v) { tone(c, t, 2400, 0.03, 0.012 * v); },
    door: function (c, t, v) { burst(c, t, 0.7, 260, 0.9, 'lowpass', 0.07 * v, 90); tone(c, t, 80, 0.6, 0.04 * v, 60); },
    tick: function (c, t, v) { tone(c, t, 1900, 0.02, 0.025 * v); },
    crowd: function (c, t, v) { burst(c, t, 1.4, 900, 0.7, 'bandpass', 0.05 * v, 1400); }
  };

  function synth(name, v) {
    var c = audioCtx();
    if (!c) return;
    try { if (c.state === 'suspended') c.resume(); } catch (e) { /* ignore */ }
    SYN[name](c, c.currentTime + 0.01, v);
  }
  function play(name, opts) {
    if (!on || NAMES.indexOf(name) < 0) return;
    var v = opts && opts.volume != null ? +opts.volume : 1;
    var now = performance.now();
    if (now - (last[name] || -1e9) < (GAP[name] || 0)) return;
    last[name] = now;
    if (missing[name]) { synth(name, v); return; }
    try {
      var a = new Audio('snd/' + name + '.mp3');
      a.volume = Math.min(1, 0.7 * v);
      var p = a.play();
      if (p && p.catch) p.catch(function (err) {
        if (!err || err.name !== 'NotAllowedError') missing[name] = true;
        synth(name, v);
      });
    } catch (e) { missing[name] = true; synth(name, v); }
  }
  function set(v) {
    on = !!v;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* private window: fine */ }
    var b = document.getElementById('btn-sound');
    if (b) b.setAttribute('aria-pressed', String(on));
    if (on) { audioCtx(); play('tick'); }
  }

  var btn = document.getElementById('btn-sound');
  if (btn) {
    btn.setAttribute('aria-pressed', String(on));
    btn.addEventListener('click', function () { set(!on); });
  }
  window.addEventListener('keydown', function (e) {
    if ((e.key !== 'm' && e.key !== 'M') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    set(!on);
  });
  window.LFSound = {
    get enabled() { return on; },
    toggle: function () { set(!on); return on; },
    play: play
  };
})();
