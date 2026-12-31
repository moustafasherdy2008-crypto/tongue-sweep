'use strict';
(function () {
  /* ============================= audio ============================= */
  var Snd = (function () {
    var ac = null, master = null, noiseBuf = null, sg = null, sf = null, ready = false;
    function init() {
      if (ready) { if (ac.state === 'suspended') ac.resume(); return; }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain(); master.gain.value = 0.85; master.connect(ac.destination);
      var len = Math.floor(ac.sampleRate * 2);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      sf = ac.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1100; sf.Q.value = 0.9;
      sg = ac.createGain(); sg.gain.value = 0;
      src.connect(sf); sf.connect(sg); sg.connect(master); src.start();
      ready = true;
    }
    function burst(o) {
      if (!ready) return;
      o = o || {};
      var dur = o.dur || 0.12, f0 = o.f0 || 1200, gain = o.gain == null ? 0.3 : o.gain, delay = o.delay || 0;
      var t = ac.currentTime + delay;
      var s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      var f = ac.createBiquadFilter(); f.type = o.type || 'bandpass';
      f.frequency.setValueAtTime(f0, t); f.Q.value = o.q == null ? 1 : o.q;
      if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(60, o.f1), t + dur);
      var g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t); s.stop(t + dur + 0.03);
    }
    function tone(o) {
      if (!ready) return;
      o = o || {};
      var dur = o.dur || 0.2, f0 = o.f0 || 440, gain = o.gain == null ? 0.2 : o.gain, delay = o.delay || 0;
      var t = ac.currentTime + delay;
      var os = ac.createOscillator(); os.type = o.type || 'sine';
      os.frequency.setValueAtTime(f0, t);
      if (o.f1) os.frequency.exponentialRampToValueAtTime(Math.max(40, o.f1), t + dur);
      var g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      os.connect(g); g.connect(master);
      os.start(t); os.stop(t + dur + 0.03);
    }
    return {
      init: init,
      scrape: function (v, speed) {
        if (!ready) return;
        var t = ac.currentTime;
        sg.gain.setTargetAtTime(Math.min(0.5, v * 0.5), t, 0.05);
        sf.frequency.setTargetAtTime(600 + Math.min(1500, speed * 2.4), t, 0.07);
      },
      peel: function () { burst({ dur: 0.09, f0: 2600, f1: 800, gain: 0.2, q: 0.8 }); },
      squelch: function () {
        burst({ dur: 0.22, type: 'lowpass', f0: 900, f1: 180, gain: 0.32 });
        tone({ f0: 230, f1: 70, dur: 0.22, type: 'triangle', gain: 0.16 });
      },
      gag: function () {
        burst({ dur: 0.5, type: 'lowpass', f0: 700, f1: 110, gain: 0.36 });
        tone({ f0: 120, f1: 55, dur: 0.42, type: 'sawtooth', gain: 0.2 });
      },
      chime: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone({ f0: f, dur: 0.36, gain: 0.16, delay: i * 0.09 }); }); },
      pop: function () { tone({ f0: 300, f1: 820, dur: 0.12, gain: 0.2 }); burst({ dur: 0.07, f0: 1500, f1: 400, gain: 0.14 }); },
      sparkle: function () { [1250, 1650, 2100].forEach(function (f, i) { tone({ f0: f, dur: 0.18, gain: 0.09, delay: i * 0.05 }); }); }
    };
  })();

  /* ============================= state ============================= */
  var cvs = document.getElementById('game');
  var ctx = cvs.getContext('2d', { alpha: false });
  var el = function (id) { return document.getElementById(id); };

  var LEVELS = [
    { name: 'سهل', hp: 1, patches: 0, stones: 1, base: '#e4d5a6' },
    { name: 'متوسط', hp: 2, patches: 14, stones: 1, base: '#ddcb98' },
    { name: 'صعب', hp: 3, patches: 20, stones: 2, base: '#e8d9ab' }
  ];

  var G = {
    W: 0, H: 0, dpr: 1,
    screen: 'splash',
    geom: null,
    bgCv: null, tngCv: null,
    coating: null, cctx: null,
    cell: 7, gw: 0, gh: 0, mask: null, hp: null, hitAt: null, totalCells: 0, cleanCells: 0,
    progress: 0,
    brushR: 30, eraseAlpha: 1, maxHp: 1,
    scr: { x: 0, y: 0, px: 0, py: 0, down: false, load: 0, full: false, angle: 0, vx: 0, vy: 0, movedAt: 0, strokeStartY: 0 },
    particles: [], stones: [],
    shake: 0, gagFlash: 0, lockUntil: 0, aahUntil: 0, praiseAt: 0,
    gags: 0, t0: 0, elapsed: 0, finished: false,
    level: 0, pick: 0,
    soundOn: true,
    promptKey: '',
    last: 0
  };

  var HEAD_OFF = 58;   /* scraper head sits above the finger */

  function vibrate(p) { if (navigator.vibrate && G.soundOn) { try { navigator.vibrate(p); } catch (e) {} } }

  /* ============================= geometry ============================= */
  function buildGeom() {
    var W = G.W, H = G.H;
    var top = H * 0.145, bottom = H * 1.06;
    var w = Math.min(W * 0.92, H * 0.68);
    var cx = W / 2;
    var h = bottom - top;
    var L = cx - w / 2, R = cx + w / 2;
    var p = new Path2D();
    p.moveTo(cx, top);
    p.bezierCurveTo(R - w * 0.05, top + h * 0.015, R, top + h * 0.32, R - w * 0.02, top + h * 0.70);
    p.quadraticCurveTo(R - w * 0.05, bottom - h * 0.055, cx, bottom);
    p.quadraticCurveTo(L + w * 0.05, bottom - h * 0.055, L + w * 0.02, top + h * 0.70);
    p.bezierCurveTo(L, top + h * 0.32, L + w * 0.05, top + h * 0.015, cx, top);
    p.closePath();
    G.geom = { cx: cx, top: top, bottom: bottom, w: w, h: h, path: p, gagY: top + h * 0.115 };
    G.brushR = Math.max(23, Math.min(34, w * 0.115));
  }

  function seedRand(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(w * G.dpr));
    c.height = Math.max(1, Math.floor(h * G.dpr));
    var x = c.getContext('2d');
    x.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    return { cv: c, x: x };
  }

  function buildStatic() {
    var g = G.geom, W = G.W, H = G.H;
    /* ---- mouth background ---- */
    var bg = makeCanvas(W, H), b = bg.x;
    var grad = b.createRadialGradient(W / 2, H * 0.42, H * 0.05, W / 2, H * 0.42, H * 0.78);
    grad.addColorStop(0, '#a8314a');
    grad.addColorStop(0.45, '#7d1e34');
    grad.addColorStop(1, '#3d0a18');
    b.fillStyle = grad; b.fillRect(0, 0, W, H);
    /* throat */
    b.save();
    b.beginPath();
    b.ellipse(W / 2, g.top - H * 0.035, g.w * 0.42, H * 0.075, 0, 0, Math.PI * 2);
    var th = b.createRadialGradient(W / 2, g.top, 4, W / 2, g.top, g.w * 0.42);
    th.addColorStop(0, '#22040c'); th.addColorStop(0.6, '#5c1226'); th.addColorStop(1, '#8d2338');
    b.fillStyle = th; b.fill();
    b.restore();
    /* uvula */
    b.save();
    b.translate(W / 2, g.top - H * 0.012);
    var ug = b.createLinearGradient(0, -H * 0.03, 0, H * 0.03);
    ug.addColorStop(0, '#d8506b'); ug.addColorStop(1, '#a02a42');
    b.fillStyle = ug;
    b.beginPath(); b.ellipse(0, 0, g.w * 0.055, H * 0.032, 0, 0, Math.PI * 2); b.fill();
    b.fillStyle = 'rgba(255,190,205,.35)';
    b.beginPath(); b.ellipse(-g.w * 0.018, -H * 0.008, g.w * 0.016, H * 0.012, 0, 0, Math.PI * 2); b.fill();
    b.restore();
    /* cheeks shading */
    var cg = b.createLinearGradient(0, 0, W, 0);
    cg.addColorStop(0, 'rgba(255,90,120,.22)'); cg.addColorStop(0.18, 'rgba(255,90,120,0)');
    cg.addColorStop(0.82, 'rgba(255,90,120,0)'); cg.addColorStop(1, 'rgba(255,90,120,.22)');
    b.fillStyle = cg; b.fillRect(0, 0, W, H);
    /* teeth row at the bottom */
    var rnd = seedRand(7);
    var tw = W / 7.2, ty = H * 0.955;
    for (var i = -1; i < 8; i++) {
      var tx = i * tw + tw / 2;
      var hh = H * 0.085 * (0.92 + rnd() * 0.16);
      b.save();
      b.beginPath();
      var r = tw * 0.36;
      b.moveTo(tx - r, ty);
      b.lineTo(tx + r, ty);
      b.quadraticCurveTo(tx + r, ty + hh, tx, ty + hh);
      b.quadraticCurveTo(tx - r, ty + hh, tx - r, ty);
      b.closePath();
      var tg = b.createLinearGradient(0, ty, 0, ty + hh);
      tg.addColorStop(0, '#fdf6ee'); tg.addColorStop(0.7, '#e9ded2'); tg.addColorStop(1, '#c9bcae');
      b.fillStyle = tg; b.fill();
      b.restore();
    }

    /* ---- tongue base ---- */
    var tn = makeCanvas(W, H), t = tn.x;
    t.save();
    t.clip(g.path);
    var bg2 = t.createRadialGradient(g.cx, g.top + g.h * 0.35, g.w * 0.06, g.cx, g.top + g.h * 0.4, g.w * 0.72);
    bg2.addColorStop(0, '#e0677e');
    bg2.addColorStop(0.45, '#cc4a63');
    bg2.addColorStop(1, '#9c2a41');
    t.fillStyle = bg2; t.fillRect(0, 0, W, H);
    /* papillae */
    var r2 = seedRand(21);
    for (var k = 0; k < 900; k++) {
      var px = g.cx + (r2() - 0.5) * g.w * 1.02;
      var py = g.top + r2() * g.h * 1.02;
      var rr = 1 + r2() * 3.4;
      t.beginPath();
      t.fillStyle = r2() > 0.55 ? 'rgba(255,150,170,.30)' : 'rgba(120,20,45,.20)';
      t.arc(px, py, rr, 0, Math.PI * 2); t.fill();
    }
    /* centre groove */
    var gr = t.createLinearGradient(g.cx - 22, 0, g.cx + 22, 0);
    gr.addColorStop(0, 'rgba(120,25,45,0)'); gr.addColorStop(0.5, 'rgba(110,18,40,.55)'); gr.addColorStop(1, 'rgba(120,25,45,0)');
    t.fillStyle = gr;
    t.fillRect(g.cx - 22, g.top + g.h * 0.1, 44, g.h * 0.95);
    /* edge shading */
    var eg = t.createRadialGradient(g.cx, g.top + g.h * 0.42, g.w * 0.22, g.cx, g.top + g.h * 0.42, g.w * 0.66);
    eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(70,5,20,.55)');
    t.fillStyle = eg; t.fillRect(0, 0, W, H);
    t.restore();
    G.bgCv = bg.cv; G.tngCv = tn.cv;
  }

  /* ============================= grid + coating ============================= */
  function buildGrid(L) {
    var g = G.geom, cell = G.cell;
    G.gw = Math.ceil(G.W / cell) + 1;
    G.gh = Math.ceil(G.H / cell) + 1;
    var mc = document.createElement('canvas');
    mc.width = G.gw; mc.height = G.gh;
    var mx = mc.getContext('2d');
    mx.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
    mx.fillStyle = '#fff'; mx.fill(g.path);
    var data = mx.getImageData(0, 0, G.gw, G.gh).data;
    var n = G.gw * G.gh;
    G.mask = new Uint8Array(n);
    G.hp = new Uint8Array(n);
    G.hitAt = new Float64Array(n);
    var gagRow = Math.floor(g.gagY / cell);
    var total = 0, i, x, y;
    for (y = 0; y < G.gh; y++) {
      for (x = 0; x < G.gw; x++) {
        i = y * G.gw + x;
        if (data[i * 4 + 3] > 150 && y >= gagRow) { G.mask[i] = 1; total++; }
      }
    }
    /* thickness + patchy thicker spots */
    var rnd = seedRand(99 + G.level * 31);
    for (i = 0; i < n; i++) { if (G.mask[i]) G.hp[i] = Math.min(3, L.hp); }
    for (var p = 0; p < (L.patches || 0); p++) {
      var ccx = g.cx + (rnd() - 0.5) * g.w * 0.85;
      var ccy = g.top + g.h * (0.2 + rnd() * 0.72);
      var rad = g.w * (0.07 + rnd() * 0.13);
      var gr2 = Math.ceil(rad / cell);
      var gx0 = Math.floor(ccx / cell), gy0 = Math.floor(ccy / cell);
      for (var yy = gy0 - gr2; yy <= gy0 + gr2; yy++) {
        for (var xx = gx0 - gr2; xx <= gx0 + gr2; xx++) {
          if (xx < 0 || yy < 0 || xx >= G.gw || yy >= G.gh) continue;
          var di = yy * G.gw + xx;
          if (!G.mask[di]) continue;
          if (Math.hypot(xx - gx0, yy - gy0) <= gr2) G.hp[di] = Math.min(3, G.hp[di] + 1);
        }
      }
    }
    G.totalCells = total;
    G.cleanCells = 0;
    G.maxHp = 3;
    G.eraseAlpha = Math.min(1, 1.0 / Math.max(1, L.hp) * 1.15);
  }

  function paintCoating(L) {
    var g = G.geom, W = G.W, H = G.H;
    var cc = makeCanvas(W, H);
    var c = cc.x;
    G.coating = cc.cv; G.cctx = c;
    var rnd = seedRand(5 + G.level * 17);
    c.save();
    c.clip(g.path);
    /* base */
    var bg = c.createLinearGradient(0, g.top, 0, g.bottom);
    bg.addColorStop(0, L.base);
    bg.addColorStop(0.45, '#d3bd85');
    bg.addColorStop(1, '#c3aa6c');
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);
    /* lumps */
    for (var i = 0; i < 700; i++) {
      var x = g.cx + (rnd() - 0.5) * g.w * 1.06;
      var y = g.top + rnd() * g.h * 1.02;
      var r = 4 + rnd() * 26;
      var shade = rnd();
      c.beginPath();
      c.fillStyle = shade > 0.72 ? 'rgba(246,235,196,.55)'
        : shade > 0.42 ? 'rgba(198,176,118,.45)'
        : 'rgba(160,138,84,.38)';
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    /* speckles / crust */
    for (var j = 0; j < 1600; j++) {
      var sx = g.cx + (rnd() - 0.5) * g.w * 1.06;
      var sy = g.top + rnd() * g.h * 1.02;
      c.beginPath();
      c.fillStyle = rnd() > 0.5 ? 'rgba(120,96,50,.5)' : 'rgba(255,250,220,.5)';
      c.arc(sx, sy, 0.8 + rnd() * 1.9, 0, Math.PI * 2);
      c.fill();
    }
    /* yellow crusty bits */
    for (var k = 0; k < 70; k++) {
      var kx = g.cx + (rnd() - 0.5) * g.w * 0.95;
      var ky = g.top + g.h * (0.15 + rnd() * 0.8);
      var kr = 5 + rnd() * 13;
      c.beginPath();
      c.fillStyle = 'rgba(222,198,112,.85)';
      c.ellipse(kx, ky, kr, kr * 0.8, rnd() * 3, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.fillStyle = 'rgba(168,140,66,.55)';
      c.ellipse(kx + kr * 0.2, ky + kr * 0.2, kr * 0.55, kr * 0.4, 0, 0, Math.PI * 2);
      c.fill();
    }
    /* wet sheen on the gunk */
    var sg = c.createLinearGradient(0, g.top, 0, g.bottom);
    sg.addColorStop(0, 'rgba(255,255,255,.10)');
    sg.addColorStop(0.3, 'rgba(255,255,255,.02)');
    sg.addColorStop(1, 'rgba(0,0,0,.10)');
    c.fillStyle = sg; c.fillRect(0, 0, W, H);
    c.restore();
    /* clear the gag band with a ragged edge */
    c.save();
    c.globalCompositeOperation = 'destination-out';
    var wob = new Path2D();
    wob.moveTo(-10, -10);
    wob.lineTo(W + 10, -10);
    wob.lineTo(W + 10, g.gagY - 6);
    var step = W / 9;
    for (var wx = W; wx >= -10; wx -= step) {
      wob.quadraticCurveTo(wx - step / 2, g.gagY + (rnd() - 0.3) * 16, wx - step, g.gagY - 8 + (rnd() - 0.5) * 10);
    }
    wob.lineTo(-10, -10);
    wob.closePath();
    c.fillStyle = '#000'; c.fill(wob);
    c.restore();
  }

  function spawnStones(L) {
    G.stones = [];
    var g = G.geom, n = L.stones || 0;
    for (var i = 0; i < n; i++) {
      var a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6;
      G.stones.push({
        x: g.cx + Math.cos(a) * g.w * (n > 1 ? 0.2 : 0.12),
        y: g.top + g.h * (0.42 + (n > 1 ? Math.sin(a) * 0.18 : 0.06)),
        r: Math.max(16, g.w * 0.062),
        grab: false, gone: false, vx: 0, vy: 0, rot: Math.random() * 6
      });
    }
  }

  function buildLevel(idx) {
    G.level = idx;
    var L = LEVELS[idx];
    buildGeom();
    buildStatic();
    buildGrid(L);
    paintCoating(L);
    spawnStones(L);
    G.progress = 0; G.cleanCells = 0;
    G.gags = 0; G.finished = false; G.lockUntil = 0; G.gagFlash = 0; G.shake = 0;
    G.particles.length = 0;
    G.scr.load = 0; G.scr.full = false; G.scr.down = false; G.scr.vx = 0; G.scr.vy = 0;
    G.scr.x = G.geom.cx; G.scr.y = G.geom.top + G.geom.h * 0.34;
    G.scr.px = G.scr.x; G.scr.py = G.scr.y;
    G.t0 = performance.now(); G.elapsed = 0;
    G.aahUntil = performance.now() + 1500;
    G.praiseAt = 0;
    updateHud(true);
  }

  /* ============================= scraping ============================= */
  function now() { return performance.now(); }

  function stamp(x, y) {
    var g = G.geom, c = G.cctx, R = G.brushR;
    var rx = R * 1.15, ry = R * 0.8;
    c.save();
    c.globalCompositeOperation = 'destination-out';
    var grd = c.createRadialGradient(x, y, R * 0.15, x, y, rx);
    grd.addColorStop(0, 'rgba(0,0,0,' + G.eraseAlpha + ')');
    grd.addColorStop(0.7, 'rgba(0,0,0,' + (G.eraseAlpha * 0.92) + ')');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grd;
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
    c.restore();

    var cell = G.cell, t = now(), hits = 0;
    var x0 = Math.floor((x - rx) / cell), x1 = Math.floor((x + rx) / cell);
    var y0 = Math.floor((y - ry) / cell), y1 = Math.floor((y + ry) / cell);
    for (var yy = y0; yy <= y1; yy++) {
      if (yy < 0 || yy >= G.gh) continue;
      for (var xx = x0; xx <= x1; xx++) {
        if (xx < 0 || xx >= G.gw) continue;
        var i = yy * G.gw + xx;
        if (!G.mask[i] || G.hp[i] === 0) continue;
        var dx = (xx + 0.5) * cell - x, dy = (yy + 0.5) * cell - y;
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
        if (t - G.hitAt[i] < 95) continue;
        G.hitAt[i] = t;
        G.hp[i]--;
        hits++;
        if (G.hp[i] === 0) { G.cleanCells++; }
      }
    }
    if (hits > 0) {
      G.scr.load += hits / Math.max(40, G.totalCells * 0.055);
      if (G.scr.load >= 1) { G.scr.load = 1; if (!G.scr.full) { G.scr.full = true; Snd.squelch(); vibrate(18); } }
      if (Math.random() < 0.75) spawnFlakes(x, y, 1 + (Math.random() * 2 | 0));
      if (Math.random() < 0.35) Snd.peel();
    }
    return hits;
  }

  function regrow(x, y, r) {
    var cell = G.cell, c = G.cctx;
    var x0 = Math.floor((x - r) / cell), x1 = Math.floor((x + r) / cell);
    var y0 = Math.floor((y - r) / cell), y1 = Math.floor((y + r) / cell);
    var rnd = Math.random;
    for (var yy = y0; yy <= y1; yy++) {
      for (var xx = x0; xx <= x1; xx++) {
        if (xx < 0 || yy < 0 || xx >= G.gw || yy >= G.gh) continue;
        var i = yy * G.gw + xx;
        if (!G.mask[i]) continue;
        if (G.hp[i] !== 0) continue;
        if (Math.hypot((xx + 0.5) * cell - x, (yy + 0.5) * cell - y) > r) continue;
        G.hp[i] = 1; G.cleanCells--;
        c.save();
        c.beginPath();
        c.fillStyle = 'rgba(214,192,130,.95)';
        c.arc((xx + 0.5) * cell, (yy + 0.5) * cell, cell * 0.85, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
  }

  function triggerGag() {
    var t = now();
    if (t < G.lockUntil) return;
    G.gags++;
    G.lockUntil = t + 1300;
    G.gagFlash = 1;
    G.shake = 1;
    Snd.gag();
    vibrate([40, 60, 90]);
    regrow(G.scr.x, G.scr.y + 30, G.brushR * 2.2);
    G.scr.load = 0; G.scr.full = false;
    G.scr.down = false;
  }

  function spawnFlakes(x, y, n) {
    for (var i = 0; i < n; i++) {
      G.particles.push({
        x: x + (Math.random() - 0.5) * G.brushR * 1.6,
        y: y + (Math.random() - 0.5) * G.brushR * 0.8,
        vx: (Math.random() - 0.5) * 90,
        vy: 20 + Math.random() * 110,
        r: 1.5 + Math.random() * 4,
        life: 0, max: 0.7 + Math.random() * 0.6,
        col: Math.random() > 0.5 ? '#ddc98f' : '#c2a86a'
      });
    }
  }

  /* ============================= rendering ============================= */
  function render(t) {
    var W = G.W, H = G.H;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (G.shake > 0) {
      var s = G.shake * 9;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    if (G.bgCv) ctx.drawImage(G.bgCv, 0, 0, W, H);
    if (G.tngCv) ctx.drawImage(G.tngCv, 0, 0, W, H);

    /* sheen on the clean tongue */
    var g = G.geom;
    ctx.save();
    ctx.clip(g.path);
    var sh = ctx.createLinearGradient(0, g.top, 0, g.bottom);
    var off = (Math.sin(t / 1400) * 0.5 + 0.5);
    sh.addColorStop(Math.max(0, off - 0.18), 'rgba(255,255,255,0)');
    sh.addColorStop(off, 'rgba(255,255,255,.07)');
    sh.addColorStop(Math.min(1, off + 0.18), 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(0, g.top, W, g.h);
    ctx.restore();

    if (G.coating) ctx.drawImage(G.coating, 0, 0, W, H);

    /* stones */
    for (var i = 0; i < G.stones.length; i++) {
      var st = G.stones[i];
      if (st.gone) continue;
      drawStone(st);
    }

    /* particles */
    for (var p = 0; p < G.particles.length; p++) {
      var q = G.particles[p];
      var a = 1 - q.life / q.max;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = q.col;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (G.screen === 'play' || G.screen === 'result') drawScraper();

    /* gag vignette */
    if (G.gagFlash > 0) {
      var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.15, W / 2, H / 2, H * 0.72);
      vg.addColorStop(0, 'rgba(255,0,40,0)');
      vg.addColorStop(1, 'rgba(190,0,30,' + (0.75 * G.gagFlash) + ')');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,30,60,' + (0.10 * G.gagFlash) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawStone(st) {
    var ctx2 = ctx;
    ctx2.save();
    ctx2.translate(st.x, st.y);
    ctx2.rotate(st.rot);
    var gd = ctx2.createRadialGradient(-st.r * 0.3, -st.r * 0.35, st.r * 0.15, 0, 0, st.r);
    gd.addColorStop(0, '#f0e3b4');
    gd.addColorStop(0.6, '#d6c084');
    gd.addColorStop(1, '#a98d50');
    ctx2.fillStyle = gd;
    ctx2.beginPath();
    ctx2.ellipse(0, 0, st.r, st.r * 0.86, 0, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.fillStyle = 'rgba(120,96,48,.45)';
    for (var i = 0; i < 7; i++) {
      var a = i * 2.1;
      ctx2.beginPath();
      ctx2.arc(Math.cos(a) * st.r * 0.45, Math.sin(a) * st.r * 0.4, st.r * 0.12, 0, Math.PI * 2);
      ctx2.fill();
    }
    ctx2.restore();
  }

  function drawScraper() {
    var s = G.scr;
    if (G.screen !== 'play') { /* still show on result */ }
    var hx = s.x, hy = s.y - HEAD_OFF;
    var ang = s.angle;
    var sc = Math.max(0.8, Math.min(1.35, G.geom.w / 320));

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(ang);
    ctx.scale(sc, sc);

    /* handle */
    var hg = ctx.createLinearGradient(-10, 30, 30, 190);
    hg.addColorStop(0, '#e9f6fb');
    hg.addColorStop(0.35, '#a9c8d6');
    hg.addColorStop(0.55, '#7fa3b3');
    hg.addColorStop(1, '#4e7181');
    ctx.strokeStyle = hg;
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.quadraticCurveTo(26, 78, 40, 168);
    ctx.stroke();
    /* grip */
    ctx.strokeStyle = 'rgba(70,150,205,.85)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(30, 108);
    ctx.lineTo(39, 162);
    ctx.stroke();
    /* metal head (U shape) */
    var mg = ctx.createLinearGradient(-40, -10, 40, 26);
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(0.35, '#cfe6ef');
    mg.addColorStop(0.7, '#8fb3c2');
    mg.addColorStop(1, '#5d8494');
    ctx.strokeStyle = mg;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-40, -12);
    ctx.quadraticCurveTo(0, 30, 40, -12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-36, -14);
    ctx.quadraticCurveTo(0, 22, 36, -14);
    ctx.stroke();

    /* gunk collected on the head */
    if (s.load > 0.02) {
      var lr = 8 + s.load * 26;
      ctx.save();
      var gg = ctx.createRadialGradient(0, -6, 3, 0, -6, lr);
      gg.addColorStop(0, '#f2e6bb');
      gg.addColorStop(0.6, '#d8c184');
      gg.addColorStop(1, 'rgba(168,140,80,.9)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(0, -10 - s.load * 6, lr, lr * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    /* finger shadow hint */
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(s.x + 6, s.y + 10, 26, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /* ============================= loop ============================= */
  function update(dt, t) {
    var s = G.scr;
    /* motion decay */
    s.vx *= Math.pow(0.0016, dt);
    s.vy *= Math.pow(0.0016, dt);
    s.angle += ((s.vx * 0.0016) - s.angle) * Math.min(1, dt * 12);

    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 2.6);
    if (G.gagFlash > 0) G.gagFlash = Math.max(0, G.gagFlash - dt * 1.4);

    /* particles */
    for (var i = G.particles.length - 1; i >= 0; i--) {
      var p = G.particles[i];
      p.life += dt;
      if (p.life >= p.max) { G.particles.splice(i, 1); continue; }
      p.vy += 420 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }

    /* stones */
    for (var k = 0; k < G.stones.length; k++) {
      var st = G.stones[k];
      if (st.gone) continue;
      if (!st.grab) { st.rot += dt * 0.2; }
    }

    if (G.screen === 'play' && !G.finished) {
      G.elapsed = (t - G.t0) / 1000;
      G.progress = G.totalCells ? G.cleanCells / G.totalCells : 0;
      if (G.progress >= 0.985) G.progress = 1;
      /* everything cleaned and stones gone -> finish */
      var stonesLeft = G.stones.filter(function (x) { return !x.gone; }).length;
      if (G.progress >= 1 && stonesLeft === 0) finish();
      updateHud(false);
    }
  }

  var hudAcc = 0;
  function updateHud(force) {
    var pct = Math.round(G.progress * 100);
    el('progFill').style.width = pct + '%';
    el('progPct').textContent = pct + '%';
    if (G.screen === 'play' && !G.finished) setPrompt(promptFor());
  }

  function promptFor() {
    var t = now();
    if (t < G.aahUntil) return { k: 'aah', txt: 'قُل آآه', ico: '😮', cls: '' };
    if (t < G.lockUntil) return { k: 'gag', txt: 'بلاش لورا!', ico: '✕', cls: 'bad' };
    if (G.scr.full) return { k: 'lift', txt: 'ارفع!', ico: '↑', cls: '' };
    if (G.progress >= 1) {
      var left = G.stones.filter(function (s) { return !s.gone; }).length;
      if (left > 0) return { k: 'stone', txt: 'اسحب الحجر بره', ico: '↘', cls: '' };
    }
    if (t - G.praiseAt < 1200) return { k: 'nice', txt: 'تمام كده!', ico: '✓', cls: 'good' };
    if (G.progress >= 0.82) return { k: 'last', txt: 'خد آخر حتة', ico: '↓', cls: '' };
    return { k: 'drag', txt: 'اسحب لتحت', ico: '↓', cls: '' };
  }

  function setPrompt(p) {
    if (!p || p.k === G.promptKey) return;
    G.promptKey = p.k;
    var box = el('prompt');
    el('promptTxt').textContent = p.txt;
    el('promptIco').textContent = p.ico;
    box.className = 'prompt show ' + (p.cls || '');
  }

  function finish() {
    G.finished = true;
    G.screen = 'result';
    Snd.chime();
    vibrate([20, 40, 20, 40, 60]);
    for (var i = 0; i < 40; i++) spawnFlakes(G.geom.cx + (Math.random() - 0.5) * G.geom.w * 0.6, G.geom.top + G.geom.h * (0.2 + Math.random() * 0.6), 1);
    var stars = G.gags === 0 ? 3 : (G.gags <= 2 ? 2 : 1);
    var box = el('stars');
    box.innerHTML = '';
    for (var s = 0; s < 3; s++) {
      var sp = document.createElement('i');
      sp.textContent = '★';
      if (s < stars) sp.className = 'on';
      box.appendChild(sp);
    }
    el('resTime').textContent = Math.round(G.elapsed) + 'ث';
    el('resGag').textContent = G.gags;
    el('resPct').textContent = '100%';
    el('resTitle').textContent = stars === 3 ? 'نضيف تماماً!' : (stars === 2 ? 'شغل حلو!' : 'خلصتها!');
    el('nextBtn').style.display = (G.level < LEVELS.length - 1) ? '' : 'none';
    el('againBtn').textContent = (G.level < LEVELS.length - 1) ? 'إعادة المستوى' : 'العب تاني';
    el('result').classList.add('show');
  }

  var prev = 0;
  function frame(ts) {
    if (!prev) prev = ts;
    var dt = Math.min(0.05, (ts - prev) / 1000);
    prev = ts;
    update(dt, ts);
    render(ts);
    requestAnimationFrame(frame);
  }

  /* ============================= input ============================= */
  function pos(e) {
    var r = cvs.getBoundingClientRect();
    return { x: (e.clientX - r.left), y: (e.clientY - r.top) };
  }

  function inTongue(x, y) {
    if (!G.geom) return false;
    var c = document.createElement('canvas').getContext('2d');
    return c.isPointInPath(G.geom.path, x, y);
  }

  function onDown(e) {
    Snd.init();
    if (G.screen !== 'play' || G.finished) return;
    var p = pos(e);
    /* stone grab first */
    for (var i = 0; i < G.stones.length; i++) {
      var st = G.stones[i];
      if (st.gone) continue;
      if (G.progress >= 1 && Math.hypot(p.x - st.x, p.y - st.y) < st.r * 1.9) {
        st.grab = true;
        st.ox = st.x - p.x; st.oy = st.y - p.y;
        Snd.pop();
        e.preventDefault();
        return;
      }
    }
    G.scr.down = true;
    G.scr.x = p.x; G.scr.y = p.y;
    G.scr.px = p.x; G.scr.py = p.y;
    G.scr.strokeStartY = p.y;
    G.scr.movedAt = now();
    e.preventDefault();
  }

  function onMove(e) {
    if (G.screen !== 'play' || G.finished) return;
    var p = pos(e);
    /* stone drag */
    for (var i = 0; i < G.stones.length; i++) {
      var st = G.stones[i];
      if (st.grab && !st.gone) {
        st.x = p.x + st.ox; st.y = p.y + st.oy;
        st.rot += 0.02;
        if (!inTongue(st.x, st.y) || st.y > G.geom.bottom - 10) {
          st.gone = true; st.grab = false;
          Snd.pop(); vibrate(25);
          for (var f = 0; f < 10; f++) spawnFlakes(st.x, st.y, 1);
        }
        e.preventDefault();
        return;
      }
    }
    if (!G.scr.down) return;
    var dx = p.x - G.scr.x, dy = p.y - G.scr.y;
    G.scr.vx = G.scr.vx * 0.6 + (dx * 30) * 0.4;
    G.scr.vy = G.scr.vy * 0.6 + (dy * 30) * 0.4;
    G.scr.x = p.x; G.scr.y = p.y;
    G.scr.movedAt = now();

    var t = now();
    var blocked = t < G.lockUntil;
    if (!blocked) {
      /* gag check on the head position */
      if (G.scr.y - HEAD_OFF < G.geom.gagY + 6) {
        triggerGag();
      } else if (!G.scr.full) {
        /* interpolate stamps along the path */
        var dist = Math.hypot(dx, dy);
        var steps = Math.max(1, Math.ceil(dist / (G.brushR * 0.34)));
        var before = G.cleanCells;
        for (var s = 1; s <= steps; s++) {
          stamp(G.scr.px + dx * (s / steps), G.scr.py + dy * (s / steps));
        }
        var cleaned = G.cleanCells - before;
        var speed = Math.hypot(G.scr.vx, G.scr.vy) / 30;
        if (G.soundOn) Snd.scrape(cleaned > 0 ? 1 : 0.25, Math.min(1600, speed * 60));
        if (cleaned > 2 && G.scr.y - G.scr.strokeStartY > 110) {
          G.strokeStartY = G.scr.y;
          G.praiseAt = t;
        }
      } else {
        if (G.soundOn) Snd.scrape(0.2, 200);
      }
    }
    G.scr.px = G.scr.x; G.scr.py = G.scr.y;
    e.preventDefault();
  }

  function onUp(e) {
    if (G.screen !== 'play' || G.finished) return;
    for (var i = 0; i < G.stones.length; i++) {
      var st = G.stones[i];
      if (st.grab) { st.grab = false; }
    }
    if (G.scr.down) {
      G.scr.down = false;
      if (G.scr.load > 0.05) {
        /* lifting dumps the collected gunk */
        Snd.squelch();
        vibrate(15);
        for (var k = 0; k < 14; k++) {
          G.particles.push({
            x: G.scr.x + (Math.random() - 0.5) * 30,
            y: G.scr.y - HEAD_OFF,
            vx: (Math.random() - 0.5) * 160,
            vy: 60 + Math.random() * 160,
            r: 2 + Math.random() * 5,
            life: 0, max: 0.8 + Math.random() * 0.5,
            col: Math.random() > 0.5 ? '#e2cd93' : '#bfa668'
          });
        }
      }
      G.scr.load = 0; G.scr.full = false;
    }
    if (G.soundOn) Snd.scrape(0, 0);
    if (e) e.preventDefault();
  }

  cvs.addEventListener('pointerdown', onDown, { passive: false });
  cvs.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp, { passive: false });
  window.addEventListener('pointercancel', onUp, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  /* ============================= ui ============================= */
  function show(id) {
    ['splash', 'home', 'result'].forEach(function (n) {
      el(n).classList.toggle('show', n === id);
    });
    el('hud').style.opacity = (id === 'splash' || id === 'home') ? '0' : '1';
  }

  function startLevel(idx) {
    G.pick = idx;
    show(null);
    G.screen = 'play';
    buildLevel(idx);
    el('result').classList.remove('show');
    setPrompt({ k: 'reset', txt: '', ico: '', cls: '' });
    G.promptKey = '';
  }

  Array.prototype.forEach.call(document.querySelectorAll('.lv'), function (b) {
    b.addEventListener('click', function () {
      G.pick = parseInt(b.getAttribute('data-lv'), 10) || 0;
      Array.prototype.forEach.call(document.querySelectorAll('.lv'), function (o) { o.classList.remove('on'); });
      b.classList.add('on');
    });
  });
  el('startBtn').addEventListener('click', function () {
    Snd.init();
    startLevel(G.pick);
  });
  el('nextBtn').addEventListener('click', function () {
    el('result').classList.remove('show');
    startLevel(Math.min(LEVELS.length - 1, G.level + 1));
  });
  el('againBtn').addEventListener('click', function () {
    el('result').classList.remove('show');
    startLevel(G.level);
  });
  el('soundBtn').addEventListener('click', function () {
    G.soundOn = !G.soundOn;
    el('soundBtn').textContent = 'الصوت: ' + (G.soundOn ? 'شغال' : 'مقفول');
    if (G.soundOn) Snd.init();
  });

  /* ============================= boot ============================= */
  function resize() {
    G.W = window.innerWidth;
    G.H = window.innerHeight;
    G.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cvs.width = Math.floor(G.W * G.dpr);
    cvs.height = Math.floor(G.H * G.dpr);
    cvs.style.width = G.W + 'px';
    cvs.style.height = G.H + 'px';
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    if (G.screen === 'play') { buildLevel(G.level); }
    else { buildGeom(); buildStatic(); if (G.coating) { /* keep */ } else { buildGrid(LEVELS[0]); paintCoating(LEVELS[0]); } }
  }

  var rzT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rzT);
    rzT = setTimeout(resize, 260);
  });

  resize();
  show('splash');
  el('progPct').textContent = '0%';
  setTimeout(function () {
    if (G.screen === 'splash') { G.screen = 'home'; show('home'); }
  }, 1500);
  requestAnimationFrame(frame);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  /* debug hooks for automated checks */
  window.__TS = {
    G: G,
    startLevel: startLevel,
    stamp: stamp,
    finishNow: finish,
    headY: function () { return G.scr.y - HEAD_OFF; },
    setHead: function (x, y) { G.scr.x = x; G.scr.y = y + HEAD_OFF; G.scr.px = x; G.scr.py = G.scr.y; },
    dragTo: function (x, y) {
      var p = { x: x, y: y + HEAD_OFF };
      var dx = p.x - G.scr.x, dy = p.y - G.scr.y;
      G.scr.x = p.x; G.scr.y = p.y;
      var steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (G.brushR * 0.34)));
      for (var s = 1; s <= steps; s++) stamp(G.scr.px + dx * (s / steps), G.scr.py + dy * (s / steps));
      G.scr.px = G.scr.x; G.scr.py = G.scr.y;
    },
    sweepAll: function (gap) {
      gap = gap || 12;
      var g = G.geom;
      for (var pass = 0; pass < 4; pass++) {
        for (var x = g.cx - g.w / 2; x <= g.cx + g.w / 2; x += gap) {
          for (var y = g.gagY + 14; y <= g.bottom; y += gap) {
            G.scr.x = x; G.scr.y = y;
            stamp(x, y);
          }
        }
      }
      G.progress = G.cleanCells / G.totalCells;
      return G.progress;
    }
  };
})();
