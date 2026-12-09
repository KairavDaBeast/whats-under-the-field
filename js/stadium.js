/* stadium.js - procedural model of Lumen Field, drawn as its own cyanotype blueprint (classic script).
   Exposes window.StadiumScene = { create(canvas, options) } -> Promise<api>.
   Units: meters. Origin = field center, +x east, +z south, +y up.
   api: setStory(t), setPointer(nx,ny), onPick(fn(kind,k)), onHover(fn(kind,k) | fn(null)), setSiteYear(year | null),
        setScoreboard(rows, summary), anchor(name), setTopDownHalfHeight(m), setQuality(q), resize(), dispose(). */
(function () {
  'use strict';

  var GROUND = -3.6;            // city ground sits below the 3 m compartments
  var YD = 0.9144;
  var PANEL_D = 20 * YD;        // 18.288 m
  var FIELD_W = 48.768;
  var GOAL = 50 * YD;           // 45.72 m, goal line distance from midfield
  var OPEN_DEG = 115;           // trapdoor opening angle at t = k + 1
  var YEARS = [1936, 1998, 2000, 2002, 2025];
  // Kingdome, read from img/aerial/1998.jpg (1600x1100 px, 0.75 m/px, image centre = field centre, north up).
  // Roof outline centred near px (792, 492), radius about 134 px. Eyeballed, +-5 m. North is -z.
  var DOME = { x: -6, z: -43.5, R: 100.5, top: GROUND + 76 };
  var SITE_C = { x: -3, z: -18 };                       // centre of the framed site (Kingdome + current stadium)
  var SITE_TILT = 35 * Math.PI / 180;                   // overview camera, degrees from vertical
  var PERIOD = [4.2, 5.0, 3.6, 4.6, 5.6];               // living-prop loop periods (s), all within 3..6 s

  // one ink on Prussian blue
  var BG = '#0d2c52', FILL = '#10345f', RAISED = '#14406f', DEEP = '#0a2547', SHEET = '#0f3360';
  var INK = '#e9f0f4', INK2 = '#8fb6d8', RED = '#f04e30';
  var DISPLAY = '"Archivo", "Arial Narrow", sans-serif';
  var MONO = '"Overpass Mono", Consolas, monospace';
  function disp(px) { return 'condensed 800 ' + px + 'px ' + DISPLAY; }
  function mono(w, px) { return w + ' ' + px + 'px ' + MONO; }

  function panelZ(k) { return GOAL - PANEL_D * (k - 0.5); } // panel 1 = south (+z)
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function easeOut3(x) { return 1 - Math.pow(1 - clamp(x, 0, 1), 3); }
  // living-prop phase: fill over the first half of the loop, hold, drain in the last 15 %
  function phaseFill(u) { if (u < 0.5) return sstep(0, 0.5, u); if (u < 0.85) return 1; return 1 - sstep(0.85, 1, u); }
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function cnv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function threeReady() {
    return new Promise(function (res) {
      if (window.THREE) return res();
      window.addEventListener('three-ready', function () { res(); }, { once: true });
    });
  }
  function fontsReady() {
    if (!document.fonts || !document.fonts.ready) return Promise.resolve();
    // canvas-only faces are lazy: ask for them explicitly, then wait for the set (capped)
    var loads = document.fonts.load ? [disp(100), mono(500, 20), mono(700, 20)].map(function (f) {
      return document.fonts.load(f).catch(function () {});
    }) : [];
    return Promise.race([Promise.all(loads).then(function () { return document.fonts.ready; }),
      new Promise(function (r) { setTimeout(r, 1500); })]);
  }

  window.StadiumScene = {
    create: function (canvas, options) {
      return threeReady().then(fontsReady).then(function () { return build(canvas, options || {}); });
    }
  };

  function build(canvas, opt) {
    var THREE = window.THREE, ADD = window.THREE_ADDONS || {};
    var V3 = THREE.Vector3;
    var reduced = !!opt.reducedMotion;
    var quality = opt.quality === 'low' ? 'low' : 'high';
    var rand = rng(1997);

    // loop / state (declared up front: resize() and the frame loop run during build)
    var time = 0, lastNow = 0, raf = 0, timer = 0, disposed = false;
    var story = 0, pointer = { x: 0, y: 0 }, camPos = new V3(), camLook = new V3(), camUp = new V3(0, 0, -1), first = true;
    var topHalf = 225, TILT = 30 * Math.PI / 180, LOOK_Y = 3;
    var siteYear = null, siteStartT = 0, siteRelax = false, implode = null, build = null, lumen = null, rewind = null, driftAmt = 0;
    var hovered = null, hoverFns = [], pickFns = [], downAt = null, sweepOn = false;
    var PROPS = [null, null, null, null, null];           // per-panel living-prop loops: { step(u), finish() }

    // ---------- renderer / scene ----------
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping; // flat fills must land on their exact hex
    var maxAniso = renderer.capabilities.getMaxAnisotropy();

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.FogExp2(BG, 0.00042);
    var camera = new THREE.PerspectiveCamera(42, 1, 1, 7000);

    // every stadium member lives in STAD, so the site years can hide it or grow it from the ground
    var STAD = new THREE.Group(); scene.add(STAD);
    var layer = scene;                                   // default parent for add(); switched to STAD for the stadium
    var HERO = !!(ADD.LineSegments2 && ADD.LineSegmentsGeometry && ADD.LineMaterial);
    var heroMats = [];
    function inStad(o) { for (var p = o; p; p = p.parent) if (p === STAD) return true; return false; }

    function tex(c, rx, ry) {
      var t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry || rx); }
      return t;
    }
    // unlit drawing fill; nothing in this scene is lit
    function mat(color, ex) { var m = new THREE.MeshBasicMaterial(ex || {}); m.color.set(color || FILL); return m; }
    function texMat(c, ex, rx, ry) { ex = ex || {}; ex.map = tex(c, rx, ry); return mat('#ffffff', ex); }
    function add(geo, m, parent) { var o = new THREE.Mesh(geo, m); (parent || layer).add(o); return o; }
    function lineMat(color, op) { return new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: op, depthWrite: false }); }
    // crisp 1.6 px linework for the stadium itself (LineSegments2); width is in CSS px, resize() keeps resolution current
    function heroMat(color, op) {
      var m = new ADD.LineMaterial({ linewidth: 1.6, transparent: true, opacity: op, depthWrite: false });
      m.color.set(color); m.resolution.set(1, 1); heroMats.push(m); return m;
    }
    var LINE = lineMat(INK, 0.75), LINE_FAR = lineMat(INK2, 0.35), LINE_HOT = lineMat('#ffffff', 1);
    var HERO_LINE = HERO ? heroMat(INK, 0.75) : null, HERO_HOT = HERO ? heroMat('#ffffff', 1) : null;
    var inkMat = mat('#c3d3e2'); inkMat.userData.noEdges = true; // thin members are drawn solid in ink
    var cINK = new THREE.Color(INK), cWHITE = new THREE.Color('#ffffff'), tmpC = new THREE.Color();

    // ---------- ground: blue sheet with a construction grid (10 m faint, 50 m strong) ----------
    (function () {
      var c = cnv(500, 500), g = c.getContext('2d'); // one 50 m tile at 10 px/m
      g.fillStyle = BG; g.fillRect(0, 0, 500, 500);
      g.fillStyle = 'rgba(143,182,216,0.2)';
      for (var i = 100; i < 500; i += 100) { g.fillRect(i - 1, 0, 2, 500); g.fillRect(0, i - 1, 500, 2); }
      g.fillStyle = 'rgba(143,182,216,0.45)'; g.fillRect(0, 0, 500, 3); g.fillRect(0, 0, 3, 500);
      var gr = add(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), texMat(c, {}, 180, 180));
      gr.position.y = GROUND; gr.userData.noEdges = true;
      var bay = add(new THREE.PlaneGeometry(4000, 7000).rotateX(-Math.PI / 2), mat(DEEP));
      bay.position.set(-420 - 2000, GROUND + 0.5, -600); bay.userData.line = LINE_FAR;
    })();

    // ---------- field ----------
    layer = STAD;
    var surround = mat(FILL);
    [[-42.4, 0, 36, 170], [42.4, 0, 36, 170], [0, -65.4, FIELD_W, 39.4], [0, 65.4, FIELD_W, 39.4]].forEach(function (s) {
      var m = add(new THREE.PlaneGeometry(s[2], s[3]).rotateX(-Math.PI / 2), surround);
      m.position.set(s[0], 0.2, s[1]); m.userData.line = LINE_FAR;
    });

    function panelCanvas(k) {
      var W = 1024, H = 384, ppm = W / FIELD_W, ypx = YD * ppm, bg = k % 2 ? '#11396a' : '#0f3360';
      var c = cnv(W, H), g = c.getContext('2d');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = INK;
      [0, 1.8 * ppm - 3, W - 1.8 * ppm, W - 3].forEach(function (x) { g.fillRect(x, 0, 3, H); }); // sideline border, drawn as two lines
      for (var yd = 0; yd <= 20; yd++) {
        var y = H - yd * ypx;
        if (yd % 5 === 0) {
          if (yd === 20 && k !== 5) continue;
          g.fillRect(0, Math.min(H - 4, Math.max(0, y - 2)), W, 4);
        } else {
          g.fillRect(1.8 * ppm, y - 1, 0.6 * ppm, 2); g.fillRect(W - 2.4 * ppm, y - 1, 0.6 * ppm, 2);
          g.fillRect(21.56 * ppm - 6, y - 1, 12, 2); g.fillRect(W - 21.56 * ppm - 6, y - 1, 12, 2);
        }
      }
      g.save();
      g.font = disp(330); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = bg; g.fillText(String(k), W / 2, H / 2 + 14);      // mask the yard lines inside the numeral
      g.lineWidth = 5; g.strokeStyle = INK; g.strokeText(String(k), W / 2, H / 2 + 14);
      g.restore();
      g.font = mono(500, 15); g.fillStyle = INK2; g.textBaseline = 'top';
      g.fillText('PANEL 0' + k + ' / 05  ·  20 YD × 53 1/3 YD  ·  HINGED', 1.8 * ppm + 12, 10);
      return c;
    }
    // underside of a turf panel: perimeter frame, joists ~3 m o.c., mid-span bridging, X-braces in end + centre bays
    function undersideCanvas() {
      var W = 1024, H = 384, ppm = W / FIELD_W, c = cnv(W, H), g = c.getContext('2d');
      var f = 0.6 * ppm, n = Math.round(FIELD_W / 3), step = (W - 2 * f) / n, jw = 0.3 * ppm, mid = H / 2;
      g.fillStyle = SHEET; g.fillRect(0, 0, W, H);
      g.strokeStyle = INK; g.lineWidth = 3;
      g.strokeRect(2, 2, W - 4, H - 4); g.strokeRect(f, f, W - 2 * f, H - 2 * f);
      g.lineWidth = 2;
      for (var i = 1; i < n; i++) g.strokeRect(f + i * step - jw / 2, f, jw, H - 2 * f);
      for (var b = 0; b < n; b++) {
        var x0 = b ? f + b * step + jw / 2 : f, x1 = b < n - 1 ? f + (b + 1) * step - jw / 2 : W - f;
        g.strokeStyle = INK; g.beginPath();
        g.moveTo(x0, mid - jw / 2); g.lineTo(x1, mid - jw / 2); g.moveTo(x0, mid + jw / 2); g.lineTo(x1, mid + jw / 2); g.stroke();
        if (b === 0 || b === n - 1 || b === n / 2 - 1 || b === n / 2) {
          g.strokeStyle = INK2; g.beginPath();
          g.moveTo(x0, f); g.lineTo(x1, mid - jw / 2); g.moveTo(x1, f); g.lineTo(x0, mid - jw / 2);
          g.moveTo(x0, mid + jw / 2); g.lineTo(x1, H - f); g.moveTo(x1, mid + jw / 2); g.lineTo(x0, H - f); g.stroke();
        }
      }
      return c;
    }
    function endZoneCanvas(flip) {
      var W = 1024, H = 192, c = cnv(W, H), g = c.getContext('2d');
      g.fillStyle = SHEET; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(143,182,216,0.2)'; g.lineWidth = 2;
      for (var i = -H; i < W; i += 22) { g.beginPath(); g.moveTo(i, H); g.lineTo(i + H, 0); g.stroke(); } // section hatch
      g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(6, 6, W - 12, H - 12);
      g.save(); g.translate(W / 2, H / 2); if (flip) g.rotate(Math.PI);
      g.font = disp(150); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = SHEET; g.fillText('SEAHAWKS', 0, 8, W - 90);
      g.lineWidth = 4; g.strokeStyle = INK; g.strokeText('SEAHAWKS', 0, 8, W - 90);
      g.restore();
      return c;
    }

    var panelSide = mat(RAISED);
    var compMat;
    (function () {
      var c = cnv(256, 256), g = c.getContext('2d');
      g.fillStyle = DEEP; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = 'rgba(143,182,216,0.22)'; g.lineWidth = 2;
      for (var i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
      compMat = texMat(c, { side: THREE.BackSide }, 6, 2);
    })();

    var panels = [], undersideMat = texMat(undersideCanvas());
    for (var k = 1; k <= 5; k++) {
      var zc = panelZ(k);
      // front (+y) = field drawing, back (-y) = drawn framing underside. Trapdoor: hinged on the panel's top NORTH edge,
      // so it never cuts into the northern neighbour; opened past 90 deg the underside faces south.
      var pivot = new THREE.Group(); pivot.position.set(0, 0.25, zc - PANEL_D / 2); STAD.add(pivot);
      var lineK = HERO ? heroMat(INK, 0.75) : lineMat(INK, 0.75); // each panel owns its edge material so the invitation sweep can brighten it
      var pm = add(new THREE.BoxGeometry(FIELD_W, 0.5, PANEL_D),
        [panelSide, panelSide, texMat(panelCanvas(k)), undersideMat, panelSide, panelSide], pivot);
      pm.position.set(0, -0.25, PANEL_D / 2);
      pm.userData.line = lineK;
      var comp = add(new THREE.BoxGeometry(FIELD_W - 0.04, 3, PANEL_D - 0.04), compMat);
      comp.position.set(0, -1.5, zc);
      var rimMat = mat(INK, { transparent: true, opacity: 0.2 }); rimMat.userData.noEdges = true;
      var rims = new THREE.Group(); rims.position.set(0, 0, zc); STAD.add(rims);
      [[0, -PANEL_D / 2 + 0.2, FIELD_W - 0.5, 0.25], [0, PANEL_D / 2 - 0.2, FIELD_W - 0.5, 0.25],
       [-FIELD_W / 2 + 0.2, 0, 0.25, PANEL_D - 0.5], [FIELD_W / 2 - 0.2, 0, 0.25, PANEL_D - 0.5]].forEach(function (r) {
        add(new THREE.BoxGeometry(r[2], 0.18, r[3]), rimMat, rims).position.set(r[0], -0.15, r[1]);
        add(new THREE.BoxGeometry(r[2], 0.12, r[3]), rimMat, rims).position.set(r[0] * 0.995, -2.4, r[1] * 0.98);
      });
      var props = new THREE.Group(); props.position.set(0, -3, zc); props.scale.setScalar(1.8); STAD.add(props); // 1.8x so the marks read from the panel camera
      add(new THREE.BoxGeometry(22, 0.3, 9), mat(RAISED), props).position.y = 0.15;
      panels.push({ k: k, mesh: pm, pivot: pivot, rim: rimMat, props: props, z: zc, hot: false, hover: 0, pl: lineK });
    }
    [1, -1].forEach(function (s) {
      var ez = add(new THREE.BoxGeometry(FIELD_W, 0.5, 10 * YD),
        [panelSide, panelSide, texMat(endZoneCanvas(s < 0)), panelSide, panelSide, panelSide]);
      ez.position.set(0, 0, s * (GOAL + 5 * YD));
    });

    // ---------- props ----------
    function labelSprite(text, w) {
      var c = cnv(512, 128), g = c.getContext('2d');
      g.fillStyle = 'rgba(13,44,82,0.92)'; g.fillRect(4, 22, 504, 84);
      g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(4, 22, 504, 84);
      g.font = mono(700, 50); g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = INK;
      g.fillText(text, 256, 66, 470);
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true }));
      s.scale.set(w || 6, (w || 6) / 4, 1); return s;
    }
    function paperCanvas(lines) {
      var c = cnv(256, 340), g = c.getContext('2d');
      g.fillStyle = SHEET; g.fillRect(0, 0, 256, 340);
      g.strokeStyle = 'rgba(143,182,216,0.4)'; g.lineWidth = 2;
      for (var y = 70; y < 340; y += 28) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(4, 4, 248, 332);
      g.fillStyle = INK; g.font = mono(700, 28);
      lines.forEach(function (l, i) { g.fillText(l, 22, 48 + i * 56); });
      return c;
    }
    function setEdgeCount(ed, nSeg) { // limit how many baked edges draw (LineSegments2 instances, or plain draw range)
      if (!ed) return;
      if (ed.userData.hero) ed.geometry.instanceCount = nSeg;
      else ed.geometry.setDrawRange(0, nSeg * 2);
    }
    var P = panels.map(function (p) { return p.props; });
    // 1: ballot box. Ballots drop into the slot one at a time; finished = all counted (hidden in the box)
    (function (g) {
      add(new THREE.BoxGeometry(3.4, 2.2, 2.4), mat(FILL), g).position.set(-1.5, 1.4, 0);
      add(new THREE.BoxGeometry(3.42, 0.5, 2.42), mat(RAISED), g).position.set(-1.5, 1.6, 0);
      add(new THREE.BoxGeometry(1.6, 0.06, 0.18), inkMat, g).position.set(-1.5, 2.52, 0);
      var ballot = add(new THREE.PlaneGeometry(1.5, 2), texMat(paperCanvas(['REF. 48', 'YES  [X]', 'NO   [ ]', 'JUNE 1997']), { side: THREE.DoubleSide }), g);
      ballot.position.set(2.6, 1.4, 1.2); ballot.rotation.set(-0.15, -0.35, 0.05);
      var paper = mat(FILL, { side: THREE.DoubleSide });
      var drops = [];
      for (var i = 0; i < 16; i++) {
        var b = add(new THREE.PlaneGeometry(0.8, 1.05), paper, g);
        b.position.set((rand() - 0.5) * 16, 0.32 + rand() * 0.05, (rand() - 0.5) * 7);
        b.rotation.set(-Math.PI / 2 + (rand() - 0.5) * 0.5, 0, rand() * 6);
        drops.push({ m: b, w0: i / 16 * 0.74, dx: (rand() - 0.5) * 0.5, dz: (rand() - 0.5) * 0.9, ty: 1.1 + rand() * 0.7 });
      }
      var l = labelSprite('THE VOTE', 5); l.position.set(-1.5, 3.6, 0); g.add(l);
      PROPS[0] = {
        step: function (u) {
          drops.forEach(function (d) {
            var s = (u - d.w0) / 0.16;
            if (s < 0) { d.m.visible = false; return; }
            var e = Math.min(1, s), y0 = 6.2;
            d.m.visible = true;
            d.m.position.set(-1.5 + d.dx * (1 - e), y0 + (d.ty - y0) * e * e, d.dz * (1 - e));
            d.m.rotation.set(0, 0, 0.5 * d.dx * (1 - e));
          });
        },
        finish: function () { drops.forEach(function (d) { d.m.visible = false; }); }
      };
    })(P[0]);
    // 2: public vs private bars + tiny Kingdome. Bars fill to their heights, hold, drain
    (function (g) {
      var PH = 3.0 * 130 / 300;
      var pub = add(new THREE.BoxGeometry(1.8, 3.0, 1.8), mat(RAISED), g); pub.position.set(-3, 1.8, 0);
      var priv = add(new THREE.BoxGeometry(1.8, PH, 1.8), mat(FILL), g); priv.position.set(0, 0.3 + PH / 2, 0);
      var dome = add(new THREE.SphereGeometry(1.5, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(FILL), g);
      dome.scale.y = 0.45; dome.position.set(4.2, 0.3, 0);
      var a = labelSprite('PUBLIC $300M', 5); a.position.set(-3, 4.0, 0); g.add(a);
      var b = labelSprite('PRIVATE $130M', 5); b.position.set(0.6, 2.6, 1.2); g.add(b);
      function setBar(m, h, f) { var s = Math.max(0.001, f); m.scale.y = s; m.position.y = 0.3 + h * s / 2; }
      PROPS[1] = {
        step: function (u) { setBar(pub, 3.0, phaseFill(u)); setBar(priv, PH, phaseFill(clamp(u - 0.1, 0, 1))); },
        finish: function () { setBar(pub, 3.0, 1); setBar(priv, PH, 1); }
      };
    })(P[1]);
    // 3: money bricks. Stacks are ordered by layer, so the count-up adds one layer at a time
    (function (g) {
      var c = cnv(128, 64), x = c.getContext('2d');
      x.fillStyle = RAISED; x.fillRect(0, 0, 128, 64);
      x.strokeStyle = 'rgba(143,182,216,0.35)'; for (var i = 0; i < 64; i += 6) { x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); }
      x.fillStyle = INK; x.fillRect(54, 0, 20, 64);
      var geo = new THREE.BoxGeometry(1.5, 0.34, 0.75);
      var im = new THREE.InstancedMesh(geo, texMat(c), 60);
      var m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), bricks = [];
      for (var s = 0; s < 9 && bricks.length < 60; s++) {
        var sx = -7 + (s % 5) * 3.3 + (s > 4 ? 1.6 : 0), sz = s > 4 ? 1.8 : -1.2, h = 2 + Math.floor(rand() * 5);
        for (var j = 0; j < h && bricks.length < 60; j++) bricks.push({ x: sx, y: 0.47 + j * 0.35, z: sz, rx: (rand() - 0.5) * 0.25 });
      }
      bricks.sort(function (p1, p2) { return p1.y - p2.y; });
      bricks.forEach(function (br, i2) {
        e.set(0, br.rx, 0); q.setFromEuler(e); m.compose(new V3(br.x, br.y, br.z), q, new V3(1, 1, 1)); im.setMatrixAt(i2, m);
      });
      var N = bricks.length; im.count = N; g.add(im);
      var l = labelSprite('$22,189,838', 6); l.position.set(0, 3.4, 0); g.add(l);
      PROPS[2] = {
        step: function (u) { var v = Math.round(N * phaseFill(u)); im.count = v; setEdgeCount(im.userData.edges, v * (im.userData.edges ? im.userData.edges.userData.perSeg : 0)); },
        finish: function () { im.count = N; }
      };
    })(P[2]);
    // 4: map tile. A ring is drawn around the tile once, on a transparent overlay that shares the tile's UVs
    (function (g) {
      var W = 1024, H = 704, c = cnv(W, H), x = c.getContext('2d'), ppm = W / 5000;
      x.fillStyle = SHEET; x.fillRect(0, 0, W, H);
      x.strokeStyle = 'rgba(143,182,216,0.3)'; x.lineWidth = 2;
      for (var i = 340; i < W; i += 26) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); }
      for (var j = 0; j < H; j += 26) { x.beginPath(); x.moveTo(330, j); x.lineTo(W, j); x.stroke(); }
      x.fillStyle = DEEP; x.strokeStyle = INK; x.lineWidth = 3;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(300, 0); x.lineTo(330, 260); x.lineTo(380, 420); x.lineTo(360, H); x.lineTo(0, H); x.fill();
      x.beginPath(); x.moveTo(300, 0); x.lineTo(330, 260); x.lineTo(380, 420); x.lineTo(360, H); x.stroke();
      x.lineWidth = 5;
      [[560, 0, 560, H], [700, 0, 700, H], [340, 300, W, 300]].forEach(function (s) { x.beginPath(); x.moveTo(s[0], s[1]); x.lineTo(s[2], s[3]); x.stroke(); });
      var cx = 600, cy = 380;
      x.fillStyle = INK; x.fillRect(cx - 18, cy - 26, 36, 52);
      x.strokeRect(cx - 14, cy + 60, 34, 34);
      x.setLineDash([16, 10]); x.lineWidth = 3;
      x.beginPath(); x.arc(cx, cy, 1609 * ppm, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
      x.font = mono(700, 28); x.fillStyle = INK;
      x.fillText('PIONEER SQ', cx - 90, cy - 120); x.fillText('SODO', cx - 40, cy + 170); x.fillText('CID', cx + 150, cy - 70);
      x.fillStyle = INK2; x.fillText('ELLIOTT BAY', 30, 120);
      x.font = mono(500, 22); x.fillText('1 MILE', cx + 1609 * ppm - 60, cy + 30);
      var side = mat(FILL);
      var tile = add(new THREE.BoxGeometry(16, 0.3, 11), [side, side, texMat(c), side, side, side], g);
      tile.scale.setScalar(0.75); tile.position.set(0, 1.4, 1); tile.rotation.x = 0.35; // kept >3 m south of the hinge so the door never touches it
      var rc = cnv(W, H), rx = rc.getContext('2d');
      var ringTex = tex(rc);
      var ring = new THREE.Mesh(new THREE.PlaneGeometry(16, 11).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false }));
      ring.position.y = 0.16; ring.userData.noEdges = true; tile.add(ring);
      var lastQ = -1;
      function drawRing(qn) {
        if (qn === lastQ) return; lastQ = qn;
        rx.clearRect(0, 0, W, H);
        if (qn > 0) {
          rx.strokeStyle = INK; rx.lineWidth = 5; rx.beginPath();
          rx.arc(cx, cy, 1609 * ppm, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * qn / 120); rx.stroke();
        }
        ringTex.needsUpdate = true;
      }
      PROPS[3] = {
        step: function (u) { var a = u < 0.5 ? sstep(0, 0.5, u) : (u < 0.85 ? 1 : 0); drawRing(Math.round(a * 120)); },
        finish: function () { drawRing(120); }
      };
    })(P[3]);
    // 5: timeline pillars. They rise in order, labels follow the tops
    (function (g) {
      var steel = mat(FILL);
      add(new THREE.BoxGeometry(16, 0.12, 0.3), inkMat, g).position.set(0, 0.36, 1.6);
      var pins = [];
      [['MAR 2025', 1.2], ['NOV 2025', 1.9], ['MAY 2026', 2.6]].forEach(function (d, i) {
        var x = -6 + i * 6, pg = new THREE.Group();
        pg.position.set(x, 0.3, 0); g.add(pg);
        add(new THREE.CylinderGeometry(0.6, 0.7, d[1], 24), steel, pg).position.set(0, d[1] / 2, 0);
        add(new THREE.CylinderGeometry(0.64, 0.64, 0.12, 24), inkMat, pg).position.set(0, d[1] + 0.02, 0);
        var l = labelSprite(d[0], 4.4); l.position.set(x, d[1] + 1.5, 0); g.add(l);
        pins.push({ g: pg, h: d[1], label: l });
      });
      function setPins(us) {
        pins.forEach(function (pn, i) {
          var f = us(i);
          pn.g.scale.y = Math.max(0.001, f); pn.label.position.y = pn.h * f + 1.5; pn.label.material.opacity = sstep(0.75, 1, f);
        });
      }
      PROPS[4] = {
        step: function (u) { setPins(function (i) { return phaseFill(clamp(u - i * 0.06, 0, 1)); }); },
        finish: function () { setPins(function () { return 1; }); }
      };
    })(P[4]);
    // every prop starts in its finished state under reduced motion
    if (reduced) PROPS.forEach(function (pr) { if (pr) pr.finish(); });

    // ---------- seating bowl ----------
    var seatMat, fasciaMat, concreteMat;
    (function () {
      var c = cnv(256, 256), g = c.getContext('2d');
      g.fillStyle = FILL; g.fillRect(0, 0, 256, 256);
      g.fillStyle = 'rgba(143,182,216,0.26)';
      for (var r = 0; r < 16; r++) g.fillRect(0, r * 16, 256, 2);       // seat rows as hatch
      g.fillStyle = 'rgba(143,182,216,0.45)'; g.fillRect(0, 0, 3, 256); // aisle
      seatMat = texMat(c, { side: THREE.DoubleSide }, 1, 1);
      var rc = cnv(1024, 64), rg = rc.getContext('2d');
      rg.fillStyle = SHEET; rg.fillRect(0, 0, 1024, 64);
      rg.font = disp(44); rg.textBaseline = 'middle'; rg.fillStyle = INK;
      ['SEAHAWKS', '12', 'LUMEN FIELD', 'GO HAWKS'].forEach(function (s, i) {
        rg.fillRect(i * 256, 8, 2, 48);
        rg.fillText(s, i * 256 + 20, 35, 220);
      });
      fasciaMat = texMat(rc, { side: THREE.DoubleSide }, 1, 1);
      concreteMat = mat(FILL, { side: THREE.DoubleSide });
    })();

    function bowlProfile(nx, nz) {
      var w = nx * nx, south = nz > 0;
      var p1 = w + (1 - w) * (south ? 0.9 : 0.55), p2 = w + (1 - w) * (south ? 0.8 : 0), p3 = w;
      var pts = [[0, -0.3, null]], o = 0, y = 2.5;
      pts.push([o, y, 'f']);
      o += 22 * p1; y += 11 * p1; pts.push([o, y, 's']);
      o += 3 * p2; pts.push([o, y, 'c']); y += 3 * p2; pts.push([o, y, 'f']);
      o += 14 * p2; y += 10 * p2; pts.push([o, y, 's']);
      o += 2 * p3; pts.push([o, y, 'c']); y += 3 * p3; pts.push([o, y, 'f']);
      o += 17 * p3; y += 15 * p3; pts.push([o, y, 's']);
      o += 2; pts.push([o, y, 'c']); pts.push([o, y + 1.2, 'c']); pts.push([o + 0.6, y + 1.2, 'c']);
      pts.push([o + 0.6, GROUND, 'c']);
      return pts;
    }
    var BOWL = { hx: 36, hz: 68, r: 24 };
    (function () {
      var hx = BOWL.hx, hz = BOWL.hz, r = BOWL.r, path = [];
      var cs = [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]];
      cs.forEach(function (c, ci) {
        var cx = c[0] * (hx - r), cz = c[1] * (hz - r);
        for (var i = 0; i <= 14; i++) {
          var a = c[2] + i / 14 * Math.PI / 2;
          path.push({ x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) });
        }
        var nc = cs[(ci + 1) % 4], last = path[path.length - 1];
        var ex = nc[0] * (hx - r) + r * Math.cos(nc[2]), ez = nc[1] * (hz - r) + r * Math.sin(nc[2]);
        for (var j = 1; j < 10; j++) {
          var f = j / 10;
          path.push({ x: last.x + (ex - last.x) * f, z: last.z + (ez - last.z) * f, nx: last.nx, nz: last.nz });
        }
      });
      path.push(path[0]);
      var arc = [0];
      for (var i = 1; i < path.length; i++) arc.push(arc[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
      var profs = path.map(function (p) { return bowlProfile(p.nx, p.nz); });
      var B = { s: { pos: [], uv: [], idx: [], tu: 16, tv: 13 }, f: { pos: [], uv: [], idx: [], tu: 40, tv: 0 }, c: { pos: [], uv: [], idx: [], tu: 20, tv: 20 } };
      var nseg = profs[0].length;
      for (var j = 1; j < nseg; j++) {
        var kind = profs[0][j][2], b = B[kind], base = b.pos.length / 3;
        for (var i2 = 0; i2 < path.length; i2++) {
          var p = path[i2], A = profs[i2][j - 1], C = profs[i2][j];
          var len = Math.hypot(C[0] - A[0], C[1] - A[1]);
          b.pos.push(p.x + p.nx * A[0], A[1], p.z + p.nz * A[0], p.x + p.nx * C[0], C[1], p.z + p.nz * C[0]);
          var u = arc[i2] / b.tu;
          b.uv.push(u, 0, u, b.tv ? len / b.tv : 1);
          if (i2 < path.length - 1) {
            var a0 = base + 2 * i2, a1 = a0 + 1, c0 = a0 + 2, c1 = a0 + 3;
            b.idx.push(a0, c0, a1, a1, c0, c1);
          }
        }
      }
      [['s', seatMat], ['f', fasciaMat], ['c', concreteMat]].forEach(function (e) {
        var b = B[e[0]], geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        geo.setIndex(b.idx); geo.computeVertexNormals();
        add(geo, e[1]);
      });
    })();

    // ---------- press box (west sideline, mid level) ----------
    var pressMat;
    (function () {
      var c = cnv(512, 64), g = c.getContext('2d');
      g.fillStyle = SHEET; g.fillRect(0, 0, 512, 64);
      g.fillStyle = 'rgba(233,240,244,0.7)'; for (var x = 0; x < 512; x += 32) g.fillRect(x, 0, 2, 64);
      g.fillRect(0, 0, 512, 3); g.fillRect(0, 61, 512, 3);
      pressMat = texMat(c);
    })();
    var pressBox = add(new THREE.BoxGeometry(4.5, 3.6, 30), pressMat);
    pressBox.position.set(-(BOWL.hx + 23.5), 15.4, 0);
    add(new THREE.BoxGeometry(5.2, 0.5, 31), concreteMat).position.set(pressBox.position.x, 17.45, 0);

    // ---------- roofs, light banks, arches ----------
    var roofMat;
    (function () {
      var c = cnv(512, 512), g = c.getContext('2d');
      g.fillStyle = RAISED; g.fillRect(0, 0, 512, 512);
      g.fillStyle = 'rgba(143,182,216,0.28)';
      for (var i = 0; i <= 10; i++) g.fillRect(Math.min(510, i * 51.2), 0, 2, 512); // purlins
      for (var j = 0; j <= 20; j++) g.fillRect(0, Math.min(510, j * 25.6), 512, 2);
      roofMat = texMat(c, { side: THREE.DoubleSide });
    })();
    var bankMat = mat(RAISED);
    function roofInner(v) { return 38 + 14 * v * v; }
    function roofOuter(v) { return 97 - 20 * Math.pow(v, 4); }
    function roofY(u, v) { return 58 - 3 * u + 5 * (1 - v * v); }
    [-1, 1].forEach(function (sg) {
      var geo = new THREE.PlaneGeometry(1, 1, 10, 40), p = geo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var u = p.getX(i) + 0.5, v = p.getY(i) * 2, xi = roofInner(v), xo = roofOuter(v);
        p.setXYZ(i, sg * (xi + (xo - xi) * u), roofY(u, v), v * 98);
      }
      geo.computeVertexNormals();
      add(geo, roofMat);
      var edge = [];
      for (var e = 0; e <= 40; e++) { var v = -1 + e / 20; edge.push(new V3(sg * roofInner(v), roofY(0, v) - 0.4, v * 98)); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 120, 0.4, 6, false), inkMat);
      // light banks under the roof edge
      for (var bi = 0; bi < 6; bi++) {
        var im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.8, 0.5), bankMat, 8);
        var m4 = new THREE.Matrix4(), n = 0;
        for (var li = 0; li < 8; li++) {
          var vv = -0.8 + (bi * 8 + li) / 47 * 1.6;
          m4.makeTranslation(sg * (roofInner(vv) + 1.5), roofY(0.03, vv) - 1.4, vv * 98); im.setMatrixAt(n++, m4);
        }
        STAD.add(im);
      }
      // twin arch truss
      var AX = sg * 70, top = [], bot = [], N = 52;
      function archY(z) { return 26 + 64 * (1 - (z / 130) * (z / 130)); }
      for (var i3 = 0; i3 <= N; i3++) {
        var z = -130 + 260 * i3 / N, y = archY(z);
        top.push([new V3(AX - 2.2, y, z), new V3(AX + 2.2, y, z)]); bot.push(new V3(AX, y - 6, z));
      }
      [0, 1].forEach(function (s) {
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(top.map(function (t) { return t[s]; })), 160, 0.7, 8, false), inkMat);
      });
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bot), 160, 0.9, 8, false), inkMat);
      var pairs = [];
      for (var i4 = 0; i4 < N; i4++) {
        pairs.push([bot[i4], top[i4 + 1][0]], [bot[i4], top[i4 + 1][1]], [top[i4 + 1][0], bot[i4 + 1]], [top[i4 + 1][1], bot[i4 + 1]], [top[i4][0], top[i4][1]]);
        var zz = bot[i4].z;
        if (i4 % 4 === 2 && Math.abs(zz) < 92) {
          var v2 = zz / 98, u2 = (70 - roofInner(v2)) / (roofOuter(v2) - roofInner(v2));
          if (u2 > 0 && u2 < 1) pairs.push([bot[i4], new V3(AX, roofY(u2, v2), zz)]);
        }
      }
      var cyl = new THREE.CylinderGeometry(0.28, 0.28, 1, 6, 1, true);
      var im2 = new THREE.InstancedMesh(cyl, inkMat, pairs.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new V3(), up = new V3(0, 1, 0);
      pairs.forEach(function (pr, i5) {
        d.subVectors(pr[1], pr[0]); var l = d.length(); d.normalize(); q.setFromUnitVectors(up, d);
        m.compose(pr[0].clone().add(pr[1]).multiplyScalar(0.5), q, new V3(1, l, 1)); im2.setMatrixAt(i5, m);
      });
      STAD.add(im2);
      [-130, 130].forEach(function (z) {
        var h = archY(z) - 6 - GROUND;
        var pier = add(new THREE.CylinderGeometry(1.8, 2.6, h, 12), concreteMat);
        pier.position.set(AX, GROUND + h / 2, z); pier.userData.edgeAngle = 40; // caps only, no seam stripes
      });
    });

    // ---------- north video board: a drawing sheet ----------
    var SW = 1680, SH = 576;
    var sheet = cnv(SW, SH), sg = sheet.getContext('2d');
    var sheetTex = tex(sheet);
    function sheetFrame(g) {
      g.fillStyle = SHEET; g.fillRect(0, 0, SW, SH);
      g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(14, 14, SW - 28, SH - 28);
      g.lineWidth = 2; g.strokeRect(28, 28, SW - 56, SH - 56);
      g.textBaseline = 'middle';
    }
    function sheetDefault() {
      var g = sg; sheetFrame(g);
      g.textAlign = 'center'; g.fillStyle = INK;
      g.font = disp(170); g.fillText('LUMEN FIELD', SW / 2, 210);
      g.font = mono(500, 32); g.fillStyle = INK2; g.fillText('SHEET S-1  ·  NORTH VIDEO BOARD  ·  SCALE 1:200', SW / 2, 345);
      g.font = mono(700, 40); g.fillStyle = INK; g.fillText("WHAT'S UNDER THE FIELD?", SW / 2, 440);
      sheetTex.needsUpdate = true;
    }
    // rubber stamp, right edge at x; returns its width
    function stamp(g, x, y, h, v) {
      var red = v.indexOf('NOT') >= 0, part = !red && v.indexOf('PART') >= 0;
      g.font = disp(Math.round(h * 0.66));
      var w = g.measureText(v).width + h * 0.8;
      g.save(); g.translate(x - w / 2, y); g.rotate(-0.035);
      g.strokeStyle = g.fillStyle = red ? RED : INK;
      g.lineWidth = 3; g.strokeRect(-w / 2, -h / 2, w, h);
      g.lineWidth = 1.5; g.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10);
      g.textAlign = 'center'; g.fillText(v, 0, 2);
      if (part) { g.fillStyle = RED; g.fillRect(-w / 2 + 4, h / 2 + 4, w - 8, 3); } // reviewer's red underline
      g.restore();
      return w;
    }
    function wrap(g, text, maxW, maxLines) {
      var words = text.split(/\s+/), lines = [], cur = '';
      words.forEach(function (w) {
        var t = cur ? cur + ' ' + w : w;
        if (cur && g.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
      });
      if (cur) lines.push(cur);
      if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + ' …'; }
      return lines;
    }
    function sheetRows(rows, summary) {
      rows = rows || [];
      var g = sg; sheetFrame(g);
      g.textAlign = 'left'; g.fillStyle = INK; g.font = disp(56); g.fillText('PROMISES vs RESULTS', 56, 74);
      g.textAlign = 'right'; g.font = mono(500, 22); g.fillStyle = INK2; g.fillText('SHEET S-1  ·  SCHEDULE OF PROMISES', SW - 56, 74);
      g.fillStyle = INK; g.fillRect(44, 112, SW - 88, 2);
      g.font = mono(500, 21);
      var lines = summary ? wrap(g, String(summary).toUpperCase(), SW - 112, 2) : [];
      var top = 120, bottom = SH - 36 - (lines.length ? lines.length * 28 + 16 : 0), rh = (bottom - top) / Math.max(rows.length, 1);
      var fs = clamp(Math.floor(rh * 0.62), 13, 30);
      rows.forEach(function (r, i) {
        var y = top + rh * (i + 0.5), v = String(r.verdict || '').toUpperCase();
        var sw = stamp(g, SW - 64, y, clamp(rh * 0.82, 18, 56), v);
        g.font = mono(600, fs); g.textAlign = 'left'; g.fillStyle = INK;
        var label = (i < 9 ? '0' : '') + (i + 1) + '  ' + String(r.short || '').toUpperCase();
        while (label.length > 1 && g.measureText(label).width > SW - 150 - sw) label = label.slice(0, -1);
        g.fillText(label, 56, y);
        if (i < rows.length - 1) { g.fillStyle = 'rgba(143,182,216,0.3)'; g.fillRect(44, top + rh * (i + 1), SW - 88, 1); }
      });
      if (lines.length) {
        g.fillStyle = INK; g.fillRect(44, bottom + 4, SW - 88, 2);
        g.textAlign = 'left'; g.fillStyle = INK2; g.font = mono(500, 21);
        lines.forEach(function (l, i) { g.fillText(l, 56, bottom + 28 + i * 28); });
      }
      sheetTex.needsUpdate = true;
    }
    sheetDefault();
    var BOARD_Z = -96, BOARD_Y = 24;
    var boardFrame = add(new THREE.BoxGeometry(37.5, 14.5, 1.6), mat(FILL));
    boardFrame.position.set(0, BOARD_Y, BOARD_Z - 0.9);
    var screenMat = mat('#ffffff', { map: sheetTex });
    var screen = add(new THREE.PlaneGeometry(35, 12), screenMat);
    screen.position.set(0, BOARD_Y, BOARD_Z);
    [-12, 12].forEach(function (x) {
      var h = BOARD_Y - 7 - GROUND;
      add(new THREE.BoxGeometry(2, h, 2), concreteMat).position.set(x, GROUND + h / 2, BOARD_Z - 1);
    });

    // ---------- flagpole + 12th Man flag ----------
    var poleZ = BOWL.hz + 35.4 + 1.6, poleBase = 24.2;
    add(new THREE.CylinderGeometry(0.22, 0.32, 26, 10), inkMat).position.set(0, poleBase + 13, poleZ);
    add(new THREE.SphereGeometry(0.6, 12, 8), inkMat).position.set(0, poleBase + 26.3, poleZ);
    var flagGeo = new THREE.PlaneGeometry(10, 6.5, 24, 12); flagGeo.translate(5, 0, 0);
    var flagBase = flagGeo.attributes.position.array.slice();
    var flagMat;
    (function () {
      var c = cnv(512, 333), g = c.getContext('2d');
      g.fillStyle = SHEET; g.fillRect(0, 0, 512, 333);
      g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(3, 3, 506, 327);
      g.font = disp(250); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 6; g.strokeText('12', 256, 175);
      flagMat = texMat(c, { side: THREE.DoubleSide }); flagMat.userData.noEdges = true;
    })();
    var flag = add(flagGeo, flagMat);
    flag.position.set(0.3, poleBase + 4, poleZ);
    function waveFlag(t) {
      var p = flagGeo.attributes.position, a = p.array;
      for (var i = 0; i < p.count; i++) {
        var x = flagBase[i * 3], y = flagBase[i * 3 + 1];
        a[i * 3 + 2] = Math.sin(x * 0.6 - t * 4.2 + y * 0.2) * 0.6 * (x / 10) + Math.sin(x * 1.3 - t * 6.1) * 0.12 * (x / 10);
        a[i * 3 + 1] = y - 0.06 * x * x / 10;
      }
      p.needsUpdate = true;
    }
    waveFlag(0);

    // ---------- city massing (faint linework) ----------
    layer = scene;
    var cityMats = { low: mat(FILL), tall: mat(RAISED) };
    var cityGeo = { low: [], tall: [] };
    function boxGeo(x, z, w, d, h, y0) {
      return new THREE.BoxGeometry(w, h, d).translate(x, (y0 === undefined ? GROUND : y0) + h / 2, z);
    }
    function addCity(kind, g) { cityGeo[kind].push(g); }
    var cityObjs = [];
    function cityMesh(geo, m) { var o = add(geo, m); o.userData.line = LINE_FAR; cityObjs.push(o); return o; }
    var city = opt.city && opt.city.b && opt.city.b.length ? opt.city : null;
    if (city) {
      city.b.forEach(function (b) {
        var h = b[0]; if (!(h > 0) || b.length < 7) return;
        var shape = new THREE.Shape();
        shape.moveTo(b[1], -b[2]);
        for (var i = 3; i + 1 < b.length; i += 2) shape.lineTo(b[i], -b[i + 1]);
        var g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
        g.rotateX(-Math.PI / 2); g.translate(0, GROUND, 0);
        addCity(h > 120 ? 'tall' : 'low', g);
      });
    } else {
      // Pioneer Square: low brick blocks north of the stadium
      for (var gx = -260; gx <= 220; gx += 72) for (var gz = -160; gz >= -640; gz -= 72) {
        if (Math.abs(gx) < 60 && gz > -200) continue;
        for (var q2 = 0; q2 < 2; q2++) {
          var w = 22 + rand() * 18, d = 24 + rand() * 30;
          addCity('low', boxGeo(gx + (q2 ? 18 : -14) + rand() * 6, gz + (rand() - 0.5) * 20, w, d, 10 + rand() * 22));
        }
      }
      // Downtown towers
      for (var i6 = 0; i6 < 90; i6++) {
        var x = -420 + rand() * 760, z = -720 - rand() * 900, h = 50 + Math.pow(rand(), 1.6) * 190, s = 22 + rand() * 26;
        if (Math.hypot(x + 90, z + 760) < 50 || Math.hypot(x - 40, z + 1250) < 70) continue;
        addCity('tall', boxGeo(x, z, s, s * (0.7 + rand() * 0.6), h));
        if (rand() < 0.35) addCity('tall', boxGeo(x, z, s * 0.6, s * 0.6, 14, GROUND + h));
      }
      // SODO warehouses
      for (var i2b = 0; i2b < 120; i2b++) {
        var x2 = -360 + rand() * 800, z2 = 150 + rand() * 900;
        if (x2 > -140 && x2 < 180 && z2 > 260 && z2 < 520) continue;
        if (Math.abs(x2) < 110 && z2 < 190) continue;
        addCity('low', boxGeo(x2, z2, 30 + rand() * 60, 25 + rand() * 50, 6 + rand() * 14));
      }
      // Smith Tower (148 m incl. pyramid)
      addCity('tall', boxGeo(-90, -760, 20, 20, 92));
      addCity('tall', boxGeo(-90, -760, 15, 15, 28, GROUND + 92));
      var pyr = cityMesh(new THREE.ConeGeometry(10.6, 28, 4), cityMats.tall);
      pyr.rotation.y = Math.PI / 4; pyr.position.set(-90, GROUND + 120 + 14, -760);
      // ~280 m dark tower
      addCity('tall', boxGeo(40, -1250, 50, 44, 280));
      // T-Mobile Park
      var tmZ = 380, tmX = 20;
      cityMesh(new THREE.BoxGeometry(190, 30, 180), cityMats.low).position.set(tmX, GROUND + 15, tmZ);
      var roofG = new THREE.CylinderGeometry(92, 92, 190, 40, 1, false, 0, Math.PI);
      roofG.rotateZ(Math.PI / 2);
      var tm = cityMesh(roofG, cityMats.tall);
      tm.scale.set(1, 0.3, 1); tm.position.set(tmX, GROUND + 30, tmZ);
    }
    var merge = ADD.mergeGeometries;
    Object.keys(cityGeo).forEach(function (kind) {
      var list = cityGeo[kind];
      if (!list.length) return;
      if (merge) {
        var nonIdx = list.map(function (g) { return g.index ? g.toNonIndexed() : g; });
        var merged = null;
        try { merged = merge(nonIdx, false); } catch (e) { merged = null; }
        if (merged) { cityMesh(merged, cityMats[kind]); return; }
      }
      list.slice(0, 600).forEach(function (g) { cityMesh(g, cityMats[kind]); }); // ponytail: unmerged fallback capped at 600 meshes
    });

    // ---------- linework: every solid gets its edges drawn ----------
    // stadium members use crisp LineSegments2 (hero); city, ground and surrounds keep 1 px LineSegments
    (function () {
      var solids = [], m4 = new THREE.Matrix4(), v = new V3();
      scene.traverse(function (o) { if (o.isMesh) solids.push(o); });
      solids.forEach(function (o) {
        var ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(function (m) { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; });
        if (o.userData.noEdges || ms[0].userData.noEdges) return;
        var base = o.userData.line || (inStad(o) && HERO_LINE) || LINE;
        var hero = !!(HERO && base.isLineMaterial);
        var eg = new THREE.EdgesGeometry(o.geometry, o.userData.edgeAngle || 25), perSeg = 0;
        if (o.isInstancedMesh) { // bake instance transforms into one line set
          var src = eg.attributes.position.array, out = new Float32Array(src.length * o.count);
          perSeg = src.length / 6;
          for (var i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m4);
            for (var j = 0; j < src.length; j += 3) v.fromArray(src, j).applyMatrix4(m4).toArray(out, i * src.length + j);
          }
          eg.dispose(); eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(out, 3));
        }
        if (!eg.attributes.position || eg.attributes.position.count < 2) return;
        var ls;
        if (hero) {
          ls = new ADD.LineSegments2(new ADD.LineSegmentsGeometry().setPositions(eg.attributes.position.array), base);
          eg.dispose();
        } else ls = new THREE.LineSegments(eg, base);
        ls.userData.hero = hero; ls.userData.perSeg = perSeg;
        o.add(ls); o.userData.edges = ls;
      });
    })();
    function glow(o, on) {
      var e = o.userData.edges; if (!e) return;
      if (e.userData.hero) e.material = on ? HERO_HOT : (o.userData.line || HERO_LINE);
      else e.material = on ? LINE_HOT : (o.userData.line || LINE);
    }

    // ---------- build planes: the stadium and the city massing can each be shown only up to a height, so a site year can
    // grow them from the ground (construction) or take them back down. A material that something else also uses is
    // cloned first, so nothing outside the group is ever cut.
    var BIG = 1e5;
    var stadPlane = new THREE.Plane(new V3(0, -1, 0), BIG), cityPlane = new THREE.Plane(new V3(0, -1, 0), BIG); // keeps y below the constant
    renderer.localClippingEnabled = true;
    function clipGroup(test, plane) {
      var inside = [], outside = new Set(), clones = new Map();
      scene.traverse(function (o) {
        if (!o.material) return;
        if (test(o)) inside.push(o);
        else (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { outside.add(m); });
      });
      function own(m) {
        if (!outside.has(m)) { m.clippingPlanes = [plane]; return m; }
        if (!clones.has(m)) {
          var c = m.clone(); c.clippingPlanes = [plane];
          if (heroMats.indexOf(m) >= 0) heroMats.push(c);
          clones.set(m, c);
        }
        return clones.get(m);
      }
      inside.forEach(function (o) { o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); });
    }
    clipGroup(inStad, stadPlane);
    clipGroup(function (o) { for (var p = o; p; p = p.parent) if (cityObjs.indexOf(p) >= 0) return true; return false; }, cityPlane);

    // ---------- site years: 1936 rail yards, 1998 Kingdome, 2000 cleared site (blueprint linework) ----------
    var DX = DOME.x, DZ = DOME.z, DR = DOME.R;
    var DH = DOME.top - (GROUND + 10);                 // dome height above its springline
    var RS = (DR * DR + DH * DH) / (2 * DH);           // sphere radius of the dome cap
    var YC = DOME.top - RS, PHIB = Math.asin(DR / RS); // cap centre height, springline angle
    var SITE_G = { yard: new THREE.Group(), dome: new THREE.Group(), clear: new THREE.Group() };
    scene.add(SITE_G.yard, SITE_G.dome, SITE_G.clear);
    SITE_G.yard.visible = SITE_G.dome.visible = SITE_G.clear.visible = false;
    function lm(op) { return new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: op, depthWrite: false }); }
    function linesOf(pts, m, grp) { // pts: flat list of [x,y,z] points, consecutive pairs make segments
      var arr = new Float32Array(pts.length * 3);
      pts.forEach(function (p, i) { arr[i * 3] = p[0]; arr[i * 3 + 1] = p[1]; arr[i * 3 + 2] = p[2]; });
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      var ls = new THREE.LineSegments(g, m || LINE); ls.frustumCulled = false;
      if (grp) grp.add(ls);
      return ls;
    }
    function circleSegs(r, y, n, ox, oz) {
      var out = [];
      for (var i = 0; i < n; i++) {
        var a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
        out.push([ox + r * Math.cos(a0), y, oz + r * Math.sin(a0)], [ox + r * Math.cos(a1), y, oz + r * Math.sin(a1)]);
      }
      return out;
    }
    function fillMesh(geo, color, y, x, z, grp) {
      var m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));
      m.position.set(x, y, z); m.userData.noEdges = true; grp.add(m); return m;
    }

    // 1936: rail yards on filled tideflats. Tracks run north-south toward King Street Station and the long freight
    // sheds lie between them, as in img/aerial/1936.jpg; track count and spacing are schematic.
    (function () {
      var Y = GROUND + 0.25, rails = [], YARD = SITE_G.yard, Z0 = -215, Z1 = 150;
      fillMesh(new THREE.PlaneGeometry(284, Z1 - Z0 + 12).rotateX(-Math.PI / 2), FILL, GROUND + 0.05, SITE_C.x, (Z0 + Z1) / 2, YARD);
      [[-132, 4], [-62, 6], [26, 7], [104, 5]].forEach(function (bd) { // bundle: [west-most track x, tracks]
        for (var j = 0; j < bd[1]; j++) {
          var x = bd[0] + j * 4.6, za = Z0 + rand() * 30, zb = Z1 - rand() * 30;
          rails.push([x - 0.72, Y, za], [x - 0.72, Y, zb], [x + 0.72, Y, za], [x + 0.72, Y, zb]);
          if (j < bd[1] - 1) { // switch: a diagonal lead onto the next track east
            var zs = -150 + rand() * 230;
            rails.push([x - 0.72, Y, zs], [x + 3.88, Y, zs + 38], [x + 0.72, Y, zs], [x + 5.32, Y, zs + 38]);
          }
        }
      });
      linesOf(rails, LINE, YARD);
      [[-98, -70, 16, 190, 7], [-18, -95, 22, 210, 8], [8, 95, 14, 70, 6], [78, -60, 16, 150, 7]].forEach(function (sd) { // sheds: x, z, w, d, h
        var shG = new THREE.BoxGeometry(sd[2], sd[4], sd[3]);
        var shM = new THREE.Mesh(shG, mat(RAISED));
        shM.position.set(sd[0], GROUND + sd[4] / 2, sd[1]); shM.userData.noEdges = true;
        shM.add(new THREE.LineSegments(new THREE.EdgesGeometry(shG), LINE));
        YARD.add(shM);
      });
    })();

    // 1998: the Kingdome. Wireframe ribs, ring beams, perimeter wall with ramps, dome fill
    var N_RIBS = 36, RIB_SEG = 18, DN = 420;
    var DOME_G = SITE_G.dome, fadeMats = [];
    var ribArr = new Float32Array(N_RIBS * RIB_SEG * 2 * 3);
    var ribGeo = new THREE.BufferGeometry(); ribGeo.setAttribute('position', new THREE.BufferAttribute(ribArr, 3));
    var ribSeed = [];
    for (var ri = 0; ri < N_RIBS; ri++) ribSeed.push(0.2 + rand() * 1.0);
    var ribLines = new THREE.LineSegments(ribGeo, LINE); ribLines.frustumCulled = false; DOME_G.add(ribLines);
    function setRibPt(idx, x, y, z) { ribArr[idx * 3] = x; ribArr[idx * 3 + 1] = y; ribArr[idx * 3 + 2] = z; }
    // fold f: 0 = standing dome, 1 = collapsed inward onto the footprint. grow g (construction): 0 = nothing raised yet,
    // 1 or undefined = the whole rib, from the wall up to the crown
    function writeRib(i, f, g) {
      var az = i * Math.PI * 2 / N_RIBS, ca = Math.cos(az), sa = Math.sin(az), lim = g === undefined ? 0 : 1 - g;
      for (var j = 0; j <= RIB_SEG; j++) {
        var phi = PHIB * Math.max(j / RIB_SEG, lim), r0 = RS * Math.sin(phi), y0 = YC + RS * Math.cos(phi);
        var r = r0 * (1 - 0.82 * f), y = y0 * (1 - f) + (GROUND + 2) * f;
        var px = DX + r * ca, pz = DZ + r * sa;
        if (j > 0) setRibPt((i * RIB_SEG + j - 1) * 2 + 1, px, y, pz);
        if (j < RIB_SEG) setRibPt((i * RIB_SEG + j) * 2, px, y, pz);
      }
    }
    var beamM = lm(0.75), wallM = lm(0.75), rampM = lm(0.75);
    fadeMats.push(beamM, wallM, rampM);
    var BEAM_PF = [0.3, 0.55, 0.8, 1.0], beamObjs = []; // one object per ring beam, so each can be drawn part-way round
    BEAM_PF.forEach(function (pf) {
      var phi = PHIB * pf, r = RS * Math.sin(phi), y = YC + RS * Math.cos(phi);
      beamObjs.push(linesOf(circleSegs(r, y, 96, DX, DZ), beamM, DOME_G));
    });
    var WALL_TOP = GROUND + 9;
    var wall = circleSegs(DR + 14, WALL_TOP, 128, DX, DZ).concat(circleSegs(DR + 10, WALL_TOP, 128, DX, DZ), circleSegs(DR + 14, GROUND, 128, DX, DZ));
    for (var wi = 0; wi < 120; wi++) {
      var wa = wi / 120 * Math.PI * 2, wc = Math.cos(wa), ws = Math.sin(wa);
      wall.push([DX + (DR + 10) * wc, GROUND, DZ + (DR + 10) * ws], [DX + (DR + 10) * wc, WALL_TOP, DZ + (DR + 10) * ws]);
      wall.push([DX + (DR + 14) * wc, GROUND, DZ + (DR + 14) * ws], [DX + (DR + 14) * wc, WALL_TOP, DZ + (DR + 14) * ws]);
    }
    var wallObj = linesOf(wall, wallM, DOME_G);
    var ramp = [];
    for (var ja = 0; ja < 8; ja++) {
      var ra = ja * Math.PI / 4 + Math.PI / 8, rc2 = Math.cos(ra), rs2 = Math.sin(ra), tx = -rs2 * 4, tz = rc2 * 4;
      var g0x = DX + (DR + 34) * rc2, g0z = DZ + (DR + 34) * rs2, t0x = DX + (DR + 14) * rc2, t0z = DZ + (DR + 14) * rs2;
      ramp.push([g0x + tx, GROUND, g0z + tz], [t0x + tx, WALL_TOP, t0z + tz], [t0x + tx, WALL_TOP, t0z + tz], [t0x - tx, WALL_TOP, t0z - tz],
        [t0x - tx, WALL_TOP, t0z - tz], [g0x - tx, GROUND, g0z - tz], [g0x - tx, GROUND, g0z - tz], [g0x + tx, GROUND, g0z + tz]);
    }
    var rampObj = linesOf(ramp, rampM, DOME_G);
    // the shell, in pie sectors in the same order as the ribs so it can close sector by sector during construction
    var SH_SEC = 72, SH_ROW = 12, shPos = [];
    (function () {
      function P(a, phi) { shPos.push(RS * Math.sin(phi) * Math.cos(a), RS * Math.cos(phi), RS * Math.sin(phi) * Math.sin(a)); }
      for (var sx = 0; sx < SH_SEC; sx++) {
        var a0 = sx / SH_SEC * Math.PI * 2, a1 = (sx + 1) / SH_SEC * Math.PI * 2;
        for (var sy = 0; sy < SH_ROW; sy++) {
          var p0 = PHIB * sy / SH_ROW, p1 = PHIB * (sy + 1) / SH_ROW;
          P(a0, p0); P(a0, p1); P(a1, p1); P(a0, p0); P(a1, p1); P(a1, p0);
        }
      }
    })();
    var shGeo = new THREE.BufferGeometry(); shGeo.setAttribute('position', new THREE.Float32BufferAttribute(shPos, 3));
    var domeFill = new THREE.Mesh(shGeo,
      mat(FILL, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));
    domeFill.position.set(DX, YC, DZ); domeFill.userData.noEdges = true; DOME_G.add(domeFill);
    var wallFill = fillMesh(new THREE.RingGeometry(DR + 10, DR + 14, 128).rotateX(-Math.PI / 2), FILL, WALL_TOP, DX, DZ, DOME_G);
    var dustU = [];
    for (var di = 0; di < DN; di++) dustU.push([di / DN * Math.PI * 2 + rand() * 0.03, 0.85 + rand() * 0.3, rand()]);
    var dustArr = new Float32Array(DN * 3);
    var dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustArr, 3));
    var dustMat = new THREE.PointsMaterial({ color: INK, size: 2.2, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
    var dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; DOME_G.add(dust);
    function resetDome() {
      for (var i = 0; i < N_RIBS; i++) writeRib(i, 0);
      ribGeo.attributes.position.needsUpdate = true;
      fadeMats.forEach(function (m) { m.opacity = 0.75; });
      domeFill.visible = true; wallFill.visible = true; dustMat.opacity = 0;
      wallObj.scale.y = rampObj.scale.y = 1; wallObj.position.y = rampObj.position.y = 0; wallFill.position.y = WALL_TOP;
      wallObj.visible = rampObj.visible = true;
      beamObjs.forEach(function (b) { b.geometry.setDrawRange(0, Infinity); });
      shGeo.setDrawRange(0, Infinity);
    }
    resetDome();
    // implosion, q seconds after the blast: ribs fold and drop (~2.5 s), dust ring expands and fades
    function stepImplode(q) {
      for (var i = 0; i < N_RIBS; i++) writeRib(i, sstep(ribSeed[i], ribSeed[i] + 1.3, q));
      ribGeo.attributes.position.needsUpdate = true;
      var fade = 0.75 * (1 - sstep(0.4, 2.2, q));
      fadeMats.forEach(function (m) { m.opacity = fade; });
      domeFill.visible = q < 1.2; wallFill.visible = q < 1.4;
      var u = clamp((q - 1.1) / 2.3, 0, 1), rad = DR * 1.02 + 120 * easeOut3(u);
      for (var d = 0; d < DN; d++) {
        var du = dustU[d], r = rad * du[1], a = du[0];
        dustArr[d * 3] = DX + r * Math.cos(a); dustArr[d * 3 + 1] = GROUND + 4 + du[2] * 36 * u; dustArr[d * 3 + 2] = DZ + r * Math.sin(a);
      }
      dustGeo.attributes.position.needsUpdate = true;
      dustMat.opacity = q > 1.1 ? 0.9 * (1 - u) : 0;
    }

    // 1936 to 1998: the Kingdome goes up (schematic, not to a dated record). The wall rises, the ribs are raised one after
    // another around the ring and the shell closes behind them. Tower cranes swing and a crew works the site; both
    // leave once the roof is on.
    var CLEAR_T = 1.6, BUILD_K = 6.4, BUILD_T = CLEAR_T + BUILD_K, RIB_T0 = 1.6, RIB_SWEEP = 2.7, RIB_GROW = 0.8;
    var BUILD_G = new THREE.Group(); BUILD_G.visible = false; scene.add(BUILD_G);
    var buildM = lm(0.75), cranes = [], crew = [];
    // a tower crane: mast, slewing jib, hook cable and a load on a two-leg sling. Its jib rests pointing at (tx, tz)
    function makeCrane(parent, cx, cz, H, L, m, tx, tz, ph) {
      var g = new THREE.Group(); g.position.set(cx, GROUND, cz); parent.add(g);
      var mm = [[-2.5, 0, -2.5], [2.5, 0, -2.5], [2.5, 0, -2.5], [2.5, 0, 2.5], [2.5, 0, 2.5], [-2.5, 0, 2.5], [-2.5, 0, 2.5], [-2.5, 0, -2.5]];
      [-1.5, 1.5].forEach(function (sx) { [-1.5, 1.5].forEach(function (sz) { mm.push([sx, 0, sz], [sx, H, sz]); }); });
      for (var h = 10; h <= H; h += 10) {
        mm.push([-1.5, h, -1.5], [1.5, h, -1.5], [1.5, h, -1.5], [1.5, h, 1.5], [1.5, h, 1.5], [-1.5, h, 1.5], [-1.5, h, 1.5], [-1.5, h, -1.5],
          [-1.5, h - 10, -1.5], [1.5, h, -1.5], [1.5, h - 10, 1.5], [-1.5, h, 1.5]);
      }
      linesOf(mm, m, g);
      var jib = new THREE.Group(); jib.position.y = H; g.add(jib);
      var j = [[-16, 0, 0], [L, 0, 0], [-16, 0, 0], [0, 9, 0], [0, 9, 0], [L, 0, 0], [0, 0, 0], [0, 9, 0],
        [-16, -3, 0], [-10, -3, 0], [-16, 0, 0], [-16, -3, 0], [-10, 0, 0], [-10, -3, 0]];
      for (var x = 10; x < L; x += 10) j.push([x, 0, 0], [x, 9 * (1 - x / L), 0]);
      linesOf(j, m, jib);
      var cable = linesOf([[0, 0, 0], [0, -1, 0]], m, jib);
      var load = linesOf([[-5, 0, 0], [5, 0, 0], [-5, 0, 0], [0, 2.5, 0], [5, 0, 0], [0, 2.5, 0]], m, jib);
      return { g: g, jib: jib, cable: cable, load: load, H: H, L: L, base: Math.atan2(cz - tz, tx - cx), ph: ph };
    }
    // up: 0 = folded into the ground, 1 = standing. q drives the slewing jib, the trolley and the hook
    function swingCrane(c, q, up) {
      c.g.visible = up > 0.02; // folded flat it would still show its jib as a line on the ground
      c.g.scale.y = Math.max(0.001, up);
      c.jib.rotation.y = c.base + 0.55 * Math.sin(q * 0.8 + c.ph);
      var tx = c.L * (0.44 + 0.33 * Math.sin(q * 0.6 + c.ph * 1.7)), len = c.H * (0.38 + 0.24 * Math.sin(q * 1.2 + c.ph));
      c.cable.position.x = tx; c.cable.scale.y = len; c.load.position.set(tx, -len, 0);
    }
    // the crew: worker symbols 13 units tall (far larger than life so they read at site scale), turned to the camera
    function figure(stride) {
      var s = stride ? 2.2 : 0.7, a = stride ? 1 : -1;
      return [[0, 5, 0], [-s, 0, 0], [0, 5, 0], [s, 0, 0], [0, 5, 0], [0, 9.6, 0], [0, 8.8, 0], [-2.4, 6.2 + a * 0.8, 0], [0, 8.8, 0], [2.4, 6.2 - a * 0.8, 0],
        [-1.2, 10, 0], [1.2, 10, 0], [1.2, 10, 0], [1.2, 12, 0], [1.2, 12, 0], [-1.2, 12, 0], [-1.2, 12, 0], [-1.2, 10, 0], [-1.9, 12, 0], [1.9, 12, 0]];
    }
    var figs = [linesOf(figure(0), buildM).geometry, linesOf(figure(1), buildM).geometry];
    function hash(n) { var v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); }
    function makeCrew(parent, n, m, seed) {
      var out = [];
      for (var w = 0; w < n; w++) {
        var o = new THREE.LineSegments(figs[0], m); o.frustumCulled = false; parent.add(o);
        out.push({ o: o, n: w, ph: hash(w + 1 + seed) * 6.283, sp: 0.55 + hash(w + 40 + seed) * 0.5, u: hash(w + 80 + seed) });
      }
      return out;
    }
    function poseWorker(c, x, y, z, q, show) {
      c.o.visible = show;
      if (!show) return;
      c.o.position.set(x, y, z);
      c.o.geometry = figs[((q * 5 + c.n) | 0) % 2];
      c.o.quaternion.copy(camera.quaternion);
    }
    [[0.22, 0.4], [0.80, 2.1], [1.45, 4.0]].forEach(function (cd) { // [azimuth / pi, phase]
      var az = cd[0] * Math.PI;
      cranes.push(makeCrane(BUILD_G, DX + (DR + 34) * Math.cos(az), DZ + (DR + 34) * Math.sin(az), 100, 78, buildM, DX, DZ, cd[1]));
    });
    crew = makeCrew(BUILD_G, 24, buildM, 0);
    crew.forEach(function (c, w) {
      c.rim = w >= 18;
      c.az = c.rim ? (w - 18) / 6 * Math.PI * 2 : (0.05 + 0.9 * (w / 17)) * Math.PI + (c.u - 0.5) * 0.1; // the ground crew works the south side, in front of the camera
    });
    // the rail yards are lifted before anything is built: sheds come down and the tracks are pulled toward the middle
    var YARD_ZC = (-215 + 150) / 2;
    function setYard(sc) {
      var k = Math.max(0.001, sc), Y = SITE_G.yard;
      Y.scale.set(1, k, k); Y.position.set(0, GROUND * (1 - k), YARD_ZC * (1 - k));
    }
    // q seconds since 1936. First the yards are cleared and the city around the site fills in (CLEAR_T), then the
    // Kingdome is built (BUILD_K): wall, ribs one after another, ring beams, shell.
    function stepBuild(q0) {
      var q = Math.max(0, q0 - CLEAR_T);
      SITE_G.yard.visible = q0 < CLEAR_T; setYard(1 - sstep(0.1, CLEAR_T, q0));
      cityPlane.constant = q0 > CLEAR_T + 0.8 ? BIG : GROUND + 340 * sstep(0.2, CLEAR_T + 0.8, q0);
      var s = easeOut3((q - 0.3) / 1.3), sy = Math.max(0.001, s), wy = GROUND + (WALL_TOP - GROUND) * sy;
      wallObj.scale.y = rampObj.scale.y = sy; wallObj.position.y = rampObj.position.y = GROUND * (1 - sy);
      wallObj.visible = rampObj.visible = q0 > CLEAR_T * 0.7;
      wallFill.position.y = wy; wallFill.visible = s > 0.5;
      for (var i = 0; i < N_RIBS; i++) writeRib(i, 0, sstep(0, 1, (q - RIB_T0 - i / N_RIBS * RIB_SWEEP) / RIB_GROW));
      ribGeo.attributes.position.needsUpdate = true;
      beamObjs.forEach(function (b, k) {
        b.geometry.setDrawRange(0, Math.floor(clamp((q - RIB_T0 - RIB_GROW * (1 - BEAM_PF[k])) / RIB_SWEEP, 0, 1) * 96) * 2);
      });
      domeFill.visible = true;
      domeFill.geometry.setDrawRange(0, Math.floor(clamp((q - RIB_T0 - RIB_GROW - 0.25) / RIB_SWEEP, 0, 1) * SH_SEC) * SH_ROW * 6);
      dustMat.opacity = 0;
      var leave = sstep(BUILD_K - 0.9, BUILD_K - 0.1, q);
      buildM.opacity = 0.75 * sstep(0, 0.5, q0) * (1 - sstep(BUILD_K - 0.8, BUILD_K - 0.1, q));
      cranes.forEach(function (c) { swingCrane(c, q, easeOut3((q - 0.1) / 0.9) * (1 - leave)); });
      crew.forEach(function (c) {
        var r = c.rim ? DR + 12 : DR + 24 + 46 * (0.5 + 0.5 * Math.sin(q0 * c.sp + c.ph));
        var az = c.rim ? c.az + q * 0.22 : c.az;
        poseWorker(c, DX + r * Math.cos(az), c.rim ? wy : GROUND, DZ + r * Math.sin(az), q0, !c.rim || s > 0.95);
      });
    }
    function endBuild() { build = null; BUILD_G.visible = false; resetDome(); cityPlane.constant = BIG; SITE_G.yard.visible = false; setYard(1); }

    // 2000: cleared construction site (graded pad, rubble line). Its linework has its own material so it can fade in
    // while the dust settles and out again under the new stadium.
    var clrM = lm(0.75), clrFill, rubObj;
    (function () {
      var CLR = SITE_G.clear, YL = GROUND + 0.2, X0 = DX - 122, X1 = DX + 110, Z0 = DZ - 104, Z1 = DZ + 108;
      clrFill = fillMesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2), DEEP, GROUND + 0.05, (X0 + X1) / 2, (Z0 + Z1) / 2, CLR);
      clrFill.material.transparent = true;
      var pts = [[X0, YL, Z0], [X1, YL, Z0], [X1, YL, Z0], [X1, YL, Z1], [X1, YL, Z1], [X0, YL, Z1], [X0, YL, Z1], [X0, YL, Z0]];
      for (var zz = Z0 + 12; zz < Z1; zz += 12) pts.push([X0, YL, zz], [X1, YL, zz]);
      linesOf(pts, clrM, CLR);
      // rubble ring: jagged outline around the old footprint
      var rub = [], n = 160, prev = null, first0 = null;
      for (var i = 0; i < n; i++) {
        var a = i / n * Math.PI * 2, rr = DR + 26 + 7 * Math.sin(3 * a + 1.3) + 4 * Math.sin(8 * a) + (rand() - 0.5) * 3;
        var pt = [DX + rr * Math.cos(a), GROUND + 0.4 + rand() * 1.4, DZ + rr * Math.sin(a)];
        if (prev) rub.push(prev, pt); else first0 = pt;
        prev = pt;
      }
      rub.push(prev, first0);
      rubObj = linesOf(rub, clrM, CLR);
    })();
    // op: how solid the pad and its lines are. rubS: 1 = the full rubble line, 0 = hauled away (it shrinks to the middle)
    function setClear(op, rubS) {
      clrM.opacity = 0.75 * op; clrFill.material.opacity = op; clrFill.visible = op > 0.01;
      var k = Math.max(0.001, rubS);
      rubObj.scale.set(k, 1, k); rubObj.position.set(DX * (1 - k), 0, DZ * (1 - k));
    }

    // 2000 to 2002: Lumen Field goes up (schematic, not to a dated record). Two cranes go up on the cleared site as the
    // dust settles (PREP_T, at the end of the implosion). Then the rubble is hauled off and the stadium is built from
    // the ground: field slab, seating bowl, roof steel with the arch legs, and last the arch crowns. Two more cranes
    // and a crew work the site and leave when the arches are closed.
    var PREP_T = 1.4, IMPLODE_T = 3.4 + PREP_T, LUMEN_T = 7.6, REWIND_T = 1.5;
    var LUMEN_G = new THREE.Group(); LUMEN_G.visible = false; scene.add(LUMEN_G);
    var lumenM = lm(0.75), cranes2 = [], crew2 = [];
    [[-120, -72, 0.3], [120, 62, 2.4], [-120, 74, 4.1], [120, -64, 1.2]].forEach(function (cd) { // x, z, phase: outside the roofs on both sides
      cranes2.push(makeCrane(LUMEN_G, cd[0], cd[1], 112, 86, lumenM, 0, cd[1] * 0.4, cd[2]));
    });
    crew2 = makeCrew(LUMEN_G, 26, lumenM, 200);
    function restLumen() { // how the site stands in 2000: two cranes up, nobody on site
      lumenM.opacity = 0.75;
      cranes2.forEach(function (c, i) { swingCrane(c, 0, i < 2 ? 1 : 0); });
      crew2.forEach(function (c) { c.o.visible = false; });
    }
    restLumen();
    // the height the work has reached after q seconds: slab, bowl, roof steel, arch crowns
    function lumenLevel(q) {
      return GROUND - 1 + 6.6 * sstep(0.5, 1.5, q) + 37 * sstep(1.5, 3.7, q) + 26 * sstep(3.7, 5.3, q) + 32 * sstep(5.3, 6.5, q);
    }
    function stepLumen(q) {
      var lvl = lumenLevel(q);
      stadPlane.constant = lvl;
      setClear(1 - sstep(0.4, 1.8, q), 1 - sstep(0, 1.3, q));
      var leave = sstep(LUMEN_T - 0.9, LUMEN_T - 0.1, q);
      lumenM.opacity = 0.75 * (1 - sstep(LUMEN_T - 0.8, LUMEN_T - 0.1, q));
      cranes2.forEach(function (c, i) { swingCrane(c, q, (i < 2 ? 1 : easeOut3((q - 0.2) / 0.9)) * (1 - leave)); });
      crew2.forEach(function (c, w) {
        if (w < 8) { // on the field, laying it out, until the bowl closes around them
          var fx = -28 + 56 * (0.5 + 0.5 * Math.sin(q * c.sp * 0.7 + c.ph)), fz = -52 + 104 * (w / 7);
          poseWorker(c, fx, 0.4, fz, q, q > 0.9 && q < 4.6);
        } else {   // around the outside, on the south and the two long sides, walking in and out
          var az = (0.02 + 0.96 * ((w - 8) / 17)) * Math.PI + (c.u - 0.5) * 0.08, k = 1 + 0.16 * (0.5 + 0.5 * Math.sin(q * c.sp + c.ph));
          poseWorker(c, 112 * k * Math.cos(az), GROUND, 150 * k * Math.sin(az), q, true);
        }
      });
    }
    // the last PREP_T seconds of the implosion and the dust: the pad fades in, then two cranes go up
    function stepPrep(q) {
      setClear(sstep(1.6, 3.2, q), 1);
      lumenM.opacity = 0.75;
      cranes2.forEach(function (c, i) { swingCrane(c, 0, i < 2 ? easeOut3((q - 3.1) / (IMPLODE_T - 3.3)) : 0); });
      crew2.forEach(function (c) { c.o.visible = false; });
    }
    // today back to 1936: the stadium and the city come down to the ground, then the rail yards are laid out
    function stepRewind(q) {
      stadPlane.constant = 97 - 103 * sstep(0, 0.9, q);
      cityPlane.constant = GROUND + 340 * (1 - sstep(0, 1.0, q));
      SITE_G.yard.visible = q > 0.5; setYard(sstep(0.5, REWIND_T, q));
    }
    // back to a still site: every running stage is dropped and everything it moved is put back
    function resetSite() {
      implode = lumen = rewind = null;
      endBuild();
      stadPlane.constant = cityPlane.constant = BIG;
      setClear(1, 1); restLumen();
      STAD.scale.y = 1; STAD.position.y = 0;
    }

    // mutable site state, shared by setVisibility / setSiteYear / update
    function setVisibility(year) {
      STAD.visible = year === null || year === 2002 || year === 2025 || rewind !== null;
      SITE_G.yard.visible = year === 1936 && rewind === null;
      cityObjs.forEach(function (o) { o.visible = year !== 1936 || rewind !== null; }); // today's massing did not exist in 1936
      SITE_G.dome.visible = year === 1998 || implode !== null;
      SITE_G.clear.visible = LUMEN_G.visible = (year === 2000 && implode === null) || lumen !== null;
      BUILD_G.visible = build !== null;
      if (!STAD.visible && hovered) setHover(null);
    }

    // ---------- camera keyframes ----------
    // 0, 1: straight down, north up. 2..6: 30 deg from vertical, south of open panel k. 7: video board. 8: oblique pull-back.
    var UP_N = new V3(0, 0, -1), UP_Y = new V3(0, 1, 0);
    var KEYS = { 7: { p: new V3(0, 20, -14), l: new V3(0, BOARD_Y, BOARD_Z) }, 8: { p: new V3(-150, 175, 470), l: new V3(0, 45, -380) } };
    function panelKey(k2, outP, outL) {
      var tanH = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, d, dx = 0;
      if (camera.aspect >= 1) {
        // desktop: the text sheet ends at ~41% and the photo column starts at ~69% of the width. Fit the open door
        // + bay (x = +-24.4 m; nearest point, the door's top edge, ~3.7 m in front of the target) in NDC [-0.16, 0.34]
        // (42%..67%), centered at NDC +0.09 by sliding camera and target west together.
        var near = 3.7;
        d = Math.max(70, near + FIELD_W / 2 / (0.25 * tanH)); dx = -0.09 * (d - near) * tanH;
      } else d = Math.max(70, 28 / (0.9 * tanH)); // portrait: centered, fit the width
      outL.set(dx, LOOK_Y, panelZ(k2));
      outP.set(dx, LOOK_Y + d * Math.cos(TILT), panelZ(k2) + d * Math.sin(TILT));
    }
    // site overview: the 300 m site spans NDC -0.25..+0.25 around +0.09, i.e. the 42%..67% band; portrait centres and fits the width
    function siteKey(outP, outL) {
      var th = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, D, dx = 0;
      if (camera.aspect >= 1) { D = 600 / th; dx = -0.09 * D * th; }
      else D = 170 / th;
      outL.set(SITE_C.x + dx, 0, SITE_C.z);
      outP.set(SITE_C.x + dx, D * Math.cos(SITE_TILT), SITE_C.z + D * Math.sin(SITE_TILT));
    }
    function keyAt(i, outP, outL, outU) {
      if (i < 2) { // ground half-height H visible => height = H / tan(vfov/2)
        var half = i === 0 ? topHalf : Math.max(80, 64 / camera.aspect); // t=1 keeps the satellite's field-level framing: all five panels, nothing else
        outL.set(0, 0, 0); outP.set(0, half / Math.tan(camera.fov * Math.PI / 360), 0); outU.copy(UP_N);
        return;
      }
      outU.copy(UP_Y);
      if (i <= 6) { panelKey(i - 1, outP, outL); return; }
      var kk = KEYS[i];
      outP.copy(kk.p); outL.copy(kk.l);
      if (camera.aspect < 1) { // portrait: back off so the subject fits
        var s = Math.min(2.3, 1.05 / camera.aspect);
        outP.sub(outL).multiplyScalar(s).add(outL);
      }
    }
    var a0 = new V3(), a1 = new V3(), b0 = new V3(), b1 = new V3(), u0 = new V3(), u1 = new V3();
    var tP = new V3(), tL = new V3(), tU = new V3(), tmp = new V3();
    function cameraTarget() {
      if (siteYear !== null) { siteKey(tP, tL); tU.copy(UP_Y); return; }
      var t = clamp(story, 0, 8), i = Math.min(7, Math.floor(t)), f = t - i, e = f * f * (3 - 2 * f);
      keyAt(i, a0, b0, u0); keyAt(i + 1, a1, b1, u1);
      tP.lerpVectors(a0, a1, e); tL.lerpVectors(b0, b1, e); tU.lerpVectors(u0, u1, e).normalize();
      var amp = reduced ? 0 : 2 * sstep(1.2, 1.7, t); // no parallax while the top-down view hands off
      tP.x += pointer.x * amp; tP.y -= pointer.y * amp;
      if (driftAmt > 0) { // questions: a very slow arc around the fixed look target, +-18 m over a 24 s period (under 1 deg/s)
        var ph = time * Math.PI / 12;
        tP.x += driftAmt * 18 * Math.sin(ph); tP.z += driftAmt * 5 * (1 - Math.cos(ph));
      }
    }

    // ---------- picking ----------
    var pickables = [];
    panels.forEach(function (p) {
      pickables.push({ obj: p.mesh, type: 'panel', k: p.k, hl: function (on) { p.hot = on; glow(p.mesh, on); } });
    });
    function boardHl(on) { glow(screen, on); glow(boardFrame, on); screenMat.color.setScalar(on ? 1.15 : 1); }
    pickables.push({ obj: screen, type: 'scoreboard', hl: boardHl });
    pickables.push({ obj: boardFrame, type: 'scoreboard', hl: boardHl });
    pickables.push({ obj: pressBox, type: 'pressbox', hl: function (on) { glow(pressBox, on); pressMat.color.setScalar(on ? 1.35 : 1); } });
    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function hit(ev) {
      if (!STAD.visible) return null;   // site-year views show no stadium to pick
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      var hits = ray.intersectObjects(pickables.map(function (p) { return p.obj; }), false);
      if (!hits.length) return null;
      for (var i = 0; i < pickables.length; i++) if (pickables[i].obj === hits[0].object) return pickables[i];
      return null;
    }
    function setHover(p) {
      if (hovered === p) return;
      if (hovered) hovered.hl(false);
      hovered = p; if (p) p.hl(true);
      canvas.style.cursor = p ? 'pointer' : '';
      hoverFns.forEach(function (fn) {
        try { if (p) fn(p.type, p.type === 'panel' ? p.k : undefined); else fn(null); } catch (e) { console.error(e); }
      });
      wake();
    }
    function onMove(ev) { setHover(hit(ev)); }
    function onDown(ev) { downAt = { x: ev.clientX, y: ev.clientY }; }
    function onUp(ev) {
      if (!downAt || Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 8) { downAt = null; return; }
      downAt = null;
      var p = hit(ev);
      if (!p) return;
      pickFns.forEach(function (fn) { try { p.type === 'panel' ? fn('panel', p.k) : fn(p.type); } catch (e) { console.error(e); } });
    }
    function onLeave() { setHover(null); }
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onLeave);

    // ---------- size ----------
    function resize() {
      var w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      var pr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.75 : 1);
      renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      heroMats.forEach(function (m) { m.resolution.set(w, h); }); // LineMaterial widths are in CSS px
      wake();
    }
    window.addEventListener('resize', resize);
    resize();

    // ---------- frame budget: full rate only while something changes; idle otherwise; nothing while hidden ----------
    // busy levels returned by update(): 0 idle, 1 slow (flag only, ~30 fps), 2 full (camera, hover, sites, props, sweep, drift, fog)
    function wake() {
      if (disposed || document.hidden) return;
      if (timer) { clearTimeout(timer); timer = 0; }
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function schedule(level) {
      if (disposed) return;
      if (level === 2) raf = requestAnimationFrame(frame);
      else if (level === 1) timer = setTimeout(function () { timer = 0; raf = requestAnimationFrame(frame); }, 33);
      else raf = 0;
    }
    function onVis() { if (!document.hidden) { lastNow = 0; wake(); } }
    document.addEventListener('visibilitychange', onVis);

    function update(dt) {
      var t = story, busy = 0;
      panels.forEach(function (p) {
        var k2 = p.k;
        var open = sstep(k2 + 0.5, k2 + 1, t) * (1 - sstep(k2 + 1, k2 + 1.5, t));
        var lift = sstep(0.55, 1, open); // props move only once the door is past ~63 deg, so nothing ever crosses
        var hv = p.hot && !reduced ? 1 : 0;
        p.hover += (hv - p.hover) * (1 - Math.exp(-dt * 12));
        if (Math.abs(hv - p.hover) > 0.002) busy = 2;
        p.pivot.position.y = 0.25 + p.hover * 0.4;
        p.pivot.rotation.x = -OPEN_DEG * Math.PI / 180 * open; // negative = south edge swings up and over
        p.rim.opacity = 0.2 + open * 0.8;
        p.props.position.y = -3 + lift * 2.75; // base slab tops out at field level
        p.props.visible = lift > 0.001;
        if (p.props.visible && STAD.visible && !reduced && PROPS[k2 - 1]) {
          var pu = PERIOD[k2 - 1];
          PROPS[k2 - 1].step(((time + k2 * 0.9) % pu) / pu);
          busy = 2;
        }
      });
      // flag
      flag.position.y = poleBase + 4 + sstep(0.6, 1.0, t) * 17;
      if (!reduced && STAD.visible) { waveFlag(time); if (!busy) busy = 1; }
      // invitation sweep: panels 1..5 brighten in turn, top-down plan, nothing hovered, story not in a site year
      var sweep = !reduced && siteYear === null && t > 0.9 && t < 1.1 && hovered === null;
      if (sweep) {
        var cyc = time % 5;
        for (var pk = 0; pk < 5; pk++) {
          var sp = (cyc - pk * 0.4) / 0.9, gl = sp > 0 && sp < 1 ? Math.sin(Math.PI * sp) : 0;
          var lmk = panels[pk].pl;
          tmpC.copy(cINK).lerp(cWHITE, gl * 0.8); lmk.color.copy(tmpC); lmk.opacity = 0.75 + 0.25 * gl;
        }
        sweepOn = true; busy = 2;
      } else if (sweepOn) {
        panels.forEach(function (p) { if (p.pl) { p.pl.color.copy(cINK); p.pl.opacity = 0.75; } });
        sweepOn = false;
      }
      // questions drift: ramps in at t 7.4..8
      driftAmt = reduced ? 0 : sstep(7.4, 8, t);
      if (driftAmt > 0 && siteYear === null) busy = 2;
      // fog thins in site views so the whole site reads
      var fd = siteYear !== null ? 0.00012 : 0.00042;
      if (Math.abs(scene.fog.density - fd) > 1e-6) { scene.fog.density += (fd - scene.fog.density) * (1 - Math.exp(-dt * 3)); busy = 2; }
      // site-year animations
      if (rewind) {
        var wq = time - rewind.t0;
        if (wq > REWIND_T) { rewind = null; stadPlane.constant = cityPlane.constant = BIG; setYard(1); setVisibility(siteYear); }
        else { stepRewind(wq); busy = 2; }
      }
      if (implode) {
        var q = time - implode.t0;
        if (q > IMPLODE_T) { implode = null; setClear(1, 1); restLumen(); setVisibility(siteYear); }
        else {
          if (q <= 3.4) stepImplode(q);
          SITE_G.dome.visible = q <= 3.4;
          SITE_G.clear.visible = LUMEN_G.visible = q > 1.5;
          stepPrep(q); busy = 2;
        }
      }
      if (build) {
        var bq = time - build.t0;
        if (bq > BUILD_T) endBuild(); else { stepBuild(bq); busy = 2; }
      }
      if (lumen) {
        var lq = time - lumen.t0;
        if (lq > LUMEN_T) { lumen = null; stadPlane.constant = BIG; setClear(1, 1); restLumen(); setVisibility(siteYear); }
        else { stepLumen(lq); busy = 2; }
      }
      // camera
      cameraTarget();
      var rate = (siteYear !== null || siteRelax) ? 2.6 : 4.5;
      if (first || reduced) { camPos.copy(tP); camLook.copy(tL); camUp.copy(tU); first = false; }
      else {
        var kf = 1 - Math.exp(-dt * rate);
        camPos.lerp(tP, kf); camLook.lerp(tL, kf); camUp.lerp(tU, kf).normalize();
      }
      var dP = camPos.distanceTo(tP), dL = camLook.distanceTo(tL);
      if (siteRelax && dP < 0.5 && dL < 0.5) siteRelax = false;
      if (dP > 0.01 || dL > 0.01) busy = 2;
      camera.up.copy(camUp); camera.position.copy(camPos); camera.lookAt(camLook);
      return busy;
    }
    function frame(now) {
      raf = 0;
      if (disposed || document.hidden) return;
      var dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0.016; lastNow = now; time += dt;
      var level = update(dt);
      renderer.render(scene, camera);
      schedule(level);
    }

    if (opt.debug) window.__stadium = { scene: scene, camera: camera, renderer: renderer };

    // ---------- API ----------
    var anchors = {
      scoreboard: function () { return tmp.set(0, BOARD_Y, BOARD_Z); },
      pressbox: function () { return tmp.copy(pressBox.position); }
    };
    panels.forEach(function (p) {
      anchors['panel-' + p.k] = function () { return tmp.set(0, p.pivot.position.y + 0.15, p.z); };
    });
    function setSiteYear(y) {
      var prev = siteYear, none = y === null || y === undefined || y === '';
      if (!none && YEARS.indexOf(+y) < 0) return;
      resetSite();
      if (none) {
        if (prev !== null) siteRelax = true;
        siteYear = null;
        setVisibility(null); wake(); return;
      }
      y = +y;
      siteYear = y; siteStartT = story; siteRelax = true;
      if (!reduced) { // going forward one step plays the stage in between; any other jump just shows the year
        if (y === 1936 && (prev === null || prev === 2002 || prev === 2025)) rewind = { t0: time };
        if (y === 1998 && prev === 1936) build = { t0: time };
        if (y === 2000 && prev === 1998) implode = { t0: time };
        if ((y === 2002 || y === 2025) && prev === 2000) lumen = { t0: time };
      }
      setVisibility(y);
      if (rewind) stepRewind(0);
      if (build) stepBuild(0);
      if (implode) stepPrep(0);
      if (lumen) stepLumen(0);
      wake();
    }
    // seconds the model takes to get from one site year to the next (0 when it just switches)
    function siteDur(prev, y) {
      if (reduced) return 0;
      y = +y; prev = prev === null || prev === undefined ? null : +prev;
      if (y === 1936 && (prev === null || prev === 2002 || prev === 2025)) return REWIND_T;
      if (y === 1998 && prev === 1936) return BUILD_T;
      if (y === 2000 && prev === 1998) return IMPLODE_T;
      if ((y === 2002 || y === 2025) && prev === 2000) return LUMEN_T;
      return 0;
    }
    // site years end when the story moves on (more than 0.25 from where the year was set)
    function setStory(t) {
      var nt = clamp(+t || 0, 0, 8);
      story = nt;
      if (siteYear !== null && Math.abs(nt - siteStartT) > 0.25) setSiteYear(null);
      wake();
    }
    // debug hook: ?siteYear=YYYY sets that site year once the scene is up (harmless otherwise)
    try {
      var qy = /[?&]siteYear=(\d{4})/.exec(window.location.search);
      if (qy) setTimeout(function () { if (!disposed) api.setSiteYear(+qy[1]); }, 1500);
    } catch (e) { /* no location */ }

    var api = {
      setStory: setStory,
      setPointer: function (nx, ny) { pointer.x = clamp(+nx || 0, -1, 1); pointer.y = clamp(+ny || 0, -1, 1); wake(); },
      setTopDownHalfHeight: function (m) { topHalf = +m > 0 ? +m : 225; wake(); },
      onPick: function (fn) { if (typeof fn === 'function') pickFns.push(fn); },
      onHover: function (fn) { if (typeof fn === 'function') hoverFns.push(fn); },
      setSiteYear: setSiteYear,
      siteDur: siteDur,
      setScoreboard: function (rows, summary) { sheetRows(rows, summary); wake(); },
      anchor: function (name) {
        var f = anchors[name];
        if (!f) return { x: 0, y: 0, visible: false };
        var r = canvas.getBoundingClientRect();
        camera.updateMatrixWorld();
        var v = f().clone().project(camera);
        var x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
        return { x: x, y: y, visible: v.z < 1 && v.x > -1 && v.x < 1 && v.y > -1 && v.y < 1 };
      },
      setQuality: function (q) {
        quality = q === 'low' ? 'low' : 'high';
        resize();
      },
      resize: resize,
      dispose: function () {
        disposed = true; cancelAnimationFrame(raf); clearTimeout(timer);
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', onVis);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointerleave', onLeave);
        scene.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          var ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
          ms.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
        });
        [LINE, LINE_FAR, LINE_HOT].forEach(function (m) { m.dispose(); });
        heroMats.forEach(function (m) { m.dispose(); });
        renderer.dispose();
      }
    };
    // first frame: resize() already requested one through wake()
    wake();
    return api;
  }
})();
