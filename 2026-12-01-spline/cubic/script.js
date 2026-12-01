/* Cubic — the natural / clamped cubic spline, solved directly.
 *
 * Knots (x_i, y_i), i = 0..n. On each interval a cubic; the unknowns are the second derivatives M_i at the
 * knots. Matching slope across each interior knot i gives one equation, in M_{i-1}, M_i, M_{i+1} only:
 *
 *      h_{i-1} M_{i-1} + 2(h_{i-1}+h_i) M_i + h_i M_{i+1}
 *                      = 6[ (y_{i+1}-y_i)/h_i − (y_i−y_{i-1})/h_{i-1} ] ,     h_i = x_{i+1} − x_i
 *
 * — a TRIDIAGONAL system, solved by the Thomas algorithm (one forward sweep, one back). End rules:
 *   natural  M_0 = M_n = 0                           (zero curvature — the free strip)
 *   clamped  2h_0 M_0 + h_0 M_1 = 6[(y_1−y_0)/h_0 − y'_0], and the mirror at the far end (set end slopes)
 * Then on [x_i, x_{i+1}], with A = (x_{i+1}−x)/h_i and B = (x−x_i)/h_i,
 *
 *      S(x) = A y_i + B y_{i+1} + [ (A³−A) M_i + (B³−B) M_{i+1} ] h_i² / 6,   S''(x) = A M_i + B M_{i+1}.
 *
 * The result is C²: value, slope and curvature all continuous across every knot — exactly the shape the
 * relaxed strip takes, got by solving instead of bending. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    knots: [],                 // [{x,y}] x ascending in [0,1]
    cond: 'natural',           // 'natural' | 'clamped'
    slope0: 0, slopeN: 0,      // end slopes (clamped)
    showSdd: false,
    showStrip: false,
    M: [],
    Mnat: [],                  // natural-end M's, for the "lay strip over" overlay
    drag: null,                // {type:'knot'|'h0'|'hN', idx}
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'spline-cubic';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ knots: S.knots, cond: S.cond, slope0: S.slope0, slopeN: S.slopeN, showSdd: S.showSdd, showStrip: S.showStrip })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {
      field: g('--field'), field2: g('--field-2'), rule: g('--rule'),
      ink: g('--ink'), inkSoft: g('--ink-soft'), inkFaint: g('--ink-faint'),
      lath: g('--lath'), lath2: g('--lath-2'),
      pin: g('--pin'), pin2: g('--pin-2'),
      curve: g('--curve'), curve2: g('--curve-2'),
      keep: g('--keep'), drift: g('--drift'), dead: g('--dead'),
    };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', readColors);

  const cv = $('fig');
  const BASE_W = 520, BASE_H = 460;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE_W;
    const h = w * BASE_H / BASE_W;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }

  // ---------- frame ----------
  function frame(w, h) {
    const padX = 34, padY = 30;
    const sdd = S.showSdd;
    const curveBot = sdd ? h * 0.60 : h - padY;
    const curveTop = padY;
    const cyc = (curveTop + curveBot) / 2, syc = (curveBot - curveTop) / 2 / 1.1;   // world y in [-1.1,1.1]
    const sddTop = h * 0.68, sddBot = h - 22;
    const cys = (sddTop + sddBot) / 2, sys = (sddBot - sddTop) / 2;
    return {
      X: (x) => padX + x * (w - 2 * padX),
      Y: (y) => cyc - y * syc,
      invX: (px) => (px - padX) / (w - 2 * padX),
      invY: (py) => (cyc - py) / syc,
      sddY: (m, mmax) => cys - (mmax > 1e-9 ? m / mmax : 0) * sys,
      sddBand: { top: sddTop, bot: sddBot, mid: cys },
    };
  }

  // ---------- tridiagonal (Thomas) ----------
  function thomas(a, b, c, d) {
    const m = b.length, cp = new Array(m), dp = new Array(m), x = new Array(m);
    cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0];
    for (let i = 1; i < m; i++) {
      const den = b[i] - a[i] * cp[i - 1];
      cp[i] = c[i] / den; dp[i] = (d[i] - a[i] * dp[i - 1]) / den;
    }
    x[m - 1] = dp[m - 1];
    for (let i = m - 2; i >= 0; i--) x[i] = dp[i] - cp[i] * x[i + 1];
    return x;
  }

  function solveM(cond) {
    const k = S.knots, n = k.length;
    const x = k.map((p) => p.x), y = k.map((p) => p.y);
    const h = []; for (let i = 0; i < n - 1; i++) h[i] = x[i + 1] - x[i];
    const M = new Array(n).fill(0);
    if (n < 3) return M;
    if (cond === 'natural') {
      const a = [], b = [], c = [], d = [];
      for (let i = 1; i < n - 1; i++) {
        a.push(h[i - 1]); b.push(2 * (h[i - 1] + h[i])); c.push(h[i]);
        d.push(6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]));
      }
      const sol = thomas(a, b, c, d);
      for (let i = 1; i < n - 1; i++) M[i] = sol[i - 1];
    } else {
      const a = new Array(n), b = new Array(n), c = new Array(n), d = new Array(n);
      b[0] = 2 * h[0]; c[0] = h[0]; a[0] = 0; d[0] = 6 * ((y[1] - y[0]) / h[0] - S.slope0);
      for (let i = 1; i < n - 1; i++) {
        a[i] = h[i - 1]; b[i] = 2 * (h[i - 1] + h[i]); c[i] = h[i];
        d[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]);
      }
      a[n - 1] = h[n - 2]; b[n - 1] = 2 * h[n - 2]; c[n - 1] = 0;
      d[n - 1] = 6 * (S.slopeN - (y[n - 1] - y[n - 2]) / h[n - 2]);
      const sol = thomas(a, b, c, d);
      for (let i = 0; i < n; i++) M[i] = sol[i];
    }
    return M;
  }
  function resolve() { S.M = solveM(S.cond); S.Mnat = S.cond === 'natural' ? S.M : solveM('natural'); }

  function evalAt(x, M) {
    const k = S.knots, n = k.length;
    let i = 0; while (i < n - 2 && x > k[i + 1].x) i++;
    const h = k[i + 1].x - k[i].x, A = (k[i + 1].x - x) / h, B = (x - k[i].x) / h;
    return A * k[i].y + B * k[i + 1].y + ((A * A * A - A) * M[i] + (B * B * B - B) * M[i + 1]) * h * h / 6;
  }
  function sddAt(x, M) {
    const k = S.knots, n = k.length;
    let i = 0; while (i < n - 2 && x > k[i + 1].x) i++;
    const h = k[i + 1].x - k[i].x, A = (k[i + 1].x - x) / h, B = (x - k[i].x) / h;
    return A * M[i] + B * M[i + 1];
  }
  const endSlope = (which) => {
    const k = S.knots, n = k.length, M = S.M;
    if (which === 0) { const h = k[1].x - k[0].x; return (k[1].y - k[0].y) / h - h * (2 * M[0] + M[1]) / 6; }
    const h = k[n - 1].x - k[n - 2].x; return (k[n - 1].y - k[n - 2].y) / h + h * (M[n - 2] + 2 * M[n - 1]) / 6;
  };

  // ---------- drawing ----------
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), k = S.knots, n = k.length;

    // zero line
    ctx.strokeStyle = withA(C.inkFaint, 0.5); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(F.X(0), F.Y(0)); ctx.lineTo(F.X(1), F.Y(0)); ctx.stroke(); ctx.setLineDash([]);

    // the "free strip" overlay (natural cubic) — slate dashed, to contrast clamped ends
    if (S.showStrip) {
      ctx.strokeStyle = withA(C.lath, 0.8); ctx.lineWidth = 1.7; ctx.setLineDash([6, 5]); ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let j = 0; j <= 400; j++) { const x = j / 400; const X = F.X(x), Y = F.Y(evalAt(x, S.Mnat)); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke(); ctx.setLineDash([]);
    }

    // faint verticals at knots
    ctx.strokeStyle = withA(C.rule, 0.9); ctx.lineWidth = 1;
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(F.X(k[i].x), F.Y(1.08)); ctx.lineTo(F.X(k[i].x), F.Y(-1.08)); ctx.stroke(); }

    // the spline
    ctx.strokeStyle = C.curve; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j <= 400; j++) { const x = j / 400; const X = F.X(x), Y = F.Y(evalAt(x, S.M)); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();

    // clamped slope handles
    if (S.cond === 'clamped') { drawHandle(ctx, F, 0); drawHandle(ctx, F, n - 1); }

    // knots
    for (let i = 0; i < n; i++) {
      const X = F.X(k[i].x), Y = F.Y(k[i].y);
      ctx.fillStyle = (S.drag && S.drag.type === 'knot' && S.drag.idx === i) ? C.pin2 : C.pin;
      ctx.beginPath(); ctx.arc(X, Y, 5.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(X, Y, 5.6, 0, TAU); ctx.stroke();
    }

    // the S'' graph
    if (S.showSdd) {
      const B = F.sddBand;
      let mmax = 0; for (let i = 0; i < n; i++) mmax = Math.max(mmax, Math.abs(S.M[i]));
      mmax = mmax < 1e-6 ? 1 : mmax * 1.15;
      // band divider + zero
      ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(F.X(0), B.top - 8); ctx.lineTo(F.X(1), B.top - 8); ctx.stroke();
      ctx.strokeStyle = withA(C.inkFaint, 0.5); ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(F.X(0), B.mid); ctx.lineTo(F.X(1), B.mid); ctx.stroke(); ctx.setLineDash([]);
      // piecewise-linear S'' (slate), unbroken across knots
      ctx.strokeStyle = C.lath2; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let j = 0; j <= 240; j++) { const x = j / 240; const X = F.X(x), Y = F.sddY(sddAt(x, S.M), mmax); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
      // dots at the knot curvatures
      for (let i = 0; i < n; i++) { ctx.fillStyle = C.lath; ctx.beginPath(); ctx.arc(F.X(k[i].x), F.sddY(S.M[i], mmax), 3, 0, TAU); ctx.fill(); }
      // label
      ctx.fillStyle = C.inkFaint; ctx.font = '11px ui-monospace, monospace'; ctx.textAlign = 'left';
      ctx.fillText('S″  (curvature — straight per span, unbroken at knots)', F.X(0) + 2, B.top + 6);
    }
    setVerdict();
  }
  function drawHandle(ctx, F, idx) {
    const k = S.knots, n = k.length, m = endSlope(idx === 0 ? 0 : 1);
    const dir = idx === 0 ? 1 : -1, dx = 0.12 * dir;
    const hx = k[idx].x + dx, hy = k[idx].y + m * dx;
    ctx.strokeStyle = withA(C.pin, 0.6); ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(F.X(k[idx].x), F.Y(k[idx].y)); ctx.lineTo(F.X(hx), F.Y(hy)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = C.field; ctx.strokeStyle = C.pin2; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(F.X(hx), F.Y(hy), 4.4, 0, TAU); ctx.fill(); ctx.stroke();
  }

  // ---------- verdict / reading ----------
  function straightSpan() {
    // flag if every M is ~0 (the whole spline is straight), the degenerate case
    let mx = 0; for (const m of S.M) mx = Math.max(mx, Math.abs(m));
    return mx < 1e-3;
  }
  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    if (straightSpan()) { vEl.classList.add('v-line'); $('verdict-text').textContent = 'A straight line — every curvature zero'; }
    else { vEl.classList.add('v-smooth'); $('verdict-text').textContent = 'C² — smooth to the curvature'; }
    $('verdict-sub').textContent = S.cond === 'clamped' ? 'clamped' : 'natural';
  }
  function updateReading() {
    const n = S.knots.length;
    $('r-knots').textContent = n;
    $('r-pieces').textContent = (n - 1);
    $('r-cond').textContent = S.cond === 'clamped' ? 'clamped' : 'natural';
    const sz = S.cond === 'clamped' ? n : (n - 2);
    $('r-sys').textContent = 'tridiagonal ' + sz + '×' + sz;
    $('r-cont').textContent = 'C² — value, slope, curvature';
  }

  // ---------- controls ----------
  const knotsEl = $('knots'), s0El = $('slope0'), sNEl = $('slopeN');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('knots-v').textContent = S.knots.length;
    knotsEl.value = S.knots.length; fillSlider(knotsEl, S.knots.length, 3, 9);
    $('b-nat').setAttribute('aria-pressed', S.cond === 'natural' ? 'true' : 'false');
    $('b-clamp').setAttribute('aria-pressed', S.cond === 'clamped' ? 'true' : 'false');
    $('slope-ctl').hidden = S.cond !== 'clamped';
    $('slopeN-ctl').hidden = S.cond !== 'clamped';
    $('slope0-v').textContent = S.slope0.toFixed(1);
    $('slopeN-v').textContent = S.slopeN.toFixed(1);
    s0El.value = Math.round(S.slope0 * 10); sNEl.value = Math.round(S.slopeN * 10);
    fillSlider(s0El, S.slope0 * 10, -30, 30); fillSlider(sNEl, S.slopeN * 10, -30, 30);
    $('sdd-btn').setAttribute('aria-pressed', S.showSdd ? 'true' : 'false');
    $('strip-btn').setAttribute('aria-pressed', S.showStrip ? 'true' : 'false');
  }
  function changed() { resolve(); syncLabels(); updateReading(); save(); draw(); }

  function setCond(c) { S.cond = c; changed(); announce(); }
  $('b-nat').addEventListener('click', () => setCond('natural'));
  $('b-clamp').addEventListener('click', () => setCond('clamped'));
  knotsEl.addEventListener('input', () => setKnotCount(+knotsEl.value));
  s0El.addEventListener('input', () => { S.slope0 = +s0El.value / 10; changed(); });
  sNEl.addEventListener('input', () => { S.slopeN = +sNEl.value / 10; changed(); });
  $('sdd-btn').addEventListener('click', () => { S.showSdd = !S.showSdd; changed(); });
  $('strip-btn').addEventListener('click', () => { S.showStrip = !S.showStrip; changed(); });
  $('scatter-btn').addEventListener('click', () => { S.knots = scatter(S.knots.length); changed(); announce(); });

  function setKnotCount(n) {
    const cur = S.knots.length;
    if (n > cur) {
      // insert new knots at the widest gap, on the current curve
      while (S.knots.length < n) {
        let gi = 0, gw = -1;
        for (let i = 0; i < S.knots.length - 1; i++) { const w = S.knots[i + 1].x - S.knots[i].x; if (w > gw) { gw = w; gi = i; } }
        const nx = (S.knots[gi].x + S.knots[gi + 1].x) / 2;
        S.knots.splice(gi + 1, 0, { x: nx, y: evalAt(nx, S.M) });
      }
    } else if (n < cur) {
      while (S.knots.length > n && S.knots.length > 2) S.knots.splice(Math.floor(S.knots.length / 2), 1);
    }
    changed();
  }
  function scatter(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push({ x: i / (n - 1), y: (Math.random() * 2 - 1) * 0.72 });
    return out;
  }

  // ---------- pointer ----------
  function pos(e) {
    const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W, F = frame(BASE_W, BASE_H);
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    return { x: F.invX(px), y: F.invY(py), px, py };
  }
  function pick(p) {
    const F = frame(BASE_W, BASE_H), k = S.knots, n = k.length;
    // slope handles first (clamped)
    if (S.cond === 'clamped') {
      for (const idx of [0, n - 1]) {
        const m = endSlope(idx === 0 ? 0 : 1), dx = 0.12 * (idx === 0 ? 1 : -1);
        const hx = k[idx].x + dx, hy = k[idx].y + m * dx;
        const d = Math.hypot(F.X(hx) - F.X(p.x), F.Y(hy) - F.Y(p.y));
        if (d < 16) return { type: idx === 0 ? 'h0' : 'hN', idx };
      }
    }
    let best = -1, bd = 1e9;
    for (let i = 0; i < n; i++) { const d = Math.hypot(F.X(k[i].x) - F.X(p.x), F.Y(k[i].y) - F.Y(p.y)); if (d < bd) { bd = d; best = i; } }
    return bd < 20 ? { type: 'knot', idx: best } : null;
  }
  function startDrag(e) { const p = pos(e); const g = pick(p); if (g) { S.drag = g; cv.style.cursor = 'grabbing'; moveDrag(e); } e.preventDefault(); }
  function moveDrag(e) {
    if (!S.drag) return;
    const p = pos(e), k = S.knots, n = k.length, g = S.drag;
    if (g.type === 'knot') {
      const i = g.idx;
      k[i].y = Math.max(-1.05, Math.min(1.05, p.y));
      if (i > 0 && i < n - 1) {
        const lo = k[i - 1].x + 0.03, hi = k[i + 1].x - 0.03;
        k[i].x = Math.max(lo, Math.min(hi, p.x));
      } // ends keep x = 0 / 1
    } else {
      const idx = g.idx, dx = 0.12 * (idx === 0 ? 1 : -1);
      const m = (p.y - k[idx].y) / dx;
      const mm = Math.max(-3, Math.min(3, m));
      if (idx === 0) S.slope0 = mm; else S.slopeN = mm;
    }
    changed(); e.preventDefault();
  }
  function endDrag() { if (S.drag) { S.drag = null; cv.style.cursor = 'grab'; announce(); } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'e' || e.key === 'E') { e.preventDefault(); setCond(S.cond === 'natural' ? 'clamped' : 'natural'); }
    else if (e.key === 's' || e.key === 'S') { e.preventDefault(); $('sdd-btn').click(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); if (S.knots.length < 9) setKnotCount(S.knots.length + 1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); if (S.knots.length > 3) setKnotCount(S.knots.length - 1); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', draw);
  window.addEventListener('resize', draw);

  function announce() {
    if (!live) return;
    live.textContent = 'A cubic spline through ' + S.knots.length + ' knots with ' +
      (S.cond === 'clamped' ? 'clamped ends, held to set slopes.' : 'natural ends, curvature zero at the outermost knots.') +
      ' The knot curvatures solve a tridiagonal system, and the curve is C² — value, slope and curvature continuous across every knot.';
  }

  // ---------- opening state ----------
  const stored = load();
  if (Array.isArray(stored.knots) && stored.knots.length >= 3) S.knots = stored.knots.map((p) => ({ x: +p.x, y: +p.y }));
  else S.knots = [{ x: 0, y: 0.2 }, { x: 0.22, y: 0.7 }, { x: 0.45, y: -0.45 }, { x: 0.68, y: 0.35 }, { x: 0.85, y: -0.3 }, { x: 1, y: 0.15 }];
  if (stored.cond === 'clamped') S.cond = 'clamped';
  if (typeof stored.slope0 === 'number') S.slope0 = Math.max(-3, Math.min(3, stored.slope0));
  if (typeof stored.slopeN === 'number') S.slopeN = Math.max(-3, Math.min(3, stored.slopeN));
  if (typeof stored.showSdd === 'boolean') S.showSdd = stored.showSdd;
  if (typeof stored.showStrip === 'boolean') S.showStrip = stored.showStrip;
  // normalise ends to x=0 and x=1
  S.knots[0].x = 0; S.knots[S.knots.length - 1].x = 1;
  resolve(); syncLabels(); updateReading(); announce(); draw();
})();
