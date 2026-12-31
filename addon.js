'use strict';
(function () {
  var game = window.__TS && window.__TS.G;
  var baseCanvas = document.getElementById('game');
  var baseHud = document.getElementById('hud');
  var home = document.getElementById('home');
  var tongueResult = document.getElementById('result');
  var stageCanvas = document.getElementById('addonCanvas');
  var ctx = stageCanvas.getContext('2d');
  var stageHud = document.getElementById('addonHud');
  var stageAction = document.getElementById('addonAction');
  var stageResult = document.getElementById('addonResult');
  var stagePrompt = document.getElementById('addonPrompt');
  var levelPick = document.getElementById('levelPick');
  var startBtn = document.getElementById('startBtn');
  var modeHint = document.getElementById('modeHint');
  var W = 0, H = 0, DPR = 1, selectedMode = 'tongue', S = null;
  var audio = null, lastFrame = 0;

  var modeCopy = {
    tongue: { hint: 'نضّف اللسان بالكاشطة في ٣ مستويات', description: 'اسحب الكاشطة لتحت ونضّف اللسان كله', start: 'ابدأ', name: 'تنظيف اللسان' },
    brush: { hint: 'اغسل صفوف الأسنان بالفرشة، وبعدها اشطف الرغوة', description: 'افرك الصفين بالفرشة والمعجون، واشطف في الآخر', start: 'ابدأ الغسيل', name: 'غسيل الأسنان' },
    veneers: { hint: 'ركّب قشرة لكل سنة عشان تكمل الابتسامة', description: 'اسحب قشرة من الصينية وركّبها على كل سنة', start: 'ركّب الفينير', name: 'تركيب الفينير' }
  };

  function initAudio() {
    if (audio) {
      if (audio.ac.state === 'suspended') audio.ac.resume();
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var ac = new AC();
    var master = ac.createGain();
    master.gain.value = 0.42;
    master.connect(ac.destination);
    var len = Math.floor(ac.sampleRate * 1.4);
    var noise = ac.createBuffer(1, len, ac.sampleRate);
    var nd = noise.getChannelData(0);
    for (var i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
    function tone(freq, duration, type, gain, delay) {
      var t = ac.currentTime + (delay || 0);
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.1), t + duration * 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + duration + 0.02);
    }
    function hiss(duration, startFreq, endFreq, amount, type) {
      var t = ac.currentTime;
      var src = ac.createBufferSource();
      var f = ac.createBiquadFilter();
      var g = ac.createGain();
      src.buffer = noise;
      f.type = type || 'bandpass';
      f.frequency.setValueAtTime(startFreq || 1300, t);
      if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
      f.Q.value = 0.8;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amount || 0.16, t + duration * 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t); src.stop(t + duration + 0.03);
    }
    audio = {
      ac: ac,
      scrub: function () { hiss(0.12, 1500, 850, 0.11); tone(190, 0.11, 'triangle', 0.035); },
      foam: function () { tone(720 + Math.random() * 260, 0.08, 'sine', 0.045); },
      rinse: function () { hiss(0.72, 650, 2800, 0.21, 'lowpass'); tone(540, 0.48, 'sine', 0.025); },
      pickup: function () { tone(680, 0.10, 'triangle', 0.075); },
      snap: function () { tone(820, 0.09, 'triangle', 0.10); tone(1280, 0.16, 'sine', 0.07, 0.055); },
      polish: function () { [660, 830, 990, 1320].forEach(function (f, i) { tone(f, 0.34, 'sine', 0.07, i * 0.09); }); }
    };
  }

  function setViewport() {
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    stageCanvas.width = Math.round(W * DPR);
    stageCanvas.height = Math.round(H * DPR);
    stageCanvas.style.width = W + 'px';
    stageCanvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function roundedRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function toothLayout() {
    var gap = Math.max(3, W * 0.011);
    var totalW = Math.min(W * 0.88, 340);
    var tw = (totalW - gap * 7) / 8;
    var left = (W - totalW) / 2;
    var h = Math.min(H * 0.16, 142);
    var topY = H * 0.30;
    var bottomY = H * 0.55;
    var list = [];
    for (var row = 0; row < 2; row++) {
      for (var i = 0; i < 8; i++) {
        var taper = (i === 0 || i === 7) ? 0.92 : ((i === 1 || i === 6) ? 0.98 : 1);
        list.push({
          x: left + i * (tw + gap) + (tw * (1 - taper)) / 2,
          y: (row === 0 ? topY : bottomY) + (i === 0 || i === 7 ? 7 : 0),
          w: tw * taper,
          h: h * (i === 0 || i === 7 ? 0.91 : 1),
          row: row,
          index: i
        });
      }
    }
    return list;
  }

  function makeBrushState() {
    var teeth = toothLayout();
    var cell = 3;
    var gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    var maskCanvas = document.createElement('canvas');
    maskCanvas.width = gw; maskCanvas.height = gh;
    var mx = maskCanvas.getContext('2d');
    mx.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
    teeth.forEach(function (t) { roundedRect(mx, t.x, t.y, t.w, t.h, 11); mx.fillStyle = '#fff'; mx.fill(); });
    var pix = mx.getImageData(0, 0, gw, gh).data;
    var mask = new Uint8Array(gw * gh), total = 0;
    for (var i = 0; i < mask.length; i++) {
      if (pix[i * 4 + 3] > 100) { mask[i] = 1; total++; }
    }
    var coat = document.createElement('canvas');
    coat.width = Math.round(W * DPR); coat.height = Math.round(H * DPR);
    var cc = coat.getContext('2d');
    cc.setTransform(DPR, 0, 0, DPR, 0, 0);
    teeth.forEach(function (t, ti) {
      cc.save();
      roundedRect(cc, t.x, t.y, t.w, t.h, 11); cc.clip();
      var film = cc.createLinearGradient(t.x, t.y, t.x + t.w, t.y + t.h);
      film.addColorStop(0, 'rgba(232,202,113,.76)');
      film.addColorStop(0.45, 'rgba(203,160,70,.69)');
      film.addColorStop(1, 'rgba(239,218,153,.78)');
      cc.fillStyle = film; cc.fillRect(t.x, t.y, t.w, t.h);
      var seed = (ti + 5) * 7919;
      for (var k = 0; k < 18; k++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var px = t.x + 4 + (seed / 4294967296) * Math.max(2, t.w - 8);
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var py = t.y + 5 + (seed / 4294967296) * Math.max(3, t.h - 10);
        seed = (seed * 1664525 + 1013904223) >>> 0;
        cc.fillStyle = seed & 1 ? 'rgba(124,86,32,.42)' : 'rgba(250,235,183,.52)';
        cc.beginPath(); cc.ellipse(px, py, 1 + (seed % 30) / 12, 1 + (seed % 24) / 15, 0.2, 0, Math.PI * 2); cc.fill();
      }
      cc.restore();
    });
    return {
      mode: 'brush', started: performance.now(), teeth: teeth, cell: cell, gw: gw, gh: gh,
      mask: mask, clean: new Uint8Array(gw * gh), total: total, cleaned: 0,
      coat: coat, coatCtx: cc, radius: Math.min(31, Math.max(25, W * 0.075)),
      bubbles: [], down: false, pointer: { x: W / 2, y: H * 0.42 }, angle: 0,
      lastSound: 0, rinsing: false, rinseAt: 0, progress: 0
    };
  }

  function smileLayout() {
    var widths = [42, 40, 38, 37, 37, 38, 40, 42];
    var scale = Math.min(1, (W - 28) / 326);
    var gap = 2.4 * scale, total = widths.reduce(function (a, b) { return a + b; }, 0) * scale + gap * 7;
    var x = (W - total) / 2, y = H * 0.33, h = H * 0.19;
    return widths.map(function (width, i) {
      var w = width * scale;
      var r = { x: x, y: y + ((i === 0 || i === 7) ? 10 : ((i === 1 || i === 6) ? 3 : 0)), w: w, h: h - ((i === 0 || i === 7) ? 10 : 0), i: i };
      x += w + gap;
      return r;
    });
  }

  function makeVeneerState() {
    var teeth = smileLayout();
    var trayY = H * 0.70;
    var slotY = H * 0.77;
    var slotH = Math.min(68, H * 0.085);
    var items = teeth.map(function (t, i) { return { x: t.x + (t.w - Math.min(t.w, 32)) / 2, y: slotY, w: Math.min(t.w, 32), h: slotH, i: i }; });
    return {
      mode: 'veneers', started: performance.now(), teeth: teeth,
      covered: new Array(8).fill(false), used: new Array(8).fill(false), items: items,
      picked: -1, dragging: false, pointer: { x: W / 2, y: slotY },
      progress: 0, trayY: trayY, shineAt: 0
    };
  }

  function setMode(mode) {
    selectedMode = mode;
    Array.prototype.forEach.call(document.querySelectorAll('.mode-option'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-mode') === mode);
    });
    var copy = modeCopy[mode] || modeCopy.tongue;
    modeHint.textContent = copy.hint;
    document.getElementById('homeTitle').textContent = copy.name;
    document.getElementById('homeDescription').textContent = copy.description;
    startBtn.textContent = copy.start;
    levelPick.classList.toggle('hidden', mode !== 'tongue');
  }

  function start(mode) {
    initAudio();
    selectedMode = mode;
    setMode(mode);
    setViewport();
    S = mode === 'brush' ? makeBrushState() : makeVeneerState();
    game.screen = 'addon';
    game.finished = true;
    home.classList.remove('show');
    tongueResult.classList.remove('show');
    document.getElementById('splash').classList.remove('show');
    stageResult.classList.remove('show');
    baseCanvas.style.display = 'none';
    baseHud.style.display = 'none';
    stageCanvas.style.display = 'block';
    stageHud.classList.add('show');
    stageAction.classList.remove('show');
    stagePrompt.textContent = mode === 'brush' ? 'افرك السنان بالفرشة' : 'اسحب الفينير من الصينية على السن';
    updateMeter(0);
    draw();
  }

  function backToHome() {
    S = null;
    stageResult.classList.remove('show');
    stageHud.classList.remove('show');
    stageAction.classList.remove('show');
    stageCanvas.style.display = 'none';
    baseCanvas.style.display = 'block';
    baseHud.style.display = '';
    baseHud.style.opacity = '0';
    tongueResult.classList.remove('show');
    document.getElementById('splash').classList.remove('show');
    home.classList.add('show');
    game.screen = 'home';
    game.finished = false;
  }

  function updateMeter(value) {
    var p = Math.max(0, Math.min(1, value));
    var pct = p >= 1 ? 100 : Math.min(99, Math.floor(p * 100));
    document.getElementById('addonFill').style.width = pct + '%';
    document.getElementById('addonPct').textContent = pct + '%';
    if (S && S.mode === 'brush' && p >= 1 && !S.rinsing) {
      stagePrompt.textContent = 'كله نضيف، اشطف الرغوة';
      stageAction.classList.add('show');
    }
  }

  function paintMouth(c, type) {
    var bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, type === 'veneers' ? '#280b17' : '#180812');
    bg.addColorStop(0.55, type === 'veneers' ? '#5d142b' : '#6e1730');
    bg.addColorStop(1, '#170710');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    var mouth = c.createRadialGradient(W * 0.5, H * 0.46, H * 0.06, W * 0.5, H * 0.48, W * 0.56);
    mouth.addColorStop(0, '#16050d'); mouth.addColorStop(0.63, '#350c1b'); mouth.addColorStop(1, '#9a2b45');
    c.fillStyle = mouth;
    c.beginPath(); c.ellipse(W / 2, H * 0.49, W * 0.48, H * 0.37, 0, 0, Math.PI * 2); c.fill();
    c.save(); c.globalAlpha = 0.72;
    var gum = c.createLinearGradient(0, H * 0.25, 0, H * 0.73);
    gum.addColorStop(0, '#fa8a9d'); gum.addColorStop(0.5, '#c94966'); gum.addColorStop(1, '#8f203a');
    c.fillStyle = gum;
    if (type === 'brush') {
      roundedRect(c, W * 0.075, H * 0.275, W * 0.85, H * 0.04, 18); c.fill();
      roundedRect(c, W * 0.075, H * 0.685, W * 0.85, H * 0.04, 18); c.fill();
    } else {
      roundedRect(c, W * 0.07, H * 0.32, W * 0.86, H * 0.06, 24); c.fill();
    }
    c.restore();
  }

  function drawTooth(c, t, clean, veneer) {
    c.save();
    c.shadowColor = 'rgba(0,0,0,.34)'; c.shadowBlur = 10; c.shadowOffsetY = 5;
    roundedRect(c, t.x, t.y, t.w, t.h, Math.min(13, t.w * 0.30));
    var enamel = c.createLinearGradient(t.x, t.y, t.x + t.w, t.y + t.h);
    if (veneer) {
      enamel.addColorStop(0, '#fffefb'); enamel.addColorStop(0.28, '#f4ffff'); enamel.addColorStop(0.72, '#d8f1f2'); enamel.addColorStop(1, '#aed5dc');
    } else {
      enamel.addColorStop(0, '#fff9ed'); enamel.addColorStop(0.42, '#eadfbf'); enamel.addColorStop(1, '#c6b38b');
    }
    c.fillStyle = enamel; c.fill(); c.shadowColor = 'transparent';
    c.strokeStyle = veneer ? 'rgba(255,255,255,.94)' : 'rgba(255,250,225,.48)'; c.lineWidth = veneer ? 1.6 : 1;
    roundedRect(c, t.x, t.y, t.w, t.h, Math.min(13, t.w * 0.30)); c.stroke();
    c.globalAlpha = veneer ? 0.44 : 0.22;
    c.fillStyle = '#fff';
    roundedRect(c, t.x + t.w * 0.16, t.y + t.h * 0.07, t.w * 0.22, t.h * 0.50, t.w * 0.11); c.fill();
    c.globalAlpha = 1;
    if (veneer) {
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(t.x + 5, t.y + 7); c.lineTo(t.x + t.w - 5, t.y + 7); c.stroke();
    }
    c.restore();
  }

  function drawBrush() {
    if (!S || S.mode !== 'brush') return;
    var p = S.pointer, angle = S.angle || 0;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(angle);
    ctx.globalAlpha = 0.28; ctx.fillStyle = '#09040a';
    roundedRect(ctx, -27, 4, 54, 20, 10); ctx.fill(); ctx.globalAlpha = 1;
    var handle = ctx.createLinearGradient(0, 2, 0, 95);
    handle.addColorStop(0, '#e7fbff'); handle.addColorStop(0.38, '#71d2e6'); handle.addColorStop(1, '#1688a9');
    ctx.fillStyle = handle; roundedRect(ctx, -7, 0, 14, 78, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; roundedRect(ctx, -4, 11, 3, 52, 2); ctx.fill();
    var head = ctx.createLinearGradient(-29, -17, 29, 17);
    head.addColorStop(0, '#f8ffff'); head.addColorStop(0.5, '#b8eaf0'); head.addColorStop(1, '#64b9c9');
    ctx.fillStyle = head; roundedRect(ctx, -31, -20, 62, 18, 8); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#eaffff';
    for (var i = 0; i < 11; i++) {
      var bx = -25 + i * 5;
      roundedRect(ctx, bx, -27, 2.2, 8, 1); ctx.fill();
    }
    if (S.down) {
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#baf7ff';
      ctx.beginPath(); ctx.ellipse(0, -12, S.radius + 4, S.radius * 0.56, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function renderBrush() {
    paintMouth(ctx, 'brush');
    var titles = ['الصف العلوي', 'الصف السفلي'];
    S.teeth.forEach(function (t) { drawTooth(ctx, t, true, false); });
    ctx.save(); ctx.textAlign = 'center'; ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,241,246,.64)';
    ctx.fillText(titles[0], W / 2, H * 0.265);
    ctx.fillText(titles[1], W / 2, H * 0.735);
    ctx.restore();
    ctx.drawImage(S.coat, 0, 0, W, H);
    for (var i = 0; i < S.bubbles.length; i++) {
      var b = S.bubbles[i];
      ctx.save(); ctx.globalAlpha = b.a; ctx.fillStyle = '#e8fdff';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(66,180,202,.65)'; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.beginPath(); ctx.arc(b.x - b.r * 0.28, b.y - b.r * 0.28, Math.max(1.1, b.r * 0.2), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (S.rinsing) {
      var elapsed = performance.now() - S.rinseAt;
      ctx.save(); ctx.globalAlpha = Math.max(0, 0.25 - elapsed / 4000);
      var water = ctx.createLinearGradient(0, H * 0.22, 0, H * 0.78);
      water.addColorStop(0, 'rgba(134,246,255,.02)'); water.addColorStop(0.5, 'rgba(111,228,255,.34)'); water.addColorStop(1, 'rgba(134,246,255,.04)');
      ctx.fillStyle = water; ctx.fillRect(0, H * 0.22, W, H * 0.58);
      ctx.strokeStyle = 'rgba(211,251,255,.68)'; ctx.lineWidth = 3;
      for (var y = H * 0.30; y < H * 0.72; y += 28) {
        ctx.beginPath();
        for (var x = 0; x <= W; x += 8) {
          var yy = y + Math.sin(x * 0.026 + elapsed * 0.013 + y) * 8;
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    drawBrush();
  }

  function renderVeneers() {
    paintMouth(ctx, 'veneers');
    ctx.save(); ctx.textAlign = 'center'; ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillStyle = '#fff7f8'; ctx.shadowColor = 'rgba(255,255,255,.25)'; ctx.shadowBlur = 15;
    ctx.fillText('ابتسامة جديدة', W / 2, H * 0.235); ctx.restore();
    S.teeth.forEach(function (t, i) { drawTooth(ctx, t, false, S.covered[i]); });
    ctx.save(); ctx.fillStyle = 'rgba(18,7,16,.80)'; ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.lineWidth = 2;
    roundedRect(ctx, W * 0.055, S.trayY, W * 0.89, H * 0.185, 22); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center'; ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,246,249,.75)';
    ctx.fillText('صينية الفينير', W / 2, S.trayY + 24); ctx.restore();
    S.items.forEach(function (item, i) {
      if (S.used[i]) return;
      ctx.save();
      var x = S.picked === i && S.dragging ? S.pointer.x - item.w / 2 : item.x;
      var y = S.picked === i && S.dragging ? S.pointer.y - item.h / 2 : item.y;
      ctx.shadowColor = S.picked === i ? 'rgba(99,245,220,.8)' : 'rgba(0,0,0,.3)'; ctx.shadowBlur = S.picked === i ? 16 : 5;
      var shell = { x: x, y: y, w: item.w, h: item.h };
      drawTooth(ctx, shell, true, true);
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(7,34,37,.52)';
      ctx.beginPath(); ctx.arc(x + item.w / 2, y + item.h + 6, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '800 10px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), x + item.w / 2, y + item.h + 6);
      ctx.restore();
    });
    if (S.picked >= 0 && S.dragging) {
      var tooth = S.items[S.picked];
      ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = '#7effe8';
      ctx.beginPath(); ctx.arc(S.pointer.x, S.pointer.y, 34, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (S.shineAt) {
      var progress = Math.min(1, (performance.now() - S.shineAt) / 1200);
      var xSweep = -60 + (W + 120) * progress;
      ctx.save(); ctx.globalAlpha = (1 - progress) * 0.82;
      var shine = ctx.createLinearGradient(xSweep - 36, 0, xSweep + 36, 0);
      shine.addColorStop(0, 'rgba(255,255,255,0)'); shine.addColorStop(0.48, 'rgba(255,255,255,.9)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine; ctx.fillRect(0, H * 0.30, W, H * 0.25); ctx.restore();
    }
  }

  function draw() {
    if (!S || stageCanvas.style.display === 'none') return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (S.mode === 'brush') renderBrush(); else renderVeneers();
  }

  function stampBrush(x, y) {
    var r = S.radius, cell = S.cell;
    var x0 = Math.max(0, Math.floor((x - r) / cell)), x1 = Math.min(S.gw - 1, Math.floor((x + r) / cell));
    var y0 = Math.max(0, Math.floor((y - r) / cell)), y1 = Math.min(S.gh - 1, Math.floor((y + r) / cell));
    var hits = 0;
    for (var gy = y0; gy <= y1; gy++) {
      for (var gx = x0; gx <= x1; gx++) {
        var idx = gy * S.gw + gx;
        if (!S.mask[idx] || S.clean[idx]) continue;
        var px = (gx + 0.5) * cell, py = (gy + 0.5) * cell;
        if (Math.hypot(px - x, py - y) <= r * 0.92) { S.clean[idx] = 1; hits++; }
      }
    }
    if (hits) {
      S.cleaned += hits;
      var cc = S.coatCtx;
      cc.save(); cc.globalCompositeOperation = 'destination-out';
      var grad = cc.createRadialGradient(x, y, r * 0.08, x, y, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(0.72, 'rgba(0,0,0,.98)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
      cc.fillStyle = grad; cc.beginPath(); cc.arc(x, y, r, 0, Math.PI * 2); cc.fill(); cc.restore();
      var n = Math.min(4, Math.max(1, Math.ceil(hits / 65)));
      for (var i = 0; i < n; i++) {
        if (S.bubbles.length >= 280) S.bubbles.shift();
        S.bubbles.push({ x: x + (Math.random() - 0.5) * r * 1.4, y: y + (Math.random() - 0.5) * r * 0.9, r: 3 + Math.random() * 8, a: 0.46 + Math.random() * 0.36 });
      }
      var t = performance.now();
      if (audio && t - S.lastSound > 110) { audio.scrub(); if (S.bubbles.length % 4 === 0) audio.foam(); S.lastSound = t; }
      S.progress = S.cleaned / S.total;
      updateMeter(S.progress);
    }
  }

  function point(e) {
    var rect = stageCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function brushDown(e) {
    if (!S || S.mode !== 'brush' || S.rinsing || S.progress >= 1) return;
    e.preventDefault();
    S.down = true; S.pointer = point(e);
    if (stageCanvas.setPointerCapture) { try { stageCanvas.setPointerCapture(e.pointerId); } catch (ignore) {} }
    stampBrush(S.pointer.x, S.pointer.y); draw();
  }

  function brushMove(e) {
    if (!S || S.mode !== 'brush' || !S.down) return;
    e.preventDefault();
    var p = point(e), from = S.pointer;
    var dx = p.x - from.x, dy = p.y - from.y;
    if (Math.hypot(dx, dy) > 0) S.angle = Math.atan2(dy, dx) + Math.PI / 2;
    var steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (S.radius * 0.32)));
    for (var i = 1; i <= steps; i++) stampBrush(from.x + dx * (i / steps), from.y + dy * (i / steps));
    S.pointer = p; draw();
  }

  function toothAt(x, y) {
    for (var i = 0; i < S.teeth.length; i++) {
      var t = S.teeth[i];
      if (x >= t.x - 4 && x <= t.x + t.w + 4 && y >= t.y - 4 && y <= t.y + t.h + 4) return i;
    }
    return -1;
  }

  function itemAt(x, y) {
    for (var i = 0; i < S.items.length; i++) {
      var t = S.items[i];
      if (!S.used[i] && x >= t.x - 6 && x <= t.x + t.w + 6 && y >= t.y - 4 && y <= t.y + t.h + 15) return i;
    }
    return -1;
  }

  function veneerDown(e) {
    if (!S || S.mode !== 'veneers' || stageResult.classList.contains('show')) return;
    e.preventDefault();
    var p = point(e); S.pointer = p;
    var item = itemAt(p.x, p.y);
    if (item >= 0) {
      S.picked = item; S.dragging = true; initAudio(); if (audio) audio.pickup();
      if (stageCanvas.setPointerCapture) { try { stageCanvas.setPointerCapture(e.pointerId); } catch (ignore) {} }
      draw(); return;
    }
    if (S.picked >= 0 && toothAt(p.x, p.y) >= 0) {
      S.dragging = true;
      if (stageCanvas.setPointerCapture) { try { stageCanvas.setPointerCapture(e.pointerId); } catch (ignore2) {} }
    }
  }

  function veneerMove(e) {
    if (!S || S.mode !== 'veneers' || S.picked < 0 || !S.dragging) return;
    e.preventDefault(); S.pointer = point(e); draw();
  }

  function veneerUp(e) {
    if (!S || S.mode !== 'veneers' || S.picked < 0) return;
    var p = point(e), target = toothAt(p.x, p.y);
    if (target >= 0 && !S.covered[target]) {
      S.used[S.picked] = true; S.covered[target] = true;
      S.picked = -1; S.dragging = false;
      var n = S.covered.filter(Boolean).length;
      S.progress = n / S.covered.length; updateMeter(S.progress);
      initAudio(); if (audio) audio.snap();
      if (n === S.covered.length) {
        S.shineAt = performance.now();
        stagePrompt.textContent = 'ابتسامتك كملت!';
        if (audio) audio.polish();
      } else {
        stagePrompt.textContent = 'تمام! كمّل باقي السنان';
      }
    } else {
      S.dragging = false;
      if (S.picked >= 0 && target >= 0 && S.covered[target]) stagePrompt.textContent = 'السنة دي اتغطت، اختار سنة تانية';
    }
    draw();
  }

  stageCanvas.addEventListener('pointerdown', function (e) {
    if (!S) return;
    if (S.mode === 'brush') brushDown(e); else veneerDown(e);
  }, { passive: false });
  stageCanvas.addEventListener('pointermove', function (e) {
    if (!S) return;
    if (S.mode === 'brush') brushMove(e); else veneerMove(e);
  }, { passive: false });
  stageCanvas.addEventListener('pointerup', function (e) {
    if (!S) return;
    if (S.mode === 'brush') { S.down = false; } else veneerUp(e);
    draw();
  }, { passive: false });
  stageCanvas.addEventListener('pointercancel', function () { if (S) { S.down = false; if (S.mode === 'veneers') S.dragging = false; } }, { passive: true });

  function finishStage() {
    if (!S) return;
    stageHud.classList.remove('show');
    stageAction.classList.remove('show');
    var reveal = document.getElementById('addonSmileReveal');
    reveal.classList.toggle('show', S.mode === 'veneers');
    reveal.textContent = '';
    if (S.mode === 'veneers') {
      for (var toothIndex = 0; toothIndex < 8; toothIndex++) reveal.appendChild(document.createElement('span'));
    }
    document.getElementById('addonResultTitle').textContent = S.mode === 'brush' ? 'أسنان نضيفة وابتسامة جاهزة!' : 'ابتسامة كاملة!';
    document.getElementById('addonTime').textContent = Math.round((performance.now() - S.started) / 1000) + 'ث';
    document.getElementById('addonResultProgress').textContent = '100%';
    var stars = S.mode === 'veneers' ? 3 : ((performance.now() - S.started) < 45000 ? 3 : ((performance.now() - S.started) < 90000 ? 2 : 1));
    document.getElementById('addonStars').innerHTML = '';
    for (var i = 0; i < 3; i++) {
      var star = document.createElement('i'); star.textContent = '★'; if (i < stars) star.className = 'on';
      document.getElementById('addonStars').appendChild(star);
    }
    stageResult.classList.add('show');
  }

  function animate(ts) {
    if (!lastFrame) lastFrame = ts;
    if (S && stageCanvas.style.display !== 'none') {
      if (S.mode === 'brush' && S.rinsing && performance.now() - S.rinseAt > 850) finishStage();
      if (S.mode === 'veneers' && S.progress >= 1 && S.shineAt && performance.now() - S.shineAt > 1450) finishStage();
      draw();
    }
    lastFrame = ts;
    requestAnimationFrame(animate);
  }

  function startRinse(e) {
    if (!S || S.mode !== 'brush' || S.progress < 1 || S.rinsing) return;
    if (e) { e.preventDefault(); e.stopPropagation(); }
    initAudio(); if (audio) audio.rinse();
    S.rinsing = true; S.rinseAt = performance.now(); S.bubbles.length = 0;
    stageAction.classList.remove('show'); stagePrompt.textContent = 'مضمض واشطف الرغوة';
    draw();
  }
  stageAction.addEventListener('pointerdown', startRinse, { passive: false });
  stageAction.addEventListener('click', startRinse);

  document.getElementById('addonAgainBtn').addEventListener('click', function () { if (S) start(S.mode); });
  document.getElementById('addonMenuBtn').addEventListener('click', backToHome);
  document.getElementById('addonHomeBtn').addEventListener('click', backToHome);

  document.getElementById('modePick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mode]'); if (!b) return;
    setMode(b.getAttribute('data-mode'));
  });
  document.addEventListener('click', function (e) {
    var target = e.target.closest('#startBtn');
    if (!target || selectedMode === 'tongue') return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    start(selectedMode);
  }, true);

  window.addEventListener('resize', function () {
    if (S && stageCanvas.style.display !== 'none') {
      var mode = S.mode; setViewport(); S = mode === 'brush' ? makeBrushState() : makeVeneerState();
      updateMeter(0); stagePrompt.textContent = mode === 'brush' ? 'افرك السنان بالفرشة' : 'اسحب الفينير من الصينية على السن'; draw();
    }
  });

  document.getElementById('addonAction').style.display = '';
  setMode('tongue');
  setViewport();
  requestAnimationFrame(animate);
})();
