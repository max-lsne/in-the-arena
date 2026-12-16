/* Peel — convex layers, the onion peeling of a point set, and the robust centre at its core.
 *
 *  Loop around one call: take the CONVEX HULL, label those points with the current depth, remove them,
 *  recurse on the interior with depth + 1, until fewer than three points are left. The rings that fall out
 *  are the convex layers, outer (depth 0) to inner; a point's DEPTH is how many rings enclose it, built from
 *  the orientation test alone — ordinal, affine-invariant, no distance and no axes.
 *
 *  The innermost layer is a ROBUST centre: a lone outlier can only ever join the outermost ring, so the deep
 *  centroid barely feels it — while the sample MEAN is dragged straight toward it (breakdown point zero). The
 *  stray-point toggle measures both moves on the same cloud. Layers are real hulls (monotone chain); the
 *  depths, the counts and the two shifts are computed, not asserted. Math in data coords, y up; draw flips y. */
(() => {
  'use strict';

  const SHAPE = { blob: 'blob', disk: 'disk', two: 'two clumps' };

  const S = {
    n: 80, shape: 'blob', seed: 1,
    stray: false,
    revealed: 0,          // how many rings are shown, outer-first
    playing: false, lastT: 0, acc: 0,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'hull-peel';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ n: S.n, shape: S.shape, stray: S.stray })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (k) => s.getPropertyValue(k).trim();
    C = {
      field: g('--field'), field2: g('--field-2'), rule: g('--rule'),
      ink: g('--ink'), inkSoft: g('--ink-soft'), inkFaint: g('--ink-faint'),
      lath: g('--lath'), pin: g('--pin'), pin2: g('--pin-2'),
      curve: g('--curve'), curve2: g('--curve-2'),
      keep: g('--keep'), drift: g('--drift'), dead: g('--dead'),
    };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); swatchPainted = ''; needDraw = true; });

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  // ---- convex hull by Andrew's monotone chain, returning indices into `idx` of the hull points ----
  function hullOf(pts, idx) {
    const ord = idx.slice().sort((i, j) => (pts[i].x - pts[j].x) || (pts[i].y - pts[j].y));
    const n = ord.length;
    if (n < 3) return ord.slice();
    const lower = [];
    for (const i of ord) { while (lower.length >= 2 && cross(pts[lower[lower.length - 2]], pts[lower[lower.length - 1]], pts[i]) <= 0) lower.pop(); lower.push(i); }
    const upper = [];
    for (let k = n - 1; k >= 0; k--) { const i = ord[k]; while (upper.length >= 2 && cross(pts[upper[upper.length - 2]], pts[upper[upper.length - 1]], pts[i]) <= 0) upper.pop(); upper.push(i); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }

  // ---- peel into convex layers: each entry is the list of point-indices on that ring, outer first ----
  function peel(pts) {
    let left = pts.map((_, i) => i);
    const layers = [];
    let guard = 0;
    while (left.length > 0 && ++guard < 10000) {
      if (left.length < 3) { layers.push(left.slice()); break; }
      const ring = hullOf(pts, left);
      const on = new Set(ring);
      layers.push(ring);
      left = left.filter((i) => !on.has(i));
    }
    return layers;
  }

  const centroid = (pts, idx) => {
    let x = 0, y = 0; for (const i of idx) { x += pts[i].x; y += pts[i].y; } const m = idx.length || 1;
    return { x: x / m, y: y / m };
  };
  const meanOf = (pts) => centroid(pts, pts.map((_, i) => i));
  // the DEEP CENTRE: a peeled / trimmed centre — strip the outer layers until only the innermost third of the
  // points remain, and take their centroid. A lone deepest layer (often two points) wobbles as the hull shifts;
  // the trimmed core averages over enough points to be stable, and — the real point — it is BOUNDED: any
  // contamination that stays a minority is peeled off before the core, so no outlier, however far, can drag it.
  const CORE_FRAC = 1 / 3;
  function deepOf(pts) {
    const L = peel(pts); if (!L.length) return meanOf(pts);
    const keep = Math.max(1, Math.ceil(pts.length * CORE_FRAC));
    let acc = [];
    for (let d = L.length - 1; d >= 0; d--) { acc = acc.concat(L[d]); if (acc.length >= keep) break; }
    return centroid(pts, acc);
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // ---- scatters ----
  function gauss(rand) { const u = Math.max(1e-9, rand()), v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function makeBase(n, shape, seed) {
    const rand = mulberry32(seed), P = [];
    if (shape === 'disk') {
      for (let i = 0; i < n; i++) { let x, y; do { x = 2 * rand() - 1; y = 2 * rand() - 1; } while (x * x + y * y > 1); P.push({ x: 0.5 + 0.4 * x, y: 0.5 + 0.4 * y }); }
    } else if (shape === 'two') {
      for (let i = 0; i < n; i++) { const c = i < n / 2 ? 0.32 : 0.68; P.push({ x: c + 0.1 * gauss(rand), y: 0.5 + 0.12 * gauss(rand) }); }
    } else {
      for (let i = 0; i < n; i++) P.push({ x: 0.5 + 0.15 * gauss(rand), y: 0.5 + 0.15 * gauss(rand) });
    }
    return P.map((p) => ({ x: Math.min(0.97, Math.max(0.03, p.x)), y: Math.min(0.97, Math.max(0.03, p.y)) }));
  }
  // a contaminating CLUMP (a minority fraction) in a far corner — one point out of n barely moves the mean, so
  // the breakdown-point story only shows with a fraction; this clump is 15% of n, below the core's trim margin
  const strayCount = () => Math.max(4, Math.round(0.15 * S.n));
  const strayClump = (seed, k) => { const r = mulberry32(seed ^ 0x9e3779b9); const out = []; for (let i = 0; i < k; i++) out.push({ x: 0.9 + 0.06 * r(), y: 0.05 + 0.06 * r() }); return out; };

  // ---- build ----
  let base = [], active = [], layers = [], depthOf = new Map();
  let baseMean, baseDeep, actMean, actDeep;
  function rebuild() {
    base = makeBase(S.n, S.shape, S.seed);
    active = S.stray ? base.concat(strayClump(S.seed, strayCount())) : base;
    layers = peel(active);
    depthOf = new Map();
    layers.forEach((ring, d) => ring.forEach((i) => depthOf.set(i, d)));
    baseMean = meanOf(base); baseDeep = deepOf(base);
    actMean = meanOf(active); actDeep = deepOf(active);
    S.revealed = 0;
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
  function lerpHex(h1, h2, t) {
    const a = h1.replace('#', ''), b = h2.replace('#', ''); if (a.length < 6 || b.length < 6) return h1;
    const m = (i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
    return `rgb(${m(0)},${m(2)},${m(4)})`;
  }
  function frame(w) { const pad = Math.max(18, w * 0.06); const s = w - 2 * pad; return { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s }; }

  // colour for a ring at depth d of D layers: amber (outer) → teal → terracotta core
  function depthColor(d, D) {
    if (D <= 1) return C.pin;
    const t = d / (D - 1);
    if (t >= 0.999) return C.pin;
    return t < 0.5 ? lerpHex(C.drift, C.curve, t / 0.5) : lerpHex(C.curve, C.pin, (t - 0.5) / 0.5);
  }

  function marker(ctx, F, p, kind) {
    const X = F.X(p.x), Y = F.Y(p.y), r = 8;
    if (kind === 'mean') {       // hollow cross — the mean
      ctx.strokeStyle = C.lath; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(X - r, Y - r); ctx.lineTo(X + r, Y + r); ctx.moveTo(X + r, Y - r); ctx.lineTo(X - r, Y + r); ctx.stroke();
    } else {                     // filled ring — the deep centre
      ctx.fillStyle = C.pin; ctx.strokeStyle = C.field; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X, Y, r * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = C.pin; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const D = layers.length;
    const shown = Math.min(S.revealed, D);
    const dot = Math.max(2.2, Math.min(4.5, 55 / Math.sqrt(active.length)));

    // rings, outer first, only those revealed
    ctx.lineWidth = 1.8; ctx.lineJoin = 'round';
    for (let d = 0; d < shown; d++) {
      const ring = layers[d]; if (ring.length < 2) continue;
      ctx.strokeStyle = withA(depthColor(d, D), 0.9);
      ctx.beginPath();
      ring.forEach((i, k) => { const p = active[i]; const X = F.X(p.x), Y = F.Y(p.y); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      if (ring.length >= 3) ctx.closePath();
      ctx.stroke();
    }

    // points — colour by layer if its ring is revealed, else faint
    for (let i = 0; i < active.length; i++) {
      const d = depthOf.has(i) ? depthOf.get(i) : D;
      const isStray = S.stray && i >= base.length;
      const revealedPt = d < shown;
      ctx.fillStyle = isStray ? C.pin : revealedPt ? depthColor(d, D) : withA(C.ink, 0.45);
      const p = active[i];
      ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), isStray ? dot * 1.7 : dot, 0, Math.PI * 2); ctx.fill();
      if (isStray) { ctx.strokeStyle = C.field; ctx.lineWidth = 1.3; ctx.stroke(); }
    }

    // the two centres (only once peeled to the core, so the deep centre is meaningful)
    if (shown >= D && D > 0) { marker(ctx, F, actMean, 'mean'); marker(ctx, F, actDeep, 'deep'); }

    updateReading(shown, D);
    setVerdict(shown, D);
    paintSwatch();
  }

  let swatchPainted = '';
  function paintSwatch() {
    const D = Math.max(2, layers.length);
    const key = D + '|' + document.documentElement.dataset.theme + '|' + (matchMedia('(prefers-color-scheme: dark)').matches);
    if (key === swatchPainted) return; swatchPainted = key;
    const stops = [];
    for (let i = 0; i <= 6; i++) stops.push(depthColor(Math.round(i / 6 * (D - 1)), D));
    $('depth-swatch').style.background = 'linear-gradient(to right,' + stops.join(',') + ')';
  }

  function updateReading(shown, D) {
    $('r-n').textContent = active.length.toLocaleString() + (S.stray ? ' (+' + strayCount() + ' strays)' : '');
    $('r-layers').textContent = D ? D.toLocaleString() : '—';
    $('r-outer').textContent = layers[0] ? layers[0].length.toLocaleString() : '—';
    $('r-core').textContent = layers.length ? layers[layers.length - 1].length.toLocaleString() : '—';
    if (S.stray) {
      const dm = dist(actMean, baseMean), dd = dist(actDeep, baseDeep);
      $('r-mean').textContent = (dm * 100).toFixed(2) + '% of field';
      $('r-mean').classList.toggle('bad', dm > dd * 1.3 && dm > 0.01);
      $('r-deep').textContent = (dd * 100).toFixed(2) + '% of field';
      $('r-deep').classList.toggle('ok', dm > dd);
    } else {
      $('r-mean').textContent = '— strays off'; $('r-mean').classList.remove('bad');
      $('r-deep').textContent = '— strays off';
    }
  }

  function setVerdict(shown, D) {
    const v = $('verdict');
    v.classList.remove('v-good', 'v-hull', 'v-work', 'v-bad', 'v-rest');
    if (shown < D) { v.classList.add('v-work'); $('verdict-text').textContent = 'Peeling — ' + shown + ' of ' + D + ' rings lifted off'; }
    else if (S.stray) {
      const dm = dist(actMean, baseMean), dd = dist(actDeep, baseDeep);
      v.classList.add(dm > dd * 1.3 ? 'v-good' : 'v-hull');
      $('verdict-text').textContent = strayCount() + ' strays dragged the mean ' + (dd > 1e-6 ? (dm / dd).toFixed(1) + '×' : 'far') + ' as far as the deep centre';
    } else { v.classList.add('v-hull'); $('verdict-text').textContent = 'Peeled to the core — ' + D + ' layers'; }
    $('verdict-sub').textContent = active.length + ' pts';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n; cEl.value = S.n; fillSlider(cEl, S.n);
    $('shape-v').textContent = SHAPE[S.shape];
    document.querySelectorAll('#shape-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.shape ? 'true' : 'false'));
    $('stray-btn').setAttribute('aria-pressed', S.stray ? 'true' : 'false');
    $('stray-btn').textContent = S.stray ? 'Strays ✓ (' + strayCount() + ')' : 'Add strays';
  }
  function restart(animate) {
    rebuild();
    if (animate && !RM.matches) { S.revealed = 0; S.playing = true; S.lastT = 0; S.acc = 0; }
    else { S.revealed = layers.length; S.playing = false; }
    swatchPainted = ''; needDraw = true;
  }

  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); save(); restart(false); });
  cEl.addEventListener('change', () => restart(true));
  document.querySelectorAll('#shape-seg button').forEach((b) => b.addEventListener('click', () => { if (S.shape === b.dataset.s) return; S.shape = b.dataset.s; syncLabels(); save(); restart(true); announce(); }));
  $('play-btn').addEventListener('click', () => restart(true));
  $('step-btn').addEventListener('click', () => { S.playing = false; S.revealed = Math.min(S.revealed + 1, layers.length); needDraw = true; });
  $('stray-btn').addEventListener('click', () => { S.stray = !S.stray; syncLabels(); save(); restart(true); announce(); });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(true); if (live) live.textContent = 'Reseeded — a fresh ' + S.n + '-point ' + SHAPE[S.shape] + ' scatter.'; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 10); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 10); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); restart(true); }
    else if (e.key === 's' || e.key === 'S') { e.preventDefault(); $('stray-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) { S.playing = false; S.revealed = layers.length; } needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const extra = S.stray ? ' A clump of ' + strayCount() + ' strays moves the mean ' + (dist(actMean, baseMean) * 100).toFixed(1) + '% of the field and the deep centre only ' + (dist(actDeep, baseDeep) * 100).toFixed(1) + '%.' : '';
    live.textContent = active.length + ' points from a ' + SHAPE[S.shape] + ' peel into ' + layers.length + ' convex layers.' + extra;
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = t - S.lastT; S.lastT = t;
      const per = Math.max(90, 1600 / Math.max(1, layers.length));
      S.acc += dt;
      while (S.acc >= per && S.revealed < layers.length) { S.revealed++; S.acc -= per; }
      if (S.revealed >= layers.length) { S.playing = false; S.acc = 0; S.lastT = 0; announce(); }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const st = load();
  if (st.shape === 'blob' || st.shape === 'disk' || st.shape === 'two') S.shape = st.shape;
  if (typeof st.n === 'number' && st.n >= 10 && st.n <= 300) S.n = Math.round(st.n);
  if (typeof st.stray === 'boolean') S.stray = st.stray;
  rebuild();
  S.revealed = layers.length;    // open fully peeled; Peel/Peel one replays the stripping
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
