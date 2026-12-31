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
    cell: 4, gw: 0, gh: 0, mask: null, hp: null, hitAt: null, totalCells: 0, cleanCells: 0,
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
    var top = H * 0.105, bottom = H * 0.935;
    var w = Math.min(W * 0.80, H * 0.56);
    var cx = W / 2;
    var h = bottom - top;
    var hw = w / 2;
    var p = new Path2D();
    /* wide at the back (top), tapering to the tip (bottom) */
    p.moveTo(cx, top);
    p.bezierCurveTo(cx + hw * 0.80, top + h * 0.005, cx + hw * 1.02, top + h * 0.18, cx + hw * 0.99, top + h * 0.46);
    p.bezierCurveTo(cx + hw * 0.96, top + h * 0.72, cx + hw * 0.78, bottom - h * 0.03, cx + hw * 0.24, bottom);
    p.quadraticCurveTo(cx, bottom + h * 0.028, cx - hw * 0.24, bottom);
    p.bezierCurveTo(cx - hw * 0.78, bottom - h * 0.03, cx - hw * 0.96, top + h * 0.72, cx - hw * 0.99, top + h * 0.46);
    p.bezierCurveTo(cx - hw * 1.02, top + h * 0.18, cx - hw * 0.80, top + h * 0.005, cx, top);
    p.closePath();
    G.geom = {
      cx: cx, top: top, bottom: bottom, w: w, h: h, path: p,
      gagY: top + h * 0.10,
      cyc: top + h * 0.52, csx: 0.85, csy: 0.91
    };
    G.brushR = Math.max(24, Math.min(40, w * 0.13));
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
    /* ---------- mouth ---------- */
    var bg = makeCanvas(W, H), b = bg.x;
    var grad = b.createRadialGradient(W * 0.40, H * 0.55, H * 0.03, W * 0.5, H * 0.58, H * 0.95);
    grad.addColorStop(0, '#a82c42');
    grad.addColorStop(0.40, '#7d1f32');
    grad.addColorStop(0.75, '#4b1020');
    grad.addColorStop(1, '#1c040b');
    b.fillStyle = grad; b.fillRect(0, 0, W, H);
    /* throat cave */
    var th = b.createRadialGradient(W / 2, g.top - H * 0.02, H * 0.004, W / 2, g.top, g.w * 0.62);
    th.addColorStop(0, 'rgba(10,1,4,1)');
    th.addColorStop(0.38, 'rgba(44,7,16,.92)');
    th.addColorStop(0.72, 'rgba(96,20,34,.40)');
    th.addColorStop(1, 'rgba(110,26,40,0)');
    b.fillStyle = th;
    b.beginPath();
    b.ellipse(W / 2, g.top - H * 0.012, g.w * 0.70, H * 0.115, 0, 0, Math.PI * 2);
    b.fill();
    /* the dark throat opening */
    var hole = b.createRadialGradient(W / 2, g.top - H * 0.045, H * 0.002, W / 2, g.top - H * 0.040, H * 0.052);
    hole.addColorStop(0, 'rgba(6,0,2,1)');
    hole.addColorStop(0.6, 'rgba(30,4,10,.95)');
    hole.addColorStop(1, 'rgba(60,10,20,0)');
    b.fillStyle = hole;
    b.beginPath();
    b.ellipse(W / 2, g.top - H * 0.040, H * 0.040, H * 0.030, 0, 0, Math.PI * 2);
    b.fill();
    /* uvula */
    b.save();
    b.translate(W / 2, g.top - H * 0.032);
    var ug = b.createLinearGradient(-g.w * 0.05, 0, g.w * 0.05, 0);
    ug.addColorStop(0, '#de6379'); ug.addColorStop(0.5, '#b53550'); ug.addColorStop(1, '#781a2e');
    b.fillStyle = ug;
    b.beginPath(); b.ellipse(0, 0, g.w * 0.046, H * 0.027, 0, 0, Math.PI * 2); b.fill();
    b.fillStyle = 'rgba(255,205,216,.50)';
    b.beginPath(); b.ellipse(-g.w * 0.011, -H * 0.008, g.w * 0.012, H * 0.0095, 0, 0, Math.PI * 2); b.fill();
    b.restore();
    /* side walls */
    var cg = b.createLinearGradient(0, 0, W, 0);
    cg.addColorStop(0, 'rgba(24,3,10,.80)');
    cg.addColorStop(0.14, 'rgba(60,10,22,.18)');
    cg.addColorStop(0.30, 'rgba(255,120,140,.12)');
    cg.addColorStop(0.70, 'rgba(255,120,140,.08)');
    cg.addColorStop(0.86, 'rgba(60,10,22,.18)');
    cg.addColorStop(1, 'rgba(24,3,10,.80)');
    b.fillStyle = cg; b.fillRect(0, 0, W, H);
    /* gums + teeth */
    var rnd = seedRand(7);
    var tw = W / 6.2, ty = H * 0.945;
    b.fillStyle = '#6f1f30';
    b.fillRect(0, ty - H * 0.014, W, H * 0.05);
    for (var i = -1; i < 10; i++) {
      var tx = i * tw + tw / 2;
      var hh = H * 0.082 * (0.88 + rnd() * 0.22);
      b.save();
      b.beginPath();
      var r = tw * 0.40;
      b.moveTo(tx - r, ty);
      b.lineTo(tx + r, ty);
      b.quadraticCurveTo(tx + r * 0.90, ty + hh, tx, ty + hh);
      b.quadraticCurveTo(tx - r * 0.90, ty + hh, tx - r, ty);
      b.closePath();
      var tg = b.createLinearGradient(tx - r, 0, tx + r, 0);
      tg.addColorStop(0, '#d9ccbd'); tg.addColorStop(0.30, '#fffdf8'); tg.addColorStop(0.75, '#f2e9dd'); tg.addColorStop(1, '#bfb1a1');
      b.fillStyle = tg; b.fill();
      b.restore();
    }

    /* ---------- tongue ---------- */
    var tn = makeCanvas(W, H), t = tn.x;
    t.save();
    t.clip(g.path);
    var b2 = t.createRadialGradient(g.cx - g.w * 0.12, g.top + g.h * 0.30, g.w * 0.03, g.cx, g.top + g.h * 0.55, g.w * 0.90);
    b2.addColorStop(0, '#ffb3c1');
    b2.addColorStop(0.26, '#f27f95');
    b2.addColorStop(0.58, '#d64b69');
    b2.addColorStop(0.82, '#b13050');
    b2.addColorStop(1, '#8a203c');
    t.fillStyle = b2; t.fillRect(0, 0, W, H);
    /* papillae */
    var r2 = seedRand(21);
    for (var k = 0; k < 2400; k++) {
      var px = g.cx + (r2() - 0.5) * g.w * 1.10;
      var py = g.top + r2() * g.h * 1.06;
      var rr = 1.3 + r2() * 3.4;
      t.beginPath();
      t.fillStyle = 'rgba(150,40,66,.20)';
      t.arc(px, py, rr, 0, Math.PI * 2); t.fill();
      t.beginPath();
      t.fillStyle = 'rgba(255,196,210,.26)';
      t.arc(px - rr * 0.30, py - rr * 0.32, rr * 0.60, 0, Math.PI * 2); t.fill();
    }
    /* groove */
    var gr = t.createLinearGradient(g.cx - g.w * 0.09, 0, g.cx + g.w * 0.09, 0);
    gr.addColorStop(0, 'rgba(110,20,42,0)');
    gr.addColorStop(0.5, 'rgba(92,12,32,.52)');
    gr.addColorStop(1, 'rgba(110,20,42,0)');
    t.fillStyle = gr;
    t.fillRect(g.cx - g.w * 0.09, g.top + g.h * 0.04, g.w * 0.18, g.h);
    /* soft specular */
    for (var s2 = 0; s2 < 8; s2++) {
      var sxp = g.cx + (r2() - 0.5) * g.w * 0.75;
      var syp = g.top + g.h * (0.15 + r2() * 0.75);
      var rad2 = g.w * (0.04 + r2() * 0.10);
      var sg2 = t.createRadialGradient(sxp, syp, 0, sxp, syp, rad2);
      sg2.addColorStop(0, 'rgba(255,255,255,.13)');
      sg2.addColorStop(1, 'rgba(255,255,255,0)');
      t.fillStyle = sg2;
      t.beginPath(); t.arc(sxp, syp, rad2, 0, Math.PI * 2); t.fill();
    }
    /* depth at the back */
    var tsg = t.createLinearGradient(0, g.top, 0, g.top + g.h * 0.22);
    tsg.addColorStop(0, 'rgba(70,6,20,.72)');
    tsg.addColorStop(0.5, 'rgba(70,6,20,.26)');
    tsg.addColorStop(1, 'rgba(70,6,20,0)');
    t.fillStyle = tsg; t.fillRect(0, g.top, W, g.h * 0.22);
    /* edge darkening */
    var eg = t.createRadialGradient(g.cx, g.top + g.h * 0.48, g.w * 0.20, g.cx, g.top + g.h * 0.48, g.w * 0.62);
    eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(55,3,16,.55)');
    t.fillStyle = eg; t.fillRect(0, 0, W, H);
    /* rim light */
    var rg2 = t.createLinearGradient(g.cx - g.w / 2, 0, g.cx - g.w * 0.26, 0);
    rg2.addColorStop(0, 'rgba(255,200,214,.40)');
    rg2.addColorStop(1, 'rgba(255,200,214,0)');
    t.fillStyle = rg2; t.fillRect(g.cx - g.w / 2, g.top, g.w * 0.26, g.h);
    t.restore();
    t.save();
    t.strokeStyle = 'rgba(255,190,205,.28)';
    t.lineWidth = 2;
    t.stroke(g.path);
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
    mx.translate(g.cx, g.cyc); mx.scale(g.csx, g.csy); mx.translate(-g.cx, -g.cyc);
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
    c.translate(g.cx, g.cyc);
    c.scale(g.csx, g.csy);
    c.translate(-g.cx, -g.cyc);
    c.clip(g.path);
    /* base */
    var bg = c.createLinearGradient(0, g.top, 0, g.bottom);
    bg.addColorStop(0, '#efe1b2');
    bg.addColorStop(0.28, '#e9d8a4');
    bg.addColorStop(0.66, '#ddc78d');
    bg.addColorStop(1, '#cfb87c');
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);
    /* broad patches */
    for (var i = 0; i < 190; i++) {
      var x = g.cx + (rnd() - 0.5) * g.w * 1.12;
      var y = g.top + rnd() * g.h * 1.04;
      var r = g.w * (0.05 + rnd() * 0.20);
      var rg = c.createRadialGradient(x, y, 0, x, y, r);
      var light = rnd() > 0.5;
      rg.addColorStop(0, light ? 'rgba(255,248,220,.55)' : 'rgba(168,142,80,.32)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = rg;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    /* plaque islands (crust clusters) */
    for (var m = 0; m < 130; m++) {
      var kx = g.cx + (rnd() - 0.5) * g.w * 1.0;
      var ky = g.top + g.h * (0.08 + rnd() * 0.90);
      var kr = 6 + rnd() * 20;
      for (var n = 0; n < 14; n++) {
        var aa = rnd() * Math.PI * 2, dd = rnd() * kr;
        var px2 = kx + Math.cos(aa) * dd, py2 = ky + Math.sin(aa) * dd * 0.8;
        c.beginPath();
        var tone = rnd();
        c.fillStyle = tone > 0.66 ? 'rgba(236,214,128,.85)'
          : tone > 0.33 ? 'rgba(206,182,104,.80)'
          : 'rgba(160,140,78,.70)';
        c.ellipse(px2, py2, 2 + rnd() * 5, 1.6 + rnd() * 3.6, rnd() * 3, 0, Math.PI * 2);
        c.fill();
      }
    }
    /* fine grain */
    for (var k = 0; k < 7000; k++) {
      var gx = g.cx + (rnd() - 0.5) * g.w * 1.10;
      var gy = g.top + rnd() * g.h * 1.05;
      c.beginPath();
      c.fillStyle = rnd() > 0.44 ? 'rgba(120,98,48,.26)' : 'rgba(255,253,236,.42)';
      c.arc(gx, gy, 0.5 + rnd() * 1.5, 0, Math.PI * 2);
      c.fill();
    }
    /* lighting */
    var sg = c.createLinearGradient(0, g.top, 0, g.bottom);
    sg.addColorStop(0, 'rgba(255,255,255,.26)');
    sg.addColorStop(0.20, 'rgba(255,255,255,.10)');
    sg.addColorStop(0.62, 'rgba(0,0,0,.02)');
    sg.addColorStop(1, 'rgba(0,0,0,.14)');
    c.fillStyle = sg; c.fillRect(0, 0, W, H);
    var lr = c.createLinearGradient(g.cx - g.w / 2, 0, g.cx + g.w / 2, 0);
    lr.addColorStop(0, 'rgba(255,255,255,.16)');
    lr.addColorStop(0.32, 'rgba(255,255,255,0)');
    lr.addColorStop(1, 'rgba(0,0,0,.16)');
    c.fillStyle = lr; c.fillRect(0, 0, W, H);
    /* inner shadow at the coating edge so it reads as raised */
    c.strokeStyle = 'rgba(120,92,40,.22)';
    c.lineWidth = 6;
    c.stroke(g.path);
    c.restore();
    /* ragged clean edge at the back */
    c.save();
    c.globalCompositeOperation = 'destination-out';
    var wob = new Path2D();
    wob.moveTo(-10, -10);
    wob.lineTo(W + 10, -10);
    wob.lineTo(W + 10, g.gagY - 4);
    var step = W / 11;
    for (var wx = W; wx >= -10; wx -= step) {
      wob.quadraticCurveTo(wx - step / 2, g.gagY + 8 + (rnd() - 0.3) * 18, wx - step, g.gagY - 6 + (rnd() - 0.5) * 10);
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
    var wobble = 1 + 0.14 * Math.sin(y * 0.045 + x * 0.02);
    var rx = R * 1.02 * wobble, ry = R * 0.62;
    c.save();
    c.globalCompositeOperation = 'destination-out';
    var grd = c.createRadialGradient(x, y, R * 0.10, x, y, rx);
    grd.addColorStop(0, 'rgba(0,0,0,' + G.eraseAlpha + ')');
    grd.addColorStop(0.55, 'rgba(0,0,0,' + (G.eraseAlpha * 0.96) + ')');
    grd.addColorStop(0.85, 'rgba(0,0,0,' + (G.eraseAlpha * 0.55) + ')');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grd;
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
    /* ragged chips along the edge so strips do not look machine-cut */
    for (var q = 0; q < 3; q++) {
      var ang = Math.random() * Math.PI * 2;
      var rr = R * (0.55 + Math.random() * 0.55);
      var chipR = 2 + Math.random() * (R * 0.30);
      c.fillStyle = 'rgba(0,0,0,' + (G.eraseAlpha * (0.35 + Math.random() * 0.5)) + ')';
      c.beginPath();
      c.arc(x + Math.cos(ang) * rx * rr / R * 0.9, y + Math.sin(ang) * ry * rr / R * 0.9, chipR, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    var cell = G.cell, t = now(), hits = 0, completed = [];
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
        if (G.hp[i] === 0) { G.cleanCells++; completed.push(i); }
      }
    }
    if (completed.length) {
      /* A completed grid cell is visually cleared too, including soft-stamp edge pixels. */
      c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000';
      for (var ci = 0; ci < completed.length; ci++) {
        var cellIndex = completed[ci], cellX = cellIndex % G.gw, cellY = Math.floor(cellIndex / G.gw);
        c.fillRect(cellX * cell, cellY * cell, cell, cell);
      }
      c.restore();
    }
    if (hits > 0) {
      G.scr.load += hits / Math.max(40, G.totalCells * 0.135);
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
    regrow(G.scr.x, G.scr.y - HEAD_OFF + 30, G.brushR * 2.2);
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
    var gd = ctx2.createRadialGradient(-st.r * 0.3, -st.r * 0.35, st.r * 0.12, 0, 0, st.r * 1.1);
    gd.addColorStop(0, '#fbf2cd');
    gd.addColorStop(0.55, '#dcc68b');
    gd.addColorStop(1, '#9d8348');
    ctx2.fillStyle = gd;
    ctx2.beginPath();
    var pts = 11;
    for (var pi = 0; pi < pts; pi++) {
      var a2 = (pi / pts) * Math.PI * 2;
      var rad = st.r * (0.78 + 0.30 * Math.abs(Math.sin(pi * 1.7 + st.rot)));
      var vx = Math.cos(a2) * rad, vy = Math.sin(a2) * rad * 0.88;
      if (pi === 0) ctx2.moveTo(vx, vy);
      else ctx2.quadraticCurveTo(Math.cos(a2 - 0.28) * rad * 1.05, Math.sin(a2 - 0.28) * rad * 0.92, vx, vy);
    }
    ctx2.closePath();
    ctx2.fill();
    ctx2.strokeStyle = 'rgba(120,96,48,.35)';
    ctx2.lineWidth = 1.5;
    ctx2.stroke();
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
    var hx = s.x, hy = s.y - HEAD_OFF;
    var HW = Math.max(34, G.brushR * 1.0);

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(s.angle);

    /* shadow */
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#18000a';
    ctx.beginPath();
    ctx.ellipse(HW * 0.10, 30, HW * 1.02, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* handle */
    var hg = ctx.createLinearGradient(-8, 14, 22, 168);
    hg.addColorStop(0, '#ffffff');
    hg.addColorStop(0.32, '#cfe3ec');
    hg.addColorStop(0.66, '#8fb0be');
    hg.addColorStop(1, '#4d6c79');
    ctx.strokeStyle = hg;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.quadraticCurveTo(HW * 0.36, 84, HW * 0.50, 166);
    ctx.stroke();
    /* grip */
    ctx.save();
    ctx.strokeStyle = '#2f93c8';
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(HW * 0.30, 96);
    ctx.lineTo(HW * 0.47, 152);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,230,255,.50)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(HW * 0.26, 94);
    ctx.lineTo(HW * 0.43, 150);
    ctx.stroke();
    ctx.restore();

    /* flat stainless blade (curved band) */
    var mg = ctx.createLinearGradient(-HW, -26, HW, 26);
    mg.addColorStop(0, '#ffffff');
    mg.addColorStop(0.28, '#e8f4f9');
    mg.addColorStop(0.60, '#adc9d6');
    mg.addColorStop(1, '#66899a');
    ctx.beginPath();
    ctx.moveTo(-HW, -20);
    ctx.quadraticCurveTo(0, 22, HW, -20);
    ctx.lineTo(HW, -6);
    ctx.quadraticCurveTo(0, 36, -HW, -6);
    ctx.closePath();
    ctx.fillStyle = mg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-HW + 2, -18);
    ctx.quadraticCurveTo(0, 24, HW - 2, -18);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40,70,84,.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-HW, -6);
    ctx.quadraticCurveTo(0, 36, HW, -6);
    ctx.stroke();

    /* gunk on the blade */
    if (s.load > 0.02) {
      var lr = 10 + s.load * (HW * 0.95);
      var gg = ctx.createRadialGradient(0, -8, 3, 0, -8, lr);
      gg.addColorStop(0, '#f9f1cd');
      gg.addColorStop(0.5, '#ddc78b');
      gg.addColorStop(1, 'rgba(150,122,66,.95)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(0, -10 - s.load * 6, lr, lr * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      for (var i = 0; i < 7; i++) {
        var a = i * 1.7 + s.load * 4;
        ctx.fillStyle = 'rgba(188,164,96,.92)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * lr * 0.55, -10 - s.load * 6 + Math.sin(a) * lr * 0.30, lr * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    /* finger */
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(s.x + 10, s.y + 6, 22, 24, 0, 0, Math.PI * 2); ctx.fill();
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
      /* show 100 only when every playable grid cell is actually clean */
      var stonesLeft = G.stones.filter(function (x) { return !x.gone; }).length;
      if (G.progress >= 1 && stonesLeft === 0) finish();
      updateHud(false);
    }
  }

  var hudAcc = 0;
  function updateHud(force) {
    var pct = G.progress >= 1 ? 100 : Math.min(99, Math.floor(G.progress * 100));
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
          stamp(G.scr.px + dx * (s / steps), G.scr.py + dy * (s / steps) - HEAD_OFF);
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
      for (var s = 1; s <= steps; s++) stamp(G.scr.px + dx * (s / steps), G.scr.py + dy * (s / steps) - HEAD_OFF);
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
