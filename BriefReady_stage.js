/* Hero animation: scattered paper sheets, symbols, an orb of paper, then one project brief. */
(function () {
  'use strict';
  var canvas = document.getElementById('stage');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 0, H = 0, DPR = 1;
  var L = 10; // loop length in seconds

  function resize() {
    var r = canvas.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  // Seeded random so the layout is the same on every visit
  var seed = 11;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function seg(t, a, b) { var x = clamp((t - a) / (b - a), 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function norm(v) { var l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }
  function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function randUnit() { var v; do { v = { x: rnd() * 2 - 1, y: rnd() * 2 - 1, z: rnd() * 2 - 1 }; } while (v.x * v.x + v.y * v.y + v.z * v.z > 1); return norm(v); }
  function rotY(p, a) { var c = Math.cos(a), s = Math.sin(a); return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }; }
  function rotX(p, a) { var c = Math.cos(a), s = Math.sin(a); return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c }; }

  // ----- paper sheets -----
  var N = 26, sheets = [];
  for (var i = 0; i < N; i++) {
    var y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(1 - y * y), th = i * 2.399963;
    sheets.push({
      orbN: { x: Math.cos(th) * rad, y: y, z: Math.sin(th) * rad },
      scC: { x: (rnd() - .5) * 3.8, y: (rnd() - .5) * 2.4, z: (rnd() - .5) * 1.4 },
      scN: randUnit(),
      scS: .42 + rnd() * .22,
      orbS: .42 + rnd() * .08,
      ph: rnd() * Math.PI * 2,
      cardX: .18 + rnd() * .64,
      cardY: .18 + rnd() * .64
    });
  }

  // ----- floating symbols (question marks, text fragments, shapes) -----
  var syms = [], kinds = ['q', 'q', 'q', 'frag', 'frag', 'tri', 'circ', 'sq', 'q', 'frag'];
  for (var k = 0; k < 14; k++) {
    syms.push({ kind: kinds[k % kinds.length], x: rnd(), y: rnd(), r: rnd() * Math.PI, s: .8 + rnd() * .6, ph: rnd() * 6.28 });
  }

  var BRIEF_ROWS = [
    ['Objective', 'E-commerce website for a clothing shop', false],
    ['Deliverables', 'Website', false],
    ['Pages', 'Product pages', false],
    ['Features', 'Payment functionality', false],
    ['Deadline', 'To be confirmed', true],
    ['Content owner', 'To be confirmed', true]
  ];
  var LIGHT = norm({ x: -.4, y: -.6, z: .7 });

  function drawSymbol(s, x, y, a) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    if (s.kind !== 'q') ctx.rotate(s.r);
    var sc = s.s;
    if (s.kind === 'q') {
      ctx.fillStyle = '#2350C8';
      ctx.font = '600 ' + Math.round(26 * sc) + 'px "DM Sans", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 0);
    } else if (s.kind === 'frag') {
      ctx.fillStyle = 'rgba(107,94,80,.55)';
      for (var l = 0; l < 3; l++) { ctx.fillRect(-22 * sc, -8 * sc + l * 8 * sc, (34 - l * 8) * sc, 3 * sc); }
    } else if (s.kind === 'tri') {
      ctx.strokeStyle = '#C4633D'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -12 * sc); ctx.lineTo(11 * sc, 9 * sc); ctx.lineTo(-11 * sc, 9 * sc); ctx.closePath(); ctx.stroke();
    } else if (s.kind === 'circ') {
      ctx.strokeStyle = '#2350C8'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, 10 * sc, 0, Math.PI * 2); ctx.stroke();
    } else if (s.kind === 'sq') {
      ctx.strokeStyle = '#8A7A68'; ctx.lineWidth = 1.5;
      ctx.strokeRect(-9 * sc, -9 * sc, 18 * sc, 18 * sc);
    }
    ctx.restore();
  }

  function sheetCorners(C, Nrm, size, aspect) {
    var up = Math.abs(Nrm.y) > .9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    var T1 = norm(cross(Nrm, up)), T2 = norm(cross(Nrm, T1));
    var w = size, h = size * aspect;
    function p(a, b) { return { x: C.x + T1.x * a + T2.x * b, y: C.y + T1.y * a + T2.y * b, z: C.z + T1.z * a + T2.z * b }; }
    return [p(-w, -h), p(w, -h), p(w, h), p(-w, h)];
  }

  function proj(p, cx, cy, R) {
    var f = 3.4, s = f / (f - p.z);
    return { x: cx + p.x * R * s, y: cy + p.y * R * s * .88, z: p.z };
  }

  function drawCard(cx, cy, cw, ch, a, lr) {
    var x = cx - cw / 2, y = cy - ch / 2;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.shadowColor = 'rgba(139,101,62,.28)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#FFFEFB';
    roundRect(x, y, cw, ch, 22); ctx.fill();
    ctx.shadowColor = 'transparent';
    // header
    ctx.fillStyle = '#2B2118';
    ctx.font = '500 15px "DM Sans", system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('Project brief', x + 22, y + 26);
    ctx.fillStyle = '#DDE7FB'; roundRect(x + cw - 74, y + 16, 54, 20, 10); ctx.fill();
    ctx.fillStyle = '#2350C8'; ctx.font = '700 11px "DM Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Draft', x + cw - 47, y + 26);
    // rows, revealed one by one
    var top = y + 58, rowH = (ch - 58 - 70) / BRIEF_ROWS.length;
    for (var r = 0; r < BRIEF_ROWS.length; r++) {
      var rv = clamp(lr * (BRIEF_ROWS.length + 2) - r, 0, 1);
      if (rv <= 0) continue;
      var row = BRIEF_ROWS[r], ry = top + r * rowH + rowH / 2;
      ctx.globalAlpha = a * rv;
      ctx.textAlign = 'left';
      ctx.font = '500 11px "DM Sans", system-ui, sans-serif';
      ctx.fillStyle = '#6B5E50';
      ctx.fillText(row[0].toUpperCase(), x + 22, ry);
      ctx.font = (row[2] ? 'italic ' : '') + '500 13px "DM Sans", system-ui, sans-serif';
      ctx.fillStyle = row[2] ? '#A8502E' : '#2B2118';
      ctx.fillText(row[1], x + 22 + Math.min(cw * .34, 120), ry);
      ctx.strokeStyle = 'rgba(216,191,156,.7)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x + 22 + Math.min(cw * .34, 120) - 6, ry + 10); ctx.lineTo(x + cw - 22, ry + 10); ctx.stroke();
      ctx.setLineDash([]);
    }
    // checklist footer
    var fy = y + ch - 32;
    var cv = clamp(lr * (BRIEF_ROWS.length + 2) - BRIEF_ROWS.length, 0, 1);
    if (cv > 0) {
      ctx.globalAlpha = a * cv;
      ctx.fillStyle = '#2350C8'; ctx.beginPath(); ctx.arc(x + 32, fy, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 28, fy); ctx.lineTo(x + 31, fy + 3); ctx.lineTo(x + 36, fy - 3); ctx.stroke();
      ctx.fillStyle = '#2B2118'; ctx.font = '500 13px "DM Sans", system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('Settle the 2 open decisions with the client', x + 50, fy);
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function drawSheet(poly, shade, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    var g = ctx.createLinearGradient(poly[0].x, poly[0].y, poly[2].x, poly[2].y);
    var c1 = Math.round(lerp(196, 255, shade)), c2 = Math.round(lerp(214, 255, shade)), c3 = Math.round(lerp(240, 255, shade));
    g.addColorStop(0, 'rgba(' + c1 + ',' + c2 + ',' + c3 + ',.96)');
    g.addColorStop(1, 'rgba(255,255,255,.9)');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(139,101,62,.18)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y);
    for (var i = 1; i < 4; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent';
    // blueprint lines
    ctx.strokeStyle = 'rgba(35,80,200,.45)'; ctx.lineWidth = .8;
    var m = function (a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    var m1 = m(poly[0], poly[1]), m2 = m(poly[2], poly[3]), m3 = m(poly[1], poly[2]), m4 = m(poly[3], poly[0]);
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.moveTo(m3.x, m3.y); ctx.lineTo(m4.x, m4.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(35,80,200,.35)';
    ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y); for (var j = 1; j < 4; j++) ctx.lineTo(poly[j].x, poly[j].y); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }

  function frame(t) {
    ctx.clearRect(0, 0, W, H);
    var cx = W / 2, cy = H / 2 + 6, R = Math.min(W, H) * .3;
    var e = seg(t, .3, 3.6);                 // scatter -> orb
    var pc = seg(t, 6.9, 8.3);               // orb -> brief
    var cardA = seg(t, 7.1, 8.6) * (1 - seg(t, 9.1, 9.9));
    var lr = seg(t, 7.4, 9.2);
    var sheetA = (t < 9.4 ? 1 : 1 - seg(t, 9.4, 9.95)) * (t < .6 ? seg(t, 0, .6) : 1);
    var yaw = t * .2 + .4, pitch = .2 + .05 * Math.sin(t * .6);

    // floating symbols: appear while scattered, dissolve as the orb forms
    var symA = seg(t, .8, 1.9) * (1 - seg(t, 3.1, 4.0)) * sheetA;
    for (var s = 0; s < syms.length; s++) {
      var sy = syms[s];
      var sx = W * (.08 + sy.x * .84) + Math.sin(t * .7 + sy.ph) * 10;
      var syy = H * (.08 + sy.y * .84) + Math.cos(t * .6 + sy.ph) * 8;
      drawSymbol(sy, sx, syy, symA * (.65 + .35 * Math.sin(t * 2 + sy.ph)));
    }

    // soft halo behind the orb
    var haloA = seg(t, 2.8, 4.6) * (1 - seg(t, 7.0, 8.0));
    if (haloA > 0) {
      ctx.save(); ctx.globalAlpha = haloA * .9;
      var hg = ctx.createRadialGradient(cx, cy, R * .4, cx, cy, R * 1.5);
      hg.addColorStop(0, 'rgba(143,176,240,.35)'); hg.addColorStop(1, 'rgba(143,176,240,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(cx, cy, R * 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // paper sheets, drawn back to front
    var items = [];
    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      var float = Math.sin(t * .8 + sh.ph) * .04;
      var C = {
        x: lerp(sh.scC.x, sh.orbN.x, e),
        y: lerp(sh.scC.y, sh.orbN.y, e) + float,
        z: lerp(sh.scC.z, sh.orbN.z, e)
      };
      var Nn = norm({ x: lerp(sh.scN.x, sh.orbN.x, e), y: lerp(sh.scN.y, sh.orbN.y, e), z: lerp(sh.scN.z, sh.orbN.z, e) });
      var size = lerp(sh.scS, sh.orbS, e) * (1 - .15 * pc);
      var corners3 = sheetCorners(C, Nn, size, .74);
      var rotated = corners3.map(function (p) { return rotX(rotY(p, yaw), pitch); });
      var nr = rotX(rotY(Nn, yaw), pitch);
      var screen = rotated.map(function (p) { return proj(p, cx, cy, R); });
      var depth = (rotated[0].z + rotated[1].z + rotated[2].z + rotated[3].z) / 4;
      var shade = clamp(.5 + .5 * (nr.x * LIGHT.x + nr.y * LIGHT.y + nr.z * LIGHT.z), 0, 1);
      // collapse into the brief card
      var tx = cx - W * .3 + W * .6 * sh.cardX, ty = cy - H * .34 + H * .68 * sh.cardY;
      screen = screen.map(function (p) {
        return { x: lerp(p.x, tx + (p.x - tx) * .05, pc), y: lerp(p.y, ty + (p.y - ty) * .05, pc), z: p.z };
      });
      items.push({ poly: screen, depth: depth, shade: shade, alpha: sheetA * (1 - seg(t, 7.7, 8.5)) });
    }
    items.sort(function (a, b) { return a.depth - b.depth; });
    for (var q = 0; q < items.length; q++) if (items[q].alpha > .01) drawSheet(items[q].poly, items[q].shade, items[q].alpha);

    if (cardA > 0.01) drawCard(cx, cy, Math.min(W * .78, 430), Math.min(H * .82, 330), cardA, lr);
  }

  var start = null, running = false, visible = true;
  function loop(ts) {
    if (start === null) start = ts;
    var t = ((ts - start) / 1000) % L;
    frame(t);
    if (running) requestAnimationFrame(loop);
  }
  function startLoop() { if (running) return; running = true; start = null; requestAnimationFrame(loop); }
  function stopLoop() { running = false; }

  if (reduce) {
    frame(8.6); // one still frame: the finished brief
  } else {
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) startLoop(); else stopLoop(); });
      }, { threshold: .05 }).observe(canvas);
    } else startLoop();
  }
  window.addEventListener('resize', function () { if (reduce) frame(8.6); });
})();