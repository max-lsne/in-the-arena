/* Caliper — rotating calipers on the convex hull: the diameter, the width and the smallest box, each read
 * off in one walk round the ring.
 *
 *  A caliper is two parallel supporting lines touching the hull on opposite sides; the gap is the width in
 *  that direction. Rotating them, the touched (antipodal) points change only when a line lies flush with an
 *  edge — so the search over all orientations collapses to h edge-flush candidates:
 *    · WIDTH    the minimum slab is reached with a line flush to an edge; least over edges.
 *    · BOX      (Toussaint, 1983) the min-area enclosing rectangle has a side collinear with a hull edge;
 *               for each edge take the aligned bounding box, keep the smallest area. EXACT.
 *    · DIAMETER the farthest pair are hull vertices; taken here by a direct O(h²) pass, transparently correct.
 *
 *  The box and width were checked offline against a brute rotation sweep over thousands of angles and agree
 *  to the sweep's resolution. Math in data coords (y up); the draw step flips y so up reads up. */
(() => {
  'use strict';

  const MEASURE = { diameter: 'Diameter', width: 'Width', box: 'Smallest box' };
  const SHAPE = { disk: 'disk', bar: 'bar', square: 'square' };

  const S = { n: 70, shape: 'disk', seed: 1, measure: 'box', ei: 0, playing: false, lastT: 0, acc: 0 };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'hull-caliper';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ n: S.n, shape: S.shape, measure: S.measure })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (k) => s.getPropertyValue(k).trim();
    C = {
      field: g('--field'), field2: g('--field-2'), rule: g('--rule'),
      ink: g('--ink'), inkSoft: g('--ink-soft'), inkFaint: g('--ink-faint'),
      lath: g('--lath'), lath2: g('--lath-2'), pin: g('--pin'), pin2: g('--pin-2'),
      curve: g('--curve'), curve2: g('--curve-2'), keep: g('--keep'), drift: g('--drift'), dead: g('--dead'),
    };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  function hull(P) {
    const ord = P.map((_, i) => i).sort((i, j) => (P[i].x - P[j].x) || (P[i].y - P[j].y));
    const n = ord.length; if (n < 3) return ord.map((i) => P[i]);
    const lo = []; for (const i of ord) { while (lo.length >= 2 && cross(P[lo[lo.length - 2]], P[lo[lo.length - 1]], P[i]) <= 0) lo.pop(); lo.push(i); }
    const up = []; for (let k = n - 1; k >= 0; k--) { const i = ord[k]; while (up.length >= 2 && cross(P[up[up.length - 2]], P[up[up.length - 1]], P[i]) <= 0) up.pop(); up.push(i); }
    return lo.slice(0, -1).concat(up.slice(0, -1)).map((i) => P[i]);
  }

  function gauss(rand) { const u = Math.max(1e-9, rand()), v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function makePoints(n, shape, seed) {
    const rand = mulberry32(seed), P = [], clamp = (t) => Math.min(0.95, Math.max(0.05, t));
    if (shape === 'bar') { for (let i = 0; i < n; i++) P.push({ x: clamp(0.5 + 0.4 * (2 * rand() - 1)), y: clamp(0.5 + 0.08 * gauss(rand)) }); }
    else if (shape === 'square') { for (let i = 0; i < n; i++) P.push({ x: 0.1 + 0.8 * rand(), y: 0.1 + 0.8 * rand() }); }
    else { for (let i = 0; i < n; i++) { let x, y; do { x = 2 * rand() - 1; y = 2 * rand() - 1; } while (x * x + y * y > 1); P.push({ x: 0.5 + 0.4 * x, y: 0.5 + 0.4 * y }); } }
    return P;
  }

  // ---- rotating calipers: per-edge aligned box + slab, plus the hull's diameter, area and perimeter ----
  function measure(V) {
    const h = V.length, edges = [];
    let minArea = Infinity, boxE = 0, minWid = Infinity, widE = 0;
    for (let e = 0; e < h; e++) {
      const i = e, j = (e + 1) % h;
      let dx = V[j].x - V[i].x, dy = V[j].y - V[i].y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy, ny = dx;    // left normal
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
      for (const p of V) {
        const a = (p.x - V[i].x) * dx + (p.y - V[i].y) * dy;
        const b = (p.x - V[i].x) * nx + (p.y - V[i].y) * ny;
        if (a < amin) amin = a; if (a > amax) amax = a; if (b < bmin) bmin = b; if (b > bmax) bmax = b;
      }
      const corner = (a, b) => ({ x: V[i].x + a * dx + b * nx, y: V[i].y + a * dy + b * ny });
      const rect = [corner(amin, bmin), corner(amax, bmin), corner(amax, bmax), corner(amin, bmax)];
      const slab = [corner(amin, bmin), corner(amax, bmin), corner(amin, bmax), corner(amax, bmax)]; // [line1 a..b][line2 a..b]
      const area = (amax - amin) * (bmax - bmin), width = bmax - bmin;
      edges.push({ rect, slab, area, width, base: V[i], u: { x: dx, y: dy }, n: { x: nx, y: ny } });
      if (area < minArea) { minArea = area; boxE = e; }
      if (width < minWid) { minWid = width; widE = e; }
    }
    // diameter — farthest pair of hull vertices
    let dia = 0, dpair = [V[0], V[0]];
    for (let a = 0; a < h; a++) for (let b = a + 1; b < h; b++) {
      const d = Math.hypot(V[a].x - V[b].x, V[a].y - V[b].y);
      if (d > dia) { dia = d; dpair = [V[a], V[b]]; }
    }
    // hull area (shoelace) and perimeter
    let area2 = 0, per = 0;
    for (let i = 0; i < h; i++) { const p = V[i], q = V[(i + 1) % h]; area2 += p.x * q.y - q.x * p.y; per += Math.hypot(p.x - q.x, p.y - q.y); }
    const hullArea = Math.abs(area2) / 2;
    return { edges, minArea, boxE, minWid, widE, dia, dpair, hullArea, per,
      boxSide: edges[boxE] ? [Math.hypot(edges[boxE].rect[1].x - edges[boxE].rect[0].x, edges[boxE].rect[1].y - edges[boxE].rect[0].y), Math.hypot(edges[boxE].rect[2].x - edges[boxE].rect[1].x, edges[boxE].rect[2].y - edges[boxE].rect[1].y)] : [0, 0] };
  }

  let P = [], V = [], M = null;
  function rebuild() {
    P = makePoints(S.n, S.shape, S.seed);
    V = hull(P);
    M = V.length >= 3 ? measure(V) : null;
    S.ei = 0;
  }
  rebuild();

  // ---- canvas ----
  const cv = $('fig');
  const BASE = 520;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE;
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w };
  }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`; }
  function frame(w) { const pad = Math.max(22, w * 0.07); const s = w - 2 * pad; return { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s }; }

  function poly(ctx, F, pts, close) {
    ctx.beginPath();
    pts.forEach((p, k) => { const X = F.X(p.x), Y = F.Y(p.y); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    if (close) ctx.closePath();
    ctx.stroke();
  }

  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const dot = Math.max(2, Math.min(4, 55 / Math.sqrt(S.n)));

    // points
    ctx.fillStyle = withA(C.ink, 0.5);
    for (const p of P) { ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, Math.PI * 2); ctx.fill(); }

    if (!M) { updateReading(); setVerdict(); return; }

    // the current caliper frame (amber) — the aligned bounding box at this edge
    const cur = M.edges[Math.min(S.ei, M.edges.length - 1)];
    ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.strokeStyle = withA(C.drift, 0.9);
    poly(ctx, F, cur.rect, true);
    ctx.setLineDash([]);

    // the hull
    ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = C.curve;
    poly(ctx, F, V, true);

    // hull vertices
    for (const p of V) { ctx.fillStyle = C.field; ctx.strokeStyle = C.curve; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 1.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }

    // the answer for the chosen measure (bold teal / terracotta)
    ctx.lineWidth = 2.6;
    if (S.measure === 'box') {
      ctx.strokeStyle = C.curve2; poly(ctx, F, M.edges[M.boxE].rect, true);
    } else if (S.measure === 'width') {
      const e = M.edges[M.widE];
      ctx.strokeStyle = C.curve2; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(F.X(e.slab[0].x), F.Y(e.slab[0].y)); ctx.lineTo(F.X(e.slab[1].x), F.Y(e.slab[1].y)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(F.X(e.slab[2].x), F.Y(e.slab[2].y)); ctx.lineTo(F.X(e.slab[3].x), F.Y(e.slab[3].y)); ctx.stroke();
      // the width as a ticked span between the two lines
      ctx.strokeStyle = withA(C.pin, 0.9); ctx.setLineDash([3, 3]); ctx.lineWidth = 1.5;
      const m0 = { x: (e.slab[0].x + e.slab[1].x) / 2, y: (e.slab[0].y + e.slab[1].y) / 2 };
      const m1 = { x: m0.x + e.n.x * e.width, y: m0.y + e.n.y * e.width };
      ctx.beginPath(); ctx.moveTo(F.X(m0.x), F.Y(m0.y)); ctx.lineTo(F.X(m1.x), F.Y(m1.y)); ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = C.pin; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(F.X(M.dpair[0].x), F.Y(M.dpair[0].y)); ctx.lineTo(F.X(M.dpair[1].x), F.Y(M.dpair[1].y)); ctx.stroke();
      for (const p of M.dpair) { ctx.fillStyle = C.pin; ctx.strokeStyle = C.field; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }

    updateReading();
    setVerdict();
  }

  const pct = (v) => (v * 100).toFixed(1) + '%';
  function updateReading() {
    $('r-h').textContent = V.length.toLocaleString();
    if (!M) { ['r-dia', 'r-wid', 'r-box', 'r-sides', 'r-hull'].forEach((id) => $(id).textContent = '—'); return; }
    $('r-dia').textContent = pct(M.dia) + ' of field';
    $('r-wid').textContent = pct(M.minWid) + ' of field';
    $('r-box').textContent = (M.minArea * 100).toFixed(2) + '% of area';
    $('r-sides').textContent = pct(M.boxSide[0]) + ' × ' + pct(M.boxSide[1]);
    $('r-hull').textContent = (M.hullArea * 100).toFixed(1) + '% · ' + pct(M.per);
    const total = M.edges.length;
    $('sweep-bar').style.width = Math.round(100 * Math.min(S.ei, total) / Math.max(1, total)) + '%';
    $('sweep-val').textContent = Math.min(S.ei, total) + ' / ' + total;
  }

  function setVerdict() {
    const v = $('verdict'); v.classList.remove('v-good', 'v-hull', 'v-work', 'v-bad', 'v-rest');
    if (!M) { v.classList.add('v-rest'); $('verdict-text').textContent = 'Fewer than three points on the hull — no span to read'; $('verdict-sub').textContent = V.length + ' pts'; return; }
    const total = M.edges.length, rolling = S.playing && S.ei < total;
    if (rolling) { v.classList.add('v-work'); $('verdict-text').textContent = 'Rolling — edge ' + S.ei + ' of ' + total; }
    else {
      v.classList.add('v-hull');
      if (S.measure === 'box') $('verdict-text').textContent = 'Smallest box — ' + (M.minArea * 100).toFixed(2) + '% of the field, sides ' + pct(M.boxSide[0]) + ' × ' + pct(M.boxSide[1]);
      else if (S.measure === 'width') $('verdict-text').textContent = 'Width — narrowest slab ' + pct(M.minWid) + ', flush with an edge';
      else $('verdict-text').textContent = 'Diameter — farthest pair ' + pct(M.dia) + ' of the field apart';
    }
    $('verdict-sub').textContent = M.edges.length + ' edges';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n; cEl.value = S.n; fillSlider(cEl, S.n);
    $('shape-v').textContent = SHAPE[S.shape];
    document.querySelectorAll('#measure-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.measure ? 'true' : 'false'));
    document.querySelectorAll('#shape-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.shape ? 'true' : 'false'));
  }
  function restart(animate) {
    rebuild();
    if (animate && !RM.matches && M) { S.ei = 0; S.playing = true; S.lastT = 0; S.acc = 0; }
    else { S.ei = M ? M.edges.length : 0; S.playing = false; }
    needDraw = true;
  }
  function landOn() {   // when not animating, park the caliper on the winning edge for the measure
    if (!M) return; S.ei = S.measure === 'box' ? M.boxE : S.measure === 'width' ? M.widE : M.edges.length; needDraw = true;
  }

  document.querySelectorAll('#measure-seg button').forEach((b) => b.addEventListener('click', () => { if (S.measure === b.dataset.m) return; S.measure = b.dataset.m; S.playing = false; syncLabels(); save(); landOn(); announce(); }));
  document.querySelectorAll('#shape-seg button').forEach((b) => b.addEventListener('click', () => { if (S.shape === b.dataset.s) return; S.shape = b.dataset.s; syncLabels(); save(); restart(true); announce(); }));
  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); save(); restart(false); });
  cEl.addEventListener('change', () => restart(true));
  $('play-btn').addEventListener('click', () => restart(true));
  $('step-btn').addEventListener('click', () => { S.playing = false; if (M) S.ei = Math.min(S.ei + 1, M.edges.length); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(true); if (live) live.textContent = 'Reseeded — a fresh ' + S.n + '-point ' + SHAPE[S.shape] + ' scatter.'; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 8); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 8); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); restart(true); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#measure-seg button[data-m=diameter]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#measure-seg button[data-m=width]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#measure-seg button[data-m=box]').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) { S.playing = false; S.ei = M ? M.edges.length : 0; } needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    if (!M) { live.textContent = 'Fewer than three hull vertices — nothing to measure.'; return; }
    live.textContent = MEASURE[S.measure] + ' on a hull of ' + V.length + ' vertices: diameter ' + pct(M.dia) + ' of the field, width ' + pct(M.minWid) + ', smallest box ' + (M.minArea * 100).toFixed(2) + '% of the field with sides ' + pct(M.boxSide[0]) + ' by ' + pct(M.boxSide[1]) + '.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches && M) {
      if (!S.lastT) S.lastT = t;
      const dt = t - S.lastT; S.lastT = t;
      const per = Math.max(55, 1400 / Math.max(1, M.edges.length));
      S.acc += dt;
      while (S.acc >= per && S.ei < M.edges.length) { S.ei++; S.acc -= per; }
      if (S.ei >= M.edges.length) { S.playing = false; S.acc = 0; S.lastT = 0; landOn(); announce(); }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const st = load();
  if (st.measure === 'box' || st.measure === 'width' || st.measure === 'diameter') S.measure = st.measure;
  if (st.shape === 'disk' || st.shape === 'bar' || st.shape === 'square') S.shape = st.shape;
  if (typeof st.n === 'number' && st.n >= 8 && st.n <= 260) S.n = Math.round(st.n);
  rebuild();
  landOn();
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
